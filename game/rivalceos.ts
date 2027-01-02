/**
 * The people who run your rivals (design doc §9.4). Each has a style (data/rivals.ts) that sets what the company really does
 * (rivals.ts plays it), a memory of how you treated them, and a career: they get fired, retire, change companies, and turn up
 * elsewhere when you take their job.
 *
 * They plan moves against you: one at a time between all of them. Your team gets wind of it first (the better the leader, the
 * clearer the warning), and a quarter or two later it lands as the quarter's situation card (rivalcards.ts), or as an offer for
 * one of your leaders (raids.ts). Someone who likes you plans to work with you instead.
 *
 * Everything here follows from the seed, the quarter and the game so far, so a replay meets the same people and the same plans.
 */
import { BOSS_FIRST, BOSS_LAST, CAREERS, LEANS, MIND, PLANS, STYLES, STYLE_IDS, type BossStyle, type PlanKind } from '../data/rivals';
import { clamp, netDebt, ttmEbitda } from '../engine/metrics';
import { ROLE_INFO, firstName, hashOf, orderEffects, seat, uniformOf, type Role } from './execs';
import { unitShort } from './events';
import type { Offer } from './mna';
import { TARGET_BY_ID } from '../data/targets';
import { kinOf } from './units';
import { RAID_GAP } from './raids';
import { rivalSpec, rivalUnitRevenue, type Between, type Boss, type RivalState } from './rivals';
import { craft } from './skills';
import { grudgeOf } from './bosses';
import { lengthOf } from './session';
import type { CardState, Session } from './session';

export type Read = 'clear' | 'rough' | 'vague' | 'wrong';

/** What a rival is about to do to you (or offer you). */
export interface Plan {
  id: string;
  rivalId: string;
  kind: PlanKind;
  unitId: string;
  /** The quarter whose briefing first hints at it, and the one it lands in. */
  made: number;
  lands: number;
  /** Times your desk was too full for it. */
  waits: number;
  /** How well your team has read it, who did, and what they said. */
  read: Read;
  by: Role;
  says: string;
  /** What you did to bring it on. */
  why?: string;
}

/** The people side of the industry, kept next to the rivals themselves. */
export interface Rivalry {
  plan?: Plan;
  /** Nobody plans anything before this quarter. */
  rest: number;
  /** When each rival last made each kind of move. */
  last: Record<string, number>;
  /** CEOs out of a job who could turn up again. */
  pool: Boss[];
  /** What changed at the top, by the quarter whose briefing tells you. */
  news: { quarter: number; rivalId: string; text: string; tone: 'good' | 'bad' | 'neutral' }[];
}

const pickBy = <T,>(u: number, list: { x: T; w: number }[]): T | undefined => {
  let left = u * list.reduce((a, y) => a + y.w, 0);
  return (list.find((y) => (left -= y.w) < 0) ?? list.at(-1))?.x;
};

// ------------------------------------------------------------------ people

/** Someone new at the top, unlike the others in style and name. */
function newBoss(key: string, rivalId: string, sitting: Boss[], known: Boss[], quarter: number, settled: boolean): Boss {
  const taken = new Set(sitting.map((b) => b.style));
  const lean = settled ? (LEANS[rivalId] ?? {}) : {};
  const usual = STYLE_IDS.filter((id) => !taken.has(id)).map((id) => ({ x: id, w: lean[id] ?? (Object.keys(lean).length ? 0.001 : 1) }));
  const style = pickBy(uniformOf(`${key}|style`), usual)!;
  const names = [...sitting, ...known].map((b) => b.name);
  const free = (list: string[]) => list.filter((n) => !names.some((x) => x.split(' ').includes(n)));
  const [first, last] = [free(BOSS_FIRST), free(BOSS_LAST)];
  return {
    id: `b${hashOf(key) % 1e9}`,
    name: `${first[hashOf(`${key}|first`) % first.length]} ${last[hashOf(`${key}|last`) % last.length]}`,
    age: Math.round(settled ? 50 + 12 * uniformOf(`${key}|age`) : 44 + 12 * uniformOf(`${key}|age`)),
    style,
    skill: Math.round(44 + 36 * uniformOf(`${key}|skill`)),
    since: settled ? quarter - Math.ceil(16 * uniformOf(`${key}|since`)) : quarter,
    mind: 0,
  };
}

/** Put a CEO in charge of every rival that has none. The same game always gets the same ones. */
export function withBosses(seed: number, quarter: number, rivals: RivalState[]): RivalState[] {
  const sitting = rivals.flatMap((r) => (r.boss ? [r.boss] : []));
  // The companies with the strongest habits choose first.
  const order = Object.keys(LEANS);
  const rank = (r: RivalState) => (order.includes(r.id) ? order.indexOf(r.id) : order.length);
  const made: Record<string, Boss> = {};
  for (const r of [...rivals].sort((a, b) => rank(a) - rank(b))) {
    if (r.boss) continue;
    const b = newBoss(`${seed}|boss|${r.id}|${quarter}`, r.id, sitting, [], quarter, true);
    sitting.push((made[r.id] = b));
  }
  return rivals.map((r) => (r.boss ? r : { ...r, boss: made[r.id]!, past: r.past ?? [] }));
}

export const newRivalry = (quarter = 0): Rivalry => ({ rest: quarter + PLANS.from, last: {}, pool: [], news: [] });

/** A game whose rivals have CEOs, whatever it came from. */
export const withRivalry = (s: Session): Session => (s.rivalry ? s : { ...s, rivals: withBosses(s.seed, s.quarter, s.rivals), rivalry: newRivalry(s.quarter) });

// ------------------------------------------------------------------ what they remember

/** Something happened between you: they feel it now, and it stays on the record. */
export function remember(r: RivalState, x: Between): RivalState {
  if (!r.boss) return r;
  // Close to either end there is less left to win or lose.
  const room = x.v > 0 ? 1 - Math.max(0, r.boss.mind) / 100 : 1 + Math.min(0, r.boss.mind) / 100;
  return { ...r, boss: { ...r.boss, mind: clamp(r.boss.mind + x.v * room, -100, 100) }, past: [...(r.past ?? []), x].slice(-8) };
}

/** What each answer to a rival's card does to how they feel about you. {R} is the company. */
const AFTER: Record<string, Record<string, [v: number, text: string]>> = {
  rivalPrices: { match: [-5, 'You matched their price cut'], elsewhere: [-16, 'You went after their customers when they cut prices'], team: [15, 'You offered a supply deal in the middle of a price war'] },
  rivalProduct: { match: [-4, 'You answered their launch with your own'], elsewhere: [-15, 'You raided their other business while they launched'], team: [17, 'You paid fairly to license their product'] },
  rivalDeal: { match: [-6, 'You bought a maker they wanted next'], elsewhere: [-17, 'You took customers while they were busy with a deal'], team: [16, 'You became the first big customer of the company they bought'] },
  rivalEntry: { match: [-8, 'You fought to keep them out of your market'], elsewhere: [-18, 'You moved into their home market'], team: [18, 'You shared a plant with them'] },
  rivalCustomer: { match: [-5, 'You outbid them for a customer'], elsewhere: [-18, 'You went after their biggest account'], team: [16, 'You served a customer together'] },
  rivalPartner: { full: [14, 'You went into business together'], trial: [7, 'You tried a product together'], pass: [-5, 'You turned down their offer to work together'] },
  rivalStumbles: { blitz: [-16, 'You went after their customers when they stumbled'], hire: [-18, 'You hired their people when they stumbled'] },
};

/** Everything that happened between you and the rivals in the quarter being closed. */
function happened(s: Session, outcome: 'won' | 'lost' | 'votedDown' | undefined): { rivalId: string; x: Between }[] {
  const out: { rivalId: string; x: Between }[] = [];
  const add = (rivalId: string | undefined, v: number, text: string) => rivalId && out.push({ rivalId, x: { quarter: s.quarter, v, text } });
  for (const c of s.cards) {
    const a = AFTER[c.kind]?.[c.choice ?? 'pass'];
    if (a) add(c.rivalId, a[0], a[1]);
  }
  for (const n of s.notes) if (n.quarter === s.quarter && n.kind === 'rivalPact') add(n.rivalId, n.fired ? 16 : -6, n.fired ? 'Your work together paid off' : 'Your work together fell apart');
  const o = s.offer;
  if (o && outcome === 'won') {
    if (o.seller) add(o.seller, MIND.boughtFrom, `You bought ${o.name} from them`);
    else if (o.contested) add(o.rivalId, MIND.outbid, `You outbid them for ${o.name}`);
  }
  for (const x of orderEffects(s).from) add(x.rivalId, MIND.poached, 'You hired away one of their leaders');
  return out;
}

// ------------------------------------------------------------------ careers

/** A rival's return against the others over the last two years. */
function behind(r: RivalState, rivals: RivalState[]): number {
  const grew = (x: RivalState) => {
    const n = x.prices.length - 1;
    const from = Math.max(0, n - 8);
    return (x.prices[n]! * x.tsrUnits[n]!) / (x.prices[from]! * x.tsrUnits[from]!);
  };
  const others = rivals.filter((x) => x.id !== r.id);
  return others.length ? grew(r) / (others.reduce((a, x) => a + grew(x), 0) / others.length) - 1 : 0;
}

/** Someone for an empty top job: a CEO who is out of work, or somebody new. */
function successor(seed: number, r: RivalState, rivals: RivalState[], pool: Boss[], quarter: number): { boss: Boss; pool: Boss[] } {
  const key = `${seed}|boss|${r.id}|${quarter}`;
  const sitting = rivals.flatMap((x) => (x.boss && x.id !== r.id ? [x.boss] : []));
  const free = pool.filter((b) => b.from !== rivalSpec(r.id).short && b.age < CAREERS.retire - 2);
  if (free.length && uniformOf(`${key}|known`) < 0.55) {
    const b = free[hashOf(key) % free.length]!;
    return { boss: { ...b, since: quarter }, pool: pool.filter((x) => x.id !== b.id) };
  }
  const b = newBoss(key, r.id, [...sitting, ...(r.boss ? [r.boss] : [])], pool, quarter, false);
  return { boss: { ...b, mind: (r.boss?.mind ?? 0) * MIND.inherits }, pool };
}

/** Once a year, each board looks at its CEO. At most one job changes hands a year, so you can keep up with who is who. */
function reviews(seed: number, rivals: RivalState[], book: Rivalry, quarter: number): { rivals: RivalState[]; book: Rivalry } {
  if (quarter % 4 !== 0 || quarter < 4) return { rivals, book };
  let list = rivals.map((r) => (r.boss ? { ...r, boss: { ...r.boss, age: r.boss.age + 1 } } : r));
  let pool = book.pool.map((b) => ({ ...b, age: b.age + 1 }));
  const news: Rivalry['news'] = [];
  for (const r of [...list].sort((a, b) => behind(a, list) - behind(b, list))) {
    const b = r.boss;
    if (!b || news.length) continue;
    const luck = (x: string) => uniformOf(`${seed}|career|${quarter}|${r.id}|${x}`);
    const lag = behind(r, list);
    const held = quarter - b.since;
    const why =
      b.age >= CAREERS.retire && luck('retire') < 0.4 + 0.15 * (b.age - CAREERS.retire) ? 'retires'
      : held >= CAREERS.tenure && lag < -CAREERS.behind && luck('fired') < CAREERS.fired ? 'fired'
      : held >= CAREERS.tenure && lag > 0 && luck('leaves') < CAREERS.leaves * 2 ? 'leaves'
      : null;
    if (!why) continue;
    const name = rivalSpec(r.id).short;
    const next = successor(seed, r, list, pool, quarter);
    pool = why === 'retires' ? next.pool : [...next.pool, { ...b, from: name }].slice(-3);
    list = list.map((x) => (x.id === r.id ? { ...x, boss: next.boss } : x));
    const n = next.boss;
    const went = why === 'retires' ? `${b.name} retires from ${name}.` : why === 'fired' ? `${name} fires ${b.name} after two poor years.` : `${b.name} quits ${name}.`;
    const sort = STYLES[n.style].a;
    news.push({ quarter, rivalId: r.id, text: `${went} ${n.name}${n.from ? `, who used to run ${n.from},` : `, ${sort},`} takes over.${n.from ? ` Expect ${sort}.` : ''}`, tone: 'neutral' });
  }
  return { rivals: list, book: { ...book, pool, news: [...book.news, ...news].slice(-8) } };
}

/** You have taken a rival's top job: the one you replaced is out, and your old company needs somebody. */
export function bossesAfterMove(s: Session, seed: number, taken: string, rivals: RivalState[], oldId: string, back: number): { rivals: RivalState[]; rivalry?: Rivalry } {
  if (!s.rivalry) return { rivals };
  const was = s.rivals.find((r) => r.id === taken)!;
  const shift = (q: number) => q - back;
  const pool = s.rivalry.pool.map((b) => ({ ...b, since: shift(b.since) }));
  const out: Boss | null = was.boss ? { ...was.boss, from: rivalSpec(taken).short, since: shift(was.boss.since), mind: clamp(was.boss.mind - 25, -100, 100) } : null;
  const kept = rivals.map((r) => {
    const old = s.rivals.find((x) => x.id === r.id);
    return old?.boss && r.id !== oldId ? { ...r, boss: { ...old.boss, since: shift(old.boss.since) }, past: (old.past ?? []).map((x) => ({ ...x, quarter: shift(x.quarter) })) } : r;
  });
  const news: Rivalry['news'] = [];
  const mine = kept.find((r) => r.id === oldId)!;
  const name = rivalSpec(oldId).short;
  // Half the time the two of you have simply swapped desks.
  const swaps = out && out.age < CAREERS.retire && uniformOf(`${seed}|swap`) < 0.5;
  const next = swaps ? { boss: { ...out, since: 0 }, pool } : successor(seed, mine, kept, out ? [...pool, out] : pool, 0);
  const left = swaps || !out || next.boss.id === out.id || out.age >= CAREERS.retire ? next.pool.filter((b) => b.id !== out?.id) : next.pool;
  const b = next.boss;
  const same = out && b.id === out.id;
  news.push({ quarter: 0, rivalId: oldId, text: same ? `${b.name}, whose job you took, now runs ${name}, your old company.` : `${b.name}, ${STYLES[b.style].a}, takes over ${name}, your old company.`, tone: 'neutral' });
  const past: Between[] = same ? [{ quarter: 0, v: -25, text: `You took their job at ${rivalSpec(taken).short}` }] : [];
  return { rivals: kept.map((r) => (r.id === oldId ? { ...r, boss: b, past } : r)), rivalry: { rest: PLANS.from, last: {}, pool: left.slice(-3), news } };
}

// ------------------------------------------------------------------ plans

const ATTACKS = Object.keys(STYLES.steady.plans) as Exclude<PlanKind, 'partner'>[];
/** The card each plan lands as. */
export const CARD_OF: Record<PlanKind, string> = { prices: 'rivalPrices', product: 'rivalProduct', deal: 'rivalDeal', entry: 'rivalEntry', customer: 'rivalCustomer', leaders: 'raid', partner: 'rivalPartner' };
/** Who is best placed to hear of it. */
const HEARS: Record<PlanKind, Role> = { prices: 'cmo', product: 'cto', deal: 'cfo', entry: 'coo', customer: 'cmo', leaders: 'chro', partner: 'cfo' };

const DOES: Record<PlanKind, (u: string) => string> = {
  prices: (u) => `start a price war in ${u}`,
  product: (u) => `launch a product aimed at ${u}`,
  deal: (u) => `buy a company in ${u}’s business`,
  entry: (u) => `push into ${u}’s market`,
  customer: (u) => `go after one of ${u}’s biggest customers`,
  leaders: () => 'make one of your leaders an offer',
  partner: (u) => `offer to work with you in ${u}`,
};

/** How hard a rival leans toward attacking you: harder with a grudge, hardly at all when they trust you. */
const appetite = (b: Boss) => clamp(1 - b.mind / (b.mind > 0 ? 28 : 35), 0.05, 2.6);

/** Your units a move of this kind could be about, by how much is at stake. */
function targets(s: Session, r: RivalState, kind: PlanKind): { x: string; w: number }[] {
  const held = s.state.units.filter((u) => !u.gone);
  const biggest = Math.max(...r.state.units.map((u) => rivalUnitRevenue(r, u.id)), 1);
  return held.flatMap((u) => {
    const theirs = rivalUnitRevenue(r, u.id);
    const here = theirs / biggest;
    if (!theirs) return [];
    // You only enter a market you are small in, and only fight over price where you sell a lot.
    if (kind === 'entry' ? here > 0.45 : kind !== 'leaders' && here < 0.12) return [];
    return [{ x: u.id, w: u.quarterlyRevenue * (kind === 'entry' ? 1 : 0.3 + here) }];
  });
}

/** Whether they can pay for it. */
const canPay = (r: RivalState, kind: PlanKind) => {
  const e = ttmEbitda(r.state);
  const debt = e > 0 ? netDebt(r.state) / e : 9;
  return kind === 'deal' || kind === 'entry' ? debt < 3 : kind === 'prices' ? debt < 4 : true;
};

/** Who plans what next, if anyone does. */
function makePlan(s: Session, book: Rivalry): Plan | undefined {
  const q = s.quarter;
  const until = lengthOf(s);
  if (book.plan || q < book.rest || q > until - 3) return undefined;
  const list: { x: { r: RivalState; kind: PlanKind; units: { x: string; w: number }[] } | null; w: number }[] = [{ x: null, w: PLANS.idle }];
  for (const r of s.rivals) {
    const b = r.boss;
    if (!b) continue;
    for (const kind of [...ATTACKS, 'partner'] as PlanKind[]) {
      const last = book.last[`${r.id}|${kind}`] ?? book.last[kind];
      if (!canPay(r, kind) || (last !== undefined && q - last < PLANS.again)) continue;
      if (kind === 'leaders' && q + 1 - (s.dealt.raid ?? -99) < RAID_GAP + 1) continue;
      const w = kind === 'partner' ? (b.mind >= MIND.friend ? 2 + 3 * STYLES[b.style].teams : 0) : STYLES[b.style].plans[kind] * appetite(b);
      const units = targets(s, r, kind);
      if (w > 0 && units.length) list.push({ x: { r, kind, units }, w });
    }
  }
  const key = `${s.seed}|plan|${q}`;
  const x = pickBy(uniformOf(key), list);
  if (!x) return undefined;
  const why = x.kind === 'partner' ? undefined : grudgeOf(x.r);
  const plan: Plan = { id: `${q}-${x.r.id}-${x.kind}`, rivalId: x.r.id, kind: x.kind, unitId: pickBy(uniformOf(`${key}|unit`), x.units)!, made: q, lands: q + (uniformOf(`${key}|when`) < 0.55 ? 1 : 2), waits: 0, read: 'vague', by: HEARS[x.kind], says: '', ...(why ? { why } : {}) };
  return readPlan(s, plan, true);
}

const RANK: Record<Read, number> = { wrong: 0, vague: 0, rough: 1, clear: 2 };
/** What your team makes of it this quarter. Another quarter gives them another look, and they keep the better one. */
function readPlan(s: Session, p: Plan, first = false): Plan {
  const e = seat(s, p.by);
  const skill = s.neutralTeam ? 60 : e.interim ? 35 : craft(e);
  const u = uniformOf(`${s.seed}|hint|${p.id}|${s.quarter}`);
  const clear = clamp((skill - 42) / 50, 0.03, 0.85);
  const rough = (1 - clear) * clamp((skill - 25) / 60, 0.2, 0.75);
  const read: Read = u < clear ? 'clear' : u < clear + rough ? 'rough' : u < 1 - clamp((66 - skill) / 70, 0, 0.35) * (1 - clear - rough) ? 'vague' : 'wrong';
  if (!first && RANK[read] <= RANK[p.read]) return p;
  const who = e.interim ? 'Your stand-in' : firstName(e);
  const role = e.interim ? ` ${ROLE_INFO[p.by].title}` : `, your ${ROLE_INFO[p.by].title},`;
  const name = rivalSpec(p.rivalId).short;
  const unit = unitShort(p.unitId);
  const when = p.lands - s.quarter <= 1 ? 'next quarter' : 'within two quarters';
  const others = s.rivals.filter((r) => r.id !== p.rivalId);
  const other = others[hashOf(`${p.id}|other`) % Math.max(1, others.length)] ?? s.rivals[0]!;
  const else_ = ATTACKS.filter((k) => k !== p.kind)[hashOf(`${p.id}|else`) % (ATTACKS.length - 1)]!;
  const says = {
    clear: `${who}${role} has it from two people: ${name} will ${DOES[p.kind](unit)} ${when}.`,
    rough: p.kind === 'leaders' ? `${who}${role} hears that ${name} has been asking about your people.` : p.kind === 'partner' ? `${who}${role} hears that ${name} has been saying good things about you.` : `${who}${role} hears that ${name} is preparing something in ${unit}, but not what.`,
    vague: `${who}${role} thinks a rival is up to something, and can’t say who or what.`,
    wrong: `${who}${role} has heard a rumor that ${rivalSpec(other.id).short} may ${DOES[else_](unit)}.`,
  }[read];
  return { ...p, read, says };
}

/** The plan that lands this quarter, if one does. */
export const planDue = (s: Session): Plan | undefined => (s.rivalry?.plan && s.rivalry.plan.lands <= s.quarter && s.state.units.some((u) => u.id === s.rivalry!.plan!.unitId && !u.gone) ? s.rivalry.plan : undefined);
/** What your team is telling you about what comes next, if there is anything to tell. */
export const hintNow = (s: Session): Plan | undefined => (s.rivalry?.plan && s.rivalry.plan.lands > s.quarter ? s.rivalry.plan : undefined);

/** Once a quarter's cards are dealt: the plan has landed, waits for room on your desk, or is dropped. */
export function settlePlan(s: Session): Session {
  const book = s.rivalry;
  const p = book?.plan;
  if (!book) return s;
  const hit = s.cards.find((c) => c.rival && Object.values(CARD_OF).includes(c.kind));
  if (hit) {
    const kind = (Object.keys(CARD_OF) as PlanKind[]).find((k) => CARD_OF[k] === hit.kind)!;
    const { plan: _plan, ...rest } = book;
    // An offer for one of your leaders can also come without a plan: that leaves a plan where it is.
    if (!hit.planned) return p ? { ...s, rivalry: { ...book, plan: { ...p, lands: Math.max(p.lands, s.quarter + 1) } } } : s;
    return { ...s, rivalry: { ...rest, rest: s.quarter + PLANS.rest, last: { ...book.last, [`${hit.rivalId}|${kind}`]: s.quarter, [kind]: s.quarter } } };
  }
  if (!p) return s;
  if (p.lands > s.quarter) return s;
  const { plan: _plan, ...rest } = book;
  const gone = s.state.units.find((u) => u.id === p.unitId)?.gone;
  if (gone || p.waits >= PLANS.waits) return { ...s, rivalry: { ...rest, rest: s.quarter + PLANS.rest } };
  return { ...s, rivalry: { ...book, plan: { ...p, waits: p.waits + 1, lands: s.quarter + 1 } } };
}

// ------------------------------------------------------------------ the quarter

/** What the quarter just closed did to the people who run your rivals. `closed` is the game after it. */
export function stepRivalry(s: Session, closed: Session, outcome: 'won' | 'lost' | 'votedDown' | undefined): Session {
  if (!s.rivalry) return closed;
  let rivals = closed.rivals.map((r) => (r.boss ? { ...r, boss: { ...r.boss, mind: r.boss.mind * MIND.fade } } : r));
  for (const { rivalId, x } of happened(s, outcome)) rivals = rivals.map((r) => (r.id === rivalId ? remember(r, x) : r));
  const y = reviews(s.seed, rivals, closed.rivalry ?? s.rivalry, closed.quarter);
  const next = { ...closed, rivals: y.rivals, rivalry: y.book };
  // A plan goes with the person who made it.
  let plan = y.book.plan && y.rivals.find((r) => r.id === y.book.plan!.rivalId)?.boss?.id === s.rivals.find((r) => r.id === y.book.plan!.rivalId)?.boss?.id ? readPlan(next, y.book.plan) : undefined;
  const { plan: _was, ...book } = y.book;
  plan ??= makePlan(next, book);
  return { ...next, rivalry: { ...book, ...(plan ? { plan } : {}) } };
}

// ------------------------------------------------------------------ deals

/** A company for sale can belong to a rival who trusts you, and one with a grudge turns up to bid against you. */
export function rivalsAtTheTable(s: Session, o: Offer): Offer {
  if (!s.rivalry) return o;
  const known = s.rivals.filter((r) => r.boss);
  const kin = kinOf(o.unitId);
  const strange = !!o.own && !!TARGET_BY_ID[o.own]?.industry;
  const friend = [...known].filter((r) => r.boss!.mind >= MIND.friend && rivalUnitRevenue(r, kin) > 2.5 * o.revenue).sort((a, b) => b.boss!.mind - a.boss!.mind)[0];
  if (friend && !strange && o.size !== 'transform' && uniformOf(`${s.seed}|sells|${s.quarter}`) < 0.65) {
    const { contested: _c, ...rest } = o;
    const other = known.find((r) => r.id !== friend.id) ?? friend;
    const step = o.size === 'tuckIn' ? 5 : 50;
    const fine = step * (o.fine ?? 1);
    return { ...rest, rivalId: other.id, seller: friend.id, ask: Math.max(fine, Math.round((0.92 * o.ask) / fine) * fine), premium: (1 + o.premium) * 0.92 - 1 };
  }
  const sore = [...known].filter((r) => r.boss!.mind <= MIND.grudge).sort((a, b) => a.boss!.mind - b.boss!.mind)[0];
  if (sore && (o.contested || uniformOf(`${s.seed}|spite|${s.quarter}`) < 0.3)) return { ...o, rivalId: sore.id, contested: true };
  return o;
}

/** Whether a card is one of a rival's planned moves. */
export const isRivalCard = (c: Pick<CardState, 'kind'>) => c.kind in AFTER && c.kind !== 'rivalStumbles';
