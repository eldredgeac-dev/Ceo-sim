/**
 * What a quarter teaches you and what it says about you (design doc §8). Worked out from the quarter's log, so a game saved before there
 * were skills gets them from what was done in it. What your team decided for you teaches you nothing; a mistake teaches less than a win.
 */
import { BACKGROUNDS, LEARN, PAR, RESCUES, SKILL_IDS, backgroundOf, type BackgroundId, type CeoSkills, type Deed, type SkillId } from '../data/ceo';
import { mean } from '../engine/metrics';
import { standing } from './career';
import { careerQuarter, kindOfProgram, labelsNow, type Ceo, type CeoFile, type Lesson } from './ceo';
import { categoryOf, isCore } from './cards';
import { programOf } from './initiatives';
import { growthOf, marginOf } from './industry';
import { pointsSoFar } from './restated';
import { rivalMean, rivalTsr } from './rivals';
import type { Session } from './session';
import { unitDef } from './units';
import { isVenture } from './ventures';

const CARD_SKILL: Record<string, SkillId> = { customers: 'growth', supply: 'ops', people: 'people', product: 'growth', competitors: 'growth', legal: 'ops', finance: 'ir', opportunity: 'growth' };
const CORE_SKILL: Record<string, SkillId> = { pricing: 'ops', restructure: 'ops', rdBudget: 'growth', salesForce: 'growth' };
const CARD_TEXT: Record<SkillId, string> = { ops: 'Calls you made on plants, supply and trouble', ir: 'Calls you made on money and investors', growth: 'Calls you made on customers and products', people: 'Calls you made on people' };

type Found = Omit<Lesson, 'at' | 'ticker' | 'points'> & { points?: number };

/** Everything quarter `q` of this job taught you, before what you already know makes it count for less. */
function foundIn(s: Session, q: number, job: { rescue?: boolean; rescued: boolean }): Found[] {
  const out: Found[] = [];
  const add = (text: string, good: boolean, skill?: SkillId, points?: number, deed?: Deed, size?: number) => out.push({ text, good, ...(skill ? { skill, points } : {}), ...(deed ? { deed, size } : {}) });
  const h = s.history[q];
  const r = s.records[q];
  if (!h || !r) return out;

  // The calls you made yourself.
  const calls: Partial<Record<SkillId, number>> = {};
  for (const c of h.cards) {
    if (c.by || !c.choice || c.choice === 'pass') continue;
    const k = c.camp ? 'ir' : (isCore(c.kind) ? CORE_SKILL[c.kind] : c.kind === 'earlyWarning' ? 'ops' : CARD_SKILL[categoryOf(c.kind) ?? '']) ?? 'growth';
    calls[k] = (calls[k] ?? 0) + 1;
  }
  for (const [k, n] of Object.entries(calls) as [SkillId, number][]) add(CARD_TEXT[k], true, k, LEARN.call * n);

  // Programs you started.
  for (const a of s.initiatives) {
    if (a.ended !== q || a.by || a.status === 'killed' || a.status === 'running') continue;
    const name = programOf(a).name;
    const at = a.unitId ? `, ${unitDef(a.unitId)?.short ?? a.unitId}` : '';
    const kind = kindOfProgram(a.defId);
    const skill: SkillId = kind === 'cost' ? 'ops' : kind === 'people' ? 'people' : 'growth';
    const big = isVenture(a.defId);
    if (a.status === 'failed') add(`${name}${at}: it failed`, false, skill, big ? LEARN.ventureFailed : LEARN.programFailed);
    else add(`${name}${at}: it worked`, true, skill, big ? LEARN.venture : LEARN.program, a.defId === 'boltOn' ? 'empire' : kind, big ? 1.5 : a.defId === 'costReset' ? 0.9 : 0.5);
  }

  // The Street.
  if (r.surprise >= 0.01) add('Beat the Street', true, 'ir', LEARN.beat, 'kept', 0.1);
  else if (r.surprise < -0.01) add('Missed the Street, and had to explain it', false, 'ir', LEARN.miss, 'broken', 0.35 * (r.missShare ?? 1));
  for (const g of s.guideResults) {
    if (g.quarter !== q) continue;
    if (g.hit >= 0) add('Made your full-year guide', true, 'ir', LEARN.guide, 'kept', g.cut ? 0 : 0.6);
    else add('Missed your full-year guide', false, 'ir', LEARN.guideMissed, 'broken', g.share);
  }
  for (const d of s.day?.results ?? []) {
    if (d.quarter !== q) continue;
    const hits = d.targets.filter((t) => t.hit).length;
    const missed = d.targets.length - hits;
    if (hits) add('Hit Investor Day targets', true, 'ir', LEARN.target * hits, 'kept', 0.4 * hits);
    if (missed) add('Missed Investor Day targets', false, 'ir', 0.5 * LEARN.target * missed, 'broken', 0.4 * missed);
  }
  for (const c of s.campLog ?? []) if (c.until === q) add(c.side === 'bid' ? 'Dealt with a bid for the company' : 'Dealt with an activist', true, 'ir', LEARN.campaign);

  // Deals.
  for (const d of s.deals) {
    if (!d.whole || d.quarter !== q) continue;
    const size = h.offer?.size ?? 'tuckIn';
    add(`Bought ${d.whole.name}`, true, 'growth', LEARN.deal, 'empire', size === 'tuckIn' ? 0.5 : size === 'midSize' ? 1.1 : 2);
  }
  if (h.exits && Object.keys(h.exits).length) add('Let a business go', true, 'ir', LEARN.deal);
  if ((r.income.impairment ?? 0) > 0) add('Wrote down a deal', false, 'ops', LEARN.writeDown, 'overpaid', 0.9);

  // People.
  const t = h.team;
  if (t) {
    const hired = Object.keys(t.hire).length + Object.keys(t.gp ?? {}).length;
    if (hired) add('Hired or promoted a leader', true, 'people', LEARN.hire * hired, 'people', 0.2 * hired);
    if (t.fire.length) add('Let a leader go', true, 'people', LEARN.hire * t.fire.length, 'harsh', 0.3 * t.fire.length);
    const mine = t.settle.filter((x) => !x.by).length;
    if (mine) add('Settled a fight in your team', true, 'people', LEARN.hire * mine);
    if (t.coach?.length) add('Coached your people', true, 'people', LEARN.hire);
  }
  const lost = s.team.alumni.filter((a) => a.quarter === q && a.why !== 'fired').length;
  if (lost) add('Lost a leader you wanted to keep', false, 'people', LEARN.lost * lost, 'harsh', 0.4 * lost);

  // The year, once it is in.
  if (q % 4 !== 3) return out;
  const all = pointsSoFar(s);
  const end = s.before.length + q + 1;
  const [now, ago] = [all.slice(end - 4, end), all.slice(end - 8, end - 4)];
  if (now.length === 4 && ago.length === 4) {
    const better = marginOf(now) - marginOf(ago);
    if (better >= 0.004) add('Raised margins over a year', true, 'ops', LEARN.year);
    else if (better <= -0.01) add('Let margins slip over a year', false, 'ops', 0.5 * LEARN.year);
    if (growthOf(now, ago) >= 0.045) add('Grew sales faster than most in a year', true, 'growth', LEARN.year);
  }
  const mood = mean(s.people.slice(q - 3, q + 1).map((p) => p.morale));
  if (mood >= 70) add('A year of high morale', true, 'people', LEARN.year, 'people', 0.9);
  else if (mood <= 55) add('A year of low morale', false, 'people', 0.5 * LEARN.year, 'harsh', 0.8);
  // A company that was in trouble, and isn't.
  if (job.rescue && !job.rescued && q >= 11 && s.rivals.length) {
    const you = s.records.slice(0, q + 1).reduce((a, x) => a * (1 + x.totalReturn), 1);
    const them = rivalMean(s.rivals, (x) => rivalTsr(x, q + 1));
    if (you > them && marginOf(now) > marginOf(all.slice(0, 4))) add(`Turned ${s.state.config.name} around`, true, 'ops', 2 * LEARN.year, 'turnaround', 1.5);
  }
  return out;
}

/** What a lesson is worth to you: less the more you know, and less in your weak spot. */
const worth = (skills: CeoSkills, weak: SkillId, skill: SkillId, points: number): number => points * Math.min(1.3, Math.max(0.15, (100 - skills[skill]) / PAR)) * (skill === weak ? LEARN.weak : 1);
const r1 = (x: number) => Math.round(10 * x) / 10;
const r2 = (x: number) => Math.round(100 * x) / 100;

/** Your skills and your file after quarter `q` of this job. */
function learn(s: Session, q: number, skills0: CeoSkills, f: CeoFile): { skills: CeoSkills; log: Lesson[] } {
  const skills = { ...skills0 };
  const at = (s.career?.before ?? 0) + q;
  const ticker = s.state.config.ticker;
  const rescued = f.log.some((l) => l.deed === 'turnaround' && l.ticker === ticker && l.at >= at - q);
  const weak = backgroundOf(f.background).weak;
  const found = foundIn(s, q, { rescued, ...(f.rescue ? { rescue: true } : {}) });
  const cut = Object.fromEntries(SKILL_IDS.map((id) => {
    const raw = found.reduce((a, l) => a + (l.skill === id ? worth(skills0, weak, id, l.points!) : 0), 0);
    return [id, raw > LEARN.most ? LEARN.most / raw : 1];
  })) as Record<SkillId, number>;
  const log = found.map((l) => ({ ...l, at, ticker, ...(l.skill ? { points: r2(cut[l.skill] * worth(skills0, weak, l.skill, l.points!)) } : {}), ...(l.size !== undefined ? { size: r2(l.size) } : {}) }));
  for (const l of log) if (l.skill) skills[l.skill] = Math.min(99, skills[l.skill] + l.points!);
  for (const id of SKILL_IDS) skills[id] = r2(skills[id]);
  return { skills, log: [...f.log, ...log] };
}

/** You, after the quarter just closed. Labels change once a year. */
export function grow(s: Session): Pick<Session, 'ceo' | 'ceoFile'> {
  const [c, f] = [s.ceo, s.ceoFile];
  if (!c || !f) return {};
  const { skills, log } = learn(s, s.quarter - 1, c.skills, f);
  const year = s.quarter % 4 === 0;
  const file: CeoFile = { ...f, log, ...(year ? { name: standing(s) } : {}) };
  return { ceo: { ...c, skills, labels: year ? labelsNow(file, c.labels, careerQuarter(s)) : c.labels }, ceoFile: file };
}

/** You on the first day of your next job: what you know and are known for comes along, and how you left counts. */
export function moveOn(s: Session, how: 'quit' | 'fired' | 'other', start: number, rescue: boolean): Pick<Session, 'ceo' | 'ceoFile'> {
  const [c, f] = [s.ceo, s.ceoFile];
  if (!c || !f) return {};
  const ticker = s.state.config.ticker;
  const at = careerQuarter(s) - 1;
  const left: Lesson[] = how === 'fired' ? [{ at, ticker, text: `The board at ${s.state.config.name} let you go`, good: false, deed: 'fired', size: 1.3 }] : how === 'quit' ? [{ at, ticker, text: `Walked out on ${s.state.config.name}`, good: false, deed: 'quit', size: 1.3 }] : [];
  const { rescue: _was, ...rest } = f;
  const file: CeoFile = { ...rest, log: [...f.log, ...left], name: standing(s), ...(rescue ? { rescue: true } : {}) };
  return { ceo: { ...c, labels: labelsNow(file, c.labels, start) }, ceoFile: file };
}

/** Companies that were in trouble the day your career started there. */
export const needsRescue = (s: Pick<Session, 'start'>): boolean => !!s.start?.origin && RESCUES.includes(s.start.origin.story);

/**
 * You, for a game saved before there were skills: an ordinary start, every quarter of this job played back from the log, and a fair
 * guess for jobs before it. Your background is the one that fits what you have done most.
 */
export function rebuild(s: Session): Pick<Session, 'ceo' | 'ceoFile'> {
  const c = s.career;
  if (!c) return {};
  const earlier = (background: BackgroundId): { skills: CeoSkills; log: Lesson[] } => {
    const skills = { ...backgroundOf(background).skills };
    const log: Lesson[] = [];
    const weak = backgroundOf(background).weak;
    let at = 0;
    for (const j of c.jobs) {
      at += 4 * Math.ceil(j.quarters / 4);
      const won = Math.pow(j.you, 4 / j.quarters) >= Math.pow(j.peers, 4 / j.quarters);
      for (const id of SKILL_IDS) {
        const points = r2(Math.min(0.35 * j.quarters, worth(skills, weak, id, (won ? 0.4 : 0.3) * j.quarters)));
        skills[id] = r2(skills[id] + points);
        log.push({ at: at - 1, ticker: j.ticker, text: `Your time at ${j.company}`, good: won, skill: id, points });
      }
      if (j.end === 'fired') log.push({ at: at - 1, ticker: j.ticker, text: `The board at ${j.company} let you go`, good: false, deed: 'fired', size: 1.3 });
      if (j.end === 'quit') log.push({ at: at - 1, ticker: j.ticker, text: `Walked out on ${j.company}`, good: false, deed: 'quit', size: 1.3 });
    }
    return { skills, log };
  };
  const run = (background: BackgroundId) => {
    const first = earlier(background);
    let skills = first.skills;
    let f: CeoFile = { background, log: first.log, name: standing(s), rebuilt: true, ...(!c.jobs.length && needsRescue(s) ? { rescue: true } : {}) };
    for (let q = 0; q < s.quarter; q++) {
      const next = learn(s, q, skills, f);
      skills = next.skills;
      f = { ...f, log: next.log };
    }
    return { skills, f };
  };
  // What you have learned most about, before your background is counted.
  const taught = run('operations').f.log.reduce((a, l) => (l.skill ? { ...a, [l.skill]: (a[l.skill] ?? 0) + l.points! } : a), {} as Partial<Record<SkillId, number>>);
  const background = [...BACKGROUNDS].sort((a, b) => (taught[b.strong] ?? 0) - (taught[a.strong] ?? 0))[0]!.id;
  const { skills, f } = run(background);
  const ceo: Ceo = { skills: Object.fromEntries(SKILL_IDS.map((id) => [id, r1(skills[id])])) as CeoSkills, perks: [], labels: labelsNow(f, [], careerQuarter(s)) };
  return { ceo, ceoFile: f };
}
