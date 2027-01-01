/** The smaller-bugs list from the playtest, one block per bug. */
import { describe, expect, it } from 'vitest';
import { epsStory, epsView, type BridgeRow } from '../game/bridges';
import { analystQuestions } from '../game/call';
import { priceStory } from '../game/explain';
import { CLASH_PAIRS, DARLING_FAME, ROLES, contradicts, inheritedTeam, market, fame, presetTeam } from '../game/execs';
import { money, pct, span } from '../game/format';
import { quarterCost } from '../game/initiatives';
import { shelfOf } from '../data/products';
import { rdProjects } from '../game/kpis';
import { recapTargets, replay } from '../game/recap';
import { SAVE_VERSION, setCapital, report, closeQuarter, decisionPlace, planCalls, deserialize, newSession, openCall, serialize, setAutoCash, setOrders, startNextQuarter, tenureTsr, type Session } from '../game/session';
import { CASH_LINE, KEEP_QUARTERS, cashMove, cfoCashCall, spareCashOf } from '../game/treasury';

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
    expect(text).not.toMatch(/one-off|tax|share count/);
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

describe('3: the stock story', () => {
  it('names your own big move and what pulled the other way', () => {
    const row = (id: 'ownNews' | 'sector', pts: number, label: string) => ({ id, label, pts, notYou: id === 'sector', details: id === 'ownNews' ? [{ cause: 'ownNews' as const, label, pts }] : [] });
    const v = { ret: -0.02, eps: { before: 2, after: 2.02, pts: 0.01 }, pe: { before: 18, after: 17.5, pts: -0.03 }, peRows: [row('ownNews', -0.05, 'The dividend cut'), row('sector', 0.02, 'Sector')] };
    expect(priceStory(v)).toBe('EPS added 1.0 points to the stock: the last four quarters came to $2.02, up from $2.00. The P/E took 3.0 points off the stock, going from 18.0 to 17.5 times earnings, mostly because of the dividend cut (−5.0). It would have been worse, but the whole sector rose (+2.0).');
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
        expect(fame(e)).toBeGreaterThanOrEqual(DARLING_FAME);
      }
    }
    expect(darlings).toBeGreaterThan(50);
  });
});

describe('5: the decision counter counts what the briefing lists', () => {
  it('Q1: unit review, market bets, capital plan, strategy, one card, and the people plan only if it needs you; Q2: strategy and two cards', () => {
    const s = newSession(7);
    expect(decisionPlace(s, s.cards[0]!.id)).toEqual({ n: 5, of: 5 });
    const low = { ...s, workforce: { ...s.workforce, morale: 45 } };
    expect(planCalls(low)[0]).toMatch(/Morale is down to 45/);
    expect(decisionPlace(low, low.cards[0]!.id)).toEqual({ n: 6, of: 6 });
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
  const rich = (s: Session, extra: number): Session => ({ ...s, capital: { ...s.capital, buyback: 0, debt: 0 }, state: { ...s.state, balance: { ...s.state.balance, cash: s.state.balance.cash + extra } } });
  // A first quarter: during the year the plan runs as it is, and extra cash is the player's call.
  const mid = { ...TENURES[0]!.briefings[4]! };
  const calm = { ...mid, history: [], state: { ...mid.state, regime: 'expansion' as const } };

  it('only past the line, and never when you switched it off', () => {
    const s = rich(calm, 950);
    expect(spareCashOf(s.state)).toBeGreaterThanOrEqual(CASH_LINE);
    expect(cashMove(s)).toBeDefined();
    expect(cashMove(setAutoCash(s, false))).toBeUndefined();
    const lean = rich(calm, CASH_LINE - 50 - spareCashOf(calm.state));
    expect(cashMove(lean)).toBeUndefined();
    const later = { ...rich({ ...calm, quarter: 5 }, 950) };
    expect(cashMove(later)).toBeUndefined();
  });

  it('pays down debt when leverage is high, holds in a recession, buys back otherwise', () => {
    const s = rich(calm, 950);
    expect(cfoCashCall(s)).toBe('buyback');
    expect(cfoCashCall({ ...s, state: { ...s.state, regime: 'recession' } })).toBe('hold');
    expect(cfoCashCall({ ...s, state: { ...s.state, balance: { ...s.state.balance, debt: s.state.balance.debt + 6000 } } })).toBe('paydown');
  });

  it('leaves alone what the capital plan still has a use for', () => {
    const s = rich(calm, 950);
    expect(cashMove({ ...s, capital: { ...s.capital, deals: 1000 } })).toBeUndefined();
    expect(cashMove({ ...s, capital: { ...s.capital, buyback: 1000 }, capitalUsed: { bought: 0, sold: 0 } })).toBeUndefined();
  });

  it('cash no longer piles up on autopilot; the moves are logged, measured and replay exactly', () => {
    let moves = 0;
    // The CFO's own draft leaves little idle: a plan that keeps the cash and says nothing about it is what they act on.
    const keeper = (s0: Session, sweep: boolean): Session => {
      let s = setAutoCash(s0, sweep);
      while (s.phase !== 'ended') {
        if (s.quarter % 4 === 0) s = setCapital(s, { ...s.capital, buyback: 0, debt: 0 });
        s = startNextQuarter(report(s));
      }
      return s;
    };
    const kept = [1, 2, 3, 4, 5, 6].map((x) => keeper(newSession(x), true));
    for (const { end } of TENURES) {
      // A business sold in the last year leaves its price in the bank for a while: that isn't piling up.
      if (!(end.state.changes ?? []).some((c) => c.kind === 'leave' && c.quarter >= end.quarter - 4)) expect(spareCashOf(end.state)).toBeLessThan(1500);
      expect(replay(end.seed, end.history).state.street.price).toBe(end.state.street.price);
    }
    for (const end of kept) {
      moves += end.history.filter((h) => h.cash).length;
      expect(end.history.every((h) => !h.cash || h.quarter % 4 === 0)).toBe(true);
      expect(replay(end.seed, end.history).state.street.price).toBe(end.state.street.price);
    }
    expect(moves).toBeGreaterThan(3);
    // With the CFO's sweeps off, the same games have more cash idle.
    const idle = (games: Session[]) => games.reduce((t, g) => t + g.records.reduce((a, r) => a + r.balance.cash, 0), 0);
    expect(idle([1, 2, 3, 4, 5, 6].map((x) => keeper(newSession(x), false)))).toBeGreaterThan(idle(kept));
    const s = kept.find((t) => t.history.some((h) => h.cash))!;
    const last = s.history.filter((h) => h.cash).at(-1)!;
    const shown = recapTargets({ ...s, quarter: last.quarter + 1, history: s.history.slice(0, last.quarter + 1) }).find((t) => t.id === `cash-${last.quarter}`)!;
    expect(shown.title).toMatch(/^Spare cash: (repaid|bought back) \$/);
    expect(shown.by).toBe('CFO');
  }, 180_000);
});

describe('8: R&D programs have product names', () => {
  it('specific to the unit, distinct, and the same program moves up the stages to its launch', () => {
    const { state } = newSession(3);
    const seen: Record<string, { stage: string; launch: number }[]> = {};
    for (let q = 0; q < 20; q++) {
      const ps = rdProjects(state, q, []);
      expect(new Set(ps.map((p) => p.name)).size).toBe(ps.length);
      for (const p of ps) {
        expect(shelfOf(state.config.ticker, p.unitId)!.labs.some(([name]) => p.name.startsWith(name))).toBe(true);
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

describe('9: inherited talent', () => {
  it('differs from game to game', () => {
    expect(new Set([1, 2, 3, 4, 5, 6].map((seed) => newSession(seed).workforce.quality)).size).toBe(6);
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

describe('Numbers in words', () => {
  it('never shows a minus zero, and counts one quarter as one', () => {
    expect(pct(-0.0002, 1)).toBe('0.0%');
    expect(pct(-0.012, 1)).toBe('−1.2%');
    expect(money(-0.3)).toBe('$0M');
    expect(money(-12)).toBe('−$12M');
    expect(money(999.7)).toBe('$1B');
    expect([1, 3, 4, 8].map(span)).toEqual(['1 quarter', '3 quarters', '1 year', '2 years']);
  });
});
