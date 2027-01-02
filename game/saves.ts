/**
 * Opening saved games, old ones included (design doc §14). An update should never cost a player their game: a save is
 * brought up to date where that is possible, tried for one quarter, and otherwise refused with a reason, never dropped.
 * Pure: where saves are kept is app/src/storage.ts.
 */
import { rebuild } from './lessons';
import { freeCash } from '../engine/metrics';
import { applyChange, ebitdaOf, restatePoint, restateTrailing } from '../engine/restate';
import type { CompanyState, PortfolioChange } from '../engine/types';
import { BENCH_ID, inheritedBench } from './bench';
import { CUT_SHARE, IPO_SHARE, STRANDED } from './exits';
import { quarterLabel } from './format';
import { withShareHistory } from './investors';
import type { Leader } from './leaders';
import { Rng } from '../engine/rng';
import { ageFor, firstLook, hashOf, potentialFor } from './execs';
import { SAVE_VERSION, report, revive, serialize, startNextQuarter, type Session } from './session';
import { withRivalry } from './rivalceos';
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

/**
 * Version 21 didn't write down what each deal and exit did to a quarter, only what the last year came to with them. Work it out
 * again from the log, so past quarters can be restated. Where the save knows the answer (the last year's EPS), it is kept to the cent.
 */
function rebuildChanges(s: Session): void {
  const { config } = s.state;
  const unitAt = (q: number, id: string) => (q >= 0 ? s.records[q]?.point : s.before.at(q))?.units.find((u) => u.id === id);
  const priceBefore = (q: number) => (q > 0 ? s.records[q - 1]!.price : s.state.initialPrice);
  const changes: PortfolioChange[] = [];
  for (const h of s.history) {
    const [q, r] = [h.quarter, s.records[h.quarter]];
    if (!r) continue;
    for (const d of s.deals.filter((x) => x.whole && x.quarter === q)) {
      const u = unitAt(q - 1, d.unitId);
      if (!u || u.revenue <= 0) continue;
      const [revenue, w, p] = [d.revenue / 4, d.whole!, h.dealPick ?? { cash: 1, stock: 0, earnout: 0 }];
      const ebitda = (w.ebitda / 4) + config.corporateCostRatio * revenue;
      const [cash, debt] = [d.price * p.cash, d.price * Math.max(0, 1 - p.cash - p.stock - p.earnout)];
      changes.push({
        quarter: q, kind: 'buy', unitId: d.unitId, name: w.name, corporate: config.corporateCostRatio,
        lines: { revenue, volume: revenue / u.price, price: u.price, gross: ebitda + (((u.gross ?? u.ebitda) - u.ebitda) / u.revenue) * revenue, rd: ((u.rd ?? 0) / u.revenue) * revenue, ebitda, ebit: ebitda - ((u.ebitda - u.ebit) / u.revenue) * revenue },
        interest: (debt * 0.055 + cash * 0.03) / 4, shares: (d.price * p.stock) / (0.95 * priceBefore(q)), sales: 0, eps: 0, cash: -cash, tax: 0, debt,
      });
    }
    const out = Object.entries(h.exits ?? {});
    for (const [id, x] of out) {
      if (x.route === 'split') continue;
      const u = unitAt(q - 1, id);
      if (!u || u.revenue <= 0) continue;
      const only = out.filter(([, y]) => y.route === x.route).length;
      const cash = x.route === 'sell' ? (r.cashFlow.divestitures ?? 0) / only : x.route === 'ipo' ? (r.cashFlow.minorityIssued ?? 0) / only : 0;
      const gain = x.route === 'sell' ? (r.income.gain ?? 0) / only : 0;
      const name = config.units.find((y) => y.id === id)!.name;
      const base = { quarter: q, unitId: id, name, route: x.route, interest: -(cash * 0.03) / 4, shares: 0, sales: 0, eps: 0, cash, tax: gain * config.taxRate, debt: 0 };
      if (x.route === 'ipo') changes.push({ ...base, kind: 'list', corporate: 0, share: IPO_SHARE });
      else changes.push({ ...base, kind: 'leave', corporate: config.corporateCostRatio, stranded: STRANDED * 4 * u.revenue * (x.cut ? 1 - CUT_SHARE : 1), acquired: s.state.units.find((y) => y.id === id)!.acquired ?? 0, ...(x.route === 'sell' ? { gain } : {}) });
    }
  }
  if (!changes.length) return;
  const last = s.quarter - 1;
  const { trailing } = s.state;
  const point = (q: number) => trailing[trailing.length - 1 - (last - q)];
  // The newest first: each one is then the only unknown in the quarter before it.
  for (const c of [...changes].reverse()) {
    const t = point(c.quarter - 1);
    if (!t?.pf) continue;
    const now = restatePoint(t.point, c.quarter - 1, changes);
    c.interest += ((now.adjustedEps - t.adjEps - t.pf.eps) * now.shares) / (1 - now.taxRate);
  }
  changes.forEach((c, i) => {
    const raw = c.quarter > 0 ? s.records[c.quarter - 1]!.point : s.before.at(-1)!;
    const was = restatePoint(raw, c.quarter - 1, changes.slice(0, i));
    const now = applyChange(was, c);
    c.sales = now.revenue - was.revenue;
    c.eps = now.adjustedEps - was.adjustedEps;
  });
  s.state.changes = changes;
  const before = trailing.map((t) => (t.pf ? { ...t, pf: { ...t.pf, ebitda: t.adjEbitda - ebitdaOf(t.point) } } : t));
  s.state.trailing = restateTrailing(before, changes, last);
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
  21: rebuildChanges,
};

/**
 * Until 2027 a new job kept the last boss's deals, dated on the last boss's clock, so they were counted again in your first
 * quarters there. Yours are the ones after the log you started with.
 */
function dropOldDeals(s: Session): void {
  const clean = (state: CompanyState, from: CompanyState | undefined) => {
    const n = from?.changes?.length ?? 0;
    if (!n) return;
    const mine = state.changes?.slice(n) ?? [];
    if (mine.length) state.changes = mine;
    else delete state.changes;
  };
  if (!s.start) return;
  clean(s.state, s.start.state);
  for (const r of s.rivals) clean(r.state, s.start.rivals?.find((x) => x.id === r.id)?.state);
  for (const x of [s.start.state, ...(s.start.rivals ?? []).map((r) => r.state)]) delete x.changes;
}

/**
 * Free cash flow used to have the tax on a business sold in it, and the board moved its cash goals down by that tax. Take it out of
 * both, for the quarters that still have it.
 */
function taxOffFreeCash(s: Session): void {
  const year = 4 * Math.floor((s.quarter - 1) / 4);
  (s.kpis ?? []).forEach((k, q) => {
    const r = s.records?.[q];
    const tax = r?.income?.gainTax ?? 0;
    if (!r || Math.abs(tax) < 1e-6 || Math.abs(k.fcf + tax - freeCash(r)) > 1e-6) return;
    k.fcf = freeCash(r);
    const n = q - year;
    if (n < 0) return;
    for (const g of s.board?.goals ?? []) {
      if (g.id !== 'cash') continue;
      g.aim += tax;
      g.pace = g.pace.map((x, i) => (i < n ? x : x + (tax * (i - n + 1)) / (4 - n)));
    }
    const p = s.board?.probation;
    if (p?.id === 'cash' && q >= p.from) p.aim += tax;
  });
}

/** Until 2027 a smaller company's pay scale was lost at the end of its first quarter, and everyone asked for big-company pay. */
function payForSize(s: Session): void {
  const pay = s.start?.team?.pay;
  if (pay !== undefined) s.team.pay ??= pay;
}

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
  if (raw.phase !== 'ended') {
    dropOldDeals(raw);
    payForSize(raw);
  }
  taxOffFreeCash(raw);
  const before = raw.phase !== 'ended' && !raw.ceo;
  const s = revive(raw);
  if (!s) return no(from < SAVE_VERSION ? 'older' : 'damaged');
  try {
    const whole = before ? { ...withShareHistory(s), ...rebuild(s) } : withShareHistory(s);
    // A game from before the rivals had CEOs meets them now. Its past quarters stay as they were played (QuarterLog.bosses).
    const session = whole.phase === 'briefing' ? withRivalry(whole) : whole;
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
