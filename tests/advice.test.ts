import { describe, expect, it } from 'vitest';
import { Rng } from '../engine/rng';
import { ADVICE, adviceFor } from '../game/advice';
import { BENCHED_CORE, CARD_DEFS, cardView } from '../game/cards';
import { defaultCall } from '../game/call';
import { BENCHED, SITUATION_DEFS } from '../game/consequences';
import type { Role } from '../game/execs';
import { cardRead, leadRole, secondRole, type ExecRead } from '../game/forecasts';
import { cardQuotes, lineFor, supports } from '../game/quotes';
import { finishCall, newSession, openCall, startNextQuarter, type CardState, type Session } from '../game/session';

const next = (s: Session) => startNextQuarter(finishCall(openCall(s), defaultCall(0.036)));
const mid = (() => {
  let s = newSession(3);
  for (let i = 0; i < 6; i++) s = next(s);
  // Cash to spare, so every answer to a bond coming due is on the table.
  return { ...s, state: { ...s.state, balance: { ...s.state.balance, cash: s.state.balance.cash + 600 } } };
})();

/** Every card a player can be dealt, in a mid-tenure briefing. */
const gone = new Set<string>([...BENCHED, ...BENCHED_CORE, 'promiseMissed']);
const kinds = [...Object.keys(CARD_DEFS), ...Object.keys(SITUATION_DEFS)].filter((k) => !gone.has(k));
const deck = kinds.map((kind) => {
  const def = SITUATION_DEFS[kind];
  const card: CardState = { id: `6-${kind}`, kind, choice: null, unitId: 'industrial', amount: 300, rivalId: 'bramwell', data: 1 };
  if (def?.group === 'consequence') card.cause = { quarter: 1, title: 'x', choice: 'y' };
  const s = { ...mid, rivals: mid.rivals.map((r) => (r.id === 'bramwell' ? { ...r, moves: [...r.moves, { kind: 'priceCut' as const, quarter: mid.quarter - 1, unitId: 'industrial', size: -0.03 }] } : r)) };
  def?.setup?.(s, card, new Rng(4));
  return { s: { ...s, cards: [card] }, card };
});

describe('exec advice comes from the exec’s own job', () => {
  it('both advisers on every card have a line of their own for every choice they could back', () => {
    const missing: string[] = [];
    for (const { s, card } of deck) {
      const v = cardView(s, card);
      for (const role of [leadRole(card.kind), secondRole(card.kind)])
        for (const o of [...v.options, { id: 'pass', action: '' }]) {
          const authored = v.voices.some((x) => x.who === role) && supports(card.kind, role, o.id, v);
          if (!authored && !adviceFor(card.kind, role, o.id, o.action).length) missing.push(`${card.kind}: ${role} on ${o.id}`);
        }
    }
    expect(missing).toEqual([]);
  });

  it('no line is used twice anywhere in the deck', () => {
    const lines = Object.values(ADVICE).flatMap((roles) => Object.values(roles).flatMap((t) => Object.values(t!).flat()));
    for (const { s, card } of deck) lines.push(...cardView(s, card).voices.map((x) => x.text));
    expect(lines.filter((x, i) => lines.indexOf(x) !== i)).toEqual([]);
  });

  it('every line is written for a choice that exists', () => {
    for (const [kind, roles] of Object.entries(ADVICE)) {
      // Kept for old saves. Activists and bids now speak through campaigncards.ts.
      if (gone.has(kind)) continue;
      const hit = deck.find((d) => d.card.kind === kind);
      expect(hit, kind).toBeDefined();
      const ids = [...cardView(hit!.s, hit!.card).options.map((o) => o.id), 'pass', 'up', 'down', 'any'];
      for (const [role, t] of Object.entries(roles)) {
        // A CFO being courted leaves the second seat to the COO.
        expect([leadRole(kind), secondRole(kind), ...(kind === 'raid' ? [secondRole(kind, 'cfo')] : [])], `${kind}: ${role}`).toContain(role);
        for (const id of Object.keys(t!)) expect(ids, `${kind}: ${role}`).toContain(id);
      }
    }
  });

  it('even without a written line, no two execs back the same choice in the same words', () => {
    const { s, card } = deck.find((d) => d.card.kind === 'keyCustomer')!;
    const bare = { ...card, kind: 'unwritten' };
    const v = cardView(s, card);
    const read = cardRead(s, card.id);
    for (const pick of ['service', 'pass']) {
      const said = (['cfo', 'coo', 'cto', 'cmo', 'gc', 'chro'] as Role[]).map((role) => lineFor(s, bare, v, { ...read.readBy(role), pick } as ExecRead));
      expect(new Set(said).size).toBe(6);
    }
  });

  it('over whole tenures, nobody in the room repeats anyone else', () => {
    for (let seed = 1; seed <= 6; seed++) {
      let s = newSession(seed);
      while (s.phase !== 'ended') {
        for (const c of s.cards) {
          const q = cardQuotes(s, c.id);
          const said = [...q.recs, ...q.others].map((x) => x.text);
          expect(new Set(said).size).toBe(said.length);
        }
        s = next(s);
      }
    }
  }, 180_000);
});
