/** The smaller-bugs list from the playtest, one block per bug. */
import { describe, expect, it } from 'vitest';
import { epsStory, epsView, type BridgeRow } from '../game/bridges';
import { analystQuestions } from '../game/call';
import { moveStory, namedBars, priceView } from '../game/explain';
import { pointsText } from '../game/peers';
import { CLASH_PAIRS, DARLING_STREET, ROLES, contradicts, inheritedTeam, market, presetTeam, shownRating } from '../game/execs';
import { money, points } from '../game/format';
import { withLedger } from '../game/ledger';
import { quarterCost } from '../game/initiatives';
import { PRODUCT_NAMES, rdProjects } from '../game/kpis';
import { recapTargets, replay } from '../game/recap';
import { SAVE_VERSION, closeQuarter, decisionPlace, planCalls, deserialize, newSession, openCall, serialize, setAutoCash, setOrders, startNextQuarter, tenureTsr, type Session } from '../game/session';
import { CASH_LINE, KEEP_QUARTERS, cashMove, cfoCashCall, spareCashOf } from '../game/treasury';
import { DIVISIONS, need } from '../game/workforce';

const step = (s: Session) => startNextQuarter(closeQuarter(openCall(s).call!.from));
function tenure(seed: number, tweak: (s: Session) => Session = (s) => s): { briefings: Session[]; end: Session } {
  const briefings: Session[] = [];
  let s = newSession(seed);
  while (s.phase !== 'ended') {
    s = tweak(s);
    briefings.push(s);
    s = step(s);
  }
  return { briefings, end: s };
}
const TENURES = [1, 2, 3, 4, 5, 6].map((x) => tenure(x));

describe('2: the EPS summary names the bars that did it', () => {
  const row = (id: string, value: number): BridgeRow => ({ id, label: id, value });

  it('SG&A and R&D, not one-time items, when they caused the drop', () => {
    const text = epsStory(-0.1, 0, -0.01, [row('volume', 0.02), row('sga', -0.06), row('rd', -0.05), row('oneTime', -0.01)]);
    expect(text).toContain('SG&A (−$0.06) and R&D (−$0.05)');
    expect(text).not.toMatch(/one-time|tax|share count/);
  });

  it('in real games, every drag and lift named is the largest bar in that direction', () => {
    let drops = 0;
    for (const { briefings } of TENURES)
      for (const s of briefings.slice(5)) {
        const v = epsView(s, 'quarter');
        const change = Math.round((v.to - v.from) * 100);
        if (change === 0) continue;
        const worst = [...v.rows].sort((a, b) => (change < 0 ? a.value - b.value : b.value - a.value))[0]!;
        expect(v.story).toContain(`${change < 0 ? '−' : '+'}$${Math.abs(worst.value).toFixed(2)}`);
        if (change < 0) drops++;
      }
    expect(drops).toBeGreaterThan(5);
  });
});

describe('3: the "What moved the stock" headline names the biggest bars on the screen', () => {
  it('in real games, each bar named is the biggest in its direction, with its number', () => {
    const named = new Set<string>();
    for (const seed of [1, 2, 3, 4]) {
      let s = newSession(seed);
      for (let q = 0; q < 12; q++) {
        s = withLedger(closeQuarter(s));
        const v = priceView(s);
        expect(v.epsRows.length).toBeGreaterThan(0);
        // Your stock against the rivals first, in the figures shown.
        expect(v.gap).toBeCloseTo(v.ret - v.rivals!, 9);
        expect(v.story).toMatch(/^The rivals’ stocks (rose|fell|were flat)/);
        expect(v.story).toContain(v.gap === 0 ? 'you did the same' : `${pointsText(v.gap!)} ${v.gap! > 0 ? 'better' : 'worse'}`);
        // Then the biggest bars, leaving out what moved every rival's stock too.
        const bars = namedBars(v);
        expect(bars).toHaveLength(v.epsRows.length + v.peRows.length - 2);
        const said = [...v.story.matchAll(/The biggest (lift|drag) was (.+?): ([+−][\d.]+)\.(?= The biggest|$)/g)];
        expect(said.length).toBeGreaterThan(0);
        for (const [, way, name, pts] of said) {
          const dir = way === 'lift' ? 1 : -1;
          const top = Math.max(...bars.map((b) => dir * b.pts));
          expect(pts).toBe(points(dir * top));
          expect(bars.some((b) => b.name === name && Math.abs(dir * b.pts - top) < 1e-9), `${name}`).toBe(true);
          named.add(name!);
        }
        // Ahead of the rivals, the lift comes first.
        if (said.length === 2) expect(said[0]![1]).toBe(v.gap! >= 0 ? 'lift' : 'drag');
        s = startNextQuarter(s);
      }
    }
    // These games are on autopilot, with the shared market moves left out, so few causes can lead.
    expect(named.size).toBeGreaterThanOrEqual(5);
  });

  it('names your own news inside its bar, and falls back to EPS without a choice ledger', () => {
    const bar = { id: 'ownNews' as const, label: 'News from your choices', pts: -0.03, notYou: false, details: [{ cause: 'ownNews' as const, label: 'Fight with the activist', pts: -0.03 }] };
    const v = { ret: -0.02, eps: { before: 2, after: 2.02, pts: 0.01 }, epsRows: [], peRows: [bar] };
    expect(moveStory(v)).toBe('The biggest drag was news from your choices (Fight with the activist): −3.0. The biggest lift was the EPS change: +1.0.');
  });
});

describe('4: exec traits don’t contradict each other or the ratings', () => {
  it('blocks the pairs that clash between people, and Cost Cutter with Visionary', () => {
    expect(contradicts('costCutter', 'visionary')).toBe(true);
    for (const [a, b] of CLASH_PAIRS) expect(contradicts(b, a)).toBe(true);
    expect(contradicts('visionary', 'streetDarling')).toBe(false);
  });

  it('over every team and hiring market', () => {
    let darlings = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const s = newSession(seed);
      const execs = [inheritedTeam(seed), presetTeam(seed, 'weak'), presetTeam(seed, 'strong')].flatMap((t) => ROLES.map((r) => t.seats[r])).concat(ROLES.flatMap((r) => market(s, r)));
      for (const e of execs) {
        for (const a of e.traits) for (const b of e.traits) expect(a !== b && contradicts(a, b), `${seed} ${e.id}: ${e.traits}`).toBe(false);
        if (!e.traits.includes('streetDarling')) continue;
        darlings++;
        expect(e.ratings.street).toBeGreaterThanOrEqual(DARLING_STREET);
        expect(shownRating(s, e, 'street').mid).toBeGreaterThanOrEqual(DARLING_STREET);
      }
    }
    expect(darlings).toBeGreaterThan(50);
  });
});

describe('5: the decision counter counts what the briefing lists', () => {
  it('Q1: unit review, strategy, one card, and the people plan only if it needs you; Q2: strategy and two cards', () => {
    const s = newSession(7);
    expect(decisionPlace(s, s.cards[0]!.id)).toEqual({ n: 3, of: 3 });
    const low = { ...s, workforce: { ...s.workforce, morale: 45 } };
    expect(planCalls(low)[0]).toMatch(/Morale is down to 45/);
    expect(decisionPlace(low, low.cards[0]!.id)).toEqual({ n: 4, of: 4 });
    const q2 = step(s);
    expect(q2.cards.map((c) => decisionPlace(q2, c.id))).toEqual([{ n: 2, of: 3 }, { n: 3, of: 3 }]);
    expect(planCalls(q2)).toEqual([]);
  });
});

describe('6: a finished tenure reloads', () => {
  const end = TENURES[0]!.end;
  it('from this version and the one before, with the same result', () => {
    for (const version of [SAVE_VERSION, 8]) {
      const back = deserialize(serialize({ ...end, version }))!;
      expect(back.phase).toBe('ended');
      expect(tenureTsr(back)).toEqual(tenureTsr(end));
    }
  });
  it('but an unfinished game from an older version still doesn’t', () => {
    expect(deserialize(serialize({ ...newSession(1), version: 8 }))).toBeNull();
  });
});

describe('7: the CFO acts on spare cash', () => {
  const rich = (s: Session, extra: number): Session => ({ ...s, cards: s.cards.filter((c) => c.kind !== 'spareCash'), state: { ...s.state, balance: { ...s.state.balance, cash: s.state.balance.cash + extra } } });
  const mid = { ...TENURES[0]!.briefings[6]! };
  const calm = { ...mid, history: [], state: { ...mid.state, regime: 'expansion' as const } };

  it('only past the line, and never when you switched it off', () => {
    const s = rich(calm, 950);
    expect(spareCashOf(s.state)).toBeGreaterThanOrEqual(CASH_LINE);
    expect(cashMove(s)).toBeDefined();
    expect(cashMove(setAutoCash(s, false))).toBeUndefined();
    const lean = rich(calm, CASH_LINE - 50 - spareCashOf(calm.state));
    expect(cashMove(lean)).toBeUndefined();
  });

  it('pays down debt when leverage is high, holds in a recession, buys back otherwise', () => {
    const s = rich(calm, 950);
    expect(cfoCashCall(s)).toBe('buyback');
    expect(cfoCashCall({ ...s, state: { ...s.state, regime: 'recession' } })).toBe('hold');
    expect(cfoCashCall({ ...s, state: { ...s.state, balance: { ...s.state.balance, debt: s.state.balance.debt + 6000 } } })).toBe('paydown');
  });

  it('your own "keep it" stands for a year', () => {
    const s = rich(calm, 950);
    const kept = (ago: number, by?: 'cfo') => ({ ...s, history: [{ quarter: s.quarter - ago, cards: [{ id: 'x', kind: 'spareCash', choice: 'pass', ...(by ? { by } : {}) }] }] }) as unknown as Session;
    expect(cashMove(kept(KEEP_QUARTERS))).toBeUndefined();
    expect(cashMove(kept(KEEP_QUARTERS + 1))).toBeDefined();
    expect(cashMove(kept(1, 'cfo'))).toBeDefined();
  });

  it('cash no longer piles up on autopilot; the moves are logged, measured and replay exactly', () => {
    let moves = 0;
    for (const { end } of TENURES) {
      expect(spareCashOf(end.state)).toBeLessThan(1500);
      moves += end.history.filter((h) => h.cash).length;
      expect(replay(end.seed, end.history).state.street.price).toBe(end.state.street.price);
    }
    expect(moves).toBeGreaterThan(6);
    // With the CFO's sweeps off, the same games end with more cash idle.
    const idle = (ends: Session[]) => ends.reduce((t, x) => t + spareCashOf(x.state), 0);
    const hoards = TENURES.map((_, i) => tenure(i + 1, (s) => setAutoCash(s, false)).end);
    expect(idle(hoards)).toBeGreaterThan(idle(TENURES.map((x) => x.end)));
    const s = TENURES[0]!.end;
    const last = s.history.filter((h) => h.cash).at(-1)!;
    const shown = recapTargets({ ...s, quarter: last.quarter + 1, history: s.history.slice(0, last.quarter + 1) }).find((t) => t.id === `cash-${last.quarter}`)!;
    expect(shown.title).toMatch(/^Spare cash: (repaid|bought back) \$/);
    expect(shown.by).toBe('CFO');
  });
});

describe('8: R&D programs have product names', () => {
  it('specific to the unit, distinct, and the same program moves up the stages to its launch', () => {
    const { state } = newSession(3);
    const seen: Record<string, { stage: string; launch: number }[]> = {};
    for (let q = 0; q < 20; q++) {
      const ps = rdProjects(state, q, []);
      expect(new Set(ps.map((p) => p.name)).size).toBe(ps.length);
      for (const p of ps) {
        expect(PRODUCT_NAMES[p.unitId]).toContain(p.name);
        expect(p.launchQuarter).toBeGreaterThan(q);
        (seen[p.name] ??= []).push({ stage: p.stage, launch: p.launchQuarter });
      }
    }
    const order = ['Concept', 'Development', 'Launch'];
    for (const rows of Object.values(seen)) {
      expect(new Set(rows.map((r) => r.launch)).size).toBe(1);
      const at = rows.map((r) => order.indexOf(r.stage));
      expect(at).toEqual([...at].sort((a, b) => a - b));
    }
  });
});

describe('9: division talent', () => {
  it('differs by division, averages 100 over the company, and stays different', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = newSession(seed);
      const q = DIVISIONS.map((d) => s.workforce.divisions[d.id].quality);
      expect(new Set(q.map((x) => Math.round(100 * x))).size).toBeGreaterThan(3);
      const hc = DIVISIONS.map((d) => need(s.state, d.id));
      expect(q.reduce((a, x, i) => a + x * hc[i]!, 0) / hc.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 9);
      const late = DIVISIONS.map((d) => TENURES[seed - 1]!.end.workforce.divisions[d.id].quality);
      expect(Math.max(...late) - Math.min(...late)).toBeGreaterThan(0.03);
    }
  });
});

describe('10: the analyst question bank', () => {
  it('says "your own guide" only when EPS was below it', () => {
    const s = openCall(newSession(5));
    const r = s.records[0]!;
    const ask = (guidance: number) => {
      const missed = { ...r, surprise: -0.05, consensus: r.income.adjustedEps + 0.03, guidance };
      return analystQuestions({ ...s, records: [missed] }, 'conservative').find((q) => q.id === 'miss')!.text;
    };
    expect(ask(r.income.adjustedEps + 0.02)).toContain('a miss on your own guide');
    expect(ask(r.income.adjustedEps - 0.02)).toContain('a miss against the Street');
  });

  it('quotes one program’s own cost when several are running', () => {
    let asked = 0;
    for (let seed = 1; seed <= 12; seed++) {
      let s = setOrders(newSession(seed), { start: [{ defId: 'pricing' }, { defId: 'digital' }], scale: [], kill: [] });
      s = startNextQuarter(closeQuarter(s));
      const open = openCall(s);
      const q = analystQuestions(open, 'conservative').find((x) => x.id === 'programSpend');
      if (!q) continue;
      asked++;
      const first = open.initiatives.find((a) => a.status === 'running')!;
      const cost = quarterCost({ ...open, quarter: 1 }, first, 1).opex;
      expect(open.state.street.lastInvestment!).toBeGreaterThan(cost * 1.3);
      expect(q.text).toContain(`${money(cost)} a quarter`);
    }
    expect(asked).toBeGreaterThan(0);
  });
});
