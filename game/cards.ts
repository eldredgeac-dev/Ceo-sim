/**
 * Decision cards (design doc §3: at most 5 a quarter; M1 deals 3). Each card maps to an engine
 * lever. Standing orders change the autopilot's policy; one-offs change only this quarter.
 */
import { Rng } from '../engine/rng';
import { minOperatingCash, netDebt, ttmEbitda } from '../engine/metrics';
import type { CompanyState, Decisions } from '../engine/types';
import type { CardState, Policy, Session } from './session';
import { industrialCompany as COMPANY } from '../data/industrial';
import { money, quarterLabel } from './format';
import { DRAWABLE, SITUATION_DEFS } from './consequences';
import type { Category } from './events';
import type { Fx } from './fx';
import { rivalSpec } from './rivals';
import type { PersonId } from './people';

export type CardKind =
  | 'pricing'
  | 'salesForce'
  | 'rdBudget'
  | 'capexBudget'
  | 'restructure'
  | 'spareCash'
  | 'leveredBuyback'
  | 'dividend'
  | 'guidance';

export interface CardOption {
  id: string;
  /** Short label for the option button. */
  label: string;
  /** Text of the commit button when this option is selected. */
  action: string;
  /** One line under the options when this one is selected. */
  note: string;
}

export interface CardView {
  title: string;
  subtitle: string;
  /** Small context line above the headline. */
  context: string;
  headline: string;
  body: string;
  question: string;
  options: CardOption[];
  /** Option selected when the card opens (defaults to the first). */
  suggested?: string;
  /** The do-nothing button. */
  passLabel: string;
  /** What "pass" means, shown on the briefing once chosen. */
  passSummary: string;
  voices: { who: PersonId; text: string }[];
}

interface CardDef {
  /** 0 = not on offer this quarter; higher = likelier to be dealt. */
  priority(s: Session, unitId?: string): number;
  perUnit?: boolean;
  amount?(s: Session): number;
  view(s: Session, c: CardState): CardView;
  applyPolicy?(c: CardState, choice: string, policy: Policy, state: CompanyState): void;
  applyQuarter?(c: CardState, choice: string, d: Decisions, state: CompanyState): void;
}

const SHORT: Record<string, string> = { adhesives: 'Adhesives', materials: 'Materials' };
const unitName = (id?: string) => COMPANY.units.find((u) => u.id === id)?.name ?? '';
const unitShort = (id?: string) => SHORT[id ?? ''] ?? unitName(id);

const sign = (x: number) => (x > 0 ? '+' : '−');
const pctLabel = (x: number) => `${sign(x)}${Math.round(Math.abs(x) * 100)}%`;
const leverageOf = (s: CompanyState) => (ttmEbitda(s) > 0 ? netDebt(s) / ttmEbitda(s) : 0);
const spareCash = (s: CompanyState) => Math.floor(Math.max(0, s.balance.cash - minOperatingCash(s)) / 50) * 50;

/** How the rivals in a unit usually answer a price move. */
function rivalHabits(s: Session, unitId: string, cut: boolean): string {
  const big = [...s.rivals].sort((a, b) => (b.state.units.find((u) => u.id === unitId)?.quarterlyRevenue ?? 0) - (a.state.units.find((u) => u.id === unitId)?.quarterlyRevenue ?? 0));
  const [a, b] = big.map((r) => rivalSpec(r.id));
  if (!a || !b) return '';
  const habit = (x: typeof a) =>
    cut
      ? x.style === 'undercutter' ? `${x.short} will almost surely follow a cut` : x.style === 'matcher' ? `${x.short} usually follows` : `${x.short} rarely bothers`
      : x.style === 'matcher' ? `${x.short} usually matches a raise` : x.style === 'undercutter' ? `${x.short} often undercuts` : `${x.short} tends to sit still and take share`;
  return `${habit(a)}; ${habit(b)}. Matching cuts your share loss, undercutting adds to it.`;
}

/** Levels a standing order can be set to, as multiples of baseline, minus the current one. */
function levelOptions(current: number, levels: number[], verb: (x: number) => string, note: (x: number) => string): CardOption[] {
  return levels
    .filter((l) => Math.abs(l - current) > 0.01)
    .map((l) => ({ id: `x${l}`, label: pctLabel(l - 1), action: verb(l), note: note(l) }));
}
const levelOf = (choice: string) => Number(choice.slice(1));
const levelText = (x: number) => (Math.abs(x - 1) < 0.01 ? 'at baseline' : `${pctLabel(x - 1)} vs baseline`);

export const CARD_DEFS: Record<CardKind, CardDef> = {
  pricing: {
    perUnit: true,
    priority: (s) => ({ expansion: 2.5, late: 3, recession: 1.5, recovery: 2 })[s.state.regime],
    view: (s, c) => {
      const u = unitShort(c.unitId);
      const cut = s.state.regime === 'recession';
      const steps = cut ? [-0.02, -0.04] : [0.02, 0.04, 0.06];
      return {
        title: cut ? `Cut ${u} prices?` : `Raise ${u} prices?`,
        subtitle: cut ? 'Rivals are discounting to hold volume.' : 'Input costs are up. Sales wants a list-price move.',
        context: 'Pricing: shows in revenue this quarter',
        headline: cut ? `Cut ${unitName(c.unitId)} list prices` : `Raise ${unitName(c.unitId)} list prices`,
        body:
          (cut
            ? 'A price cut defends volume in a downturn, but it comes straight out of margin and is hard to take back.'
            : 'A raise lifts revenue and margin this quarter. Customers move some orders to rivals over the next few quarters, and the bigger the raise, the more they move.') +
          ' ' +
          rivalHabits(s, c.unitId!, cut),
        question: cut ? 'How deep' : 'How much',
        options: steps.map((x) => ({
          id: `p${x}`,
          label: pctLabel(x),
          action: `${cut ? 'Cut' : 'Raise'} prices ${Math.round(Math.abs(x) * 100)}%`,
          note: Math.abs(x) >= 0.05 ? 'Above what rivals are doing. Expect lost bids.' : Math.abs(x) >= 0.04 ? 'Ahead of rivals. Some customers will shop around.' : 'In line with rivals.',
        })),
        passLabel: 'Hold',
        passSummary: 'Prices held',
        voices: cut
          ? [
              { who: 'cco', text: 'Two rivals cut 3% last month. If we hold, we lose accounts we won’t get back in the upturn.' },
              { who: 'cfo', text: 'Every point of price is margin we give up. Only cut where volume will follow.' },
            ]
          : [
              { who: 'cco', text: 'Distributors will grumble at 2% and take it. Above 4% we start losing bids.' },
              { who: 'cfo', text: 'Price is the fastest margin lever we have. I’d use it while demand is firm.' },
            ],
      };
    },
    applyQuarter: (c, choice, d) => {
      const u = d.units[c.unitId!];
      if (u) u.priceChange = Number(choice.slice(1));
    },
  },

  salesForce: {
    perUnit: true,
    priority: (s) => ({ expansion: 2.5, late: 1.5, recession: 1.5, recovery: 3 })[s.state.regime],
    view: (s, c) => {
      const u = unitShort(c.unitId);
      const current = s.policy.sales[c.unitId!] ?? 1;
      return {
        title: `Resize the ${u} sales team`,
        subtitle: `Sales spend is ${levelText(current)}.`,
        context: 'Standing order: shows in bookings next quarter',
        headline: `Resize the ${unitName(c.unitId)} sales team`,
        body: 'More reps win orders within a quarter or two, but they add SG&A from day one. Bookings move first, then revenue.',
        question: 'Sales spend vs baseline',
        options: levelOptions(current, [0.85, 1.15, 1.3, 1.5], (l) => `${l > current ? 'Raise' : 'Cut'} sales spend to ${pctLabel(l - 1)}`, (l) =>
          l >= 1.5 ? 'Hiring this fast dilutes quality. Returns fall off.' : l < 1 ? 'Saves SG&A. Bookings soften within a quarter.' : 'Reps ramp within a quarter.',
        ),
        passLabel: 'Keep',
        passSummary: `Sales team kept ${levelText(current)}`,
        voices: [
          { who: 'cco', text: 'Give me 30% more reps and you’ll see it in bookings next quarter.' },
          {
            who: 'cfo',
            text: s.state.regime === 'late' || s.state.regime === 'recession' ? 'Reps are fixed cost if the cycle turns. I’d go easy here.' : 'If the bookings show up, I’ll fund it. If not, we unwind it in two quarters.',
          },
        ],
      };
    },
    applyPolicy: (c, choice, p) => {
      p.sales[c.unitId!] = levelOf(choice);
    },
  },

  rdBudget: {
    perUnit: true,
    priority: () => 2,
    view: (s, c) => {
      const current = s.policy.rd[c.unitId!] ?? 1;
      return {
        title: `Set the ${unitShort(c.unitId)} R&D budget`,
        subtitle: `R&D is ${levelText(current)}. Lena wants more.`,
        context: 'Standing order: pipeline moves now, revenue in 1–2 years',
        headline: `Set the ${unitName(c.unitId)} R&D budget`,
        body: 'The pipeline value moves within a quarter, but revenue only after a year or more. The Street gives partial credit for a visible pipeline, more if it trusts you.',
        question: 'R&D vs baseline',
        options: levelOptions(current, [0.8, 1.25, 1.5, 2], (l) => `${l > current ? 'Raise' : 'Cut'} R&D to ${pctLabel(l - 1)}`, (l) =>
          l >= 2 ? 'Big bets: more hits, and more failed programs.' : l < 1 ? 'Lifts EPS now. Growth fades in a year or two.' : 'Costs EPS now, adds growth later.',
        ),
        passLabel: 'Keep',
        passSummary: `R&D kept ${levelText(current)}`,
        voices: [
          { who: 'cto', text: 'We have two programs that could become real businesses. Fund them properly or kill them.' },
          { who: 'cfo', text: 'That’s EPS we give up now for revenue in two years. Make sure the Street can see the pipeline.' },
        ],
      };
    },
    applyPolicy: (c, choice, p) => {
      p.rd[c.unitId!] = levelOf(choice);
    },
  },

  capexBudget: {
    perUnit: true,
    priority: (s) => ({ expansion: 1.5, late: 1, recession: 1.5, recovery: 2 })[s.state.regime],
    view: (s, c) => {
      const current = s.policy.capex[c.unitId!] ?? 1;
      return {
        title: `Set ${unitShort(c.unitId)} capital spending`,
        subtitle: `Capex is ${levelText(current)}.`,
        context: 'Standing order: cash now, capacity later',
        headline: `Set capital spending at ${unitName(c.unitId)}`,
        body: 'Capex keeps plants current and adds capacity. Cutting it frees cash now, but plants run short when demand picks up.',
        question: 'Capex vs baseline',
        options: levelOptions(current, [0.8, 1.2, 1.5], (l) => `${l > current ? 'Raise' : 'Cut'} capex to ${pctLabel(l - 1)}`, (l) =>
          l < 1 ? 'Frees cash. Capacity gets tight in an upturn.' : 'Adds capacity ahead of demand.',
        ),
        passLabel: 'Keep',
        passSummary: `Capex kept ${levelText(current)}`,
        voices: [
          { who: 'coo', text: 'Two lines are running hot. Underinvest now and we pay for it in overtime and missed orders.' },
          { who: 'cfo', text: 'Capex is cash. I want a payback, not a wish list.' },
        ],
      };
    },
    applyPolicy: (c, choice, p) => {
      p.capex[c.unitId!] = levelOf(choice);
    },
  },

  restructure: {
    priority: (s) => {
      const fat = s.state.units.some((u, i) => u.sgaRatio > COMPANY.units[i]!.sgaFloor + 0.01);
      if (!fat) return 0;
      return { expansion: 1, late: 2, recession: 3.5, recovery: 1.5 }[s.state.regime];
    },
    view: () => ({
      title: 'Cut overhead?',
      subtitle: 'The COO has a restructuring plan ready.',
      context: 'One-off program: charge this quarter, savings after',
      headline: 'Cut overhead across both units',
      body: 'A restructuring takes out SG&A for good, after a one-time charge the Street mostly looks through. Deep cuts drain morale, and a run-down organization has more recalls and grows slower.',
      question: 'How much of the excess overhead',
      options: [
        { id: 'c0.1', label: '10%', action: 'Trim 10%', note: 'Little risk to morale.' },
        { id: 'c0.25', label: '25%', action: 'Cut 25%', note: 'Noticeable. Expect some attrition.' },
        { id: 'c0.4', label: '40%', action: 'Cut 40%', note: 'Deep. Morale and execution will suffer for a year.' },
      ],
      passLabel: 'Pass',
      passSummary: 'No restructuring',
      voices: [
        { who: 'chro', text: 'People will read a deep cut as the first of several. Expect attrition in engineering.' },
        { who: 'cfo', text: 'The charge is excluded from adjusted EPS. The savings aren’t.' },
      ],
    }),
    applyQuarter: (_c, choice, d) => {
      d.costCutProgram = Number(choice.slice(1));
    },
  },

  spareCash: {
    amount: (s) => spareCash(s.state),
    priority: (s) => {
      const x = spareCash(s.state);
      if (x < 200) return 0;
      return 2 + (20 * x) / (s.state.street.price * s.state.sharesOutstanding);
    },
    view: (s, c) => {
      const amt = money(c.amount ?? 0);
      const lev = leverageOf(s.state);
      return {
        title: `${amt} of spare cash`,
        subtitle: 'Buy back stock, pay down debt or pay it out?',
        context: 'Cash above what operations need',
        headline: `Put ${amt} of spare cash to work`,
        body: 'Idle cash earns little and the Street values it at a discount. Buybacks lift EPS per share. Paying down debt makes the next downturn easier to ride out.',
        question: 'How to use it',
        options: [
          { id: 'buyback', label: 'Buy back', action: `Buy back ${amt}`, note: `Retires about ${Math.round(((c.amount ?? 0) / (s.state.street.price * s.state.sharesOutstanding)) * 100)}% of shares at today’s price.` },
          { id: 'paydown', label: 'Repay debt', action: `Repay ${amt} of debt`, note: `Net debt / EBITDA is ${lev.toFixed(1)}x today.` },
          { id: 'special', label: 'Special div.', action: `Pay a ${amt} special dividend`, note: 'One-off. Doesn’t raise the regular dividend.' },
        ],
        passLabel: 'Keep it',
        passSummary: 'Cash kept on hand',
        voices: [
          {
            who: 'cfo',
            text: lev > 2 ? 'We’re above 2x. I’d take some leverage off before the cycle turns.' : 'The balance sheet is fine. A buyback at this multiple is the cleanest use.',
          },
          { who: 'cto', text: 'Or fund the pipeline. Buybacks don’t invent anything.' },
        ],
      };
    },
    applyQuarter: (c, choice, d, state) => {
      const a = c.amount ?? 0;
      if (choice === 'buyback') d.buyback += a;
      if (choice === 'paydown') d.debtChange -= a;
      if (choice === 'special') d.dividendPerShare += a / state.sharesOutstanding;
    },
  },

  leveredBuyback: {
    amount: (s) => Math.max(250, Math.round((0.5 * ttmEbitda(s.state)) / 250) * 250),
    priority: (s) => (leverageOf(s.state) < 1.8 && s.state.regime !== 'recession' ? 1.2 : 0),
    view: (s, c) => {
      const base = c.amount ?? 500;
      const steps = [0.5, 1, 1.5].map((k) => Math.round((base * k) / 50) * 50);
      return {
        title: 'Borrow to buy back stock?',
        subtitle: `Net debt is ${leverageOf(s.state).toFixed(1)}x EBITDA. Bankers are calling.`,
        context: 'One-off: new debt, retired shares',
        headline: 'Borrow to buy back stock',
        body: 'Debt costs less than your earnings yield, so a levered buyback lifts EPS. It also makes the stock fall harder in a downturn, and the Street remembers a levered balance sheet for years.',
        question: 'How much to borrow',
        options: steps.map((a) => ({ id: `b${a}`, label: money(a), action: `Borrow ${money(a)} and buy back`, note: 'Borrowed at your current credit spread.' })),
        passLabel: 'Pass',
        passSummary: 'No new debt',
        voices: [
          { who: 'cfo', text: 'We can carry another turn of leverage and stay investment grade.' },
          { who: 'chair', text: 'Don’t put us where a recession forces a dividend cut.' },
        ],
      };
    },
    applyQuarter: (_c, choice, d) => {
      const a = Number(choice.slice(1));
      d.debtChange += a;
      d.buyback += a;
    },
  },

  dividend: {
    priority: (s) => (s.quarter % 4 === 0 ? 3 : 0),
    view: (s) => {
      const current = s.policy.payout;
      return {
        title: 'Set this year’s dividend',
        subtitle: `Paying out ${Math.round(current * 100)}% of earnings.`,
        context: 'Standing order: reset every first quarter',
        headline: 'Set the dividend for the year',
        body: 'The dividend resets each first quarter as a share of the last year’s earnings. The board will cut it only if it isn’t covered or debt gets stretched.',
        question: 'Share of earnings paid out',
        options: [0.3, 0.5, 0.6]
          .filter((x) => Math.abs(x - current) > 0.01)
          .map((x) => ({ id: `d${x}`, label: `${Math.round(x * 100)}%`, action: `Pay out ${Math.round(x * 100)}%`, note: x > current ? 'More cash to holders, less to reinvest.' : 'Keeps more cash to reinvest or buy back.' })),
        passLabel: `Keep ${Math.round(current * 100)}%`,
        passSummary: `Payout kept at ${Math.round(current * 100)}%`,
        voices: [
          { who: 'chair', text: 'A dividend is a promise. Set it at a level we can hold through a recession.' },
          { who: 'cfo', text: 'Income funds own a lot of this stock. They notice the payout more than the buyback.' },
        ],
      };
    },
    applyPolicy: (_c, choice, p) => {
      p.payout = Number(choice.slice(1));
    },
  },

  guidance: {
    priority: (s) => {
      const last = s.records[s.records.length - 1];
      if (last && last.surprise < -0.01) return 3;
      return s.quarter % 4 === 2 ? 1.5 : 0.8;
    },
    view: (s) => {
      const describe = (x: number) => (x >= 0.05 ? 'cautiously' : x > 0.01 ? 'a little below plan' : x > -0.01 ? 'straight to plan' : 'above plan');
      const current = s.policy.sandbag;
      const all = [
        { id: 'g0.06', x: 0.06, label: 'Low', action: 'Guide low', note: 'Easy beats. The Street will learn to discount you.' },
        { id: 'g0', x: 0, label: 'To plan', action: 'Guide to plan', note: 'A coin flip every quarter. Misses cost credibility fast.' },
        { id: 'g-0.03', x: -0.03, label: 'Stretch', action: 'Guide above plan', note: 'Lifts consensus. Likely misses.' },
        { id: 'g0.03', x: 0.03, label: 'A bit low', action: 'Guide a bit low', note: 'Room for a small beat.' },
      ];
      return {
        title: 'How to guide the Street',
        subtitle: `You guide ${describe(current)}.`,
        context: 'Standing order: sets your guidance each quarter',
        headline: 'How to guide the Street',
        body: 'Consensus anchors on your guidance, more so when the Street trusts you. Guiding low makes beats easy, but a habit of sandbagging lowers your multiple. Misses cost credibility fast.',
        question: 'Guidance vs internal plan',
        options: all.filter((o) => Math.abs(o.x - current) > 0.001).map(({ x: _x, ...o }) => o),
        passLabel: 'Keep',
        passSummary: `Guiding ${describe(current)}`,
        voices: [
          { who: 'cfo', text: 'I’d rather beat by a little every quarter than chase a number.' },
          { who: 'chair', text: 'Credibility is the asset. Don’t spend it on one quarter.' },
        ],
      };
    },
    applyPolicy: (_c, choice, p) => {
      p.sandbag = Number(choice.slice(1));
    },
  },
};

export const isCore = (kind: string): kind is CardKind => kind in CARD_DEFS;

/** The card as the player sees it, whichever deck it comes from. */
export function cardView(s: Session, c: CardState): CardView {
  if (!isCore(c.kind)) {
    const def = SITUATION_DEFS[c.kind];
    if (!def) throw new Error(`Unknown card ${c.kind}`);
    const v = def.view(s, c);
    if (c.cause) v.context = `Comes back from ${quarterLabel(c.cause.quarter)}: “${c.cause.choice}”`;
    if (!v.suggested) v.suggested = v.options[0]?.id;
    return v;
  }
  const v = CARD_DEFS[c.kind].view(s, c);
  if (!v.suggested) {
    // Standing orders open on the next step up from today's level, where there is one.
    const current = c.kind === 'salesForce' ? s.policy.sales[c.unitId!] : c.kind === 'rdBudget' ? s.policy.rd[c.unitId!] : c.kind === 'capexBudget' ? s.policy.capex[c.unitId!] : undefined;
    const up = current !== undefined ? v.options.find((o) => o.id.startsWith('x') && Number(o.id.slice(1)) > current) : undefined;
    v.suggested = up?.id ?? v.options[0]?.id;
  }
  return v;
}

/** Standing-order changes (core levers only), applied before the autopilot builds the quarter. */
export function applyCardPolicy(s: Session, c: CardState, policy: Policy): void {
  if (!isCore(c.kind) || !c.choice || c.choice === 'pass') return;
  CARD_DEFS[c.kind].applyPolicy?.(c, c.choice, policy, s.state);
}

/** This quarter's effects. Situational cards always resolve: an undecided one takes its default. */
export function applyCardQuarter(fx: Fx, c: CardState): void {
  if (isCore(c.kind)) {
    if (c.choice && c.choice !== 'pass') CARD_DEFS[c.kind].applyQuarter?.(c, c.choice, fx.d, fx.s.state);
    return;
  }
  SITUATION_DEFS[c.kind]!.apply(fx, c, c.choice ?? 'pass');
}

/** Quarters a dealt event card sits out before it can come again. */
export const EVENT_COOLDOWN = 8;
/** Core levers rotate too, faster. */
export const CORE_COOLDOWN = 3;
/** Three slots a quarter: the strategy slot (initiatives), one core lever and one situation. */
export const CARD_SLOTS = 3;
export const CARDS_PER_QUARTER = 2;

/** Caps on card families the playtest found too frequent: at most one every `gap` quarters. */
export const CAP_GROUPS: Record<string, { gap: number; kinds: string[] }> = {
  labor: { gap: 6, kinds: ['unionContract', 'strike'] },
  bids: { gap: 4, kinds: ['acquisitionTarget', 'bigContract', 'supplierDistress', 'takeoverRumor', 'integration'] },
};
/** A category at most this many times in any CATEGORY_WINDOW quarters, and never two quarters running. */
export const CATEGORY_MAX = 2;
export const CATEGORY_WINDOW = 6;

export const categoryOf = (kind: string): Category | undefined => SITUATION_DEFS[kind]?.category;

/** Situation kinds dealt in each past quarter, oldest first (from the log). */
function situationHistory(s: Session): { quarter: number; kinds: string[] }[] {
  return s.history.map((h) => ({ quarter: h.quarter, kinds: h.cards.filter((c) => !isCore(c.kind)).map((c) => c.kind) }));
}

/** Why a situation can't be dealt this quarter under the caps, or null. */
export function capBlocks(s: Session, kind: string, strictCategory = true): string | null {
  const hist = situationHistory(s);
  for (const [name, g] of Object.entries(CAP_GROUPS)) {
    if (!g.kinds.includes(kind)) continue;
    const last = hist.filter((h) => h.kinds.some((k) => g.kinds.includes(k))).at(-1);
    if (last && s.quarter - last.quarter < g.gap) return name;
  }
  if (!strictCategory) return null;
  const cat = categoryOf(kind);
  const prev = hist.at(-1);
  if (prev && prev.quarter === s.quarter - 1 && prev.kinds.some((k) => categoryOf(k) === cat)) return 'category';
  const recent = hist.filter((h) => h.quarter > s.quarter - CATEGORY_WINDOW).flatMap((h) => h.kinds);
  if (recent.filter((k) => categoryOf(k) === cat).length >= CATEGORY_MAX) return 'category';
  return null;
}

const recentlyDealt = (s: Session, kind: string, cooldown: number) => {
  const last = s.dealt[kind];
  return last !== undefined && s.quarter - last <= cooldown;
};

/**
 * Deal the coming quarter: one core lever (pricing, budgets, capital returns, guidance) and one
 * situation (the third slot is strategy). A consequence card that came due takes the situation slot. Deterministic from the
 * seed, the quarter and the state of the game.
 */
export function drawCards(s: Session, due: CardState[] = []): CardState[] {
  const rng = new Rng(s.seed * 7919 + s.quarter * 104729 + 13);

  // Core lever: highest priority x jitter among those not dealt recently.
  const core: { c: CardState; score: number; fresh: boolean }[] = [];
  for (const [kind, def] of Object.entries(CARD_DEFS) as [CardKind, CardDef][]) {
    const unitId = def.perUnit ? COMPANY.units[Math.floor(rng.next() * COMPANY.units.length)]!.id : undefined;
    const p = def.priority(s, unitId);
    const jitter = 0.5 + rng.next();
    if (p <= 0) continue;
    const c: CardState = { id: `${s.quarter}-${kind}`, kind, choice: null };
    if (unitId) c.unitId = unitId;
    if (def.amount) c.amount = def.amount(s);
    core.push({ c, score: p * jitter, fresh: !recentlyDealt(s, kind, CORE_COOLDOWN) });
  }
  core.sort((a, b) => Number(b.fresh) - Number(a.fresh) || b.score - a.score);
  const cards: CardState[] = core.length ? [core[0]!.c] : [];

  // The situation: a consequence that came due first, else a weighted draw under the caps.
  const slots = CARDS_PER_QUARTER - cards.length;
  const events = due.slice(0, slots);
  const candidates = (strict: boolean) =>
    Object.entries(DRAWABLE)
      .filter(([kind]) => !recentlyDealt(s, kind, EVENT_COOLDOWN) && !events.some((e) => e.kind === kind) && !capBlocks(s, kind, strict))
      .map(([kind, def]) => ({ kind, def, w: def.weight(s) }))
      .filter((x) => x.w > 0);
  let pool = candidates(true);
  if (pool.length === 0) pool = candidates(false);
  while (events.length < slots && pool.length > 0) {
    const total = pool.reduce((a, x) => a + x.w, 0);
    let r = rng.next() * total;
    let i = 0;
    for (; i < pool.length - 1; i++) {
      r -= pool[i]!.w;
      if (r <= 0) break;
    }
    const pick = pool.splice(i, 1)[0]!;
    const c: CardState = { id: `${s.quarter}-${pick.kind}`, kind: pick.kind, choice: null };
    pick.def.setup?.(s, c, rng);
    events.push(c);
  }
  return [...cards, ...events];
}

/** Short summary of a decided card, for the briefing list. */
export function choiceSummary(s: Session, c: CardState): string {
  const v = cardView(s, c);
  if (c.choice === 'pass') return v.passSummary;
  const o = v.options.find((x) => x.id === c.choice);
  return o ? o.action : v.passSummary;
}

/** The label of a choice as its button read (for "comes back" causes). */
export function choiceLabel(s: Session, c: CardState): string {
  const v = cardView(s, c);
  const choice = c.choice ?? 'pass';
  if (choice === 'pass') return v.passLabel;
  return v.options.find((x) => x.id === choice)?.action ?? v.passLabel;
}
