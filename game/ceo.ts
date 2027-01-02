/**
 * You (design doc §8): what your skills, perks and reputation change, and what you can pick. The numbers are in data/ceo.ts, and what you
 * learn from a quarter in lessons.ts. A game without a chief executive's own record (`ceo`) plays as one with an ordinary one in charge.
 * Skills change the business, so each quarter's log keeps them and a replay runs with the ones you had then.
 */
import { BACKGROUNDS, COST_PROGRAMS, FADE, LABELS, NAME_RAISE, NEUTRAL, PAR, PEOPLE_PROGRAMS, PERKS, PERK_EVERY, SKILLS, SKILL_IDS, SKILL_LEVERS, backgroundOf, isMultiple, labelOf, perkOf, type BackgroundId, type CeoSkills, type Deed, type LabelId, type Levers, type Perk, type PerkId, type SkillId } from '../data/ceo';
import type { StreetParams } from '../engine/types';
import type { Session } from './session';

export interface PerkPick {
  id: PerkId;
  /** The quarter of your career you picked it in. */
  at: number;
}
/** What plays: all a replay needs to know about you. */
export interface Ceo {
  skills: CeoSkills;
  perks: PerkPick[];
  labels: LabelId[];
}
/** Something you did, what it taught you and what it says about you. */
export interface Lesson {
  /** The quarter of your career, and the company. */
  at: number;
  ticker: string;
  text: string;
  /** False: a mistake. They teach as well. */
  good: boolean;
  skill?: SkillId;
  points?: number;
  deed?: Deed;
  size?: number;
}
/** The rest of your file: only the page and your reputation read it. */
export interface CeoFile {
  background: BackgroundId;
  log: Lesson[];
  /** What other boards think of you, 0 to 100 (career.ts), at your last year-end. */
  name: number;
  /** The company you run was in trouble when you took it over. */
  rescue?: boolean;
  /** Worked out from a game saved before there were skills. */
  rebuilt?: boolean;
}

const r1 = (x: number) => Math.round(10 * x) / 10;
/** Quarters into your career, this job's included. */
export const careerQuarter = (s: Pick<Session, 'career' | 'quarter'>): number => (s.career?.before ?? 0) + s.quarter;

export const newCeo = (background: BackgroundId): { ceo: Ceo; ceoFile: CeoFile } => ({ ceo: { skills: { ...backgroundOf(background).skills }, perks: [], labels: [] }, ceoFile: { background, log: [], name: 50 } });
/** The background a career starts with unless you pick one. */
export const usualBackground = (seed: number): BackgroundId => BACKGROUNDS[Math.abs(seed) % BACKGROUNDS.length]!.id;

// ------------------------------------------------------------------ what you change

const known = new WeakMap<Ceo, Levers>();
/** Everything your skills, perks and reputation move, multiplied and added up. */
export function levers(s: { ceo?: Ceo }): Levers {
  const c = s.ceo;
  if (!c) return NEUTRAL;
  const had = known.get(c);
  if (had) return had;
  const out: Levers = { ...NEUTRAL };
  for (const id of SKILL_IDS) for (const [k, v] of Object.entries(SKILL_LEVERS[id]) as [keyof Levers, number][]) out[k] += (v * (c.skills[id] - PAR)) / PAR;
  for (const from of [...c.perks.map((p) => perkOf(p.id).levers), ...c.labels.map((l) => labelOf(l).levers)])
    for (const [k, v] of Object.entries(from) as [keyof Levers, number][]) out[k] = isMultiple(k) ? out[k] * v : out[k] + v;
  known.set(c, out);
  return out;
}

export type ProgramKind = 'cost' | 'growth' | 'people';
export const kindOfProgram = (defId: string): ProgramKind => (COST_PROGRAMS.includes(defId) ? 'cost' : PEOPLE_PROGRAMS.includes(defId) ? 'people' : 'growth');
/** What you do to a program's odds of failing, to what it pays and to what it costs. */
export const programRisk = (s: { ceo?: Ceo }, defId: string): number => ({ cost: levers(s).costRisk, growth: levers(s).growthRisk, people: 1 })[kindOfProgram(defId)];
export const programPay = (s: { ceo?: Ceo }, defId: string): number => ({ cost: levers(s).costPay, growth: levers(s).growthPay, people: 1 })[kindOfProgram(defId)];
export const programCost = (s: { ceo?: Ceo }, defId: string): number => levers(s).programCost * (kindOfProgram(defId) === 'growth' ? levers(s).growthCost : 1);

/** The Street as it treats you: what a good or a bad quarter does to your credibility. */
export function streetFor(s: { ceo?: Ceo }, sp: StreetParams): StreetParams {
  const { trustUp: up, trustDown: down } = levers(s);
  if (up === 1 && down === 1) return sp;
  return { ...sp, credibilityBeat: sp.credibilityBeat * up, credibilityGoodCall: sp.credibilityGoodCall * up, credibilityMissRate: sp.credibilityMissRate * down, credibilityMissMax: sp.credibilityMissMax * down, credibilityFalseAlarm: sp.credibilityFalseAlarm * down };
}

// ------------------------------------------------------------------ skills, in words

export const levelName = (x: number): string => (x < 35 ? 'Weak' : x < 50 ? 'Learning' : x < 65 ? 'Solid' : x < 80 ? 'Strong' : 'Expert');

const share = (x: number, more: string, less: string) => `${Math.round(Math.abs(100 * (x - 1)))}% ${x >= 1 ? more : less}`;
const some = (x: number) => Math.round(100 * Math.abs(x - 1)) > 0;
/** What a skill does for you now, in a sentence. */
export function skillEffect(id: SkillId, x: number): string {
  const at = (v: number) => 1 + (v * (x - PAR)) / PAR;
  const n = (v: number) => Math.round(Math.abs((v * (x - PAR)) / PAR));
  const p = SKILL_LEVERS[id];
  const even = { ops: 'Cost programs and trouble go as they would for anyone.', ir: 'The Street treats you like any other CEO.', growth: 'Growth programs go as they would for anyone.', people: 'People treat you like any other boss.' }[id];
  switch (id) {
    case 'ops':
      return some(at(p.costPay!)) ? `Cost programs fail ${share(at(p.costRisk!), 'more', 'less')} often and pay ${share(at(p.costPay!), 'more', 'less')}. Trouble hits ${share(at(p.trouble!), 'harder', 'softer')}.` : even;
    case 'ir':
      return some(at(p.trustUp!)) ? `Good results win ${share(at(p.trustUp!), 'more', 'less')} credibility. Misses cost ${share(at(p.trustDown!), 'more', 'less')}.` : even;
    case 'growth':
      return some(at(p.growthPay!)) ? `Growth programs fail ${share(at(p.growthRisk!), 'more', 'less')} often and pay ${share(at(p.growthPay!), 'more', 'less')}. New ventures get ${x >= PAR ? 'better' : 'worse'} odds too.` : even;
    case 'people':
      return n(p.morale!) ? `Morale is ${n(p.morale!)} point${n(p.morale!) === 1 ? '' : 's'} ${x >= PAR ? 'higher' : 'lower'}, your leaders are ${x >= PAR ? 'more' : 'less'} loyal, and candidates are ${n(p.recruits!)} point${n(p.recruits!) === 1 ? '' : 's'} ${x >= PAR ? 'better' : 'worse'}.` : n(p.loyalty!) ? `Your leaders are a little ${x >= PAR ? 'more' : 'less'} loyal. Morale and candidates are what anyone would get.` : even;
  }
}

export interface Raised {
  text: string;
  points: number;
  times: number;
  good: boolean;
  /** The last time. */
  at: number;
  ticker: string;
}
/** What raised a skill, the biggest first. The same kind of thing is counted together. */
export function raisedBy(f: CeoFile, id: SkillId): Raised[] {
  const by = new Map<string, Raised>();
  for (const l of f.log) {
    if (l.skill !== id || !l.points) continue;
    const had = by.get(l.text);
    by.set(l.text, { text: l.text, points: r1((had?.points ?? 0) + l.points), times: (had?.times ?? 0) + 1, good: l.good, at: l.at, ticker: l.ticker });
  }
  return [...by.values()].sort((a, b) => b.points - a.points);
}
/** What the last quarter taught you, by skill. */
export function learnedNow(s: Session): { skill: SkillId; points: number; from: string }[] {
  const at = careerQuarter(s) - 1;
  const now = (s.ceoFile?.log ?? []).filter((l) => l.at === at && l.skill && l.points);
  return SKILL_IDS.flatMap((skill) => {
    const mine = now.filter((l) => l.skill === skill).sort((a, b) => b.points! - a.points!);
    return mine.length ? [{ skill, points: r1(mine.reduce((a, l) => a + l.points!, 0)), from: mine[0]!.text }] : [];
  }).sort((a, b) => b.points - a.points);
}

// ------------------------------------------------------------------ reputation

/** How much of a deed is on your record by now: each fades with the years. */
export const deedsOf = (f: Pick<CeoFile, 'log'>, deed: Deed, now: number): number => f.log.reduce((a, l) => a + (l.deed === deed ? (l.size ?? 1) * Math.pow(FADE, Math.max(0, now - l.at) / 4) : 0), 0);

/** You are known for one of these only when it clearly beats the other. A kept promise is the norm, so it takes 3.5 of them to outweigh a broken one. */
const RIVALS: Partial<Record<Deed, Deed>> = { cost: 'growth', growth: 'cost', kept: 'broken', broken: 'kept', people: 'harsh', harsh: 'people' };
const LEAD: Partial<Record<Deed, number>> = { cost: 1.15, growth: 1.15, kept: 3.5, broken: 0.6, people: 1.2, harsh: 0.8 };

/** The labels your record has earned by now. One you have is slower to lose than it was to earn. */
export function labelsNow(f: Pick<CeoFile, 'log'>, had: LabelId[], now: number): LabelId[] {
  return LABELS.filter((l) => {
    const keep = had.includes(l.id);
    const x = deedsOf(f, l.deed, now);
    const against = RIVALS[l.deed] ? LEAD[l.deed]! * deedsOf(f, RIVALS[l.deed]!, now) : 0;
    return x >= l.at * (keep ? 0.7 : 1) - 1e-9 && x >= against * (keep ? 0.85 : 1);
  }).map((l) => l.id);
}
/** What a label rests on, newest first. */
export const evidence = (f: CeoFile, id: LabelId): Lesson[] => f.log.filter((l) => l.deed === labelOf(id).deed).reverse();

/** How strong your name is, 0 to 1: how you did against rivals, and what you are known for. */
export function nameStrength(s: Pick<Session, 'ceo' | 'ceoFile'>): number {
  if (!s.ceo || !s.ceoFile) return 0;
  const good = s.ceo.labels.filter((l) => labelOf(l).good).length;
  const bad = s.ceo.labels.length - good;
  return Math.min(1, Math.max(0, (s.ceoFile.name - 50) / 50 + 0.25 * good - 0.25 * bad));
}
/** What your name and your perks add to the board's goals this year: points of growth and margin, and a share of EPS. */
export function expected(s: Pick<Session, 'ceo' | 'ceoFile'>): { sales: number; margin: number; eps: number } {
  const k = nameStrength(s);
  const l = levers(s);
  return { sales: NAME_RAISE.sales * k + l.sales, margin: NAME_RAISE.margin * k + l.margin, eps: NAME_RAISE.eps * k + l.eps };
}
/** What a new board makes of your labels: points of confidence, and credibility with the Street. */
export const arrives = (c?: Ceo): { confidence: number; trust: number } => (c?.labels ?? []).reduce((a, l) => ({ confidence: a.confidence + (labelOf(l).confidence ?? 0), trust: a.trust + (labelOf(l).trust ?? 0) }), { confidence: 0, trust: 0 });

// ------------------------------------------------------------------ perks

/** Perks you have picked before today. */
const before = (s: Session): PerkPick[] => (s.ceo?.perks ?? []).filter((p) => p.at < careerQuarter(s));
/** Picks your career has earned by now. */
export const picksEarned = (at: number): number => Math.floor(at / PERK_EVERY);
/** You can pick a perk now: in a first quarter, when one is owed. You can change it until you report. */
export const perkOpen = (s: Session): boolean => !!s.ceo && !!s.ceoFile && s.phase === 'briefing' && s.quarter % 4 === 0 && before(s).length < picksEarned(careerQuarter(s));
/** Today's pick, if you have made it. */
export const perkPicked = (s: Session): PerkId | null => s.ceo?.perks.find((p) => p.at === careerQuarter(s))?.id ?? null;
/** When the next pick comes, in quarters of your career. */
export const nextPerk = (s: Session): number => PERK_EVERY * Math.max(before(s).length + 1, Math.ceil((careerQuarter(s) + (perkPicked(s) ? 1 : 0)) / PERK_EVERY));

const noise = (key: string): number => {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

export interface PerkOffer {
  perk: Perk;
  /** Why this one fits you. */
  why: string;
}
const BECAUSE: Record<Deed, string> = { cost: 'you have cut costs', growth: 'you have built new things', empire: 'you have bought companies', turnaround: 'you have turned a company around', kept: 'you keep your promises', broken: 'you have missed your numbers', people: 'people stay with you', harsh: 'people have left you', overpaid: 'your deals have gone wrong', fired: 'you have been let go', quit: 'you have walked out' };
/** The three on offer: two that fit your record best, give or take, and one of another kind. */
export function perkOffers(s: Session): PerkOffer[] {
  if (!perkOpen(s)) return [];
  const now = careerQuarter(s);
  const had = before(s).map((p) => p.id);
  const f = s.ceoFile!;
  const pool = PERKS.filter((p) => !had.includes(p.id) && !(p.not && had.includes(p.not))).map((p) => {
    const why = (Object.entries(p.fits) as [Deed, number][]).map(([d, k]) => ({ d, v: k * Math.min(3, deedsOf(f, d, now)) })).sort((a, b) => b.v - a.v)[0];
    const skill = (s.ceo!.skills[p.skill] - PAR) / 20;
    return { perk: p, v: (why?.v ?? 0) + 0.5 * skill + 1.2 * noise(`${f.background}|${s.seed}|${now}|${p.id}`), because: why && why.v > 0.6 ? why.d : null, skill };
  }).sort((a, b) => b.v - a.v);
  const out = [pool[0]!];
  // No two that rule each other out, and not all from one skill.
  const next = pool.find((p) => p !== out[0] && p.perk.not !== out[0]!.perk.id);
  if (next) out.push(next);
  const third = pool.find((p) => !out.includes(p) && out.every((o) => p.perk.not !== o.perk.id) && (out[0]!.perk.skill !== out[1]?.perk.skill || p.perk.skill !== out[0]!.perk.skill));
  if (third) out.push(third);
  return out.map((o) => ({ perk: o.perk, why: o.because ? `Fits: ${BECAUSE[o.because]}.` : o.skill > 0 ? `Fits: ${SKILLS[o.perk.skill].short} is a strength of yours.` : `A new side: ${SKILLS[o.perk.skill].short}.` }));
}

/** Pick a perk, or change today's pick. It works from this quarter. */
export function setPerk(s: Session, id: PerkId): Session {
  if (!perkOffers(s).some((o) => o.perk.id === id)) return s;
  return { ...s, ceo: { ...s.ceo!, perks: [...before(s), { id, at: careerQuarter(s) }] } };
}
