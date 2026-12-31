/**
 * How the newer situations are written (events4.ts, events5.ts): everything about a card in one place. What it says, its answers, what
 * each does, what both advisers say for it, what the best answer turns on, and what may come back. `situationsOf` turns that into the
 * separate tables the rest of the game reads.
 */
import type { Pull, Turns } from './angles';
import type { ConsequenceDef, Resolution } from './consequences';
import { amt, opt, setUnitAndRival, view, type Category, type EventDef } from './events';
import type { Role } from './execs';
import { money } from './format';
import type { Fx, Note, Pending } from './fx';
import type { CardState, Session } from './session';

/** The clue (what it is about, how it reads one way, how it reads the other, and what the first does to each answer), then what nobody knows. */
export const turns = (about: string, hi: string, lo: string, pull: Pull, unknown: string, rest: Omit<Turns, 'clue' | 'unknown'> = {}): Turns => ({ clue: { about, hi, lo, pull }, unknown, ...rest });

/** A dollar amount at the company's size. */
export const cost = (s: Session, base: number) => money(amt(s, base));

type Does = (fx: Fx, u: string, c: CardState) => void;
interface Answer {
  /** What the lead adviser says for it, and the second one. */
  says: [lead: string, second: string];
  does?: Does;
}
export interface Situation {
  category: Category;
  /** Who the two advisers are (forecasts.ts decides; a test checks these agree). */
  advisers: [Role, Role];
  weight(s: Session): number;
  /** False: about the whole company. A unit's id: usually that one. */
  unit?: false | string;
  setup?: EventDef['setup'];
  /** Only comes back from an earlier choice. */
  returns?: true;
  text(s: Session, c: CardState): { title: string; subtitle: string; headline: string; body: string; question: string };
  answers: (Answer & { id: string; label: string; action: string | ((s: Session, c: CardState) => string); note(s: Session, c: CardState): string })[];
  pass: Answer & { label: string; summary: string };
  turns: Turns;
}

/** Something that may come back: the odds it does are set where it is scheduled. */
export interface Comeback {
  /** What an executive who can see it says: "40–60% odds {text}". */
  risk: { good: boolean; text: string };
  /** The line when it happens, and when it doesn't (null: nobody mentions it). Or a card. */
  yes: ((p: Pending, s: Session) => string) | { card: string };
  no: ((p: Pending, s: Session) => string) | null;
  does?: (fx: Fx, u: string, n: Note) => void;
  doesNot?: (fx: Fx, u: string, n: Note) => void;
}

const act = (a: string | ((s: Session, c: CardState) => string), s: Session, c: CardState) => (typeof a === 'string' ? a : a(s, c));

export function situationsOf(list: Record<string, Situation>) {
  const events: Record<string, EventDef> = {};
  const stance: Record<string, Partial<Record<Role, string[]>>> = {};
  const advice: Record<string, Partial<Record<Role, Record<string, string>>>> = {};
  const turning: Record<string, Turns> = {};
  for (const [kind, x] of Object.entries(list)) {
    const [lead, second] = x.advisers;
    const first = x.answers[0]!;
    const { unit } = x;
    events[kind] = {
      group: x.returns ? 'consequence' : 'event',
      category: x.category,
      weight: x.weight,
      ...(x.setup ? { setup: x.setup } : unit === false || x.returns ? {} : { setup: (s, c, rng) => setUnitAndRival(s, c, rng, unit && rng.next() < 0.6 ? unit : undefined) }),
      view: (s, c) => view({ ...x.text(s, c), options: x.answers.map((a) => opt(a.id, a.label, act(a.action, s, c), a.note(s, c))), pass: [x.pass.label, x.pass.summary], voices: [[lead, first.says[0]], [second, x.pass.says[1]]] }),
      apply: (fx, c, choice) => (choice === 'pass' ? x.pass : x.answers.find((a) => a.id === choice))?.does?.(fx, c.unitId ?? '', c),
    };
    stance[kind] = { [lead]: [first.id], [second]: ['pass'] };
    advice[kind] = {
      [lead]: Object.fromEntries([...x.answers.slice(1).map((a) => [a.id, a.says[0]]), ['pass', x.pass.says[0]]]),
      [second]: Object.fromEntries(x.answers.map((a) => [a.id, a.says[1]])),
    };
    turning[kind] = x.turns;
  }
  return { events, stance, advice, turns: turning };
}

export function comebacksOf(list: Record<string, Comeback>): { defs: Record<string, ConsequenceDef>; risks: Record<string, Comeback['risk']> } {
  const defs = Object.fromEntries(
    Object.entries(list).map(([kind, x]): [string, ConsequenceDef] => [
      kind,
      {
        resolve: (s, p, fires): Resolution => {
          const good = x.risk.good === fires;
          if (fires) return typeof x.yes === 'function' ? { text: x.yes(p, s), tone: good ? 'good' : 'bad', fired: true } : x.yes;
          return x.no ? { text: x.no(p, s), tone: good ? 'good' : 'bad', fired: false } : null;
        },
        apply: (fx, n) => (n.fired ? x.does : x.doesNot)?.(fx, n.unitId ?? '', n),
      },
    ]),
  );
  return { defs, risks: Object.fromEntries(Object.entries(list).map(([k, x]) => [k, x.risk])) };
}
