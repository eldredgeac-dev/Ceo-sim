/**
 * Surprises (design doc §9.4): trouble that builds for two quarters before it hits, and luck that just
 * arrives. Each one belongs to somebody: a unit's president, or the executive whose area it is. An honest
 * leader tells you while it is still cheap to fix (the early-warning card). A less honest one says
 * nothing, and you find out when it hits, with their name on it.
 *
 * Trouble is a little more common than luck, but half of it can be stopped. Deterministic: every draw comes from the seed.
 */
import { grain, tenthOr } from './size';
import { ROLE_INFO, hashOf, type Role } from './execs';
import { Rng } from '../engine/rng';
import { candor, type Leader } from './leaders';
import { add, morale, shock, type Fx, type Note, type Pending } from './fx';
import { money } from './format';
import { rivalSpec } from './rivals';
import type { CardState, Session } from './session';

/** Quarters between trouble starting and trouble hitting. */
export const BREWING = 2;
const TROUBLE_ODDS = 0.16;
const LUCK_ODDS = 0.1;
/** Odds that trouble you were told about, and left alone, hits anyway. */
export const LEFT_ALONE = 0.8;
/** Keeping an eye on it takes this much of the sting out, for this share of the cost of a fix. */
export const WATCH = { cost: 0.35, eases: 0.45 };

interface Trouble {
  /** Whose watch it is on: a function, or (none) the president of the unit it hits. */
  role?: Role;
  title: string;
  /** What they tell you, early. */
  early: string;
  /** What you read when it hits. */
  hits: string;
  /** What blew over, if it did. */
  calm: string;
  fix: string;
  /** What fixing it early costs ($M at a $10B company). */
  cost: number;
  apply(fx: Fx, unitId: string, k: number): void;
}

const company = (fx: Fx) => fx.s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0) / 10000;
const every = (fx: Fx, f: (id: string) => void) => fx.s.state.units.forEach((u) => !u.gone && f(u.id));

export const TROUBLES: Trouble[] = [
  { title: 'A line is drifting out of spec', early: 'Test results on the main line have been slipping for a month. Nothing bad has shipped yet.', hits: 'Bad batches reached customers. Returns pile up and orders pause.', calm: 'The line that was drifting settled down by itself.', fix: 'Stop the line and re-tool', cost: 11, apply: (fx, u, k) => { shock(fx, u, 'tempVolume', 0.03 * k); add(fx, 'charge', 18 * k * company(fx)); } },
  { title: 'A big customer is shopping around', early: 'The buyer at a top account has gone quiet, and a rival’s samples were on their desk.', hits: 'A top account moved half of its orders to a rival.', calm: 'The customer who was shopping around stayed after all.', fix: 'Send a team in and sweeten the terms', cost: 10, apply: (fx, u, k) => shock(fx, u, 'volume', -0.018 * k) },
  { title: 'A key supplier is in trouble', early: 'Our only source for a key resin is paying its bills late.', hits: 'A sole supplier failed. You buy on the open market at a premium.', calm: 'The shaky supplier found new funding.', fix: 'Qualify a second source now', cost: 9, apply: (fx, u, k) => shock(fx, u, 'margin', -0.007 * k) },
  { title: 'The next product is behind', early: 'The launch team is two months behind and hasn’t put it in a report yet.', hits: 'The next product is a year late, and the plan never said so.', calm: 'The late launch caught up.', fix: 'Add engineers and cut the feature list', cost: 10, apply: (fx, u, k) => { shock(fx, u, 'pipeline', -0.12 * k); shock(fx, u, 'trend', -0.003 * k); } },
  { role: 'coo', title: 'Near misses in the plants', early: 'Three near misses this month. Somebody will get hurt if we keep this pace.', hits: 'A serious accident shut a plant for weeks. The near misses were on file.', calm: 'The run of near misses ended without an injury.', fix: 'Slow down and fix the guards', cost: 13, apply: (fx, _u, k) => { morale(fx, -4 * k); add(fx, 'charge', 30 * k * company(fx)); } },
  { role: 'cfo', title: 'The reserves look thin', early: 'We’ve set aside too little for warranty claims. I’d rather fix it now than restate it later.', hits: 'The auditors found the reserves short. You book the gap and explain it to the Street.', calm: 'The warranty claims came in lower, so the thin reserves held.', fix: 'Top up the reserves now', cost: 16, apply: (fx, _u, k) => { add(fx, 'charge', 34 * k * company(fx)); add(fx, 'credibility', -0.035 * k); } },
  { role: 'gc', title: 'An old site may be contaminated', early: 'A test well at a plant we closed years ago came back positive. Nobody outside knows yet.', hits: 'A regulator found the contamination at your old plant first. The bill is bigger for it.', calm: 'More tests cleared the old plant site.', fix: 'Report it and start the cleanup', cost: 15, apply: (fx, _u, k) => { add(fx, 'charge', 48 * k * company(fx)); add(fx, 'credibility', -0.01 * k); } },
  { role: 'cmo', title: 'Side deals with distributors', early: 'Some reps have promised distributors rebates that aren’t in any contract.', hits: 'Distributors demanded rebates your reps had promised off the books.', calm: 'The distributors let the promised rebates go.', fix: 'Own up and settle the promises', cost: 11, apply: (fx, _u, k) => every(fx, (id) => { shock(fx, id, 'volume', -0.003 * k); shock(fx, id, 'margin', -0.002 * k); }) },
  { role: 'cto', title: 'The old systems are cracking', early: 'The order system went down twice at night. Next time it may be noon.', hits: 'The order system failed for a week. Shipments stopped.', calm: 'The old order system limped through.', fix: 'Replace the worst of it now', cost: 11, apply: (fx, _u, k) => every(fx, (id) => shock(fx, id, 'tempVolume', 0.011 * k)) },
  { role: 'chro', title: 'Overtime wasn’t paid right', early: 'Payroll has been rounding down overtime at two plants. It adds up.', hits: 'Workers sued over unpaid overtime. It made the evening news.', calm: 'Nobody pressed the overtime issue.', fix: 'Pay it back with an apology', cost: 11, apply: (fx, _u, k) => { morale(fx, -4 * k); add(fx, 'charge', 24 * k * company(fx)); } },
];

interface Luck {
  /** What to call it when it explains a number. */
  name: string;
  text: (unit: string, rival: string) => string;
  apply(fx: Fx, unitId: string): void;
}
export const LUCKS: Luck[] = [
  { name: 'a fire at a rival’s plant', text: (u, r) => `A fire shut one of ${r}’s plants. Its ${u} customers are calling you.`, apply: (fx, u) => shock(fx, u, 'volume', 0.014) },
  { name: 'a customer’s huge order', text: (u) => `A ${u} customer landed a huge order of its own and doubled what it buys from you.`, apply: (fx, u) => shock(fx, u, 'volume', 0.013) },
  { name: 'cheaper raw materials', text: (u) => `Raw material prices fell. ${u} keeps the difference for now.`, apply: (fx, u) => shock(fx, u, 'margin', 0.006) },
  { name: 'a lab discovery', text: (u) => `A lab accident turned into a discovery. The ${u} pipeline has a new star.`, apply: (fx, u) => { shock(fx, u, 'pipeline', 0.13); shock(fx, u, 'trend', 0.003); } },
  { name: 'an old insurance claim', text: () => 'An old insurance claim finally paid out.', apply: (fx) => add(fx, 'opex', -28 * company(fx)) },
  { name: 'a product video that went viral', text: (u) => `A video of a ${u} product went viral, and stores can’t keep it in stock.`, apply: (fx, u) => { shock(fx, u, 'volume', 0.009); shock(fx, u, 'tempVolume', -0.01); } },
  { name: 'a best-places-to-work award', text: () => 'You made a national list of the best places to work. Applications doubled.', apply: (fx) => { morale(fx, 4); fx.wf.quality = (fx.wf.quality ?? 0) + 0.005; } },
];

// ------------------------------------------------------------------ what is brewing

/** One of the troubles or lucks by its number. Half a step on a trouble means you had a team on it. */
export const troubleOf = (data = 0): Trouble => TROUBLES[Math.floor(data) % TROUBLES.length]!;
export const luckOf = (data = 0): Luck => LUCKS[Math.floor(data) % LUCKS.length]!;

export interface Brewing {
  /** Its place in TROUBLES. */
  data: number;
  unitId: string;
  /** Pre-drawn: an honest enough leader speaks up. */
  roll: number;
}

const heldUnits = (s: Session) => s.state.units.filter((u) => !u.gone);

/** Quarters before the same trouble can come back, in the next job too. */
const TROUBLE_GAP = 20;
/** How `dealt` remembers a trouble somebody told you about. */
export const troubleKey = (data = 0) => `trouble|${Math.floor(data) % TROUBLES.length}`;

/** The trouble that starts in a quarter, if any. */
export function brewing(s: Session, quarter = s.quarter): Brewing | null {
  if (quarter < 1) return null;
  const rng = new Rng(hashOf(`${s.seed}|trouble|${quarter}`));
  rng.next();
  const units = heldUnits(s);
  if (rng.next() >= TROUBLE_ODDS || !units.length) return null;
  const drawn = Math.floor(rng.next() * TROUBLES.length);
  // The same trouble doesn't come twice in a few years: the next one on the list does.
  const old = (d: number) => { const last = s.dealt[troubleKey(d)]; return (last !== undefined && last < quarter && quarter - last <= TROUBLE_GAP) || s.pending.some((p) => p.kind === 'trouble' && p.data === d && p.fireAt - BREWING < quarter); };
  let data = drawn;
  for (let i = 0; i < TROUBLES.length && old(data); i++) data = (data + 1) % TROUBLES.length;
  return { data, unitId: units[Math.floor(rng.next() * units.length)]!.id, roll: rng.next() };
}

/** The luck that lands in a quarter, if any, as a headline. */
export function luckNow(s: Session): Note | null {
  if (s.quarter < 1 || s.calm) return null;
  const rng = new Rng(hashOf(`${s.seed}|luck|${s.quarter}`));
  rng.next();
  const units = heldUnits(s);
  if (rng.next() >= LUCK_ODDS || !units.length) return null;
  const data = Math.floor(rng.next() * LUCKS.length);
  const u = units[Math.floor(rng.next() * units.length)]!.id;
  const rival = s.rivals[Math.floor(rng.next() * Math.max(1, s.rivals.length))]?.id;
  const text = LUCKS[data]!.text(shortName(s, u), rival ? rivalName(rival) : 'a rival');
  return { kind: 'luck', quarter: s.quarter, text, tone: 'good', fired: true, unitId: u, data, cause: { quarter: s.quarter, title: 'Good luck', choice: 'Nobody planned it' } };
}
const shortName = (s: Session, id: string) => s.state.config.units.find((u) => u.id === id)?.short ?? id;
const rivalName = (id: string) => rivalSpec(id).short;

/** Whose watch it is on. */
export const watchOf = (s: Pick<Session, 'team'>, data: number, unitId?: string): Leader => {
  const role = troubleOf(data).role;
  return role ? s.team.seats[role] : ((unitId && s.team.presidents?.[unitId]) || s.team.seats.coo);
};

/** Do they tell you? */
export const speaksUp = (s: Session, b: Brewing): boolean => b.roll < candor(watchOf(s, b.data, b.unitId));

/** The early-warning card, if somebody has something to tell you. */
export function earlyWarning(s: Session): CardState | null {
  const b = brewing(s);
  if (!b || !speaksUp(s, b)) return null;
  const c: CardState = { id: `${s.quarter}-${WARNING}`, kind: WARNING, choice: null, data: b.data, teller: watchOf(s, b.data, b.unitId).id };
  if (!troubleOf(b.data).role) c.unitId = b.unitId;
  return c;
}
export const WARNING = 'earlyWarning';

/** Trouble that starts this quarter and nobody mentions: it comes back in two quarters with a name on it. */
export function silentTrouble(s: Session): (Pending & { who: Leader }) | null {
  const b = brewing(s);
  if (!b || s.calm || speaksUp(s, b) || s.cards.some((c) => c.kind === WARNING)) return null;
  const who = watchOf(s, b.data, b.unitId);
  const by = who.interim ? 'Nobody was minding the seat' : `${who.name} said nothing`;
  return { kind: 'trouble', fireAt: s.quarter + BREWING, chance: 1, roll: 0, data: b.data, ...(troubleOf(b.data).role ? {} : { unitId: b.unitId }), cause: { quarter: s.quarter, title: 'Kept from you', choice: by }, who };
}

/** The cost of a fix now. */
export const fixCost = (s: Session, data: number, share = 1) => Math.max(grain(s.state), tenthOr((share * troubleOf(data).cost * s.state.units.reduce((a, u) => a + 4 * u.quarterlyRevenue, 0)) / 10000, grain(s.state)));

/** What a leader who told you says on the card. */
export function warningText(s: Session, c: CardState): { who: string; body: string } {
  const t = troubleOf(c.data);
  const w = watchOf(s, c.data ?? 0, c.unitId);
  const title = t.role ? ROLE_INFO[t.role].title : `${shortName(s, c.unitId ?? '')} president`;
  return { who: w.interim ? w.name : `${w.name}, your ${title},`, body: t.early };
}

/** The cost line of an option. */
export const costText = (s: Session, c: CardState, share = 1) => money(fixCost(s, c.data ?? 0, share));

/** What a unit trouble hits; a company one ignores the unit. */
export const hit = (fx: Fx, data: number, unitId: string | undefined, k: number) => troubleOf(data).apply(fx, unitId ?? heldUnits(fx.s)[0]!.id, k);
