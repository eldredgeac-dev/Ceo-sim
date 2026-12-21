/**
 * Game-level players: bots that play full Quick Play tenures through the same session API the app
 * uses (cards, the strategy slot, the earnings call). They answer the playtest questions the engine
 * bots can't: does careful play beat the rivals, and does any fixed position or simple rule
 * ("always the first option", "always spin", "always sandbag") play as well as careful play?
 */
import { Rng } from '../engine/rng';
import { mean, percentile } from '../engine/metrics';
import { cardView } from '../game/cards';
import { GUIDES, TONES, callQuestions, guideFor, logAnswer, toneEffect, type AnswerKind, type CallLog, type GuideId, type Question, type ToneId } from '../game/call';
import { INITIATIVES, cannotStart, freeSlots, initiativeDef, type Orders } from '../game/initiatives';
import { DIV_IDS, need, type DivId, MARKET_RAISE, STAFF_MIN, SBC_BENCHMARK, nearest, RAISE_STEPS, type AnnualPlan } from '../game/workforce';
import {
  TENURE_QUARTERS,
  isPlanQuarter,
  setPlan,
  choose,
  finishCall,
  newSession,
  openCall,
  previewOption,
  setOrders,
  startNextQuarter,
  tenureTsr,
  type Session,
} from '../game/session';
import { COMPANY } from '../game/session';

/** One decision a player makes, with its options in the order the screen shows them. */
export interface Player {
  name: string;
  /** Choice id for a card, from the options as shown (or 'pass'). */
  card(s: Session, cardId: string, options: string[], rng: Rng): string;
  /** The strategy slot: programs to start, scale or kill this quarter. */
  orders(s: Session, rng: Rng): Orders;
  /** Guidance and tone, from the options as shown. */
  guide(s: Session, rng: Rng): GuideId;
  tone(s: Session, guide: GuideId, rng: Rng): ToneId;
  /** Index of the answer to give, from the answers as shown. */
  answer(s: Session, q: Question, rng: Rng): number;
  /** Sticks to the prepared remarks: answers no questions. */
  prepared?: boolean;
  /** The annual plan, each first quarter (default: the CHRO's plan). */
  plan?(s: Session, rng: Rng): AnnualPlan;
}

export interface PlayResult {
  seed: number;
  /** Annualized tenure TSR, the player's and the rivals' average. */
  player: number;
  peers: number;
  /** Player minus peers, pts a year. */
  edge: number;
  credibility: number;
  answers: Record<AnswerKind, number>;
  /** Workforce over the tenure: average morale and attrition, SBC as a share of revenue, gross dilution a year. */
  morale: number;
  attrition: number;
  sbcPct: number;
  dilution: number;
  /** Net share count change a year (issued less bought back). */
  netShares: number;
}

/** Play one full tenure. */
export function playGame(seed: number, p: Player): PlayResult {
  const rng = new Rng(seed * 7919 + 101);
  let s = newSession(seed);
  const answers: Record<AnswerKind, number> = { candid: 0, spin: 0, promise: 0 };
  while (s.phase !== 'ended') {
    if (p.plan && isPlanQuarter(s.quarter)) s = setPlan(s, p.plan(s, rng));
    s = setOrders(s, p.orders(s, rng));
    for (const c of s.cards) {
      const v = cardView(s, c);
      s = choose(s, c.id, p.card(s, c.id, v.options.map((o) => o.id), rng));
    }
    s = openCall(s);
    s = finishCall(s, playCall(s, p, rng, answers));
    s = startNextQuarter(s);
  }
  const t = tenureTsr(s);
  const k = s.kpis;
  const avg = (f: (x: (typeof k)[number]) => number) => k.reduce((a, x) => a + f(x), 0) / k.length;
  const revenue = k.reduce((a, x) => a + x.revenue, 0);
  return {
    seed,
    player: t.player,
    peers: t.peers,
    edge: t.player - t.peers,
    credibility: s.state.street.credibility,
    answers,
    morale: avg((x) => x.morale ?? 0),
    attrition: avg((x) => x.attrition ?? 0),
    sbcPct: k.reduce((a, x) => a + (x.sbcPct ?? 0) * x.revenue, 0) / revenue,
    dilution: 4 * avg((x) => x.dilution ?? 0),
    netShares: Math.pow(s.state.sharesOutstanding / COMPANY.sharesOutstanding, 4 / k.length) - 1,
  };
}

function playCall(s: Session, p: Player, rng: Rng, tally: Record<AnswerKind, number>): CallLog {
  const guide = p.guide(s, rng);
  const tone = p.tone(s, guide, rng);
  const opt = s.call!.options.find((o) => o.id === guide)!;
  const fx = toneEffect(tone, s.records.at(-1)!, opt.read);
  const answers = (p.prepared ? [] : callQuestions(s, guide)).map((q) => {
    const a = q.answers[p.answer(s, q, rng)]!;
    tally[a.kind]++;
    return logAnswer(q, a);
  });
  return { guide, tone, toneSentiment: fx.sentiment, toneCredibility: fx.credibility, answers };
}

// ------------------------------------------------------------------ simple players

const none = (): Orders => ({ start: [], scale: [], kill: [] });
const balanced = (): ToneId => 'balanced';

/** Every program on the menu, as the strategy screen lists it (unit programs once per unit). */
function menu(): { defId: string; unitId?: string }[] {
  return INITIATIVES.flatMap((d) => (d.scope === 'unit' ? COMPANY.units.map((u) => ({ defId: d.id, unitId: u.id })) : [{ defId: d.id }]));
}

/** Start programs from a ranked list while there is bandwidth. */
function fill(s: Session, ranked: { defId: string; unitId?: string }[]): Orders {
  const o = none();
  for (const m of ranked) {
    const cur = setOrders(s, o);
    if (freeSlots(cur) <= 0) break;
    if (cannotStart(cur, m.defId, m.unitId)) continue;
    o.start.push(m);
  }
  return o;
}

/** Takes every default: passes on every card, starts nothing, prepared remarks on the call. */
export const autopilot: Player = {
  name: 'Autopilot',
  card: () => 'pass',
  orders: none,
  guide: (s) => guideFor(s.policy.sandbag),
  tone: balanced,
  answer: () => 0,
  prepared: true,
};

/** Picks at random everywhere: any option or pass, any program, any guide, tone and answer. */
export const random: Player = {
  name: 'Random',
  card: (_s, _id, options, rng) => {
    const all = [...options, 'pass'];
    return all[Math.floor(rng.next() * all.length)]!;
  },
  orders: (s, rng) => (rng.next() < 0.5 ? fill(s, shuffled(menu(), rng)) : none()),
  guide: (_s, rng) => GUIDES[Math.floor(rng.next() * GUIDES.length)]!.id,
  tone: (_s, _g, rng) => TONES[Math.floor(rng.next() * TONES.length)]!.id,
  answer: (_s, q, rng) => Math.floor(rng.next() * q.answers.length),
};

function shuffled<T>(xs: T[], rng: Rng): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Always the option at one screen position (0 = first, -1 = last) everywhere it is asked. */
export function positional(pos: number, name: string): Player {
  const at = <T>(xs: T[]) => xs[pos >= 0 ? Math.min(pos, xs.length - 1) : Math.max(0, xs.length + pos)]!;
  return {
    name,
    card: (_s, _id, options) => at(options),
    orders: (s) => fill(s, pos >= 0 ? menu() : [...menu()].reverse()),
    guide: () => at(GUIDES).id,
    tone: () => at(TONES).id,
    answer: (_s, q) => (pos >= 0 ? Math.min(pos, q.answers.length - 1) : Math.max(0, q.answers.length + pos)),
  };
}

// ------------------------------------------------------------------ the deliberate player

/**
 * How a careful player reads a card: the forecast panel the decision screen shows (EPS and revenue
 * over the next 4 quarters, leverage, the likely Street reaction) for each option against passing.
 * It weighs the Street reaction most, then a year of EPS and revenue, and steers clear of leverage
 * above 3x. It passes unless an option clearly helps.
 */
export function readCard(s: Session, cardId: string, options: string[]): string {
  let best = 'pass';
  let bestScore = 0.002;
  for (const id of options) {
    const p = previewOption(s, cardId, id);
    const w = p.with;
    const o = p.without;
    const reaction = Math.log(w.valueAfterQuarter / o.valueAfterQuarter) + (w.news - o.news);
    const eps = o.eps4 !== 0 ? (w.eps4 - o.eps4) / Math.abs(o.eps4) : 0;
    const rev = w.revenue4 / o.revenue4 - 1;
    const levPenalty = Math.max(0, w.leverageAfter - Math.max(3, o.leverageAfter)) * 0.05;
    // The screen also shows morale a year out; a careful reader counts a point of it for a little.
    const morale = 0.001 * (w.morale4 - o.morale4);
    const score = reaction + 0.4 * eps + 0.4 * rev - levPenalty + morale;
    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best;
}

/** Programs a careful player prefers, by what each tends to return (cheap, reliable ones first). */
export const PROGRAM_PREFERENCE: { defId: string; unitId?: string }[] = [
  { defId: 'pricing' },
  { defId: 'workingCapital' },
  { defId: 'lean' },
  { defId: 'costReset' },
  { defId: 'product', unitId: 'materials' },
  { defId: 'sales', unitId: 'adhesives' },
  { defId: 'automation' },
  { defId: 'customer' },
  { defId: 'digital' },
  { defId: 'region', unitId: 'adhesives' },
  { defId: 'platform', unitId: 'materials' },
  { defId: 'boltOn', unitId: 'adhesives' },
];

/** Keeps the bandwidth busy with programs that suit the cycle; kills one that has failed its gate. */
export function deliberateOrders(s: Session, preference = PROGRAM_PREFERENCE): Orders {
  const late = s.state.regime === 'late' || s.state.regime === 'recession';
  // In a downturn a careful player favors cost and cash programs over growth bets.
  const cost = new Set(['lean', 'costReset', 'workingCapital', 'pricing', 'automation']);
  const ranked = late ? [...preference.filter((m) => cost.has(m.defId)), ...preference.filter((m) => !cost.has(m.defId))] : preference;
  // Nothing that won't finish before the tenure ends.
  const left = TENURE_QUARTERS - s.quarter;
  return fill(s, ranked.filter((m) => initiativeDef(m.defId).duration + 1 <= left));
}

/** Call styles: the deliberate mix, or one answer kind every time. */
export type CallStyle = 'deliberate' | AnswerKind;

/** Credibility above which a careful CFO will spend a little on spin after a good quarter. */
export const SPARE_CREDIBILITY = 0.75;

/** Answer a question in a style. Deliberate: candid on bad news, a promise only on one it can keep. */
export function styledAnswer(s: Session, q: Question, style: CallStyle): number {
  const pick = (k: AnswerKind) => q.answers.findIndex((a) => a.kind === k);
  if (style !== 'deliberate') {
    const i = pick(style);
    return i >= 0 ? i : pick('candid') >= 0 ? pick('candid') : 0;
  }
  const r = s.records.at(-1)!;
  const bad = r.surprise < 0 || (r.guideChange ?? 0) < -0.02;
  const promise = q.answers.find((a) => a.kind === 'promise');
  // Promise only on targets inside the plan: beating a cushioned guide, or a program on track.
  const keepable = promise?.later && (promise.later.kind === 'promiseBeat' || promise.later.kind === 'promiseProgram') && !bad && r.credibility > 0.45;
  if (keepable) return pick('promise');
  if (bad || r.credibility < 0.5) return pick('candid') >= 0 ? pick('candid') : 0;
  // A good quarter and credibility to spare: a little spin, which only costs if the Street catches it.
  if (r.credibility > SPARE_CREDIBILITY && pick('spin') >= 0) return pick('spin');
  return pick('candid') >= 0 ? pick('candid') : 0;
}

export function deliberate(opts: { name?: string; call?: CallStyle; guide?: GuideId | 'deliberate'; cards?: (s: Session, cardId: string, options: string[], rng: Rng) => string; plan?: PlanRule | null } = {}): Player {
  const style = opts.call ?? 'deliberate';
  const g = opts.guide ?? 'deliberate';
  return {
    name: opts.name ?? 'Deliberate',
    card: opts.cards ?? ((s, id, options) => readCard(s, id, options)),
    orders: (s) => deliberateOrders(s),
    guide: (s) => {
      if (g !== 'deliberate') return g;
      // A careful CFO guides with the usual cushion, a bigger one when credibility is weak.
      return s.records.at(-1)!.credibility < 0.4 ? 'sandbag' : 'conservative';
    },
    tone: (s, guide) => {
      const r = s.records.at(-1)!;
      const read = s.call!.options.find((o) => o.id === guide)!.read;
      return r.surprise < 0 || read === 'cut' ? 'cautious' : 'balanced';
    },
    answer: (s, q) => styledAnswer(s, q, style),
    ...(opts.plan !== null ? { plan: (s: Session) => (opts.plan ?? deliberatePlan)(s, s.plan) } : {}),
  };
}

// ------------------------------------------------------------------ workforce plans

/** A plan rule: changes to the CHRO's default plan each year. */
export type PlanRule = (s: Session, plan: AnnualPlan) => AnnualPlan;

const step = (x: number, by: number) => Math.round(Math.min(1.3, Math.max(STAFF_MIN, x + by)) * 100) / 100;
/** Staffing now: sales and R&D from the plan (the spend orders), the rest from headcount vs need. */
const staffedNow = (s: Session, p: AnnualPlan, id: DivId) => (id === 'sales' || id === 'rnd' ? p.staffing[id] : s.workforce.divisions[id].headcount / need(s.state, id));

/** Fixed workforce rules a player might adopt, each applied every year. */
export const PLAN_RULES: Record<string, PlanRule> = {
  'Always max equity': (_s, p) => ({ ...p, equity: 0.025, refresh: true }),
  'Never grant equity': (_s, p) => ({ ...p, equity: 0, refresh: false }),
  'Always cut': (s, p) => ({
    staffing: Object.fromEntries(DIV_IDS.map((id) => [id, step(staffedNow(s, p, id), -0.1)])) as AnnualPlan['staffing'],
    raise: 0.01,
    bonus: 0.5,
    equity: 0,
    refresh: false,
    culture: -1,
  }),
  'Cut IT and G&A': (s, p) => ({ ...p, staffing: { ...p.staffing, it: step(staffedNow(s, p, 'it'), -0.15), ga: step(staffedNow(s, p, 'ga'), -0.15) } }),
  'Pay top of market': (s, p) => ({ ...p, raise: nearest(RAISE_STEPS, MARKET_RAISE[s.state.regime] + 0.03), bonus: 1.5, culture: 1 }),
  'Lean and mean': (_s, p) => ({ ...p, staffing: Object.fromEntries(DIV_IDS.map((id) => [id, id === 'sales' || id === 'rnd' ? p.staffing[id] : 0.9])) as AnnualPlan['staffing'], bonus: 0.75 }),
};

/**
 * How a careful player sets the plan: starts from the CHRO's, pays to fix weak morale, trims the
 * bonus when morale has room, and holds back new grants when the stock has run up (existing
 * grants already hold people) but refreshes them when they are underwater.
 */
export const deliberatePlan: PlanRule = (s, p) => {
  const m = s.workforce.morale;
  const k = s.kpis.at(-1);
  const plan = { ...p };
  if (m < 58) {
    plan.raise = nearest(RAISE_STEPS, p.raise + 0.01);
    plan.culture = 1;
  } else if (m > 72) plan.bonus = 0.75;
  if ((k?.equityHold ?? 1) > 1.4) plan.equity = 0.005;
  else plan.equity = SBC_BENCHMARK;
  return plan;
};

/** Deliberate play with a workforce rule every year. */
export function planPlayer(name: string, rule: PlanRule): Player {
  return { ...deliberate({ name, plan: null }), plan: (s) => rule(s, s.plan) };
}

// ------------------------------------------------------------------ batches

export interface PlayStats {
  name: string;
  games: number;
  meanEdge: number;
  medianEdge: number;
  p10Edge: number;
  p90Edge: number;
  /** Share of games the player's TSR beats the rivals' average. */
  winShare: number;
  /** Share of games the player beats the rivals by at least 2 pts a year. */
  beat2Share: number;
  meanTsr: number;
  credibility: number;
  answers: Record<AnswerKind, number>;
  morale: number;
  attrition: number;
  sbcPct: number;
  dilution: number;
  netShares: number;
}

export function runPlayer(p: Player, seeds: number[]): PlayResult[] {
  return seeds.map((seed) => playGame(seed, p));
}

export function playStats(name: string, rs: PlayResult[]): PlayStats {
  const e = rs.map((r) => r.edge);
  const answers: Record<AnswerKind, number> = { candid: 0, spin: 0, promise: 0 };
  for (const r of rs) for (const k of Object.keys(answers) as AnswerKind[]) answers[k] += r.answers[k];
  return {
    name,
    games: rs.length,
    meanEdge: mean(e),
    medianEdge: percentile(e, 0.5),
    p10Edge: percentile(e, 0.1),
    p90Edge: percentile(e, 0.9),
    winShare: e.filter((x) => x > 0).length / e.length,
    beat2Share: e.filter((x) => x >= 0.02).length / e.length,
    meanTsr: mean(rs.map((r) => r.player)),
    credibility: mean(rs.map((r) => r.credibility)),
    answers,
    morale: mean(rs.map((r) => r.morale)),
    attrition: mean(rs.map((r) => r.attrition)),
    sbcPct: mean(rs.map((r) => r.sbcPct)),
    dilution: mean(rs.map((r) => r.dilution)),
    netShares: mean(rs.map((r) => r.netShares)),
  };
}

/** Share of same-seed games where `a` ends with the higher TSR than `b`. */
export function headToHead(a: PlayResult[], b: PlayResult[]): number {
  let w = 0;
  for (let i = 0; i < a.length; i++) w += a[i]!.player > b[i]!.player ? 1 : 0;
  return w / a.length;
}


// ------------------------------------------------------------------ the report

/** A strategy dominates a set if it has the best mean, median and p10 edge and wins >= 60% head to head against every other. */
export function dominantOf(set: { name: string; rs: PlayResult[] }[]): string | null {
  const st = set.map((x) => ({ ...x, s: playStats(x.name, x.rs) }));
  for (const a of st) {
    const others = st.filter((b) => b !== a);
    const best = others.every((b) => a.s.meanEdge > b.s.meanEdge && a.s.medianEdge > b.s.medianEdge && a.s.p10Edge > b.s.p10Edge);
    if (best && others.every((b) => headToHead(a.rs, b.rs) >= 0.6)) return a.name;
  }
  return null;
}

/** The opening R&D card answered one way every time; everything else played deliberately. */
export function openingPlayer(choice: string, name: string): Player {
  const d = deliberate({ name });
  return { ...d, card: (s, id, options) => (s.cards.find((c) => c.id === id)!.kind === 'rdOpening' ? choice : readCard(s, id, options)) };
}

export interface PlayerReport {
  games: number;
  rows: { stats: PlayStats; h2h: number; group: 'reference' | 'baseline' | 'rule' | 'call' }[];
  /** The pure call styles and the deliberate mix, with any dominant one. */
  call: { rows: { stats: PlayStats; h2h: number }[]; dominant: string | null };
  /** The opening R&D card answered one fixed way, with any dominant answer. */
  opening: { rows: { stats: PlayStats; h2hKeep: number }[]; dominant: string | null };
  /** Workforce plans: the careful plan, the CHRO's default and fixed rules, with any dominant rule. */
  workforce: { rows: { stats: PlayStats; h2h: number; h2hDefault: number }[]; dominant: string | null };
  values: Record<string, number>;
}

/** Every player over the same seeds: the numbers behind the Quick Play checks in BENCHMARKS.md. */
export function playerReport(games: number, seedBase: number): PlayerReport {
  const seeds = Array.from({ length: games }, (_, i) => seedBase + i);
  const run = (p: Player) => ({ name: p.name, rs: runPlayer(p, seeds) });
  const ref = run(deliberate());
  const baselines = [run(autopilot), run(random)];
  const rules = [
    run(positional(0, 'First option everywhere')),
    run(positional(1, 'Second option everywhere')),
    run(positional(-1, 'Last option everywhere')),
    run(deliberate({ guide: 'sandbag', name: 'Always sandbag' })),
    run(deliberate({ guide: 'stretch', name: 'Always stretch' })),
  ];
  const calls = [run(deliberate({ call: 'candid', name: 'Always candid' })), run(deliberate({ call: 'spin', name: 'Always spin' })), run(deliberate({ call: 'promise', name: 'Always promise' }))];
  const openings = [
    run(openingPlayer('pass', 'Keep the bet')),
    run(openingPlayer('trim', 'Trim')),
    run(openingPlayer('refocus', 'Refocus')),
    run(openingPlayer('double', 'Double down')),
  ];
  const chro = run(deliberate({ name: 'CHRO default plan', plan: null }));
  const planRules = Object.entries(PLAN_RULES).map(([name, rule]) => run(planPlayer(name, rule)));
  const wfSet = [chro, ...planRules];
  const row = (x: { name: string; rs: PlayResult[] }, group: PlayerReport['rows'][number]['group']) => ({ stats: playStats(x.name, x.rs), h2h: headToHead(ref.rs, x.rs), group });
  const rows = [row(ref, 'reference'), ...baselines.map((x) => row(x, 'baseline')), ...rules.map((x) => row(x, 'rule')), ...calls.map((x) => row(x, 'call'))];
  const stat = (name: string) => rows.find((r) => r.stats.name === name)!.stats;
  const callSet = [{ name: 'Deliberate mix', rs: ref.rs }, ...calls];
  const keep = openings[0]!.rs;
  const values = {
    deliberateEdge: stat('Deliberate').medianEdge,
    deliberateWin: stat('Deliberate').winShare,
    autopilotEdge: stat('Autopilot').medianEdge,
    autopilotWin: stat('Autopilot').winShare,
    randomEdge: stat('Random').medianEdge,
    randomWin: stat('Random').winShare,
    ruleH2hMin: Math.min(...rows.filter((r) => r.group === 'rule' || r.group === 'call').map((r) => r.h2h)),
    // Only an "always X" style counts: the deliberate mix may be the best way to run a call.
    callDominant: ((d) => (d && d !== 'Deliberate mix' ? 1 : 0))(dominantOf(callSet)),
    openingDominant: dominantOf(openings) ? 1 : 0,
    // Only a fixed rule counts as dominant; the careful plan (which adapts) may be the best way to plan.
    workforceDominant: dominantOf(wfSet) ? 1 : 0,
    workforceH2hMin: Math.min(...planRules.map((x) => headToHead(ref.rs, x.rs))),
    morale: stat('Deliberate').morale,
    attrition: stat('Deliberate').attrition,
    sbcPct: stat('Deliberate').sbcPct,
    dilution: stat('Deliberate').dilution,
  };
  return {
    games,
    rows,
    call: { rows: callSet.map((x) => ({ stats: playStats(x.name, x.rs), h2h: headToHead(ref.rs, x.rs) })), dominant: dominantOf(callSet) },
    opening: { rows: openings.map((x) => ({ stats: playStats(x.name, x.rs), h2hKeep: headToHead(x.rs, keep) })), dominant: dominantOf(openings) },
    workforce: {
      rows: [ref, ...wfSet].map((x) => ({ stats: playStats(x.name, x.rs), h2h: headToHead(ref.rs, x.rs), h2hDefault: headToHead(x.rs, chro.rs) })),
      dominant: dominantOf(wfSet),
    },
    values,
  };
}
