/**
 * Information quality (design doc §9, M4): every forecast you see comes from an exec, as a range.
 *
 * The game still knows the true no-surprise forecast (session.forecast). What you see is the
 * relevant exec's read of it: a great exec gives a tight range around the truth; a weak one gives a
 * wide range, centered off the truth, and sometimes leans the way their trait or agenda pulls (an
 * Empire Builder overstates growth bets, a Risk Averse General Counsel overstates legal risk).
 * Hidden risks (the odds an option comes back later, a program's odds of failing its gate) show
 * only when the exec reading them is strong enough. Each card also carries one or two exec
 * recommendations, which can disagree; undecided cards go to the lead exec on autopilot.
 * On situations, part of how each option turns out can't be seen on paper by anyone (TUNE.unknown).
 * Every draw is fixed by the seed, the card, the option and the exec, so a reload shows the same.
 */
import { ownedUnits } from './units';
import { programFit, strategyNow } from './strategy';
import { craft } from './skills';
import { clamp, netDebt, ttmEbitda } from '../engine/metrics';
import { factsOf, misses, tiltOf } from './angles';
import { zeroShocks } from '../engine/macro';
import { PROGRAM_ROLE, RISK_SIGHT, TUNE, biasFlag, confidenceOf, leanOf, skillOf, traitPull, type Confidence } from './reads';
import { TURN } from './scatter';
import { asExec, type President } from './presidents';
import { operateQuarter } from '../engine/accounting';
import type { Decisions, QuarterRecord } from '../engine/types';
import { CAP_GROUPS, cardView, categoryOf, isCore, type CardKind } from './cards';
import type { Category } from './events';
import { RIVAL_RISKS } from './rivalcards';
import { CUSTOMER_RISKS } from './events4';
import { COMPANY_RISKS } from './events5';
import { campPick, campPresident } from './campaigncards';
import { ROLES, ROLE_INFO, TRAITS, firstName, hasTrait, market, normalOf, seat, settleStale, shownOvr, type Exec, type Rec, type Role, type Team, type TeamOrders, type Trait } from './execs';
import { delegateLaunch } from './launch';
import { isVenture } from './ventures';
import { INITIATIVES, cannotStart, freeSlots, initiativeDef, effectiveRisk, freshness, previewLuck, type Orders } from './initiatives';
import { overload } from './integration';
import { cfoPicks } from './investorday';
import { cashMove } from './treasury';
import { dollars, money } from './format';
import { lengthOf } from './length';
import { COMPANY, ENGINE, forecast, setOrders, type CardState, type Preview, type Session } from './session';

export { PROGRAM_ROLE, RISK_SIGHT, TUNE, biasFlag, confidenceOf, leanOf, skillOf, traitPull, type Confidence } from './reads';

// ------------------------------------------------------------------ who reads what

const CORE_ROLE: Record<CardKind, Role> = {
  pricing: 'cmo',
  salesForce: 'cmo',
  rdBudget: 'cto',
  rdOpening: 'cto',
  restructure: 'coo',
  refinance: 'cfo',
};
const CATEGORY_ROLE: Record<Category, Role> = {
  customers: 'cmo',
  supply: 'coo',
  people: 'chro',
  product: 'cto',
  competitors: 'cmo',
  legal: 'gc',
  finance: 'cfo',
  opportunity: 'cfo',
};

const isBid = (kind: string) => CAP_GROUPS.bids!.kinds.includes(kind);

/** The exec whose area a card falls in: they give the forecast and run it on autopilot. */
export function leadRole(kind: string): Role {
  if (isCore(kind)) return CORE_ROLE[kind];
  const cat = categoryOf(kind);
  return cat ? CATEGORY_ROLE[cat] : 'cfo';
}

/** The exec who reads the hidden risks: the General Counsel on legal cards and deals, else the lead. */
export function riskRole(kind: string): Role {
  if (isBid(kind) || kind === 'activist' || categoryOf(kind) === 'legal') return 'gc';
  return leadRole(kind);
}

/** The second voice on a card: the CFO, or on the CFO's own cards the COO (the GC on deals). */
export function secondRole(kind: string, about?: Role): Role {
  const lead = leadRole(kind);
  // Nobody advises you on their own offer.
  if (about === 'cfo') return 'coo';
  if (lead !== 'cfo') return 'cfo';
  return isBid(kind) || kind === 'activist' ? 'gc' : 'coo';
}

// ------------------------------------------------------------------ the error model


/** On a one-off situation even a strong exec is less sure than on the levers they pull every year. */
const oneNotchDown = (c: Confidence): Confidence => (c === 'high' ? 'medium' : 'low');

export const seesRisks = (e: Exec) => craft(e) >= RISK_SIGHT;

/** An 80% range: mid ± 1.28 s.d. */
export interface Range {
  lo: number;
  mid: number;
  hi: number;
}
const range = (mid: number, sd: number): Range => ({ lo: mid - 1.28 * sd, mid, hi: mid + 1.28 * sd });

// ------------------------------------------------------------------ hidden risks

/** What each delayed consequence is, and whether it coming back is good or bad news. */
export const RISK_TEXT: Record<string, { good: boolean; text: string }> = {
  customerVerdict: { good: false, text: 'the customer leaves anyway' },
  dualSourcePays: { good: true, text: 'the second supplier qualifies' },
  costsEase: { good: true, text: 'input costs ease' },
  forcedRecall: { good: false, text: 'a regulator forces a bigger recall' },
  rumorFades: { good: false, text: 'the rumor fades and the premium with it' },
  talksCollapse: { good: false, text: 'talks collapse and holders feel teased' },
  launchSlips: { good: false, text: 'the launch slips a year' },
  launchResult: { good: true, text: 'the launch wins volume' },
  upgradePays: { good: true, text: 'the upgraded lines run cheaper' },
  cyberRepeat: { good: false, text: 'the attackers come back' },
  regFine: { good: false, text: 'the rule sticks: fines and rushed spending' },
  reshoreOnline: { good: true, text: 'onshore supply comes online' },
  suitResult: { good: true, text: 'a settlement in your favor' },
  directPays: { good: true, text: 'direct sales pay off' },
  lineOnline: { good: true, text: 'the new line comes online' },
  esgDelivers: { good: true, text: 'holders back the plan' },
  contractVerdict: { good: true, text: 'you win the contract' },
  stimulusOrders: { good: true, text: 'the orders arrive' },
  trialVerdict: { good: true, text: 'a damages award' },
  rivalsPassThrough: { good: false, text: 'the rival passes its savings on and takes accounts' },
  bankruptcyLoss: { good: false, text: 'the customer liquidates and you take a loss' },
  strike: { good: false, text: 'a strike' },
  plantOutage: { good: false, text: 'a plant outage' },
  integration: { good: false, text: 'integration trouble' },
  goodwillTest: { good: false, text: 'you write off part of the price' },
  priceTest: { good: false, text: 'you write off part of the price' },
  hiddenCost: { good: false, text: 'old claims come with the business' },
  earnoutDue: { good: false, text: 'the earnout falls due' },
  spinVerdict: { good: true, text: 'the new company’s first year' },
  cobrandVerdict: { good: true, text: 'the distributor takes the line' },
  auditFollowup: { good: false, text: 'the customer moves more orders away' },
  supplierFails: { good: false, text: 'the supplier fails anyway' },
  safetyRegulator: { good: false, text: 'regulators fine you and order changes' },
  greenDemand: { good: true, text: 'customers pay up for the new line' },
  serviceRevenue: { good: true, text: 'the service locks in reorders' },
  catchUp: { good: true, text: 'you win the share back' },
  localPlant: { good: true, text: 'the local plant opens' },
  taxRuling: { good: false, text: 'you owe the full claim' },
  taxChallenge: { good: false, text: 'the tax authority strikes the structure down' },
  activistReturns: { good: false, text: 'the activist comes back for more' },
  pensionCall: { good: false, text: 'the pension gap gets funded at twice the cost' },
  rateShock: { good: false, text: 'rates bite on floating debt' },
  jvPays: { good: true, text: 'the joint venture pays off' },
  materialWeakness: { good: false, text: 'a material weakness in the 10-K' },
  trouble: { good: false, text: 'it goes wrong anyway' },
  ...CUSTOMER_RISKS,
  ...RIVAL_RISKS,
  ...COMPANY_RISKS,
};

export interface RiskRead {
  kind: string;
  good: boolean;
  text: string;
  /** Quarters until it could come back. */
  delay: number;
  /** The exec's read of the odds it happens. */
  odds: Range;
}

// ------------------------------------------------------------------ card reads

/** The true no-surprise forecast of one option (others as dealt), cached per briefing. */
interface Truth {
  pass: Preview;
  with: Record<string, Preview>;
}
const truthCache = new WeakMap<object, { reads: Map<string, Truth>; pass: Map<string, Preview> }>();

/** The likely result of each answer: with what it may bring back counted in by its odds, for someone who can see that. */
export function truthOf(s: Session, card: CardState, options: string[], ahead = true): Truth {
  let byState = truthCache.get(s.state);
  if (!byState) {
    byState = { reads: new Map(), pass: new Map() };
    truthCache.set(s.state, byState);
  }
  const briefing = `${JSON.stringify(s.orders)}|${JSON.stringify(s.plan)}|${JSON.stringify([s.capital, s.capitalCheck])}|${JSON.stringify(s.postures)}|${s.bets.join()}|${ROLES.map((r) => s.team.seats[r].id).join(',')}|${JSON.stringify(s.teamOrders)}|${s.cards.map((c) => c.id).join(',')}`;
  const key = `${card.id}|${ahead}|${briefing}`;
  const hit = byState.reads.get(key);
  if (hit) return hit;
  // Other cards as dealt: the read of one card doesn't move when you decide another.
  const dealt = s.cards.map((c) => (c.id === card.id ? c : { ...c, choice: null, by: undefined }));
  const set = (choice: string) => dealt.map((c) => (c.id === card.id ? { ...c, choice } : c));
  // An undecided card plays as a pass, so passing on this one is the same quarter whichever card you read.
  // (Not quite, for a situation: letting it ride can bring something back too, so each card has its own.)
  const passKey = isCore(card.kind) ? briefing : key;
  let pass = byState.pass.get(passKey);
  if (!pass) byState.pass.set(passKey, (pass = forecast(s, set('pass'), { ahead })));
  const t: Truth = { pass, with: {} };
  for (const o of options) t.with[o] = forecast(s, set(o), { ahead });
  byState.reads.set(key, t);
  return t;
}

/** One option as an exec reads it: effects vs passing over the next 4 quarters, each as a range. */
export interface OptionRead {
  choice: string;
  /** Adjusted EPS over 4 quarters, vs passing ($/share). */
  eps: Range;
  /** Revenue over 4 quarters, vs passing (0.01 = +1%). */
  revenue: Range;
  /** The 3-year view, vs passing: revenue and adjusted EPS in year 3, and value per share by then (dividends included). */
  revenueY3: Range;
  epsY3: Range;
  valueY3: Range;
  /** What a big move does to the P/E itself, beyond the business (0.01 = +1%). Zero for ordinary choices. */
  rerating: number;
  /** The likely Street reaction this quarter, the business included (0.01 = +1%): what executives weigh. */
  reaction: Range;
  /** Morale in a year, vs passing (points). */
  morale: Range;
  /** Net debt / EBITDA after the 4 quarters (absolute). */
  leverage: Range;
  leverageNow: number;
  /** The same in a year if you pass. */
  leveragePass: number;
  /** Delayed consequences the exec flags (only a strong enough exec sees them). */
  risks: RiskRead[];
}

export interface ExecRead {
  exec: Exec;
  confidence: Confidence;
  options: Record<string, OptionRead>;
  /** Their pick: the option their own numbers and agenda favor, or 'pass'. */
  pick: string;
  /** What they do when it's left to them: the same, unless it only just beats passing (then they hold). */
  autoPick: string;
}

export interface CardRead {
  /** A one-off situation: part of how it turns out can't be seen on paper, whoever reads it. */
  situation: boolean;
  lead: ExecRead;
  /** On a unit's own card: how its president reads it. They run it if you leave it alone. */
  president?: ExecRead;
  /** A trait that bends the lead's numbers on this card. */
  bias: { trait: Trait; text: string } | null;
  /** How any other exec reads the card (for what they say about it). */
  readBy(role: Role): ExecRead;
  /** The second voice (absent if the seat is vacant). */
  second?: ExecRead;
  /** Who reads the hidden risks, and whether they can see them. */
  riskExec: Exec;
  riskSeen: boolean;
  /** Baseline adjusted EPS over the next 4 quarters, passing (for scaling). */
  baseEps4: number;
}

/** How each exec weighs the Street reaction, EPS, revenue, morale and risk when picking (their agenda). */
const AGENDA: Record<Role, { reaction: number; eps: number; revenue: number; morale: number; risk: number; long: number }> = {
  cfo: { reaction: 1.2, eps: 1.4, revenue: 0.6, morale: 0.5, risk: 1, long: 0.8 },
  coo: { reaction: 1, eps: 1.2, revenue: 0.8, morale: 0.8, risk: 1, long: 1 },
  cto: { reaction: 0.8, eps: 0.6, revenue: 1.5, morale: 1, risk: 0.8, long: 1.6 },
  cmo: { reaction: 1, eps: 0.7, revenue: 1.5, morale: 0.6, risk: 0.8, long: 1.1 },
  gc: { reaction: 0.8, eps: 0.8, revenue: 0.6, morale: 0.8, risk: 2.5, long: 0.8 },
  chro: { reaction: 0.6, eps: 0.6, revenue: 0.6, morale: 3, risk: 1, long: 1 },
};
export const NEUTRAL_AGENDA = { reaction: 1, eps: 1, revenue: 1, morale: 1, risk: 1, long: 1 };
/** Weight of the 3-year value in a pick: enough to matter for a long bet, not enough to excuse a bad year. */
export const LONG_WEIGHT = 0.15;

/** How much an executive marks an answer down for a bad thing that may come back, beyond what it would cost: nobody likes having to explain it. */
const DREAD = 0.004;

/**
 * Score an option the way the decision screen invites you to: the Street reaction most, then a
 * year of EPS and revenue, some for where value stands in 3 years, a little for morale, steering clear of leverage above 3x and weighing
 * the risks the exec flagged. The deliberate bot uses it with neutral weights.
 */
export function scoreOption(o: OptionRead, baseEps4: number, w = NEUTRAL_AGENDA): number {
  const eps = baseEps4 !== 0 ? o.eps.mid / Math.abs(baseEps4) : 0;
  const lev = Math.max(0, o.leverage.mid - Math.max(3, o.leverageNow)) * 0.05;
  const risk = o.risks.reduce((a, r) => a - (r.good ? 0 : DREAD) * r.odds.mid, 0);
  return w.reaction * o.reaction.mid + 0.4 * w.eps * eps + 0.4 * w.revenue * o.revenue.mid + LONG_WEIGHT * w.long * o.valueY3.mid - lev + 0.001 * w.morale * o.morale.mid + w.risk * risk;
}
/** An option has to beat passing by this much to be worth doing. */
export const PICK_BAR = 0.002;

/** The typical size of a situation's effects across its options: what its unknowns are measured against. */
type Stakes = Record<'eps' | 'revenue' | 'reaction' | 'epsY3' | 'revenueY3' | 'valueY3', number>;

const effectOf = (w: Preview, o: Preview) => ({
  eps: w.eps4 - o.eps4,
  revenue: w.revenue4 / o.revenue4 - 1,
  reaction: (w.valueAfterQuarter / o.valueAfterQuarter) * Math.exp(w.news - o.news) - 1,
  morale: w.morale4 - o.morale4,
  leverage: w.leverageAfter - o.leverageAfter,
  epsY3: w.epsY3 - o.epsY3,
  revenueY3: w.revenueY3 / o.revenueY3 - 1,
  valueY3: w.valueY3 / o.valueY3 - 1,
});

type Effect = ReturnType<typeof effectOf>;

/** What one step in how an answer turns out is worth on this card (angles.ts), measured once a card. Null where nothing turns on facts. */
function stepOf(s: Session, card: CardState, t: Truth, ahead: boolean): Effect | null {
  if (!factsOf(s, card).length) return null;
  const nudged = s.cards.map((c) => (c.id === card.id ? { ...c, choice: 'pass', nudge: 2 } : { ...c, choice: null, by: undefined }));
  // Two steps, halved: one is close to where cents round.
  const x = effectOf(forecast(s, nudged, { ahead }), t.pass);
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v / 2])) as Effect;
}

/** What each answer does as one executive counts it: the likely effect, without the facts they leave out. */
function countedBy(s: Session, card: CardState, e: Exec, t: Truth, step: Effect | null, options: string[]): Record<string, Effect> {
  const off = step ? tiltOf(s, card, 'pass', (f) => misses(s, card, e, f)) : 0;
  return Object.fromEntries(
    options.map((o) => {
      const d = effectOf(t.with[o]!, t.pass);
      const x = step ? tiltOf(s, card, o, (f) => misses(s, card, e, f)) - off : 0;
      return [o, x ? (Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v - x * step![k as keyof Effect]])) as Effect) : d];
    }),
  );
}

function stakesOf(t: Truth, options: string[]): Stakes {
  const ds = options.map((o) => effectOf(t.with[o]!, t.pass));
  const size = (m: keyof Stakes) => ds.reduce((a, d) => a + Math.abs(d[m]), 0) / Math.max(1, ds.length);
  return { eps: size('eps'), revenue: size('revenue'), reaction: size('reaction'), epsY3: size('epsY3'), revenueY3: size('revenueY3'), valueY3: size('valueY3') };
}

/** How much wider an exec's 3-year ranges are than their one-year ones. */
const FAR_SIGHT = 1.5;

function readOption(s: Session, card: CardState, choice: string, d: Effect, t: Truth, e: Exec, riskExec: Exec, stakes: Stakes | null): OptionRead {
  const w = t.with[choice]!;
  const o = t.pass;
  const k = skillOf(e);
  const lean = leanOf(e);
  // Part of a fund's plan and all of it are the same plan, so a misreading of one is a misreading of both.
  const luckOf = card.camp ? 'plan' : choice;
  const z = (m: string) => normalOf(`${s.seed}|${card.id}|${luckOf}|${e.id}|${m}`);
  // The unknown is the same whoever reads the card: a second opinion doesn't remove it.
  const turn = normalOf(`${s.seed}|${card.id}|${luckOf}|unknown`);
  const floor = { epsY3: 0.004 * Math.abs(o.epsY3), revenueY3: 0.002, valueY3: 0.004, eps: 0.004 * Math.abs(o.eps4), revenue: 0.002, reaction: 0.004, morale: 1, leverage: 0.05 };
  // Trait and agenda: which way this exec's numbers lean on this option.
  const bias = { epsY3: 0, revenueY3: 0, valueY3: 0, eps: 0, revenue: 0, reaction: 0, morale: 0, leverage: 0 };
  const growth = d.revenue > 0;
  const cut = d.eps > 0 && d.revenue <= 0;
  if (hasTrait(e, 'empireBuilder') && growth) {
    bias.revenue += 0.5 * Math.abs(d.revenue);
    bias.eps += 0.4 * Math.abs(d.eps) + 0.2 * floor.eps;
  }
  if (hasTrait(e, 'costCutter') && cut) {
    bias.eps += 0.4 * Math.abs(d.eps);
    bias.revenue += 0.5 * Math.abs(d.revenue);
  }
  if (hasTrait(e, 'visionary') && growth) {
    bias.revenue += 0.4 * Math.abs(d.revenue);
    bias.reaction += 0.3 * Math.abs(d.reaction);
  }
  if (hasTrait(e, 'streetDarling') && d.reaction > 0) bias.reaction += 0.5 * Math.abs(d.reaction);
  if (hasTrait(e, 'riskAverse')) {
    bias.eps -= 0.3 * Math.max(Math.abs(d.eps), floor.eps);
    bias.revenue -= 0.3 * Math.max(Math.abs(d.revenue), floor.revenue);
    bias.reaction -= 0.3 * Math.max(Math.abs(d.reaction), floor.reaction);
  }
  // Three years out, the same leanings, and everyone sees less clearly.
  const rel = (m: 'eps' | 'revenue' | 'reaction') => bias[m] / Math.max(Math.abs(d[m]), floor[m]);
  bias.epsY3 = rel('eps') * Math.max(Math.abs(d.epsY3), floor.epsY3);
  bias.revenueY3 = rel('revenue') * Math.max(Math.abs(d.revenueY3), floor.revenueY3);
  bias.valueY3 = rel('reaction') * Math.max(Math.abs(d.valueY3), floor.valueY3);
  const est = (m: keyof typeof d) => {
    const sd = (m.endsWith('Y3') ? FAR_SIGHT : 1) * k * Math.max(Math.abs(d[m]), floor[m]);
    const hidden = stakes && m in stakes ? TUNE.unknown * stakes[m as keyof Stakes] : 0;
    // How it turns out is luck as well (scatter.ts): nobody can see that part, so it only widens the range.
    const luck = m === 'leverage' ? 0 : TURN * Math.abs(d[m]);
    return range(d[m] + lean * bias[m] + sd * z(m) + hidden * turn, Math.hypot(sd, hidden, luck));
  };
  const lev = est('leverage');
  const risks: RiskRead[] = [];
  if (seesRisks(riskExec)) {
    const base = new Map<string, number>();
    for (const r of o.later) base.set(`${r.kind}|${r.delay}|${r.chance}`, (base.get(`${r.kind}|${r.delay}|${r.chance}`) ?? 0) + 1);
    const rk = skillOf(riskExec);
    for (const r of w.later) {
      const key = `${r.kind}|${r.delay}|${r.chance}`;
      const n = base.get(key) ?? 0;
      if (n > 0) {
        base.set(key, n - 1);
        continue;
      }
      const meta = RISK_TEXT[r.kind];
      if (!meta) continue;
      const lean2 = hasTrait(riskExec, 'riskAverse') && !meta.good ? 1 + 0.6 * leanOf(riskExec) : 1;
      const sd = 0.03 + 0.5 * rk * r.chance;
      const mid = clamp(r.chance * lean2 + sd * normalOf(`${s.seed}|${card.id}|${choice}|${riskExec.id}|risk|${r.kind}`), 0.02, 0.98);
      risks.push({ kind: r.kind, good: meta.good, text: meta.text, delay: r.delay, odds: { lo: clamp(mid - 1.28 * sd, 0, 1), mid, hi: clamp(mid + 1.28 * sd, 0, 1) } });
    }
  }
  return {
    choice,
    eps: est('eps'),
    revenue: est('revenue'),
    revenueY3: est('revenueY3'),
    epsY3: est('epsY3'),
    valueY3: est('valueY3'),
    rerating: Math.exp(w.news - o.news) - 1,
    reaction: est('reaction'),
    morale: est('morale'),
    leverage: { lo: o.leverageAfter + lev.lo, mid: o.leverageAfter + lev.mid, hi: o.leverageAfter + lev.hi },
    leverageNow: w.leverageNow,
    leveragePass: o.leverageAfter,
    risks,
  };
}

/** An exec's agenda weights: a weak exec pushes their own silo harder. */
function agendaOf(e: Exec) {
  const a = AGENDA[e.role];
  const k = 1 + TUNE.silo * (1 - craft(e) / 100);
  const w = (x: number) => Math.max(0, 1 + (x - 1) * k);
  return { reaction: w(a.reaction), eps: w(a.eps), revenue: w(a.revenue), morale: w(a.morale), risk: w(a.risk), long: w(a.long) };
}

/** The option an exec's own numbers and agenda favor, and its score. */
function pickOf(e: Exec, reads: Record<string, OptionRead>, baseEps4: number): { pick: string; score: number } {
  let pick = 'pass';
  let score = PICK_BAR;
  const agenda = agendaOf(e);
  for (const [id, o] of Object.entries(reads)) {
    const x = scoreOption(o, baseEps4, agenda);
    if (x > score) {
      score = x;
      pick = id;
    }
  }
  return { pick, score };
}

function execRead(s: Session, card: CardState, options: string[], t: Truth, step: Effect | null, e: Exec, riskExec: Exec): ExecRead {
  const counted = countedBy(s, card, e, t, step, options);
  const readAll = (stakes: Stakes | null) => Object.fromEntries(options.map((o) => [o, readOption(s, card, o, counted[o]!, t, e, riskExec, stakes)]));
  const situation = !isCore(card.kind);
  const reads = readAll(situation ? stakesOf(t, options) : null);
  const { pick, score } = pickOf(e, reads, t.pass.eps4);
  // Left to them, an exec acts on the same numbers you see, with their own agenda. Nobody gets to look ahead.
  return { exec: e, confidence: situation ? oneNotchDown(confidenceOf(e)) : confidenceOf(e), options: reads, pick, autoPick: score >= PICK_BAR + TUNE.delegateBar ? pick : 'pass' };
}

/** A president weighs their unit's cards the way the executive most like them would. */
const VIEW: Record<President['style'], Role> = { grower: 'cmo', operator: 'coo', fixer: 'cfo' };

/** A card as your team reads it: the lead exec's forecast ranges, both execs' recommendations, the risks. */
export function cardRead(s: Session, cardId: string): CardRead {
  const card = s.cards.find((c) => c.id === cardId)!;
  const options = cardView(s, card).options.map((o) => o.id);
  const riskExec = seat(s, riskRole(card.kind));
  // Someone who can't see what may come back leaves it out of the numbers too.
  const t = truthOf(s, card, options, seesRisks(riskExec));
  const step = stepOf(s, card, t, seesRisks(riskExec));
  // A forecast can't see a vote or a price for the company, so on a campaign's cards they weigh those instead.
  const read = (e: Exec): ExecRead => ({ ...execRead(s, card, options, t, step, e, riskExec), ...(card.camp ? campPick(s, card, e, options) : {}) });
  const lead = read(seat(s, leadRole(card.kind)));
  const second2 = seat(s, secondRole(card.kind, card.person?.role));
  const best = Object.values(lead.options);
  const bias = biasFlag(lead.exec, { growth: best.some((o) => o.revenue.mid > 0.002), cost: best.some((o) => o.eps.mid > 0 && o.revenue.mid <= 0), stock: best.some((o) => o.reaction.mid > 0.002) });
  const out: CardRead = { bias, situation: !isCore(card.kind), lead, readBy: (role) => read(seat(s, role)), riskExec, riskSeen: seesRisks(riskExec), baseEps4: t.pass.eps4 };
  if (!second2.interim) out.second = read(second2);
  if (card.camp) {
    const p = campPresident(s, card.camp);
    if (p) out.president = read(p);
    return out;
  }
  const p = card.unitId && card.kind !== 'raid' ? s.team.presidents?.[card.unitId] : undefined;
  if (p) out.president = read({ ...asExec(p, VIEW[p.style], s.team.pay), track: 'president' });
  return out;
}

/** The recommendations to record on a card (for loyalty): the lead's and the second voice's. */
export function recsOf(r: CardRead): Rec[] {
  const out: Rec[] = [];
  if (!r.lead.exec.interim) out.push({ role: r.lead.exec.role, execId: r.lead.exec.id, choice: r.lead.pick });
  if (r.second) out.push({ role: r.second.exec.role, execId: r.second.exec.id, choice: r.second.pick });
  return out;
}

// ------------------------------------------------------------------ programs

const GROWTH_PROGRAMS = new Set(['product', 'region', 'sales', 'platform', 'boltOn', 'digital', 'salesExecution', 'productWave', 'international', 'investPeople']);
const COST_PROGRAMS = new Set(['lean', 'costReset', 'workingCapital', 'automation']);

export interface ProgramRead {
  exec: Exec;
  confidence: Confidence;
  /** Payoff as a multiple of plan if started this quarter. */
  payoff: Range;
  /** Odds it fails at its gate, if the exec can see them. */
  risk?: Range;
  /** A trait that bends the payoff. */
  bias: { trait: Trait; text: string } | null;
}

/** S.d. of a program's payoff that nobody can see when it starts, as a share. */
const PROGRAM_LUCK = 0.5;

/**
 * An exec's read of a program started this quarter. A strong exec sees some of how this particular
 * attempt will go (the luck is already drawn: the team, the timing, the market); a weak one reads
 * the plan with noise and leans the way their traits pull.
 */
export function programRead(s: Session, defId: string, unitId?: string): ProgramRead {
  const def = initiativeDef(defId);
  const e = seat(s, isVenture(defId) ? 'cto' : (PROGRAM_ROLE[defId] ?? 'coo'));
  const c = craft(e) / 100;
  const k = skillOf(e);
  const insight = clamp((c - 0.3) / 0.6, 0, 1) * 0.7;
  const luck = previewLuck(s, defId, unitId);
  const lean = leanOf(e);
  let bias = 0;
  if (hasTrait(e, 'empireBuilder') && GROWTH_PROGRAMS.has(defId)) bias += 0.25;
  if (hasTrait(e, 'visionary') && GROWTH_PROGRAMS.has(defId)) bias += 0.2;
  if (hasTrait(e, 'costCutter') && COST_PROGRAMS.has(defId)) bias += 0.2;
  if (hasTrait(e, 'riskAverse')) bias -= 0.15;
  const sd = 0.45 * k;
  const mid = Math.max(0.1, 1 + insight * (luck.luck - 1) + lean * bias + sd * normalOf(`${s.seed}|prog|${s.quarter}|${defId}|${unitId ?? ''}|${e.id}`));
  // Even the best read leaves out most of the luck a program meets on the way.
  const wide = Math.hypot(sd, PROGRAM_LUCK * (1 - insight) * mid);
  const payoff = { lo: Math.max(0.1, mid - 1.28 * wide), mid, hi: mid + 1.28 * wide };
  const out: ProgramRead = { exec: e, confidence: confidenceOf(e), payoff, bias: biasFlag(e, { growth: GROWTH_PROGRAMS.has(defId), cost: COST_PROGRAMS.has(defId) }) };
  if (seesRisks(e)) {
    const risk = effectiveRisk(def, { scale: 1, ...(unitId ? { unitId } : {}) }, overload(s), s);
    const fails = luck.roll < risk;
    const read = risk * (fails ? 1 + 1.2 * insight : 1 - 0.5 * insight) * (hasTrait(e, 'riskAverse') ? 1 + 0.6 * lean : 1);
    const rsd = 0.03 + k * risk;
    const rmid = clamp(read + rsd * normalOf(`${s.seed}|progrisk|${s.quarter}|${defId}|${unitId ?? ''}|${e.id}`), 0.01, 0.9);
    out.risk = { lo: clamp(rmid - 1.28 * rsd, 0, 1), mid: rmid, hi: clamp(rmid + 1.28 * rsd, 0, 1) };
  }
  return out;
}

/** What a program is worth starting, before this attempt's read (cheap, reliable ones first). */
export const PROGRAM_VALUE: Record<string, number> = {
  pricing: 1,
  lean: 0.95,
  costReset: 0.9,
  digital: 0.85,
  boltOn: 0.75,
  automation: 0.75,
  workingCapital: 0.7,
  customer: 0.65,
  sales: 0.65,
  region: 0.65,
  product: 0.55,
  platform: 0.45,
  salesExecution: 0.7,
  investPeople: 0.55,
  productWave: 0.5,
  international: 0.5,
};

function menu(s: Session): { defId: string; unitId?: string }[] {
  return INITIATIVES.flatMap((d) => (d.scope === 'unit' ? ownedUnits(s.state).map((u) => ({ defId: d.id, unitId: u.id })) : [{ defId: d.id }]));
}

/**
 * The strategy slot on autopilot: the COO fills free slots with the programs their team rates best
 * this quarter (by each program owner's read), skipping anything that can't finish in the tenure.
 * A strong team picks the reliable programs and dodges this quarter's duds; a weak one chases what
 * its traits like.
 */
export function autoOrders(s: Session): Orders {
  const orders: Orders = { ...s.orders, start: [...s.orders.start], scale: [...s.orders.scale], kill: [...s.orders.kill] };
  // On autopilot the COO runs leaner than a full slate, keeping a slot open for you.
  if (freeSlots(s) <= TUNE.cooSpare) return orders;
  const coo = seat(s, 'coo');
  const left = lengthOf(s) - s.quarter;
  const late = s.state.regime === 'late' || s.state.regime === 'recession';
  // The COO knows the main strategy: nothing that works against it, and a nod to what works with it.
  const strategy = strategyNow(s);
  const fits = (defId: string) => programFit(strategy, defId)?.score ?? 0;
  const ranked = menu(s)
    .filter((m) => fits(m.defId) >= 0)
    .filter((m) => initiativeDef(m.defId).duration + 4 <= left)
    .map((m) => {
      const r = programRead(s, m.defId, m.unitId);
      const risk = r.risk?.mid ?? initiativeDef(m.defId).risk;
      const cycle = late && COST_PROGRAMS.has(m.defId) ? 0.15 : 0;
      // The COO's own judgment of the menu: a weak COO ranks it with noise.
      const noise = 0.5 * skillOf(coo) * normalOf(`${s.seed}|coo-rank|${s.quarter}|${m.defId}|${m.unitId ?? ''}|${coo.id}`);
      return { m, v: PROGRAM_VALUE[m.defId]! * freshness(s.initiatives, m.defId, m.unitId, s.quarter).now * r.payoff.mid - 0.8 * risk + cycle + noise + 0.15 * fits(m.defId) };
    })
    .sort((a, b) => b.v - a.v);
  for (const { m, v } of ranked) {
    if (v < 0.2) break;
    const cur = setOrders(s, orders);
    if (freeSlots(cur) <= TUNE.cooSpare) break;
    if (cannotStart(cur, m.defId, m.unitId)) continue;
    orders.start.push({ ...m, by: 'coo' });
  }
  return orders;
}

// ------------------------------------------------------------------ delegation

/** This quarter's hires, with the CHRO's pick for any empty seat you left open. */
export function fillSeats(s: Session, o: TeamOrders): TeamOrders['hire'] {
  const hire = { ...o.hire };
  for (const role of ROLES) {
    if (!s.team.seats[role].interim || s.team.incoming[role] || hire[role]) continue;
    // The CHRO hires from the open market. Raiding a rival is your call.
    const pick = market(s, role).filter((e) => !e.from).sort((a, b) => shownOvr(s, b).mid - shownOvr(s, a).mid)[0];
    if (pick) hire[role] = pick.id;
  }
  return hire;
}

/**
 * Before the quarter is reported: every card gets its recommendations recorded (for loyalty), and
 * every card you left undecided goes to the lead exec, who picks what their own read favors. Free
 * strategy slots go to the COO if you let them. The result is logged like your own choices, so a
 * replay is exact.
 */
export function delegate(s: Session): Session {
  const cards = s.cards.map((c) => {
    const r = cardRead(s, c.id);
    // A president has a view on an activist or a bid, but it is the CFO's to run.
    const p = c.camp ? undefined : r.president;
    const team = (p ?? r.lead).autoPick;
    const read = { team, recs: recsOf(r), ...(p ? { gpRec: { id: p.exec.id, choice: p.pick } } : {}) };
    if (c.choice !== null) return { ...c, ...read };
    // A unit's own cards go to the president who runs it, the rest to the executive whose area it is.
    return { ...c, ...read, choice: team, by: r.lead.exec.role, ...(p ? { byName: p.exec.name } : {}) };
  });
  return { ...delegateRest(s), cards };
}

/** Everything but the cards: the COO's programs, empty seats, spare cash, old clashes and the CFO's Investor Day. */
export function delegateRest(s: Session): Session {
  const orders = delegateLaunch(s, s.autoStrategy === false ? s.orders : autoOrders(s));
  // The CHRO fills a vacant seat you haven't filled with the candidate they rate best.
  const hire = fillSeats(s, s.teamOrders);
  // Spare cash past the line that the capital plan has no use for: the CFO acts.
  const cash = cashMove(s);
  // A clash left alone too long gets settled for you.
  const teamOrders = { ...s.teamOrders, hire };
  return { ...cfoPicks(s), ...(cash ? { cash } : {}), orders, teamOrders: { ...teamOrders, settle: settleStale(s.team, s.quarter, teamOrders) } };
}

// ------------------------------------------------------------------ the quarter's forecasts (track record)

export type ForecastMetric = 'eps' | 'revenue' | 'grossMargin' | 'pipeline' | 'attrition' | 'charges';

/** What each exec forecasts each quarter, and how much luck alone moves it (s.d., relative or absolute). */
export const QUARTER_METRIC: Record<Role, { metric: ForecastMetric; label: string; luck: number; relative: boolean; error: number }> = {
  cfo: { metric: 'eps', label: 'Adjusted EPS', luck: 0.03, relative: true, error: 0.12 },
  cmo: { metric: 'revenue', label: 'Revenue', luck: 0.012, relative: true, error: 0.06 },
  coo: { metric: 'grossMargin', label: 'Gross margin', luck: 0.004, relative: false, error: 0.012 },
  cto: { metric: 'pipeline', label: 'R&D pipeline value', luck: 0.02, relative: true, error: 0.1 },
  chro: { metric: 'attrition', label: 'Attrition', luck: 0.004, relative: false, error: 0.03 },
  gc: { metric: 'charges', label: 'One-off charges', luck: 0, relative: false, error: 15 },
};

/** A forecast figure as the screen shows it. */
export function metricText(m: ForecastMetric, x: number): string {
  if (m === 'eps') return dollars(x);
  if (m === 'grossMargin' || m === 'attrition') return `${(100 * x).toFixed(1)}%`;
  return money(x);
}

export interface QuarterForecast {
  role: Role;
  execId: string;
  name: string;
  metric: ForecastMetric;
  lo: number;
  mid: number;
  hi: number;
  actual: number;
  /** Actual inside the range. */
  hit: boolean;
  /** Miss as a share of the actual (relative metrics) or in its own units. */
  error: number;
}

interface MetricValues {
  eps: number;
  revenue: number;
  grossMargin: number;
  pipeline: number;
  attrition: number;
  charges: number;
}

export function metricValues(r: Pick<QuarterRecord, 'income' | 'pipelineValue'>, attrition: number): MetricValues {
  const i = r.income;
  return {
    eps: i.adjustedEps,
    revenue: i.revenue,
    grossMargin: i.grossProfit / Math.max(1, i.revenue),
    pipeline: r.pipelineValue,
    attrition,
    charges: i.restructuring + i.specialCharges + i.impairment,
  };
}

/**
 * Each exec's forecast of their number for the quarter about to be reported, made from the plan
 * (no luck), and scored against what happened. A strong exec is off by about what luck moves it;
 * a weak one by much more, and in the direction their traits lean.
 */
export function quarterForecasts(s: Session, decisions: Decisions, actual: MetricValues, team: Team = s.team): QuarterForecast[] {
  const plan = operateQuarter(s.state, decisions, zeroShocks(s.state.units.length), ENGINE);
  const truth = metricValues({ income: plan.income, pipelineValue: plan.pipelineValue }, actual.attrition);
  return ROLES.map((role) => {
    const e = team.seats[role];
    const m = QUARTER_METRIC[role];
    const t = truth[m.metric];
    const scale = m.relative ? Math.abs(t) : 1;
    const k = skillOf(e);
    const lean = leanOf(e);
    let bias = traitPull(e);
    if (role === 'chro' || role === 'gc') bias = -bias; // optimism here means fewer leavers, smaller charges
    const errSd = m.error * k * scale;
    const floor0 = m.metric === 'charges' || m.metric === 'attrition';
    const raw = t + lean * bias * m.error * scale + errSd * normalOf(`${s.seed}|qf|${s.quarter}|${role}|${e.id}`);
    const mid = floor0 ? Math.max(0, raw) : raw;
    const half = 1.28 * Math.sqrt((m.luck * scale) ** 2 + errSd ** 2);
    const lo = floor0 ? Math.max(0, mid - half) : mid - half;
    const a = actual[m.metric];
    return {
      role,
      execId: e.id,
      name: e.name,
      metric: m.metric,
      lo,
      mid,
      hi: mid + half,
      actual: a,
      // Judged as shown: $0.54 is inside "$0.54 to $0.59". A stock split doesn't change who was right.
      hit: (a >= lo && a <= mid + half) || [lo, mid + half].some((x) => (m.metric === 'eps' ? Math.round(100 * x) === Math.round(100 * a) : metricText(m.metric, x) === metricText(m.metric, a))),
      error: m.relative ? Math.abs(a - mid) / Math.max(1e-9, Math.abs(a)) : Math.abs(a - mid),
    };
  });
}

/** An exec's track record: forecasts in range, and the average miss. */
export function trackRecord(s: Pick<Session, 'history'>, execId: string): { n: number; hits: number; error: number; metric?: ForecastMetric } {
  const fs = s.history.flatMap((h) => h.forecasts ?? []).filter((f) => f.execId === execId);
  if (!fs.length) return { n: 0, hits: 0, error: 0 };
  return { n: fs.length, hits: fs.filter((f) => f.hit).length, error: fs.reduce((a, f) => a + f.error, 0) / fs.length, metric: fs[0]!.metric };
}

/** Leverage as the engine measures it (for tests). */
export const leverageOf = (s: Session) => (ttmEbitda(s.state) > 0 ? netDebt(s.state) / ttmEbitda(s.state) : 0);

export { ROLE_INFO };
