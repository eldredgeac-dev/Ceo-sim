/** Stock splits (design doc §10): more shares of the same company. Nothing else may move, and every screen reads in the new shares. */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { averageTarget } from '../game/analysts';
import { epsView } from '../game/bridges';
import { handOver } from '../game/career';
import { chartData } from '../game/chart';
import { withDeck } from '../game/deck';
import { priceView } from '../game/explain';
import { cent, dollars, epsDelta, setSplit, shareCount, splitNow } from '../game/format';
import { capView } from '../game/investors';
import { withLedger } from '../game/ledger';
import { readSave } from '../game/saves';
import { closeQuarter, newSession, serialize, startNextQuarter, type Session } from '../game/session';
import { showFor } from '../game/size';
import { SPLIT_WAIT, declineSplit, rewordText, splitNews, splitOffer, splitStock } from '../game/splits';
import { valuationView } from '../game/valuation';

const play = (s: Session) => withDeck(withLedger(closeQuarter(s)));
const dear = (s: Session, price: number): Session => ({ ...s, state: { ...s.state, street: { ...s.state.street, price } } });
/** A briefing in the third year, with the stock at $1,240. */
let high: Session;
let split: Session;
const numbers = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (k, v) => (['split', 'splits', 'splitNo', 'decks'].includes(k) || typeof v === 'string' ? undefined : v)));
/** Saved and opened again. */
const reopened = (s: Session): Session => {
  const r = readSave(serialize(s));
  if (!r.ok) throw new Error('the save did not open');
  return r.session;
};
const num = (x: string) => Number(x.replace(/[^\d.]/g, ''));

beforeAll(() => {
  let s = newSession(3);
  while (s.quarter < 8) s = startNextQuarter(play(s));
  high = dear(s, 1240);
  showFor(high.state);
  split = splitStock(high);
}, 120_000);
afterEach(() => setSplit(1));

describe('the offer', () => {
  it('comes only when the price is high, and aims for about $100', () => {
    expect(splitOffer(high)).toEqual({ ratio: 10, price: 1240 });
    expect(splitOffer(dear(high, 299))).toBeNull();
    expect(splitOffer(split)).toBeNull();
    expect(splitNews(split)?.ratio).toBe(10);
  });

  it('a no holds for a year, then the board asks again', () => {
    const no = declineSplit(high);
    expect(no.state).toBe(high.state);
    expect(splitOffer(no)).toBeNull();
    expect(splitOffer({ ...no, quarter: no.quarter + SPLIT_WAIT - 1 })).toBeNull();
    expect(splitOffer({ ...no, quarter: no.quarter + SPLIT_WAIT })?.ratio).toBe(10);
  });

  it('an old save whose stock went past $1,000 gets the offer as soon as it opens', () => {
    const old = reopened(high);
    expect(old.state.split).toBeUndefined();
    expect(splitOffer(old)?.ratio).toBe(10);
  });
});

describe('a split changes what one share is, and nothing else', () => {
  let [plain, cut]: Session[] = [];
  beforeAll(() => {
    [plain, cut] = [high, split];
    for (let i = 0; i < 3; i++) {
      showFor(plain!.state);
      plain = play(plain!);
      showFor(cut!.state);
      cut = play(cut!);
      expect(splitNow()).toBe(10);
      if (i < 2) [plain, cut] = [startNextQuarter(plain), startNextQuarter(cut)];
    }
  }, 120_000);

  it('the game plays on exactly the same: prices, returns, goals, score', () => {
    expect(numbers(cut)).toEqual(numbers(plain));
  });

  it('price times shares is the same company, and its history reads in the new shares', () => {
    const s = cut!;
    const read = () => ({
      price: num(dollars(s.state.street.price)), first: num(dollars(s.state.initialPrice)), shares: num(shareCount(s.state.sharesOutstanding)),
      eps: s.records.map((r) => num(dollars(r.point.adjustedEps))), target: num(dollars(averageTarget(s.analysts!))), cap: capView(s),
      grants: num(dollars(s.workforce.grants[0]!.strike)), returns: s.records.map((r) => r.totalReturn), pe: valuationView(s)?.you.pe,
    });
    showFor(plain!.state);
    const before = read();
    showFor(s.state);
    const after = read();
    for (const k of ['price', 'first', 'target', 'grants'] as const) expect(Math.abs(after[k] - before[k] / 10), k).toBeLessThan(0.0051);
    after.eps.forEach((x, i) => expect(Math.abs(x - before.eps[i]! / 10)).toBeLessThan(0.0051));
    expect(after.cap).toEqual(before.cap);
    expect(after.returns).toEqual(before.returns);
    expect(after.pe).toBe(before.pe);
  });

  it('the count of shares goes up by as much as the price comes down', () => {
    const m = cut!.state.sharesOutstanding;
    setSplit(1);
    expect(shareCount(50)).toBe('50.0M');
    setSplit(10);
    expect(shareCount(50)).toBe('500.0M');
    expect(shareCount(m)).toMatch(/[MB]$/);
  });

  it('EPS bars, guidance and the price move still add up to the new cent', () => {
    showFor(cut!.state);
    const v = epsView(cut!, 'year');
    expect(v.rows.reduce((a, r) => a + r.value, 0)).toBeCloseTo(v.to - v.from, 6);
    for (const r of v.rows) expect(cent(r.value)).toBeCloseTo(r.value, 6);
    const p = priceView(cut!);
    expect(p.eps.pts + p.pe.pts).toBeCloseTo(p.ret, 6);
  });

  it('the chart’s returns and size don’t jump', () => {
    for (const m of ['return', 'cap'] as const) {
      showFor(plain!.state);
      const a = chartData(plain!, 'Tenure', m);
      showFor(cut!.state);
      expect(JSON.stringify(chartData(cut!, 'Tenure', m))).toBe(JSON.stringify(a));
    }
  });
});

describe('what was written before the split', () => {
  it('old slides read in the new shares, and their rows still add up', () => {
    setSplit(10);
    expect(split.decks!.length).toBe(high.decks!.length);
    split.decks!.forEach((d, i) => {
      const old = high.decks![i]!;
      expect(d.split).toBe(10);
      expect(Math.abs(num(d.cover.eps) - num(old.cover.eps) / 10)).toBeLessThan(0.0051);
      if (!d.earnings) return;
      expect(d.earnings.rows.reduce((a, r) => a + r.eps, 0)).toBeCloseTo(d.earnings.eps[1] - d.earnings.eps[0], 6);
      for (const r of d.earnings.rows) expect(epsDelta(r.eps)).toMatch(/^[+−]?\$\d+\.\d\d$/);
    });
  });

  it('only amounts for each share change, never millions or billions', () => {
    expect(rewordText('EPS of $5.20, sales of $5.20B and $31.50M of buybacks', 10)).toBe('EPS of $0.52, sales of $5.20B and $31.50M of buybacks');
    expect(rewordText('They offer $1,240.00 a share for 250.0M shares', 4)).toBe('They offer $310.00 a share for 1B shares');
    expect(rewordText('We beat by $0.01 a share', 10)).toBe('We beat by less than a cent a share');
    expect(rewordText('+$0.01', 10)).toBe('+$0.00');
  });

  it('notes and news keep their meaning', () => {
    const noted: Session = { ...high, notes: [{ kind: 'x', quarter: 8, text: 'You said no to $900.00 a share.', tone: 'neutral', fired: true, cause: { quarter: 7, title: 't', choice: 'c' } }] };
    expect(splitStock(noted).notes[0]!.text).toBe('You said no to $90.00 a share.');
  });
});

describe('later', () => {
  it('a second split counts on from the first', () => {
    const again = splitStock(dear({ ...split, quarter: split.quarter + 1 }, 4000));
    expect(again.state.split).toBe(40);
    expect(again.splits!.map((x) => x.ratio)).toEqual([10, 4]);
    expect(dollars(4000)).toBe('$100.00');
    expect(again.decks!.every((d) => d.split === 40)).toBe(true);
  });

  it('it survives saving, and goes with the company when you change jobs', () => {
    expect(reopened(split).state.split).toBe(10);
    expect(handOver(split.state).split).toBe(10);
  });
});
