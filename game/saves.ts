/**
 * Opening saved games, old ones included (design doc §14). An update should never cost a player their game: a save is
 * brought up to date where that is possible, tried for one quarter, and otherwise refused with a reason, never dropped.
 * Pure: where saves are kept is app/src/storage.ts.
 */
import { BENCH_ID, inheritedBench } from './bench';
import { quarterLabel } from './format';
import { withShareHistory } from './investors';
import type { Leader } from './leaders';
import { Rng } from '../engine/rng';
import { ageFor, firstLook, hashOf, potentialFor } from './execs';
import { SAVE_VERSION, report, revive, serialize, startNextQuarter, type Session } from './session';
import { JOB, jobOf, ovr, skillsFor, type Job } from './skills';

/** What to show about a save without opening it. */
export interface SaveInfo {
  company: string;
  ticker: string;
  /** "Year 3, Q2", or how it ended. */
  when: string;
  ended: boolean;
}

export type Refusal = 'older' | 'newer' | 'damaged' | 'broken' | 'notASave';
export type SaveRead = { ok: true; session: Session; info: SaveInfo; upgraded: boolean } | { ok: false; why: Refusal; text: string; info?: SaveInfo };

export const REFUSED: Record<Refusal, string> = {
  older: 'It was saved by a much older version of the game, and too much has changed to carry on with it.',
  newer: 'It was saved by a newer version of the game than this one. Reload the page to update, then try again.',
  damaged: 'The save is damaged or incomplete, so it can’t be opened.',
  broken: 'It opens, but this version of the game can’t play its next quarter.',
  notASave: 'That file isn’t a saved game from The Street.',
};

export function saveInfo(s: Pick<Session, 'state' | 'quarter' | 'phase'>): SaveInfo {
  const done = s.phase === 'results' || s.phase === 'call';
  return { company: s.state.config.name, ticker: s.state.config.ticker, when: s.phase === 'ended' ? 'Finished' : quarterLabel(done ? Math.max(0, s.quarter - 1) : s.quarter) + (done ? ', results' : ''), ended: s.phase === 'ended' };
}
function infoOf(raw: unknown): SaveInfo | undefined {
  try {
    const i = saveInfo(raw as Session);
    return typeof i.company === 'string' && typeof i.ticker === 'string' && !i.when.includes('NaN') ? i : undefined;
  } catch {
    return undefined;
  }
}

/** Version 20 rated leaders on competence, leadership and integrity. Give them skills that rate them the same in their job. */
type OldLeader = Omit<Leader, 'skills'> & { skills?: Leader['skills']; ratings?: { competence: number; leadership: number } };
function withSkills(seed: number, e: OldLeader): void {
  if (e.skills || !e.ratings) return;
  const rng = new Rng(hashOf(`${seed}|upgrade|${e.id}`));
  const job: Job = jobOf(e);
  const background = [JOB[job].needs[0]!];
  const skills = skillsFor(rng, job, e.ratings.competence, e.ratings.leadership, background);
  const age = ageFor(rng, 48, 6);
  const now = ovr({ ...e, skills });
  Object.assign(e, { skills, seen: firstLook(rng), background, age, potential: potentialFor(now, age, rng), seenPotential: rng.normal() });
  delete e.ratings;
}

/** Steps from one save format to the next, for games still being played. */
const UPGRADES: Record<number, (s: Session) => void> = {
  20: (s) => {
    for (const t of [s.team, s.start?.team]) {
      if (!t) continue;
      for (const e of [...Object.values(t.seats), ...Object.values(t.incoming), ...t.alumni.map((a) => a.exec), ...Object.values(t.presidents ?? {})]) withSkills(s.seed, e as unknown as OldLeader);
      t.bench ??= inheritedBench(s.seed, t);
    }
    // A president on the way in was named by an id from the old market.
    if (Object.values(s.teamOrders.gp ?? {}).some((id) => !id.startsWith(BENCH_ID))) delete s.teamOrders.gp;
    s.teamOrders.hire = {};
  },
};

/** Play one quarter of a copy: a save that can't do that can't be continued. */
function plays(s: Session): boolean {
  if (s.phase === 'ended') return true;
  try {
    const copy = JSON.parse(serialize(s)) as Session;
    const next = report(copy.phase === 'results' ? startNextQuarter(copy) : copy);
    const r = next.records.at(-1)!;
    return [r.income.eps, r.income.revenue, r.price, next.state.balance.cash].every(Number.isFinite);
  } catch {
    return false;
  }
}

/** Open a save. `trial` plays a quarter ahead on a copy first: for one made by another build of the game. */
export function readSave(json: string, trial = true): SaveRead {
  let raw: Session;
  try {
    raw = JSON.parse(json) as Session;
  } catch {
    return { ok: false, why: 'damaged', text: REFUSED.damaged };
  }
  const info = raw && typeof raw === 'object' ? infoOf(raw) : undefined;
  const no = (why: Refusal): SaveRead => ({ ok: false, why, text: REFUSED[why], ...(info ? { info } : {}) });
  if (!info || typeof raw.version !== 'number') return no('damaged');
  if (raw.version > SAVE_VERSION) return no('newer');
  const from = raw.version;
  if (raw.phase !== 'ended') {
    if (Array.from({ length: SAVE_VERSION - from }, (_, i) => from + i).some((v) => !UPGRADES[v])) return no('older');
    try {
      for (let v = from; v < SAVE_VERSION; v++) UPGRADES[v]!(raw);
    } catch {
      return no('older');
    }
    raw.version = SAVE_VERSION;
  }
  const s = revive(raw);
  if (!s) return no(from < SAVE_VERSION ? 'older' : 'damaged');
  try {
    const session = withShareHistory(s);
    if ((trial || from < SAVE_VERSION) && !plays(session)) return no(from < SAVE_VERSION ? 'older' : 'broken');
    return { ok: true, session, info, upgraded: from < SAVE_VERSION };
  } catch {
    return no(from < SAVE_VERSION ? 'older' : 'broken');
  }
}

// ------------------------------------------------------------------ files

const APP = 'the-street';
/** A saved game as a file: the save as it is, so even one this version can't play can be moved and kept. */
export function toFile(json: string, name: string, savedAt: number): string {
  return `{"app":"${APP}","file":1,"name":${JSON.stringify(name)},"savedAt":${savedAt},"save":${json}}`;
}
/** "the-street-hollis-year-3-q2.json" */
export const fileName = (name: string): string => `${APP}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'game'}.json`;

export function fromFile(text: string): { json: string; name: string; savedAt: number } | null {
  try {
    const f = JSON.parse(text) as { app?: string; name?: unknown; savedAt?: unknown; save?: unknown };
    if (f?.app !== APP || !f.save || typeof f.save !== 'object') return null;
    return { json: JSON.stringify(f.save), name: typeof f.name === 'string' ? f.name.slice(0, NAME_MAX) : 'Imported game', savedAt: typeof f.savedAt === 'number' && Number.isFinite(f.savedAt) ? f.savedAt : Date.now() };
  } catch {
    return null;
  }
}

export const SLOTS = 3;
export const NAME_MAX = 40;
/** The name a save gets unless you type one. */
export const saveName = (i: SaveInfo): string => `${i.company.split(' ')[0]}, ${i.when}`.slice(0, NAME_MAX);
