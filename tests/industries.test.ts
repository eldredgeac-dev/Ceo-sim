import { describe, expect, it } from 'vitest';
import { INDUSTRIES, NEW_IDEAS, NEW_LARGE, NEW_MID } from '../data/industries';
import { MARKETS, MIX } from '../data/markets';
import { transact } from '../engine/portfolio';
import { sumOfParts, peersOf } from '../engine/street';
import { boardNo, distanceTo, fateOf, industryNews, industryOf, knows, nextSprawl, pairs, sprawlDue, stepsTo, strangers } from '../game/industries';
import { cfoPick, diligence, offerFor, setDealPick, voteOdds, type Offer } from '../game/mna';
import { ENGINE, STREET, closeQuarter, newSession, openCall, startNextQuarter, type Session } from '../game/session';
import { exposure } from '../game/exposure';
import { ideasNow } from '../game/ventures';

const at = (seed: number, q: number) => {
  let s = newSession(seed);
  while (s.quarter < q) s = startNextQuarter(closeQuarter(s));
  return s;
};
const on = (s: Session, n: number) => {
  for (let i = 0; i < n; i++) s = closeQuarter(startNextQuarter(s));
  return s;
};
/** A business from a new industry for sale now, at a fair price, and the bid wins. */
function forSale(s: Session, id: string): Session {
  const t = [...NEW_MID, ...NEW_LARGE].find((x) => x.unit.id === id)!;
  const margin = t.unit.grossMargin - t.unit.sgaRatio - t.unit.rdRatio - 0.02;
  const offer: Offer = { quarter: s.quarter, size: 'midSize', unitId: 'industrial', name: t.name, makes: t.makes, revenue: 600, margin, growth: 0, ask: 600 * margin * 10, premium: 0.2, rivalId: s.rivals[0]!.id, fit: t.fit, own: id, truth: { synergy: 20, gap: 0, hidden: 0 }, bidRoll: 0, voteRoll: 0 };
  return { ...s, offer };
}
const buy = (s: Session, id: string) => {
  const x = forSale(s, id);
  return closeQuarter(setDealPick(x, { ...cfoPick(x, x.offer!), own: true }));
};

describe('new industries', () => {
  it('there are six, each with two companies to buy, one idea to build and markets of its own', () => {
    for (const id of Object.keys(INDUSTRIES)) {
      for (const list of [NEW_MID, NEW_LARGE]) expect(list.filter((t) => t.industry === id)).toHaveLength(1);
      expect(NEW_IDEAS.filter((v) => v.industry === id)).toHaveLength(1);
    }
    const known = new Set(MARKETS.map((m) => m.id));
    for (const v of NEW_IDEAS) expect(Object.keys(MIX[v.unit.id] ?? {}).every((m) => known.has(m as never)) && MIX[v.unit.id], v.id).toBeTruthy();
    for (const t of [...NEW_MID, ...NEW_LARGE]) expect(Object.values(t.mix).reduce((a, x) => a + x!, 0)).toBeCloseTo(1);
  });

  it('what you own brings an industry closer, and far moves are harder to read', () => {
    const s = at(3, 6);
    expect(distanceTo(s.state, INDUSTRIES.software)).toMatchObject({ steps: 3, label: 'Another world' });
    const cloud = buy(s, 'northbank');
    expect(distanceTo(cloud.state, INDUSTRIES.software).steps).toBe(2);
    expect(distanceTo(cloud.state, INDUSTRIES.cloud).steps).toBe(0);
    const wide = (x: Session) => { const d = diligence(x, x.offer!, true); return (d.alone[1] - d.alone[0]) / d.alone[1]; };
    const far = forSale(s, 'tabula');
    const near = { ...far, offer: { ...far.offer!, own: 'aldous' } };
    expect(wide(far)).toBeGreaterThan(wide(near));
    expect(Math.abs(fateOf(1, 'tabula', 3))).toBeCloseTo(3 * Math.abs(fateOf(1, 'tabula', 1)));
  });

  it('the board has a say in a far move, and not in a near one', () => {
    const s = at(3, 6);
    const far = forSale(s, 'tabula');
    const pick = cfoPick(far, far.offer!);
    expect(voteOdds(far, far.offer!, pick)).toBeGreaterThan(0.1);
    const near = forSale(s, 'halvorsen');
    expect(voteOdds(near, near.offer!, pick)).toBeNull();
    const cold = { ...s, board: { ...(s.board ?? {}), confidence: 20 } } as Session;
    expect(boardNo(cold, 3)).toMatch(/board/);
    expect(boardNo(cold, 1)).toBeNull();
  });

  it('each is priced against its own industry', () => {
    const s = on(buy(at(3, 6), 'tabula'), 1);
    const plain = sumOfParts(s.state.street.parts, s.state.trailing, STREET).parts.find((p) => p.id === 'tabula')!;
    const own = sumOfParts(s.state.street.parts, s.state.trailing, STREET, {}, 0.6, peersOf(s.state.config)).parts.find((p) => p.id === 'tabula')!;
    expect(own.spread - plain.spread).toBeCloseTo(INDUSTRIES.software.turns);
  });

  it('the Street marks down a company that does a bit of everything, unless it beats its rivals', () => {
    let s = at(3, 6);
    s = on(buy(s, 'tabula'), 1);
    expect(strangers(s.state).map((u) => u.id)).toEqual(['tabula']);
    const poor = { ...s.state, street: { ...s.state.street, valuation: { ...s.state.street.valuation, standing: { growth: -0.5, margin: -0.5, returns: -0.5 } } } };
    const rich = { ...s.state, street: { ...s.state.street, valuation: { ...s.state.street.valuation, standing: { growth: 1, margin: 1, returns: 1 } } } };
    expect(sprawlDue(poor)).toBeGreaterThan(0.03);
    expect(sprawlDue(rich)).toBe(0);
    expect(nextSprawl({ ...poor, sprawl: 0 })).toBeGreaterThan(0);
    const seen = exposure({ ...s, state: { ...poor, sprawl: 0.06 } });
    expect(seen.reasons.some((r) => r.id === 'sprawl')).toBe(true);
    expect(transact(s.state, { sprawl: 0.04 }, ENGINE).state.sprawl).toBe(0.04);
  });

  it('related units help each other, and the one who knows the trade should run it', () => {
    const s = on(buy(at(3, 6), 'northbank'), 1);
    expect(pairs(s.state).map((p) => [p.a, p.b])).toEqual([['northbank', 'electronics']]);
    expect(knows(s, 'northbank')).toBe(true);
    const p = s.team.presidents!.northbank!;
    expect(knows({ ...s, team: { ...s.team, presidents: { ...s.team.presidents, northbank: { ...p, from: 'bench' } } } }, 'northbank')).toBe(false);
  });

  it('each industry makes news of its own kind, and every game can find one', () => {
    for (const [id, kinds] of Object.entries({ halvorsen: ['aeroLost', 'aeroWon'], ellery: ['healthHeld', 'healthYes'], tabula: ['softCopied'], northbank: ['cloudRush', 'cloudWar'], kestrel: ['powerDown', 'powerUp'], harborlight: ['creditCrunch'] })) {
      const s0 = buy(at(5, 5), id);
      const seen = new Set<string>();
      for (let seed = 1; seed < 9; seed++)
        for (let q = 6; q < 40; q++) for (const n of industryNews({ ...s0, seed, quarter: q, state: { ...s0.state, regime: q % 9 ? 'expansion' : 'recession' } })) seen.add(n.kind);
      expect([...seen].filter((k) => !k.startsWith('fate')).sort(), id).toEqual(kinds);
      const s = on(s0, 3);
      for (const n of s.notes.filter((x) => x.unitId === id)) expect(n.text).toBeTruthy();
    }
    const s = at(1, 1);
    expect(ideasNow(s).filter((v) => v.industry)).toHaveLength(1);
    expect(stepsTo(s.state, 'industrial')).toBe(0);
    void openCall; void offerFor;
  });
});
