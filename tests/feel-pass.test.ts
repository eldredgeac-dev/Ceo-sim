/** The feel pass before M6: you against the rivals, fairer credibility, causes named, and the tenure review. */
import { beforeAll, describe, expect, it } from 'vitest';
import { deliberate, upgradeTeam } from '../bots/players';
import { defaultStreetParams as SP } from '../data/industrial';
import { missShare, updateCredibility } from '../engine/street';
import { credibilityChange } from '../game/credibility';
import { CLOSE_TO_LUCK, faded, peRows, priceView } from '../game/explain';
import { points } from '../game/format';
import { epsOf, withLedger } from '../game/ledger';
import { peerView, stockAgainst } from '../game/peers';
import { replay } from '../game/recap';
import { bestAndWorst, epsSplit, returnBridge, reviewView, shareValue } from '../game/review';
import { closeQuarter, deserialize, newSession, serialize, startNextQuarter, tenureTsr, type Session } from '../game/session';
import { playTo } from './play';

const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
let games: Session[][] = [];
beforeAll(() => {
  games = [101, 102, 103, 104].map((seed) => playTo(seed, deliberate({ team: upgradeTeam }), withLedger));
}, 120_000);

describe('1: against the rivals', () => {
  it('every quarter has the comparison, and each gap is the two figures shown', () => {
    for (const s of games.flat()) {
      const v = peerView(s)!;
      expect(v.rows.slice(0, 2).map((r) => r.id)).toEqual(['sales', 'margin']);
      const read = (x: string) => Number(x.replace('−', '-').replace(/[%pt ]/g, ''));
      for (const r of [...v.rows, stockAgainst(s)!]) {
        expect(100 * r.gap).toBeCloseTo(read(r.you) - read(r.rivals), 6);
        expect(100 * r.gap).toBeCloseTo(read(r.gapText), 6);
      }
      expect(v.story).toMatch(/^The (rivals’|recession cut the rivals’) (EPS|sales)/);
      expect(v.story).toMatch(/(points? (better|worse) than|level with) the rivals\.$/);
    }
  });

  const lead = (s: Session) => {
    const v = priceView(s);
    const said = v.story.match(/What put you (?:ahead|behind) most(?:, [a-z ]+ aside,)? was (.+?): [+−][\d.]+\./)?.[1];
    return { v, bar: v.gapBars.find((b) => b.name === said)! };
  };

  it('bot check: the headline leads with luck in under 20% of quarters, and with the market in under 10%', () => {
    const all = games.flat().map((s) => lead(s).bar);
    expect(all.length).toBe(80);
    expect(all.every(Boolean)).toBe(true);
    const share = (who: string) => all.filter((b) => b.who === who).length / all.length;
    expect(share('luck')).toBeLessThan(0.2);
    expect(share('market')).toBeLessThan(0.1);
    expect(share('you')).toBeGreaterThan(share('rivals'));
  });

  it('what made the gap adds up to it, and luck that was bigger is always said', () => {
    let close = 0;
    for (const s of games.flat()) {
      const { v, bar } = lead(s);
      expect(sum(v.gapBars.map((b) => b.pts))).toBeCloseTo(v.gap!, 9);
      const side = v.gap! >= 0 ? 1 : -1;
      const top = [...v.gapBars].sort((a, b) => side * (b.pts - a.pts))[0]!;
      if (Math.abs(top.pts - bar.pts) < 1e-9) continue;
      close++;
      expect(['luck', 'market']).toContain(top.who);
      expect(['you', 'rivals']).toContain(bar.who);
      expect(bar.pts / top.pts).toBeGreaterThanOrEqual(CLOSE_TO_LUCK);
      expect(v.story).toMatch(/most, [a-z ]+ aside, was/);
      expect(v.story).toMatch(new RegExp(`(Luck|The market) (helped|hurt) more: ${points(top.pts).replace('+', '\\+')}\\.`));
    }
    expect(close).toBeGreaterThan(0);
  });

  it('a reaction to you that wears off is yours, not luck, and nothing is lost', () => {
    const s = games[0]!.at(-1)!;
    const own = s.history.map((h) => h.newsOwn);
    let seen = 0;
    for (let q = 1; q < s.records.length; q++) {
      const r = s.records[q]!;
      const f = faded(s.records.slice(0, q + 1), own);
      const m = s.records[q - 1]!.sentimentMove;
      // Nearly all of a reaction is gone a quarter later.
      const reaction = m.surprise + (m.guidance ?? 0) + (m.call ?? 0) + (m.exec ?? 0);
      if (Math.abs(reaction) > 0.03) expect(Math.sign(f.street)).toBe(-Math.sign(reaction)), seen++;
      const rows = (fade?: typeof f) => peRows(r, 0.05, undefined, undefined, own[q], fade);
      expect(sum(rows(f).map((x) => x.pts))).toBeCloseTo(sum(rows().map((x) => x.pts)), 9);
    }
    expect(seen).toBeGreaterThan(3);
  });
});

describe('2: credibility', () => {
  it('a miss costs only the part the rivals didn’t share, down to a floor', () => {
    const cost = (peer?: number) => 0.6 - updateCredibility(0.6, -0.06, SP, 9, peer);
    expect(missShare(-0.06, 0.02, SP)).toBe(1);
    expect(missShare(-0.06, -0.03, SP)).toBeCloseTo(0.5, 9);
    expect(missShare(-0.06, -0.09, SP)).toBe(SP.credibilityMissFloor);
    expect(cost(0.02)).toBeCloseTo(cost(undefined), 12);
    expect(cost(-0.03)).toBeCloseTo(cost() / 2, 9);
    expect(cost(-0.2)).toBeGreaterThan(0);
  });

  it('a beat earns more of what is left to win below 50, and the same as before above it', () => {
    const share = (c: number) => (updateCredibility(c, 0.02, SP, 9) - c) / (1 - c);
    expect(share(0.5)).toBeCloseTo(SP.credibilityBeat, 9);
    expect(share(0.7)).toBeCloseTo(SP.credibilityBeat, 9);
    expect(share(0.3)).toBeGreaterThan(1.4 * SP.credibilityBeat);
    expect(share(0.2)).toBeGreaterThan(share(0.3));
  });
});

describe('3: the new CEO, and every change in credibility named', () => {
  it('a company event in the first quarter costs half, and says so', () => {
    const seen: { early: boolean; v: number }[] = [];
    for (let seed = 1; seed <= 150; seed++) {
      let s = newSession(seed);
      for (let q = 0; q < 2; q++) {
        s = closeQuarter(s);
        const r = s.records.at(-1)!;
        const hit = r.credibilityParts!.filter((p) => p.cause === 'event');
        for (const p of hit) seen.push({ early: q === 0, v: p.v });
        if (hit.length && q === 0) expect(credibilityChange(s)!.lines.some((l) => /^(Litigation reserve|Product recall|Failed R&D program) \(half, you’re new\)$/.test(l.label) && l.pts < 0)).toBe(true);
        s = startNextQuarter(s);
      }
    }
    const worst = (early: boolean) => Math.max(...seen.filter((x) => x.early === early).map((x) => -x.v));
    expect(worst(true)).toBeCloseTo(worst(false) / 2, 2);
  }, 60_000);

  it('the causes add up to the change shown, and none is anonymous', () => {
    for (const s of games.map((g) => g.at(-1)!))
      for (let q = 0; q < s.quarter; q++) {
        const c = credibilityChange(s, q)!;
        expect(sum(c.lines.map((l) => l.pts))).toBe(c.to - c.from);
        expect(sum(s.records[q]!.credibilityParts!.map((p) => p.v))).toBeCloseTo(s.records[q]!.credibility - s.records[q]!.credibilityBefore, 9);
        for (const l of c.lines) expect(l.label).not.toMatch(/undefined|^Your choices$|^$/);
      }
  });
});

describe('4: the tenure review', () => {
  const ends = () => games.map((g) => startNextQuarter(g.at(-1)!));

  it('EPS, the P/E and dividends add up to each return, and the gaps to the gap', () => {
    for (const s of ends()) {
      const b = returnBridge(s)!;
      const [parts, total] = [b.slice(0, 3), b[3]!];
      for (const k of ['you', 'rivals', 'gap'] as const) expect(sum(parts.map((x) => x[k]))).toBeCloseTo(total[k], 6);
      const e = epsSplit(s)!;
      expect(e.market + e.luck + e.choices).toBeCloseTo(e.to - e.from, 9);
      const t = tenureTsr(s);
      expect(total.you).toBeCloseTo(100 * t.player, 0);
      expect(total.rivals).toBeCloseTo(100 * t.peers, 0);
    }
  });

  it('a decision’s mark is the finished game less the replay without it', () => {
    const s = ends()[0]!;
    const { best, worst } = bestAndWorst(s.review!);
    expect(best.length).toBe(3);
    expect(best[0]!.value).toBe(Math.max(...s.review!.filter((x) => x.kind !== 'team').map((x) => x.value)));
    for (const x of worst) expect(x.value).toBeLessThan(0);
    const program = s.review!.find((x) => x.kind === 'initiative')!;
    const without = replay(s.seed, s.history, s.history.length, { initiativeId: program.id });
    expect(program.value).toBeCloseTo(shareValue(s) - shareValue(without), 9);
    expect(program.eps).toBeCloseTo(sum(s.ledger!.items.find((x) => x.id === program.id)!.effects.map(epsOf)), 9);
  });

  it('covers every part of the job, and reads without gaps, reloaded or saved before the new fields', () => {
    for (const s of ends()) {
      const v = reviewView(deserialize(serialize(s))!);
      expect(v).toEqual(reviewView(s));
      expect(v.days.length).toBe(s.day.results.length);
      expect(v.programs.length).toBe(s.initiatives.length);
      expect(v.team.seats).toHaveLength(6);
      expect(v.trust.path).toHaveLength(21);
      expect(v.shape).toHaveLength(4);
      expect(JSON.stringify(v)).not.toMatch(/undefined|NaN|null/);

      const old = { ...s, review: undefined, rivals: s.rivals.map((r) => ({ ...r, startEps: undefined })), records: s.records.map((r) => ({ ...r, credibilityParts: undefined })) } as Session;
      const o = reviewView(old);
      expect(o.bridge).toBeNull();
      expect(o.decisions).toBeNull();
      expect(o.verdict).toMatch(/points? a year\.$|level/);
    }
  });
});

