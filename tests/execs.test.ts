import { describe, expect, it } from 'vitest';
import {
  BASE_TEAM_COST,
  ROLES,
  clashes,
  stepClash,
  emptyTeamOrders,
  execEffects,
  inheritedTeam,
  market,
  payOf,
  presetTeam,
  shownRating,
  teamCost,
  type Exec,
  type Role,
} from '../game/execs';
import { isCore } from '../game/cards';
import { cardRead, programRead, quarterForecasts, seesRisks, trackRecord, RISK_SIGHT, TUNE } from '../game/forecasts';
import { TENURE_QUARTERS, choose, closeQuarter, deserialize, newSession, openCall, serialize, setTeamOrders, startNextQuarter, type Session } from '../game/session';
import { cardView } from '../game/cards';
import { recapTargets } from '../game/recap';

const width = (r: { lo: number; hi: number }) => r.hi - r.lo;
const withExec = (s: Session, role: Role, patch: Partial<Exec>): Session => ({
  ...s,
  team: { ...s.team, seats: { ...s.team.seats, [role]: { ...s.team.seats[role], ...patch, ratings: { ...s.team.seats[role].ratings, ...(patch.ratings ?? {}) } } } },
});
/** Play a whole quarter: pick the lead exec's recommendation on every card, then report. */
function playQuarter(s: Session): Session {
  for (const c of s.cards) s = choose(s, c.id, cardRead(s, c.id).lead.pick);
  return startNextQuarter(closeQuarter(s));
}

describe('the executive team: slots, market and cost', () => {
  it('starts with six execs of mixed quality, priced by the market', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const t = inheritedTeam(seed);
      expect(ROLES.every((r) => t.seats[r].role === r && !t.seats[r].interim)).toBe(true);
      const comp = ROLES.map((r) => t.seats[r].ratings.competence);
      expect(Math.max(...comp) - Math.min(...comp)).toBeGreaterThanOrEqual(30);
      for (const r of ROLES) expect(t.seats[r].traits.length).toBeGreaterThanOrEqual(1);
    }
    expect(inheritedTeam(7)).toEqual(inheritedTeam(7));
  });

  it('shows three candidates per opening with ratings, pay and two traits; better costs more', () => {
    const s = newSession(11);
    for (const role of ROLES) {
      const m = market(s, role);
      expect(m).toHaveLength(3);
      for (const c of m) {
        expect(c.traits).toHaveLength(2);
        expect(c.salary).toBeGreaterThan(0);
        expect(c.equity).toBeGreaterThan(0);
      }
      const byComp = [...m].sort((a, b) => b.ratings.competence - a.ratings.competence);
      expect(payOf(byComp[0]!)).toBeGreaterThan(payOf(byComp[2]!));
    }
    expect(market(s, 'cfo')).toEqual(market(newSession(11), 'cfo'));
  });

  it('ratings are seen as ranges that narrow the longer someone works for you', () => {
    const s = newSession(12);
    const e = s.team.seats.cfo;
    const fresh = shownRating({ quarter: e.since }, e, 'competence');
    const later = shownRating({ quarter: e.since + 16 }, e, 'competence');
    expect(width(later)).toBeLessThan(width(fresh));
    expect(fresh.lo).toBeLessThanOrEqual(fresh.hi);
  });

  it('exec pay runs through SG&A: a strong team costs more than a weak one', () => {
    const strong = newSession(13, undefined, { team: 'strong' });
    const weak = newSession(13, undefined, { team: 'weak' });
    expect(teamCost(strong.team)).toBeGreaterThan(BASE_TEAM_COST);
    expect(teamCost(weak.team)).toBeLessThan(BASE_TEAM_COST);
    expect(execEffects(strong.team, 0).opex).toBeGreaterThan(execEffects(weak.team, 0).opex);
    // Same world, same (passed) cards, only the team differs: SG&A carries the difference.
    const sga = (s: Session) => closeQuarter({ ...s, cards: s.cards.map((c) => ({ ...c, choice: 'pass' })) }).records.at(-1)!.income.sga;
    expect(sga(strong)).toBeGreaterThan(sga(weak));
  });
});

describe('information quality: forecasts are ranges, and better execs give better ones', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => 300 + i);

  it('every card read is a range, from the exec whose area it is, with a stated confidence', () => {
    const s = newSession(301);
    for (const c of s.cards) {
      const r = cardRead(s, c.id);
      expect(['high', 'medium', 'low']).toContain(r.lead.confidence);
      for (const o of Object.values(r.lead.options)) {
        expect(o.eps.lo).toBeLessThanOrEqual(o.eps.mid);
        expect(o.eps.mid).toBeLessThanOrEqual(o.eps.hi);
        expect(o.revenue.hi).toBeGreaterThan(o.revenue.lo);
      }
    }
    const pricing = s.cards.find((c) => c.kind === 'pricing');
    if (pricing) expect(cardRead(s, pricing.id).lead.exec.role).toBe('cmo');
  });

  it('a weak exec’s own error is wider and less accurate than a strong one’s', () => {
    // Without what a situation hides from everyone (its own test is below).
    const pin = TUNE.unknown;
    TUNE.unknown = 0;
    let wStrong = 0;
    let wWeak = 0;
    let eStrong = 0;
    let eWeak = 0;
    for (const seed of seeds) {
      const strong = { ...newSession(seed, undefined, { team: 'strong' }), neutralTeam: true };
      const weak = { ...newSession(seed, undefined, { team: 'weak' }), neutralTeam: true };
      for (const c of strong.cards) {
        const a = cardRead(strong, c.id).lead;
        const b = cardRead(weak, c.id).lead;
        // The truth is the same for both (neutral team effects): a strong exec at ~86 competence reads it nearly exactly.
        const truth = cardRead({ ...strong, team: { ...strong.team, seats: { ...strong.team.seats, [a.exec.role]: { ...a.exec, ratings: { ...a.exec.ratings, competence: 100, integrity: 100 }, traits: [] } } } }, c.id).lead;
        for (const o of Object.keys(a.options)) {
          const t = truth.options[o]!.revenue.mid;
          wStrong += width(a.options[o]!.revenue);
          wWeak += width(b.options[o]!.revenue);
          eStrong += Math.abs(a.options[o]!.revenue.mid - t);
          eWeak += Math.abs(b.options[o]!.revenue.mid - t);
        }
      }
    }
    TUNE.unknown = pin;
    expect(wWeak).toBeGreaterThan(2 * wStrong);
    expect(eWeak).toBeGreaterThan(2 * eStrong);
  });

  it('traits bias the read: an Empire Builder overstates growth bets, a Risk Averse exec overstates risk', () => {
    const s = newSession(320);
    const base = { ratings: { competence: 50, leadership: 50, integrity: 40, street: 50 } };
    const plain = withExec(s, 'cto', { ...base, traits: [] });
    const empire = withExec(s, 'cto', { ...base, traits: ['empireBuilder'] });
    expect(programRead(empire, 'platform').payoff.mid).toBeGreaterThan(programRead(plain, 'platform').payoff.mid);
    const calm = withExec(s, 'coo', { ratings: { competence: 70, leadership: 50, integrity: 40, street: 50 }, traits: [] });
    const nervous = withExec(s, 'coo', { ratings: { competence: 70, leadership: 50, integrity: 40, street: 50 }, traits: ['riskAverse'] });
    expect(programRead(nervous, 'lean').risk!.mid).toBeGreaterThan(programRead(calm, 'lean').risk!.mid);
  });

  it('hidden risks (failure odds, delayed consequences) show only to a strong enough exec', () => {
    const s = newSession(330);
    const weak = withExec(s, 'coo', { ratings: { competence: RISK_SIGHT - 10, leadership: 50, integrity: 50, street: 50 } });
    const strong = withExec(s, 'coo', { ratings: { competence: RISK_SIGHT + 20, leadership: 50, integrity: 50, street: 50 } });
    expect(seesRisks(weak.team.seats.coo)).toBe(false);
    expect(programRead(weak, 'lean').risk).toBeUndefined();
    expect(programRead(strong, 'lean').risk).toBeDefined();
    // On cards: a GC who can't see the risks flags none.
    for (const seed of seeds) {
      const w = newSession(seed, undefined, { team: 'weak' });
      for (const c of w.cards) {
        const r = cardRead(w, c.id);
        if (!r.riskSeen) for (const o of Object.values(r.lead.options)) expect(o.risks).toHaveLength(0);
      }
    }
  });

  it('situations hide something from everyone: wider ranges, no edge from a second opinion, and an exec left to it sees more', () => {
    const pin = TUNE.unknown;
    const games = seeds.map((seed) => {
      let s = newSession(seed, undefined, { team: 'strong' });
      for (let q = 0; q < 3; q++) s = startNextQuarter(closeQuarter(s));
      return s;
    });
    const readAll = (unknown: number) => {
      TUNE.unknown = unknown;
      try {
        return games.flatMap((s) => s.cards.map((c) => ({ core: isCore(c.kind), read: cardRead(s, c.id), second: cardRead(s, c.id).second })));
      } finally {
        TUNE.unknown = pin;
      }
    };
    const clear = readAll(0);
    const now = readAll(pin);
    let situations = 0;
    let flipped = 0;
    now.forEach((x, i) => {
      const was = clear[i]!;
      // What an exec does when it is left to them never depends on the unknowns.
      expect(x.read.lead.autoPick).toBe(was.read.lead.autoPick);
      if (x.core) return expect(x.read).toMatchObject({ situation: false, lead: { options: was.read.lead.options } });
      situations++;
      expect(x.read.situation).toBe(true);
      expect(x.read.lead.confidence).not.toBe('high');
      if (x.read.lead.pick !== was.read.lead.pick) flipped++;
      for (const [id, o] of Object.entries(x.read.lead.options)) {
        const w = was.read.lead.options[id]!;
        expect(width(o.reaction)).toBeGreaterThan(width(w.reaction));
        expect(o.risks).toEqual(w.risks);
        // Both execs are off by the same amount: asking a second one doesn't reveal it.
        const off = o.reaction.mid - w.reaction.mid;
        const other = x.second && x.second.options[id]!.reaction.mid - was.second!.options[id]!.reaction.mid;
        if (other !== undefined) expect(other).toBeCloseTo(off, 10);
      }
    });
    expect(situations).toBeGreaterThan(5);
    expect(flipped).toBeGreaterThan(0);
  });

  it('each card carries one or two recommendations, and they sometimes disagree', () => {
    let disagree = 0;
    for (const seed of seeds) {
      const s = startNextQuarter(closeQuarter(newSession(seed)));
      for (const c of s.cards) {
        const r = cardRead(s, c.id);
        const recs = [r.lead, r.second].filter(Boolean);
        expect(recs.length).toBeGreaterThanOrEqual(1);
        expect(recs.length).toBeLessThanOrEqual(2);
        if (r.second && r.second.pick !== r.lead.pick) disagree++;
      }
    }
    expect(disagree).toBeGreaterThan(0);
  });
});

describe('drama: loyalty, poaching and clashes', () => {
  it('overruling an exec lowers their loyalty; following them raises it', () => {
    const s0 = openCall(newSession(401)).call!.from; // delegated: recs recorded on every card
    const card = s0.cards.find((c) => c.recs?.length)!;
    const rec = card.recs![0]!;
    const other = cardView(s0, card).options.map((o) => o.id).concat('pass').find((o) => o !== rec.choice)!;
    const follow = closeQuarter(choose(s0, card.id, rec.choice));
    const overrule = closeQuarter(choose(s0, card.id, other));
    expect(overrule.team.seats[rec.role].loyalty).toBeLessThan(follow.team.seats[rec.role].loyalty);
  });

  it('rivals poach unhappy high performers, and the departure moves the stock', () => {
    let poached = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let s = newSession(seed);
      s = withExec(s, 'cmo', { ratings: { competence: 85, leadership: 70, integrity: 60, street: 60 }, loyalty: 20, traits: ['poachable'] });
      s = closeQuarter(s);
      if (s.team.seats.cmo.interim) {
        poached++;
        const n = s.team.news.find((x) => x.kind === 'poached')!;
        expect(n.move).toBeLessThan(0);
        expect(s.team.alumni.at(-1)!.why).toBe('poached');
      }
    }
    expect(poached).toBeGreaterThan(5);
    expect(poached).toBeLessThan(40);
  });

  it('clashing traits cost morale until you settle them', () => {
    let s = newSession(410);
    s = { ...s, team: { ...s.team, settled: {} } };
    s = withExec(s, 'cfo', { traits: ['costCutter'] });
    s = withExec(s, 'cto', { traits: ['empireBuilder'] });
    s = { ...s, team: stepClash({ ...s.team, calmUntil: 0 }, 0) };
    const open = clashes(s.team, s.quarter);
    expect(open.length).toBeGreaterThan(0);
    expect(execEffects(s.team, s.quarter).morale).toBeLessThan(execEffects({ ...s.team, settled: Object.fromEntries(open.map((c) => [c.key, 99])) }, s.quarter).morale);
    s = setTeamOrders(s, { ...emptyTeamOrders(), settle: [{ key: open[0]!.key, pick: 'split' }] });
    s = closeQuarter(s);
    expect(clashes(s.team, s.quarter).some((c) => c.key === open[0]!.key)).toBe(false);
  });
});

describe('hiring and firing', () => {
  it('a hire takes a quarter: the new exec joins at the next briefing', () => {
    let s = newSession(501);
    const pick = market(s, 'cmo')[0]!;
    s = setTeamOrders(s, { ...emptyTeamOrders(), hire: { cmo: pick.id } });
    const closed = closeQuarter(s);
    expect(closed.team.seats.cmo.id).not.toBe(pick.id);
    expect(closed.team.incoming.cmo?.id).toBe(pick.id);
    expect(startNextQuarter(closed).team.seats.cmo.id).toBe(pick.id);
  });

  it('firing costs severance, and a sudden CFO exit hurts the stock most', () => {
    const s = newSession(502);
    const fire = (role: Role) => closeQuarter(setTeamOrders(s, { ...emptyTeamOrders(), fire: [role] }));
    const base = closeQuarter(s).records.at(-1)!;
    const cfo = fire('cfo');
    const gc = fire('gc');
    const rec = cfo.records.at(-1)!;
    expect(rec.income.specialCharges + rec.income.restructuring).toBeGreaterThan(base.income.specialCharges + base.income.restructuring);
    const move = (x: Session) => x.records.at(-1)!.sentimentMove.exec ?? 0;
    expect(move(cfo)).toBeLessThan(move(gc));
    expect(move(gc)).toBeLessThan(0);
    expect(cfo.team.seats.cfo.interim).toBe(true);
    expect(cfo.history.at(-1)!.execNews).toMatch(/CFO/);
  });
});

describe('delegation and the track record', () => {
  it('undecided cards go to the lead exec on autopilot, and say so', () => {
    const s = openCall(newSession(601)).call!.from;
    for (const c of s.cards) {
      expect(c.choice).not.toBeNull();
      expect(c.by).toBe(cardRead(newSession(601), c.id).lead.exec.role);
    }
  });

  it('a decision you make stays yours', () => {
    let s = newSession(602);
    const c = s.cards[0]!;
    s = choose(s, c.id, 'pass');
    const d = openCall(s).call!.from.cards.find((x) => x.id === c.id)!;
    expect(d.choice).toBe('pass');
    expect(d.by).toBeUndefined();
  });

  it('after each quarter, each exec’s forecast is scored against what happened; strong execs hit more', () => {
    let hitStrong = 0;
    let hitWeak = 0;
    for (let seed = 700; seed < 712; seed++) {
      for (const level of ['strong', 'weak'] as const) {
        let s = newSession(seed, undefined, { team: level });
        for (let q = 0; q < 4; q++) s = playQuarter(s);
        const fs = s.history.flatMap((h) => h.forecasts ?? []);
        expect(fs).toHaveLength(4 * ROLES.length);
        for (const f of fs) expect(f.lo).toBeLessThanOrEqual(f.hi);
        const hits = fs.filter((f) => f.hit).length;
        if (level === 'strong') hitStrong += hits;
        else hitWeak += hits;
        const rec = trackRecord(s, s.team.seats.cfo.id);
        expect(rec.n).toBeGreaterThan(0);
      }
    }
    expect(hitStrong).toBeGreaterThan(hitWeak);
    void quarterForecasts;
  }, 60_000);

  it('the recap measures the team itself, and team orders, by exact replay', () => {
    let s = newSession(801);
    s = setTeamOrders(s, { ...emptyTeamOrders(), fire: ['gc'] });
    s = closeQuarter(s);
    const kinds = recapTargets(s).map((t) => t.kind);
    expect(kinds).toContain('team');
  });

  it('the team survives a save and reload', () => {
    let s = newSession(802);
    s = setTeamOrders(s, { ...emptyTeamOrders(), hire: { cto: market(s, 'cto')[1]!.id } });
    const back = deserialize(serialize(s))!;
    expect(back.team).toEqual(s.team);
    expect(back.teamOrders).toEqual(s.teamOrders);
  });
});

describe('autopilot is only as good as the team', () => {
  it('a strong team on autopilot beats a weak one in most worlds', () => {
    const tsr = (s: Session) => s.state.tsrUnits * s.state.street.price;
    let wins = 0;
    const n = 24;
    for (let seed = 900; seed < 900 + n; seed++) {
      const run = (team: 'strong' | 'weak') => {
        let s = newSession(seed, undefined, { team });
        // A whole tenure: two years is too short for a team to show through the luck.
        for (let q = 0; q < TENURE_QUARTERS; q++) {
          s = closeQuarter(s);
          if (q < TENURE_QUARTERS - 1) s = startNextQuarter(s);
        }
        return tsr(s);
      };
      if (run('strong') > run('weak')) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(0.75 * n);
  }, 60_000);
});

void presetTeam;
