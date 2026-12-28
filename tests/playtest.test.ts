/** The playtest fix pass before M5: one block per finding. */
import { describe, expect, it } from 'vitest';
import { industrialCompany, defaultEngineParams as P, defaultStreetParams as SP } from '../data/industrial';
import { DEFAULT_SANDBAG, baselineDecisions, createCompany, playQuarter } from '../engine/sim';
import { FED_STEP, POLICY_TARGET, generateShockPath, nextPolicyRate, nextRegime } from '../engine/macro';
import { addCredibility, guideRead, nextCushion, updateCredibility } from '../engine/street';
import { percentile } from '../engine/metrics';
import { Rng } from '../engine/rng';
import type { MacroRegime, QuarterRecord } from '../engine/types';
import { autopilot, deliberate } from '../bots/players';
import { playAll } from './play';
import { adviceFor } from '../game/advice';
import { CARD_DEFS, cardView } from '../game/cards';
import { SITUATION_DEFS } from '../game/consequences';
import { QUESTION_GAP, SANDBAG_BEAT, analystQuestions, defaultCall, logAnswer, sandbagEvidence, type GuideId } from '../game/call';
import { CLASH_GAP, CLASH_STALE, ROLES, clashNews, clashes, emptyTeamOrders, feuds, peacemaker, stepClash, type Exec, type Role, type Team } from '../game/execs';
import { cardRead, delegate } from '../game/forecasts';
import { NEWS_LINES, briefingNews, economyHeadlines, ratePath } from '../game/news';
import { STANCE, cardQuotes, supports } from '../game/quotes';
import { replay } from '../game/recap';
import { TENURE_QUARTERS, choose, closeQuarter, finishCall, newSession, openCall, resolveCards, startNextQuarter, type CardState, type Session } from '../game/session';

const SEEDS = Array.from({ length: 40 }, (_, i) => 1 + i);

/** Every briefing of an autopilot tenure, and the finished game. */
function tenure(seed: number): { briefings: Session[]; end: Session } {
  const briefings: Session[] = [];
  let s = newSession(seed);
  while (s.phase !== 'ended') {
    briefings.push(s);
    s = startNextQuarter(closeQuarter(openCall(s).call!.from));
  }
  return { briefings, end: s };
}
const TENURES = SEEDS.slice(0, 16).map(tenure);

describe('(1) guidance: the Street anchors on your habit', () => {
  const guide = (sandbag: number, habit: number) => {
    const world = generateShockPath(5, 1, industrialCompany.units.length);
    const st = createCompany(industrialCompany, P, SP, world.startRegime);
    const s = { ...st, street: { ...st.street, cushion: habit } };
    return playQuarter(s, { ...baselineDecisions(s), call: { sandbag } }, world.shocks[0]!, P, SP).record;
  };

  it('a guide at your usual cushion is a hold, whatever the cushion; less is a raise, more is a cut', () => {
    for (const habit of [0, 0.036, 0.09]) expect(guideRead(guide(habit, habit).guideChange, SP), `habit ${habit}`).toBe('hold');
    expect(guideRead(guide(0, 0.036).guideChange, SP)).toBe('raise');
    expect(guideRead(guide(0.036, 0.09).guideChange, SP)).toBe('raise');
    expect(guideRead(guide(0.036, 0).guideChange, SP)).toBe('cut');
  });

  it('the Street learns a new habit in a few calls', () => {
    let c = DEFAULT_SANDBAG;
    for (let i = 0; i < 4; i++) c = nextCushion(c, 0, SP);
    expect(c).toBeLessThan(0.01);
  });

  it('bot check: "always conservative" never reads as a raise and gains nothing from guidance over a tenure', async () => {
    const rs = await playAll(deliberate({ guide: 'conservative' }), SEEDS);
    expect(rs.reduce((a, r) => a + r.raises, 0)).toBe(0);
    for (const r of rs) expect(r.guidance).toBeLessThanOrEqual(0.012); // the most a string of small holds can add
    expect(rs.reduce((a, r) => a + r.guidance, 0) / rs.length).toBeLessThanOrEqual(0);
  }, 360_000);
});

describe('(2) macro: a real cycle', () => {
  it('most 5-year tenures see a slowdown or recession, and the Fed moves both ways', () => {
    const worlds = Array.from({ length: 300 }, (_, i) => {
      const w = generateShockPath(i + 1, TENURE_QUARTERS, 3);
      let regime = w.startRegime;
      const regimes = w.shocks.map((x) => (regime = nextRegime(regime, x.regimeDraw)));
      const rates = ratePath({ seed: i + 1, records: regimes.map((r) => ({ regime: r }) as QuarterRecord) });
      const moves = rates.slice(1).map((x, k) => x - rates[k]!);
      return { slow: regimes.some((r) => r === 'late' || r === 'recession'), recession: regimes.includes('recession'), both: moves.some((x) => x > 0) && moves.some((x) => x < 0) };
    });
    const share = (f: (w: (typeof worlds)[number]) => boolean) => worlds.filter(f).length / worlds.length;
    expect(share((w) => w.slow)).toBeGreaterThan(0.75);
    expect(share((w) => w.recession)).toBeGreaterThan(0.5);
    expect(share((w) => w.recession)).toBeLessThan(0.95);
    expect(share((w) => w.both)).toBeGreaterThan(0.75);
  });

  it('the Fed steps toward each regime’s target and stops there', () => {
    for (const regime of Object.keys(POLICY_TARGET) as MacroRegime[]) {
      let r = 0.04;
      for (let i = 0; i < 40; i++) {
        const next = nextPolicyRate(r, regime);
        expect(Math.abs(next - r)).toBeLessThanOrEqual(FED_STEP[regime] + 1e-9);
        r = next;
      }
      expect(r).toBeCloseTo(POLICY_TARGET[regime], 9);
    }
  });

  it('the late cycle can end in a soft landing or a recession', () => {
    expect(nextRegime('late', 0.5)).toBe('late');
    expect(nextRegime('late', 0.78)).toBe('expansion');
    expect(nextRegime('late', 0.99)).toBe('recession');
  });

  it('the news path matches the engine’s rate', () => {
    for (const { briefings } of TENURES) for (const s of briefings) expect(ratePath(s).at(-1)).toBeCloseTo(s.state.riskFreeRate, 9);
  });

  it('economy headlines vary: no repeat within 6 quarters, and mostly new over a tenure', () => {
    for (const { end } of TENURES) {
      const text = economyHeadlines(end).map((h) => h.text);
      expect(text).toHaveLength(TENURE_QUARTERS + 1);
      text.forEach((t, i) => expect(text.slice(Math.max(0, i - 6), i)).not.toContain(t));
      expect(new Set(text).size).toBeGreaterThanOrEqual(16);
    }
  });

  it('the rivals’ median TSR is in the 7–10% range', async () => {
    const rs = await playAll(autopilot, Array.from({ length: 150 }, (_, i) => 1 + i));
    const median = percentile(rs.flatMap((r) => r.rivalTsrs), 0.5);
    expect(median).toBeGreaterThan(0.07);
    // The target is 10%; 150 games can land half a point off by luck. The balance report holds it to the target.
    expect(median).toBeLessThan(0.105);
  }, 360_000);
});

describe('(3) clashes: one at a time, and they end', () => {
  const clashing = (): Team => {
    const t = newSession(410).team;
    const set = (r: Role, traits: Exec['traits']) => ({ ...t.seats[r], traits });
    return { ...t, settled: {}, clash: undefined, calmUntil: 0, seats: { ...t.seats, cfo: set('cfo', ['costCutter']), cto: set('cto', ['empireBuilder']), cmo: set('cmo', ['empireBuilder']), chro: set('chro', ['loyal']), gc: set('gc', ['loyal']), coo: set('coo', ['loyal']) } };
  };

  it('never more than one active, however many feuds the team has', () => {
    const t = stepClash(clashing(), 0);
    expect(feuds(t, 0).length).toBeGreaterThan(1);
    expect(clashes(t, 0)).toHaveLength(1);
    for (const { briefings } of TENURES) for (const s of briefings) expect(clashes(s.team, s.quarter).length).toBeLessThanOrEqual(1);
  });

  it('the news runs once, and says who settles it and when if you don’t', () => {
    const t = stepClash(clashing(), 2);
    const lines = Array.from({ length: 4 }, (_, i) => clashNews(t, 2 + i));
    lines.forEach((l, i) => expect(l !== null, `quarter ${i}`).toBe(i === 0));
    expect(lines[0]).toMatch(/or Grace will split their turf in 2 quarters/);
  });

  it('a stale clash is settled on autopilot by the CHRO, or another exec if the CHRO is in it', () => {
    const base = newSession(410);
    const at = (age: number): Session => ({ ...base, quarter: age, team: stepClash(clashing(), 0) });
    // Two quarters for you to act: this one and the next. The HR chief steps in as the second is reported.
    expect(CLASH_STALE).toBe(2);
    expect(delegate(at(0)).teamOrders.settle).toHaveLength(0);
    const s = delegate(at(CLASH_STALE - 1));
    expect(s.teamOrders.settle).toMatchObject([{ pick: 'split', by: 'chro' }]);
    // Your own ruling stands.
    const key = clashes(at(1).team, 1)[0]!.key;
    const mine = { ...emptyTeamOrders(), settle: [{ key, pick: 'a' as const }] };
    expect(delegate({ ...at(1), teamOrders: mine }).teamOrders.settle).toEqual(mine.settle);
    const c = clashes(at(0).team, 0)[0]!;
    const withChro = { ...c, a: at(0).team.seats.chro };
    const stand = peacemaker(at(0).team, withChro)!;
    expect(stand.role).not.toBe('chro');
    expect([withChro.a.id, withChro.b.id]).not.toContain(stand.id);
  });

  it('left alone, no clash outlives the limit; a quiet spell follows, the briefing says who settled it, and replays match', () => {
    let settled = 0;
    for (const { briefings, end } of TENURES) {
      let over = -99;
      briefings.forEach((s, i) => {
        const now = s.team.clash;
        if (now && clashes(s.team, s.quarter).length) {
          expect(s.quarter - now.since).toBeLessThan(CLASH_STALE);
          if (now.since === s.quarter) expect(s.quarter - over).toBeGreaterThanOrEqual(CLASH_GAP);
        }
        if (i > 0 && briefings[i - 1]!.team.clash && !now) over = s.quarter;
        if (s.team.peace?.quarter === s.quarter) {
          settled++;
          expect(briefingNews(s).some((n) => n.tag === 'Team' && /settled it between/.test(n.text))).toBe(true);
          expect(s.history.at(-1)!.teamText).toMatch(/split .+ turf/);
        }
      });
      expect(replay(end.seed, end.history).state.street.price).toBe(end.state.street.price);
    }
    expect(settled).toBeGreaterThan(0);
  }, 360_000);
});

describe('(4) what an exec says matches what they recommend', () => {
  /** Every card in the game, dealt into a mid-tenure briefing. */
  const s0 = TENURES.map((t) => t.briefings[6]!).find((s) => s.state.regime !== 'recession')!;
  const every: { s: Session; c: CardState }[] = [...Object.keys(CARD_DEFS), ...Object.keys(SITUATION_DEFS)].map((kind) => {
    const def = SITUATION_DEFS[kind];
    const c: CardState = { id: `6-${kind}`, kind, choice: null, unitId: 'industrial', amount: 300, rivalId: 'bramwell', data: 1 };
    if (def?.group === 'consequence') c.cause = { quarter: 1, title: 'x', choice: 'y' };
    const s = { ...s0, rivals: s0.rivals.map((r) => (r.id === 'bramwell' ? { ...r, moves: [...r.moves, { kind: 'priceCut' as const, quarter: s0.quarter - 1, unitId: 'industrial', size: -0.03 }] } : r)) };
    def?.setup?.(s, c, new Rng(4));
    return { s: { ...s, cards: [c] }, c };
  });

  it('every exec line on every card says which choices it supports, and they are real choices', () => {
    for (const { s, c } of every) {
      const v = cardView(s, c);
      const ids = [...v.options.map((o) => o.id), 'pass'];
      for (const x of v.voices) {
        if (!(ROLES as string[]).includes(x.who)) continue;
        const st = STANCE[c.kind]?.[x.who as Role];
        expect(st, `${c.kind}: ${x.who}`).toBeDefined();
        if (Array.isArray(st)) for (const id of st) expect(ids, `${c.kind}: ${x.who}`).toContain(id);
        const n = ids.filter((id) => supports(c.kind, x.who as Role, id, v)).length;
        expect(n, `${c.kind}: ${x.who} supports something, but not everything`).toBeGreaterThan(0);
        expect(n, `${c.kind}: ${x.who} supports something, but not everything`).toBeLessThan(ids.length);
      }
    }
  });

  const check = (s: Session, c: CardState) => {
    const v = cardView(s, c);
    const read = cardRead(s, c.id);
    const q = cardQuotes(s, c.id, read);
    const execs = [read.lead, read.second].filter((x) => !!x);
    expect(q.recs).toHaveLength(execs.length);
    let own = 0;
    q.recs.forEach((r, i) => {
      const pick = execs[i]!.pick;
      expect(r.pick).toBe(pick);
      expect(r.text.length).toBeGreaterThan(20);
      if (r.own) {
        own++;
        // The exec's written line for that pick, or a line that names it.
        const name = pick === 'pass' ? v.passLabel : v.options.find((o) => o.id === pick)!.action.slice(1);
        const written = adviceFor(c.kind, r.who as Role, pick, pick === 'pass' ? '' : v.options.find((o) => o.id === pick)!.action);
        if (written.length) expect(written).toContain(r.text);
        else expect(r.text).toContain(name);
      } else expect(supports(c.kind, r.who as Role, pick, v), `${c.kind}: ${r.who} picks ${pick}`).toBe(true);
    });
    for (const o of q.others) if (o.pick !== undefined) expect(supports(c.kind, o.who as Role, o.pick, v), `${c.kind}: ${o.who}`).toBe(true);
    return own;
  };

  it('on every card in the deck', () => {
    let own = 0;
    for (const { s, c } of every) own += check(s, c);
    expect(own).toBeGreaterThan(0);
    expect(own).toBeLessThan(every.length * 2);
  }, 360_000);

  it('and on the cards as dealt over whole tenures', () => {
    for (const { briefings } of TENURES.slice(0, 6)) for (const s of briefings) for (const c of s.cards) check(s, c);
  }, 360_000);
});

describe('(5) analyst questions', () => {
  const play = (seed: number, guide: GuideId) => {
    const asked: string[][] = [];
    let s = newSession(seed);
    while (s.phase !== 'ended') {
      const open = openCall(s);
      const qs = analystQuestions(open, guide);
      asked.push(qs.map((q) => q.id));
      if (qs.some((q) => q.id === 'sandbag')) expect(sandbagEvidence(open.records).length).toBeGreaterThanOrEqual(3);
      s = startNextQuarter(finishCall(open, { ...defaultCall(0), guide, answers: qs.map((q) => logAnswer(q, q.answers[0]!)) }));
    }
    return asked;
  };

  it('never repeat within 4 quarters, and every call still has 2–3 of them', () => {
    for (const seed of SEEDS.slice(0, 14)) {
      const asked = play(seed, seed % 2 ? 'conservative' : 'stretch');
      asked.forEach((ids, q) => {
        expect(ids.length).toBeGreaterThanOrEqual(2);
        const before = asked.slice(Math.max(0, q - QUESTION_GAP), q).flat();
        for (const id of ids) expect(before, `seed ${seed}, quarter ${q}`).not.toContain(id);
      });
    }
  }, 360_000);

  it('the sandbagging question waits for 3 quarters of evidence, then comes', () => {
    let first = Infinity;
    let hits = 0;
    for (const seed of SEEDS.slice(0, 12)) {
      const i = play(seed, 'sandbag').findIndex((ids) => ids.includes('sandbag'));
      if (i < 0) continue;
      hits++;
      first = Math.min(first, i);
    }
    expect(hits).toBeGreaterThan(6);
    expect(first).toBeGreaterThanOrEqual(2);
    const beat = (x: number) => ({ income: { adjustedEps: 1 + x }, guidance: 1 }) as QuarterRecord;
    expect(sandbagEvidence([beat(0.09), beat(0.09)])).toHaveLength(2);
    expect(sandbagEvidence([beat(0.09), beat(0.01), beat(0.09), beat(SANDBAG_BEAT + 0.001)])).toHaveLength(3);
  }, 360_000);
});

describe('(6) credibility', () => {
  it('a new CEO’s first-quarter miss costs half; a second-quarter miss costs in full', () => {
    const cost = (q: number) => 0.6 - updateCredibility(0.6, -0.06, SP, q);
    expect(cost(0)).toBeCloseTo(cost(1) / 2, 9);
    expect(cost(1)).toBeCloseTo(SP.credibilityMissRate * 0.06, 9);
  });

  it('gains above 85 count for less, and losses count in full', () => {
    expect(addCredibility(0.6, 0.05, SP)).toBeCloseTo(0.65, 9);
    expect(addCredibility(0.86, 0.05, SP) - 0.86).toBeLessThan(0.02);
    expect(addCredibility(0.84, 0.05, SP)).toBeLessThan(0.87); // only the part above 85 is discounted
    expect(addCredibility(0.9, -0.05, SP)).toBeCloseTo(0.85, 9);
  });

  it('high credibility needs upkeep: in-line quarters alone settle below 90', () => {
    let c = 0.95;
    for (let i = 0; i < 40; i++) c = updateCredibility(c, 0, SP);
    expect(c).toBeGreaterThan(0.85);
    expect(c).toBeLessThan(0.92);
  });
});

describe('(7) the 3-year view', () => {
  it('every option has revenue, EPS and value ranges three years out', () => {
    for (const { briefings } of TENURES.slice(0, 4))
      for (const s of briefings.slice(0, 6))
        for (const c of s.cards)
          for (const o of Object.values(cardRead(s, c.id).lead.options))
            for (const r of [o.revenueY3, o.epsY3, o.valueY3]) {
              expect(Number.isFinite(r.mid)).toBe(true);
              expect(r.lo).toBeLessThanOrEqual(r.hi);
            }
  });

  it('shows what one year hides: more R&D costs EPS now and adds revenue later', () => {
    let s = newSession(33, undefined, { team: 'strong' });
    s = { ...s, cards: [{ id: '0-rdBudget', kind: 'rdBudget', unitId: 'electronics', choice: null }] };
    const o = cardRead(s, '0-rdBudget').lead.options['x1.5']!;
    expect(o.eps.mid).toBeLessThan(0);
    expect(o.revenueY3.mid).toBeGreaterThan(3 * Math.max(0.001, o.revenue.mid));
  });
});

describe('(8) the first briefing', () => {
  it('Q1 has one card next to the unit review and the plan; the R&D bet comes in Q2', () => {
    for (const seed of SEEDS) {
      const s = newSession(seed);
      expect(s.cards).toHaveLength(1);
      const next = startNextQuarter(closeQuarter(s));
      expect(next.cards.map((c) => c.kind)).toContain('rdOpening');
      expect(next.cards).toHaveLength(2);
    }
  });

  it('the news leads with what matters: own decisions coming back come before the headlines', () => {
    expect(briefingNews(newSession(7)).map((n) => n.tag)).toEqual(['Economy', 'Rivals', 'Sector']);
    let back = 0;
    for (const { briefings } of TENURES)
      for (const s of briefings) {
        const news = briefingNews(s);
        expect(news.length).toBeGreaterThanOrEqual(NEWS_LINES);
        const n = news.filter((x) => x.tag === 'Comes back').length;
        back += n;
        for (let i = 0; i < n; i++) expect(news[i]!.tag).toBe('Comes back');
      }
    expect(back).toBeGreaterThan(0);
  });

  it('trimming the inherited R&D costs some Electronics volume, so it is not a free lunch', () => {
    const s = startNextQuarter(closeQuarter(newSession(9)));
    const volume = (choice: string) => resolveCards({ ...choose(s, '1-rdOpening', choice), calm: true }).decisions.extras?.units?.electronics?.volume ?? 0;
    expect(volume('trim') - volume('pass')).toBeCloseTo(-0.02, 9);
  });

  it('a decision made in Q2 still replays exactly', () => {
    let s = startNextQuarter(closeQuarter(newSession(9)));
    s = startNextQuarter(closeQuarter(choose(s, '1-rdOpening', 'trim')));
    expect(replay(9, s.history).state.street.price).toBe(s.state.street.price);
  });
});
