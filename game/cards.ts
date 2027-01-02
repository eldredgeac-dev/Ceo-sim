/**
 * Decision cards (design doc §3: at most 5 a quarter; M1 deals 3). Each card maps to an engine
 * lever. Standing orders change the autopilot's policy; one-offs change only this quarter.
 */
import { mattersOpen } from './size';
import { applyAngles } from './angles';
import { campApply, campView } from './campaigncards';
import { RESCUE, lendersCall } from './rescue';
import { earlyWarning } from './surprises';
import { ownedUnits, unitDef } from './units';
import { spareCashOf } from './treasury';
import { RATE_OUTLOOK, maturing } from './capital';
import { bondRate, loanRate } from '../engine/accounting';
import { coreUnits } from '../engine/portfolio';
import { Rng } from '../engine/rng';
import type { BusinessUnitConfig, CompanyState, Decisions } from '../engine/types';
import type { CardState, Policy, Session } from './session';
import { industrialCompany as COMPANY, defaultEngineParams as ENGINE } from '../data/industrial';
import { money, quarterLabel } from './format';
import { DRAWABLE, SITUATION_DEFS } from './consequences';
import type { Category } from './events';
import type { Fx } from './fx';
import { habitOf, rivalSpec } from './rivals';
import type { PersonId } from './people';
import { raidOdds, setUpRaid } from './raids';
import { snapOf } from './bosses';
import { CARD_OF, planDue } from './rivalceos';

export type CardKind =
  | 'pricing'
  | 'salesForce'
  | 'rdBudget'
  | 'rdOpening'
  | 'restructure'
  | 'refinance';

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
  /** What the forecast compares with, where the do-nothing button isn't a pass. */
  versus?: string;
  /** A risk of an option that is plain from its terms, whatever the exec can see. */
  plainRisk?: Record<string, string>;
  /** What "pass" means, shown on the briefing once chosen. */
  passSummary: string;
  voices: { who: PersonId; text: string }[];
}

interface CardDef {
  /** Options are kinds of answer, not a scale: shown in a per-card random order. */
  shuffle?: boolean;
  /** 0 = not on offer this quarter; higher = likelier to be dealt. */
  priority(s: Session, unitId?: string): number;
  perUnit?: boolean;
  amount?(s: Session): number;
  view(s: Session, c: CardState): CardView;
  applyPolicy?(c: CardState, choice: string, policy: Policy, state: CompanyState): void;
  applyQuarter?(c: CardState, choice: string, d: Decisions, state: CompanyState, s: Session): void;
}

/** Spare cash that can go toward a bond that comes due ($M). */
export const refinanceCash = (s: Session, due: number) => Math.min(due, spareCashOf(s.state));

const unitName = (id?: string) => unitDef(id)?.name ?? '';
const unitShort = (id?: string) => unitDef(id)?.short ?? '';

const sign = (x: number) => (x > 0 ? '+' : '−');
const pctLabel = (x: number) => `${sign(x)}${Math.round(Math.abs(x) * 100)}%`;

/** How the rivals in a unit usually answer a price move. */
function rivalHabits(s: Session, unitId: string, cut: boolean): string {
  const big = [...s.rivals].sort((a, b) => (b.state.units.find((u) => u.id === unitId)?.quarterlyRevenue ?? 0) - (a.state.units.find((u) => u.id === unitId)?.quarterlyRevenue ?? 0));
  const [a, b] = big.map((r) => ({ short: rivalSpec(r.id).short, style: habitOf(r) }));
  if (!a || !b) return '';
  const habit = (x: typeof a) =>
    cut
      ? x.style === 'undercutter' ? `${x.short} will almost surely follow a cut` : x.style === 'matcher' ? `${x.short} usually follows` : `${x.short} rarely bothers`
      : x.style === 'matcher' ? `${x.short} usually matches a raise` : x.style === 'undercutter' ? `${x.short} often undercuts` : `${x.short} tends to sit still and take share`;
  return `${habit(a)}; ${habit(b)}.`;
}

/** "Cut R&D to −20%". From a deeper cut, the same level is a raise, and "raise to −20%" would read as a slip. */
const moveTo = (current: number, l: number, what: string) => `${l > current ? 'Raise' : 'Cut'} ${what} to ${l > current && l < 1 ? `${pctLabel(l - 1).slice(1)} below baseline` : pctLabel(l - 1)}`;

/** Levels a standing order can be set to, as multiples of baseline, minus the current one. */
function levelOptions(current: number, levels: number[], verb: (x: number) => string, note: (x: number) => string): CardOption[] {
  return levels
    .filter((l) => Math.abs(l - current) > 0.01)
    .map((l) => ({ id: `x${l}`, label: pctLabel(l - 1), action: verb(l), note: note(l) }));
}
const levelOf = (choice: string) => Number(choice.slice(1));
const levelText = (x: number) => (Math.abs(x - 1) < 0.01 ? 'at baseline' : `${pctLabel(x - 1)} vs baseline`);

/** A price raise up to this is in line with rivals; above it, customers shop around. */
export const PRICE_IN_LINE = 0.02;
/** Extra share lost per point of raise above PRICE_IN_LINE (lost bids, on top of the elasticity). */
export const PRICE_OVERREACH = 2.5;
/** Customers remember a raise this long: a year's raises in a unit add up. */
export const PRICE_MEMORY = 4;

const priceThen = (s: Session, unitId: string, ago: number) => {
  const i = s.records.length - ago - 1;
  return i >= 0 ? (s.records[i]!.point.units.find((u) => u.id === unitId)?.price ?? 1) : 1;
};
/**
 * Price fatigue: how much a unit's prices are already up over the last year (raises of every kind, less
 * any cuts), and when customers have forgotten it.
 */
export function priceFatigue(s: Session, unitId: string): { raised: number; restedAt: number | null } {
  const upNow = (memory: number) => Math.max(0, priceThen(s, unitId, 0) / priceThen(s, unitId, memory) - 1);
  const raised = upNow(PRICE_MEMORY);
  if (raised < 0.0005) return { raised: 0, restedAt: null };
  let k = PRICE_MEMORY;
  while (k > 0 && upNow(k) >= 0.0005) k--;
  return { raised, restedAt: s.quarter + PRICE_MEMORY - k };
}
/** Share lost on top of the usual response: a year's raises count together, past what rivals are doing. */
export const raiseLoss = (raised: number, x: number) => PRICE_OVERREACH * Math.max(0, Math.min(x, raised + x - PRICE_IN_LINE));

/** All the unit volume a raise costs in time, if rivals sit still: the usual response plus the lost bids. */
export const raiseVolumeLoss = (raised: number, x: number) => ENGINE.priceElasticityLong * x + raiseLoss(raised, x);

/** The industrial R&D range (share of revenue), as the scoreboard flags it. */
const RD_RANGE = [0.02, 0.045] as const;
/** The opening card's levels: Electronics R&D trimmed into the range, or Industrial R&D cut to fund it. */
export const RD_TRIM = 0.65;
export const RD_REFOCUS = 0.75;
/** Electronics volume that leaves with the programs a trim cancels. */
export const RD_TRIM_LOSS = 0.02;
const pctText = (x: number) => `${(x * 100).toFixed(1)}%`;

/** R&D as a share of revenue at the start, by unit and for the company. */
export function openingRd(s: Session): { bet: BusinessUnitConfig; funder: BusinessUnitConfig; betRatio: number; funderRatio: number; total: number; betCost: number } {
  const units = ownedUnits(s.state);
  const rev = (u: BusinessUnitConfig) => s.state.units.find((x) => x.id === u.id)?.quarterlyRevenue ?? 0;
  const ratio = (u: BusinessUnitConfig) => u.rdRatio * (s.policy.rd[u.id] ?? 1);
  const { bet, funder } = rdBet(s.state);
  const total = Math.max(1e-9, units.reduce((a, u) => a + rev(u), 0));
  const cost = (u: BusinessUnitConfig) => (rev(u) * ratio(u)) / total;
  return { bet, funder, betRatio: ratio(bet), funderRatio: ratio(funder), total: units.reduce((a, u) => a + cost(u), 0), betCost: cost(bet) };
}

/** The bet is the unit that spends most of its sales on R&D; the biggest other one could pay for it. */
function rdBet(state: CompanyState): { bet: BusinessUnitConfig; funder: BusinessUnitConfig } {
  const units = state.config.units;
  const rev = (u: BusinessUnitConfig) => state.units.find((x) => x.id === u.id)?.quarterlyRevenue ?? 0;
  const bet = units.filter((u) => u.launched === undefined).reduce((a, u) => (u.rdRatio > a.rdRatio ? u : a));
  return { bet, funder: units.filter((u) => u !== bet).reduce((a, u) => (rev(u) > rev(a) ? u : a)) };
}

/** Whether you inherit an R&D bet to decide on: always at the standard company, and at another when its R&D runs above the range. */
const inheritsBet = (s: Session): boolean => !s.start || (!!s.start.origin && s.start.state.units.length > 1 && openingRd(s).total > RD_RANGE[1]);

/** The opening decision comes in your second quarter: the first already has the unit review and the annual plan. */
export const OPENING_QUARTER = 1;

/** The briefing's line on the opening decision, in the quarter it is dealt. */
export function openingBrief(s: Session): string | null {
  if (s.quarter !== OPENING_QUARTER || !s.cards.some((c) => c.kind === 'rdOpening')) return null;
  const r = openingRd(s);
  return `R&D runs at ${pctText(r.total)} of revenue, above the ${pctText(RD_RANGE[0])}–${pctText(RD_RANGE[1])} industrial range. Your call this quarter.`;
}

/** Why R&D sits where it does, if it is there by the player's own opening call. */
export function rdFlagContext(s: Session): string | null {
  const fed = ownedUnits(s.state).filter((u) => s.book[u.id]?.posture === 'invest').map((u) => u.short);
  if (fed.length) return `Your Invest posture at ${fed.join(' and ')} adds to it.`;
  const first = s.history[OPENING_QUARTER]?.cards.find((c) => c.kind === 'rdOpening');
  if (!first) return inheritsBet(s) && s.quarter <= OPENING_QUARTER ? 'Your predecessor’s bet. You decide what to do with it in Y1 Q2.' : null;
  const choice = first.choice ?? 'pass';
  if (choice === 'pass') return `Your call in Y1 Q2: you kept the inherited bet on ${openingRd(s).bet.short}.`;
  if (choice === 'double') return `Your call in Y1 Q2: you doubled down on ${openingRd(s).bet.short}.`;
  return null;
}

export const CARD_DEFS: Record<CardKind, CardDef> = {
  pricing: {
    perUnit: true,
    priority: (s) => ({ expansion: 2.5, late: 3, recession: 1.5, recovery: 2 })[s.state.regime],
    view: (s, c) => {
      const u = unitShort(c.unitId);
      const cut = s.state.regime === 'recession';
      const steps = cut ? [-0.02, -0.04] : [0.02, 0.04, 0.06];
      const tired = cut ? { raised: 0, restedAt: null } : priceFatigue(s, c.unitId!);
      const extra = (x: number) => (cut ? '' : ` Costs about ${Math.round(100 * raiseVolumeLoss(tired.raised, x))}% of the unit’s volume in all${tired.raised ? ', counting your last raise' : ''}, before rivals respond.`);
      return {
        title: cut ? `Cut ${u} prices?` : `Raise ${u} prices?`,
        subtitle: cut ? 'Rivals are discounting to hold volume.' : tired.raised ? `Up ${pctText(tired.raised)} in a year already. Customers are tired of raises.` : 'Input costs are up. Sales wants a list-price move.',
        context: 'Pricing: shows in revenue this quarter',
        headline: cut ? `Cut ${unitName(c.unitId)} list prices` : `Raise ${unitName(c.unitId)} list prices`,
        body:
          (cut
            ? 'A cut defends volume but comes straight out of margin, and is hard to take back.'
            : 'Raises add margin now and lose orders over time, faster past 2%.') +
          ' ' +
          (tired.raised
            ? `Customers still remember the ${pctText(tired.raised)} you added in the last year, until ${quarterLabel(tired.restedAt!)}. `
            : '') +
          rivalHabits(s, c.unitId!, cut),
        question: cut ? 'How deep' : 'How much',
        options: steps.map((x) => ({
          id: `p${x}`,
          label: pctLabel(x),
          action: `${cut ? 'Cut' : 'Raise'} prices ${Math.round(Math.abs(x) * 100)}%`,
          note: (Math.abs(x) >= 0.05 ? 'Above what rivals are doing. Expect lost bids.' : Math.abs(x) >= 0.04 ? 'Ahead of rivals. Some customers will shop around.' : 'In line with rivals.') + extra(x),
        })),
        passLabel: 'Hold',
        passSummary: 'Prices held',
        voices: cut
          ? [
              { who: 'cmo', text: 'Two rivals cut 3% last month. If we hold, we lose accounts we won’t get back in the upturn.' },
              { who: 'cfo', text: 'Every point of price is margin we give up. Only cut where volume will follow.' },
            ]
          : [
              { who: 'cmo', text: 'Distributors will grumble at 2% and take it. Beyond that we start losing bids.' },
              { who: 'cfo', text: 'Price is the fastest margin lever we have. I’d use it while demand is firm.' },
            ],
      };
    },
    applyQuarter: (c, choice, d, _state, s) => {
      const u = d.units[c.unitId!];
      if (!u) return;
      const x = Number(choice.slice(1));
      u.priceChange = (u.priceChange ?? 0) + x;
      // A raise above what rivals are doing loses bids on top of the usual volume response.
      // Raises within a year count together, so each one loses more.
      const lost = raiseLoss(priceFatigue(s, c.unitId!).raised, x);
      if (lost > 0) {
        const ux = ((d.extras ??= {}).units ??= {});
        const e = (ux[c.unitId!] ??= {});
        e.shareLoss = (e.shareLoss ?? 0) + lost;
      }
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
        options: levelOptions(current, [0.85, 1.15, 1.3, 1.5], (l) => moveTo(current, l, 'sales spend'), (l) =>
          l < current ? 'Saves SG&A. Bookings soften within a quarter.' : l >= 1.5 ? 'Hiring this fast dilutes quality. Returns fall off.' : 'Reps ramp within a quarter.',
        ),
        passLabel: 'Keep',
        passSummary: `Sales team kept ${levelText(current)}`,
        voices: [
          { who: 'cmo', text: 'Give me 30% more reps and you’ll see it in bookings next quarter.' },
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
        subtitle: `R&D is ${levelText(current)}. The labs are asking for more.`,
        context: 'Standing order: pipeline moves now, revenue in 1–2 years',
        headline: `Set the ${unitName(c.unitId)} R&D budget`,
        body: 'The pipeline value moves within a quarter, but revenue only after a year or more. The Street gives partial credit for a visible pipeline, more if it trusts you.',
        question: 'R&D vs baseline',
        options: levelOptions(current, [0.8, 1.25, 1.5, 2], (l) => moveTo(current, l, 'R&D'), (l) =>
          l < current ? 'Lifts EPS now. Growth fades in a year or two.' : l >= 2 ? 'Big bets: more hits, and more failed programs.' : 'Costs EPS now, adds growth later.',
        ),
        passLabel: 'Keep',
        passSummary: `R&D kept ${levelText(current)}`,
        voices: [
          { who: 'cto', text: 'Programs starve slowly. Half-funded, they all finish late and none of them launches big.' },
          { who: 'cfo', text: 'More R&D is EPS we give up now for revenue in two years. The Street has to see the pipeline first.' },
        ],
      };
    },
    applyPolicy: (c, choice, p) => {
      p.rd[c.unitId!] = levelOf(choice);
    },
  },

  rdOpening: {
    // The opening decision (Y1 Q2 only): dealt by drawCards, never drawn at random.
    shuffle: true,
    priority: () => 0,
    view: (s) => {
      const share = openingRd(s);
      const { bet, funder } = share;
      return {
        title: 'The R&D you inherited',
        subtitle: `R&D runs at ${pctText(share.total)} of revenue, above the ${pctText(RD_RANGE[0])}–${pctText(RD_RANGE[1])} industrial range.`,
        context: 'Opening decision: standing order for the R&D budgets',
        headline: 'Decide on the R&D bet you inherited',
        body:
          `Your predecessor bet on ${bet.name}: it spends ${pctText(share.betRatio)} of its sales on R&D, against ${pctText(share.funderRatio)} at ${funder.name}. ` +
          `That puts the company at ${pctText(share.total)}, above the industrial range, and the scoreboard will flag it until you act or own it. ` +
          `Trimming lifts EPS within the year but slows ${bet.short} growth in a year or two. Backing the bet costs EPS now; it pays off only if the pipeline delivers, and the Street gives it credit only while it trusts you.`,
        question: 'What to do with it',
        options: [
          {
            id: 'trim',
            label: 'Trim',
            action: `Trim ${bet.short} R&D into the range`,
            note: `${bet.short} R&D to ${pctText(share.betRatio * RD_TRIM)} of sales; the company lands near ${pctText(share.total - share.betCost * (1 - RD_TRIM))}. EPS up within the year, growth slower later. About ${pctText(RD_TRIM_LOSS)} of ${bet.short} volume leaves with the cancelled programs.`,
          },
          {
            id: 'refocus',
            label: 'Refocus',
            action: `Fund ${bet.short} by cutting ${funder.short} R&D`,
            note: `Keeps the ${bet.short} bet and pays for it by cutting ${funder.short} R&D to ${pctText(share.funderRatio * RD_REFOCUS)} of sales. ${funder.short} growth slips over time.`,
          },
          {
            id: 'double',
            label: 'Double down',
            action: `Raise ${bet.short} R&D another 30%`,
            note: 'A bigger bet: more launches if it works, lower EPS for a year or more, and a flag that stays on.',
          },
        ],
        passLabel: 'Keep the bet',
        passSummary: `Kept the inherited R&D bet (${pctText(share.total)} of revenue)`,
        voices: [
          { who: 'cto', text: `${bet.short} has two programs that could become real businesses. Cut now and we hand them to ${rivalSpec(s.rivals[0]?.id ?? 'ostrander').short}.` },
          { who: 'cfo', text: 'We spend more on R&D than anyone we compare with. Either the Street sees the pipeline, or it sees the margin gap.' },
        ],
      };
    },
    applyPolicy: (_c, choice, p, state) => {
      const { bet, funder } = rdBet(state);
      if (choice === 'trim') p.rd[bet.id] = RD_TRIM;
      else if (choice === 'refocus') p.rd[funder.id] = RD_REFOCUS;
      else if (choice === 'double') p.rd[bet.id] = 1.3;
    },
    applyQuarter: (_c, choice, d, state) => {
      if (choice !== 'trim') return;
      const units = ((d.extras ??= {}).units ??= {});
      const u = (units[rdBet(state).bet.id] ??= {});
      u.volume = (u.volume ?? 0) - RD_TRIM_LOSS;
    },
  },

  restructure: {
    priority: (s) => {
      const fat = s.state.units.some((u, i) => !u.gone && u.sgaRatio > s.state.config.units[i]!.sgaFloor + 0.01);
      if (!fat) return 0;
      return { expansion: 1, late: 2, recession: 3.5, recovery: 1.5 }[s.state.regime];
    },
    view: () => ({
      title: 'Cut overhead?',
      subtitle: 'The COO has a restructuring plan ready.',
      context: 'One-off program: charge this quarter, savings after',
      headline: 'Cut overhead across every unit',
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



  // Dealt by itself, in the quarter a bond comes due (drawCards).
  refinance: {
    priority: () => 0,
    view: (s, c) => {
      const due = c.amount ?? 0;
      const old = maturing(s.state)[0];
      const [bond, loan] = [bondRate(s.state, ENGINE), loanRate(s.state, ENGINE)];
      const cash = refinanceCash(s, due);
      const point = due * 0.01;
      return {
        title: `${money(due)} of bonds come due`,
        subtitle: `New 10-year money costs ${pctText(bond)}${old ? `; the old bond paid ${pctText(old.rate)}` : ''}.`,
        context: 'One-off: it has to be replaced or repaid this quarter',
        headline: `Refinance ${money(due)} of bonds`,
        body: `A new bond locks in ${pctText(bond)} for ten years: ${money(due * bond)} of interest a year${old ? `, against ${money(due * old.rate)} on the old one` : ''}. A bank loan costs ${pctText(loan)} today and moves with the Fed and your debt. ${RATE_OUTLOOK[s.state.regime]}${cash >= 100 && cash < due ? ` You have ${money(cash)} of spare cash to repay part of it.` : ''}`,
        question: 'How to replace it',
        options: [
          { id: 'loan', label: 'Bank loan', action: 'Take a bank loan', note: `${money(due * loan)} of interest a year at today’s rate, ${money(due * (bond - loan))} less than the bond. Each point the Fed moves changes it by ${money(point)} a year.` },
          ...(cash >= 100 ? [{ id: 'repay', label: cash >= due ? 'Repay it' : `Repay ${money(cash)}`, action: `Repay ${money(cash)} from cash`, note: cash >= due ? `Saves ${money(due * bond)} of interest a year. The cash can’t go anywhere else.` : `Saves ${money(cash * bond)} of interest a year. The other ${money(due - cash)} goes into a new bond at ${pctText(bond)}.` }] : []),
        ],
        versus: 'a new bond',
        plainRisk: { loan: 'If the Fed raises rates, this costs more than the bond' },
        passLabel: `New bond at ${pctText(bond)}`,
        passSummary: `New 10-year bond at ${pctText(bond)}`,
        voices: [
          { who: 'cfo', text: 'A loan is a bet that rates fall. A bond means I stop caring where they go, and I like not caring.' },
          { who: 'coo', text: 'Take whatever’s cheapest this year, and leave our cash alone. I have a paint line waiting for it.' },
        ],
      };
    },
    applyQuarter: (c, choice, d, _state, s) => {
      if (choice === 'loan') (d.extras ??= {}).refinance = { to: 'loan' };
      if (choice === 'repay') {
        const repay = refinanceCash(s, c.amount ?? 0);
        d.debtChange -= repay;
        (d.extras ??= {}).refinance = { to: 'bond', repay };
      }
    },
  },

};

export const isCore = (kind: string): kind is CardKind => kind in CARD_DEFS;

/** A stable hash of a string (FNV-1a), for per-card shuffles. */
function hash(x: string): number {
  let h = 2166136261;
  for (let i = 0; i < x.length; i++) {
    h ^= x.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * A situation's options in a per-card random order (the same every time the card is shown), so
 * the first option isn't always the one written first. Core levers keep their scales in order
 * (a scale reads low to high); the opening R&D card, a choice between kinds, is shuffled too.
 */
export function shuffleOptions(s: Session, c: CardState, options: CardOption[]): CardOption[] {
  const rng = new Rng(hash(`${s.seed}:${c.id}:${c.kind}`));
  const out = [...options];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** A lever that comes back says when you last pulled it, and what you chose. */
function lastTime(s: Session, c: CardState, v: CardView): string | null {
  for (const h of [...s.history].reverse()) {
    const was = h.quarter < s.quarter ? h.cards.find((x) => x.kind === c.kind && x.unitId === c.unitId) : undefined;
    if (!was) continue;
    const chose = !was.choice || was.choice === 'pass' ? v.passLabel : v.options.find((o) => o.id === was.choice)?.label;
    return `You last decided this in ${quarterLabel(h.quarter)}${chose ? `: “${chose}”` : ''}.`;
  }
  return null;
}

/** The card as the player sees it, whichever deck it comes from. */
export function cardView(s: Session, c: CardState): CardView {
  if (!isCore(c.kind)) {
    const def = SITUATION_DEFS[c.kind];
    if (!def) throw new Error(`Unknown card ${c.kind}`);
    const v = c.camp ? campView(s, c) : def.view(s, c);
    if (c.cause) v.context = `Comes back from ${quarterLabel(c.cause.quarter)}: “${c.cause.choice}”`;
    v.options = shuffleOptions(s, c, v.options);
    if (!v.suggested) v.suggested = v.options[0]?.id;
    return v;
  }
  const def = CARD_DEFS[c.kind];
  const v = def.view(s, c);
  // A choice between kinds of answer (not a scale) is shuffled like a situation.
  if (def.shuffle) v.options = shuffleOptions(s, c, v.options);
  if (!v.suggested) {
    // Standing orders open on the next step up from today's level, where there is one.
    const current = c.kind === 'salesForce' ? s.policy.sales[c.unitId!] : c.kind === 'rdBudget' ? s.policy.rd[c.unitId!] : undefined;
    const up = current !== undefined ? v.options.find((o) => o.id.startsWith('x') && Number(o.id.slice(1)) > current) : undefined;
    v.suggested = up?.id ?? v.options[0]?.id;
  }
  const last = lastTime(s, c, v);
  if (last) v.body += ` ${last}`;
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
    if (c.choice && c.choice !== 'pass') CARD_DEFS[c.kind].applyQuarter?.(c, c.choice, fx.d, fx.s.state, fx.s);
    applyAngles(fx, c, c.choice ?? 'pass');
    return;
  }
  if (c.camp) campApply(fx, c, c.choice ?? 'pass');
  else {
    SITUATION_DEFS[c.kind]!.apply(fx, c, c.choice ?? 'pass');
    applyAngles(fx, c, c.choice ?? 'pass');
  }
}

/** Quarters a dealt event card sits out before it can come again, in the next job too. */
export const EVENT_COOLDOWN = 14;
/** How much likelier a card you have never seen is than one you have. */
const SEEN_WEIGHT = 0.3;
/** Quarters a core lever sits out before it can come again, for any unit. */
export const CORE_COOLDOWN: Record<string, number> = { pricing: 2, salesForce: 4, rdBudget: 3, restructure: 9 };
/** Quarters before the same lever comes back for the same unit. */
export const UNIT_COOLDOWN = 11;
/** How `dealt` remembers a lever pulled for one unit. */
export const unitKey = (kind: string, unitId: string) => `${kind}|${unitId}`;
/** Core levers out of the deck. */
export const BENCHED_CORE = new Set<string>();
/** Three slots a quarter: the strategy slot (initiatives), one core lever and one situation. */
export const CARD_SLOTS = 3;
export const CARDS_PER_QUARTER = 2;

/** Caps on card families the playtest found too frequent: at most one every `gap` quarters. */
export const CAP_GROUPS: Record<string, { gap: number; kinds: string[] }> = {
  labor: { gap: 6, kinds: ['unionContract', 'strike', 'unionDrive'] },
  bids: { gap: 4, kinds: ['bigContract', 'supplierDistress', 'takeoverRumor', 'integration', 'founderSells'] },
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
    // What you dealt with in your last job counts too.
    const last = Math.max(hist.filter((h) => h.kinds.some((k) => g.kinds.includes(k))).at(-1)?.quarter ?? -99, ...g.kinds.map((k) => (s.dealt[k] ?? -99) < 0 ? (s.dealt[k] ?? -99) : -99));
    if (s.quarter - last < g.gap) return name;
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
 * Deal the coming quarter: one core lever (pricing, budgets, overhead) that hasn't come up lately and one
 * situation (the third slot is strategy); with no fresh lever, two situations. Money has its own screen (allocation.ts). A consequence card that came due takes the situation slot. Deterministic from the
 * seed, the quarter and the state of the game.
 */
export function drawCards(s: Session, due0: CardState[] = []): CardState[] {
  // Lenders who want to talk go before anything that came back, but wait while an activist or a bidder has the floor.
  const due: CardState[] = lendersCall(s) && !due0.some((c) => c.camp) ? [{ id: `${s.quarter}-${RESCUE}`, kind: RESCUE, choice: null }, ...due0] : due0;
  const rng = new Rng(s.seed * 7919 + s.quarter * 104729 + 13);

  // Core lever: highest priority x jitter among those not dealt recently.
  const held = coreUnits(s.state);
  const core: { c: CardState; score: number; fresh: boolean }[] = [];
  for (const [kind, def] of Object.entries(CARD_DEFS) as [CardKind, CardDef][]) {
    // A unit whose turn it is: not one you decided the same thing for lately.
    const rested = held.filter((u) => !recentlyDealt(s, unitKey(kind, u.id), UNIT_COOLDOWN));
    const from = rested.length ? rested : held;
    const unitId = def.perUnit ? from[Math.floor(rng.next() * from.length)]!.id : undefined;
    const p = def.priority(s, unitId);
    const jitter = 0.5 + rng.next();
    if (p <= 0 || BENCHED_CORE.has(kind)) continue;
    const c: CardState = { id: `${s.quarter}-${kind}`, kind, choice: null };
    if (unitId) c.unitId = unitId;
    if (def.amount) c.amount = def.amount(s);
    core.push({ c, score: p * jitter, fresh: !recentlyDealt(s, kind, CORE_COOLDOWN[kind] ?? 3) && (!def.perUnit || rested.length > 0) });
  }
  core.sort((a, b) => Number(b.fresh) - Number(a.fresh) || b.score - a.score);
  // A bond that comes due takes the core-lever slot.
  const bondsDue = maturing(s.state).reduce((a, b) => a + b.amount, 0);
  // Year 1 is spread out: Q1 has the unit review, the annual plan and one situation; Q2 brings the R&D
  // you inherited (in the core-lever slot).
  const opening: CardState = { id: `${OPENING_QUARTER}-rdOpening`, kind: 'rdOpening', choice: null };
  const cards: CardState[] = s.quarter === 0 ? [] : s.quarter === OPENING_QUARTER && inheritsBet(s) ? [opening] : bondsDue > 0 ? [{ id: `${s.quarter}-refinance`, kind: 'refinance', choice: null, amount: bondsDue }] : core[0]?.fresh ? [core[0].c] : [];

  // A small company has one matter a quarter: what came due, else a lever and a situation in turn.
  const room = s.quarter === 0 ? 1 : mattersOpen(s);
  if (room === 1 && cards.length && !['refinance', 'rdOpening'].includes(cards[0]!.kind) && (due.length || s.quarter % 2 === 0)) cards.length = 0;

  // The situation: a consequence that came due first, then a rival after one of your leaders, else a weighted draw under the caps.
  const slots0 = room - cards.length;
  const events = due.slice(0, slots0);
  // Someone with bad news gets in before a routine lever does.
  const warning = earlyWarning(s);
  if (warning && events.length >= slots0 && cards.length && isCore(cards[0]!.kind) && !['refinance', 'rdOpening'].includes(cards[0]!.kind)) cards.length = 0;
  // So does a rival's move that was seen coming. It takes a seat that is there anyway: never one more decision.
  const plan = planDue(s);
  const planned = plan && !capBlocks(s, CARD_OF[plan.kind]) ? plan : undefined;
  if (planned && events.length >= room - cards.length && !events.length && !warning && cards.length && isCore(cards[0]!.kind) && !['refinance', 'rdOpening'].includes(cards[0]!.kind)) cards.length = 0;
  const slots = room - cards.length;
  if (warning && events.length < slots) events.push(warning);
  const luck = new Rng(hash(`${s.seed}|raid|${s.quarter}`));
  luck.next();
  if (planned && events.length < slots) {
    const kind = CARD_OF[planned.kind];
    const c: CardState = { id: `${s.quarter}-${kind}`, kind, choice: null, rivalId: planned.rivalId, planned: true };
    if (kind === 'raid') setUpRaid(s, c, luck);
    else {
      c.unitId = planned.unitId;
      DRAWABLE[kind]!.setup?.(s, c, rng);
    }
    const r = s.rivals.find((x) => x.id === planned.rivalId)!;
    c.rival = snapOf(s, r, c.unitId, planned);
    if (kind !== 'raid' || c.person) events.push(c);
  }
  // Nobody else comes at you while a rival's move is on its way.
  const coming = !!s.rivalry?.plan;
  if (!coming && events.length < slots && luck.next() < raidOdds(s) && !capBlocks(s, 'raid', true)) {
    const c: CardState = { id: `${s.quarter}-raid`, kind: 'raid', choice: null };
    setUpRaid(s, c, luck);
    const r = s.rivals.find((x) => x.id === c.rivalId);
    if (r?.boss) c.rival = snapOf(s, r, c.unitId);
    if (c.person) events.push(c);
  }
  const candidates = (strict: boolean) =>
    Object.entries(DRAWABLE)
      .filter(([kind]) => !(coming && categoryOf(kind) === 'competitors') && !recentlyDealt(s, kind, EVENT_COOLDOWN) && !events.some((e) => e.kind === kind) && !capBlocks(s, kind, strict) && !(strict && events.some((e) => categoryOf(e.kind) === categoryOf(kind))))
      .map(([kind, def]) => ({ kind, def, w: def.weight(s) * (s.dealt[kind] === undefined ? 1 : SEEN_WEIGHT) }))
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
    // Two situations in one quarter are never of the same kind.
    const other = pool.filter((x) => categoryOf(x.kind) !== categoryOf(pick.kind));
    if (other.length) pool = other;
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
