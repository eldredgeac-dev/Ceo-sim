/**
 * Setting guidance (the call is guidance only for now; see CALL_QA in call.ts).
 *
 * The data you guide from: your CFO's read of next quarter (a range, as tight as the CFO is good),
 * the odds each guide is beaten on that read, what the Street already expects, the signals that
 * move next quarter (orders, the economy, programs) and your own track record against your guides.
 */
import type { MacroRegime, QuarterRecord } from '../engine/types';
import { DEFAULT_CUSHION, cents, epsSurprise, formConsensus, guideCallCredibility, updateCredibility, versus } from '../engine/street';
import { dollars } from './format';
import { hasTrait, normalOf, seat, firstName, ROLE_INFO, type Exec } from './execs';
import { QUARTER_METRIC, confidenceOf, leanOf, skillOf, type Confidence } from './forecasts';
import type { GuideId, GuideOption } from './call';
import { STREET, comingSurprise, type Session } from './session';

export interface CfoRead {
  name: string;
  title: string;
  confidence: Confidence;
  lo: number;
  mid: number;
  hi: number;
  /** S.d. of next quarter's EPS around the CFO's mid in an ordinary quarter, luck and the CFO's own error together. */
  sd: number;
}

export interface GuideRow extends GuideOption {
  /** Chance next quarter beats this guide, on the CFO's read, unrounded. The careful bot guides from it; the screen shows `streetChance`. */
  beatChance: number;
  /** Where the Street's own number lands after this guide: what next quarter's beat or miss is judged on. */
  street: number;
  /** Chance next quarter reaches the Street's number, on the CFO's read. */
  streetChance: number;
  /** What the guide puts at stake for credibility, in points. */
  stake: string;
}

export interface Signal {
  label: string;
  value: string;
  tone: 'good' | 'bad' | 'neutral';
  note: string;
}

export interface TrackRow {
  quarter: number;
  guide: number;
  actual: number;
  street: number;
}

export interface GuidanceOutlook {
  cfo: CfoRead;
  /** Your own forecast for next quarter with no surprises: what "over plan" and "under plan" are measured from. */
  plan: number;
  rows: GuideRow[];
  /** The Street's view of next quarter going in, after the cushion it expects from you. */
  view: number;
  /** The beat over your own guide the Street has learned to expect. */
  habit: number;
  signals: Signal[];
  track: TrackRow[];
}

/** Standard normal CDF (Abramowitz-Stegun 7.1.26). */
export function phi(z: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/**
 * Quarters land far from the CFO's read more often than a bell curve allows (one-off events, rivals, your own
 * next cards), so the odds mix in a wide curve: about one quarter in seven swings 2.5 times as far. Fitted on
 * half of 150 games and checked on the other half. Without it, odds near 0% and 100% claim too much.
 */
const WILD_SHARE = 0.15;
const WILD_WIDTH = 2.5;
/** Chance next quarter lands under `z` s.d. above the CFO's mid. */
export const spreadBelow = (z: number): number => (1 - WILD_SHARE) * phi(z) + WILD_SHARE * phi(z / WILD_WIDTH);
/** How likely a result `z` s.d. from the CFO's mid is, relative to others. */
const spreadWeight = (z: number): number => (1 - WILD_SHARE) * Math.exp(-(z * z) / 2) + (WILD_SHARE / WILD_WIDTH) * Math.exp(-((z / WILD_WIDTH) ** 2) / 2);
/** Half the CFO's range, in s.d.: eight quarters in ten land inside it. */
const RANGE = 1.48;

/** S.d. of a quarter's EPS surprise in an expansion, as a share of EPS. */
const LUCK_SD = 0.065;
/** The part of the surprise even a perfect CFO can't see before the quarter is played, as a share of its s.d. */
const BLIND = 0.2;
/** The CFO's error on the quarter already under way, before skill: smaller than on a cold forecast. */
const NEAR_ERROR = 0.042;
/** What no early read covers (your own next decisions, one-off events), as a share of EPS. */
const REST_SD = 0.0331;
/** How much luck alone moves a quarter's EPS, relative to an expansion, by phase of the cycle. */
const LUCK: Record<MacroRegime, number> = { expansion: 1, recovery: 1.15, late: 1.2, recession: 1.5 };

/**
 * The CFO's read of next quarter's adjusted EPS. `plan` is the game's no-surprise forecast. The books
 * already hint at how the quarter is going: the CFO sees the coming surprise through their own error,
 * and leans on that signal as far as it deserves. A strong CFO sees most of it, a weak one little.
 */
export function cfoRead(s: Session, plan: number, regime: MacroRegime): CfoRead {
  const e: Exec = seat(s, 'cfo');
  const scale = Math.max(0.2, Math.abs(plan));
  const errSd = NEAR_ERROR * skillOf(e) * scale;
  let bias = 0;
  if (hasTrait(e, 'empireBuilder') || hasTrait(e, 'visionary') || hasTrait(e, 'streetDarling')) bias += 0.4;
  if (hasTrait(e, 'riskAverse')) bias -= 0.4;
  const luck = LUCK_SD * LUCK[regime] * scale;
  const signalSd = Math.sqrt(errSd ** 2 + (BLIND * luck) ** 2);
  const trust = luck ** 2 / (luck ** 2 + signalSd ** 2);
  const coming = Math.max(-2.5 * luck, Math.min(2.5 * luck, comingSurprise(s).surprise));
  const signal = coming + signalSd * normalOf(`${s.seed}|guide|${s.quarter}|${e.id}`);
  const mid = plan + trust * signal + leanOf(e) * bias * NEAR_ERROR * scale;
  const sd = Math.sqrt(luck ** 2 * (1 - trust) + (REST_SD * LUCK[regime] * scale) ** 2);
  return {
    name: firstName(e),
    title: e.interim ? 'Acting CFO' : ROLE_INFO.cfo.title,
    confidence: confidenceOf(e),
    lo: mid - RANGE * sd,
    mid,
    hi: mid + RANGE * sd,
    sd,
  };
}

const REGIME_TEXT: Record<MacroRegime, { value: string; tone: Signal['tone']; note: string }> = {
  expansion: { value: 'Expanding', tone: 'good', note: 'Demand is steady. Normal room for luck either way.' },
  recovery: { value: 'Recovering', tone: 'good', note: 'Orders are coming back, but quarters are less predictable.' },
  late: { value: 'Late cycle', tone: 'bad', note: 'Rates are up and orders soften. Misses get more likely; consider more cushion.' },
  recession: { value: 'Recession', tone: 'bad', note: 'Wide swings quarter to quarter. A tight guide is a gamble.' },
};

/** Chance EPS reaches a number as shown, on the CFO's read. The Street judges to the cent, so half a cent under still reads as reaching it. */
export const reachChance = (bar: number, cfo: Pick<CfoRead, 'mid' | 'sd'>): number => spreadBelow((cfo.mid - (cents(bar) - 0.005)) / Math.max(1e-6, cfo.sd));

/** Credibility points a miss of the Street's number costs, on average over the misses the CFO's read allows. */
export function missCost(street: number, credibility: number, quarter: number, cfo: Pick<CfoRead, 'mid' | 'sd'>): number {
  let weight = 0;
  let lost = 0;
  for (let z = -7; z <= 7; z += 0.1) {
    const eps = cfo.mid + z * cfo.sd;
    if (versus(eps, street) >= 0) continue;
    const w = spreadWeight(z);
    weight += w;
    lost += w * Math.max(0, credibility - updateCredibility(credibility, epsSurprise(eps, street), STREET, quarter));
  }
  return weight > 0 ? Math.max(1, Math.round((100 * lost) / weight)) : 1;
}

/**
 * What a guide does to credibility next quarter. A guide at your habit tells the Street nothing new; a
 * raise you deliver or a warning that comes true earns trust, and a false alarm costs it. Any miss of the
 * Street's number costs trust, so every guide says how much.
 */
export function guideStake(o: GuideOption & Pick<GuideRow, 'street'>, credibility: number, quarter: number, cfo: Pick<CfoRead, 'mid' | 'sd'>): string {
  const pts = (call: 'delivered' | 'falseAlarm') => Math.max(1, Math.round(100 * Math.abs(guideCallCredibility(call, credibility, STREET))));
  const miss = missCost(o.street, credibility, quarter, cfo);
  if (o.read === 'raise') {
    if (versus(o.street, o.nextGuidance) === 0) return `Reach ${dollars(o.street)} and you win about ${pts('delivered')} credibility on top of the beat. Miss it and you lose about ${miss}.`;
    return `${Math.round(100 * reachChance(o.nextGuidance, cfo))}% chance you reach your own ${dollars(o.nextGuidance)} and win about ${pts('delivered')} credibility. Miss the Street’s ${dollars(o.street)} and you lose about ${miss}.`;
  }
  if (o.read === 'cut') {
    const right = 100 - Math.round(100 * reachChance(o.view, cfo));
    return `${right}% chance EPS lands under ${dollars(o.view)}: the warning wins about ${pts('delivered')} credibility. If not, it’s a false alarm and costs about ${pts('falseAlarm')}. Missing the Street’s ${dollars(o.street)} costs about ${miss}.`;
  }
  return `Tells the Street nothing new. A beat builds credibility slowly; a miss costs about ${miss}.`;
}

/** How the last guide turned out, in one sentence, when it was a raise or a cut that said something. */
export function guideVerdict(r: Pick<QuarterRecord, 'guideCall' | 'guideCallCredibility'>): string | null {
  if (!r.guideCall) return null;
  const n = Math.max(1, Math.round(100 * Math.abs(r.guideCallCredibility ?? 0)));
  if (r.guideCall === 'delivered') return `You raised the guide and delivered: about ${n} credibility won.`;
  if (r.guideCall === 'warned') return `You warned of a weak quarter, and it was one: about ${n} credibility won.`;
  return `You warned of a weak quarter that never came: the false alarm cost about ${n} credibility.`;
}

/**
 * How safe a guide is, in words, from the odds as shown. The word follows the CFO's read and not the distance
 * from plan, so "Conservative" always means you'll probably meet the Street.
 */
export function riskWord(chance: number): string {
  const p = Math.round(chance * 100);
  return p < 20 ? 'Long shot' : p < 40 ? 'Stretch' : p < 60 ? 'Coin flip' : p < 85 ? 'Conservative' : 'Very safe';
}

/** Everything the guidance screen shows. Call while the session is in the 'call' phase. */
export function guidanceOutlook(s: Session): GuidanceOutlook | null {
  const options = s.call?.options;
  const r: QuarterRecord | undefined = s.records.at(-1);
  if (!options?.length || !r) return null;
  const plan = options.find((o) => o.id === 'plan') ?? options[0]!;
  const truth = plan.nextGuidance / (1 - plan.sandbag);
  const cfo = cfoRead(s, truth, r.regime);
  const rows: GuideRow[] = options.map((o) => {
    const street = formConsensus(s.state, o.nextGuidance, s.state.street.guidedInvestment ?? 0).consensus;
    const row = { ...o, beatChance: spreadBelow((cfo.mid - o.nextGuidance) / Math.max(1e-6, cfo.sd)), street, streetChance: reachChance(street, cfo) };
    return { ...row, stake: guideStake(row, r.credibility, s.quarter, cfo) };
  });

  const signals: Signal[] = [];
  // In the dollars on screen, so the gap always matches the two numbers beside it.
  const gap = cents(cents(cfo.mid) - cents(truth));
  const ahead = gap === 0 ? 0 : (cfo.mid - truth) / Math.max(0.2, Math.abs(truth));
  signals.push({
    label: 'Next quarter',
    value: ahead > 0.02 ? `likely ${dollars(gap)} over plan` : ahead < -0.02 ? `likely ${dollars(-gap)} under plan` : 'about on plan',
    tone: ahead > 0.02 ? 'good' : ahead < -0.02 ? 'bad' : 'neutral',
    note:
      ahead > 0.02
        ? `${cfo.name}’s early read. There may be room to raise, and a raise you deliver earns trust.`
        : ahead < -0.02
          ? `${cfo.name}’s early read. Your usual cushion may not be enough. A miss costs trust that lasts; a warning that comes true earns it.`
          : `${cfo.name}’s early read shows nothing unusual.`,
  });
  const b2b = r.bookToBill;
  signals.push({
    label: 'Orders',
    value: `${b2b.toFixed(2)} book-to-bill`,
    tone: b2b > 1.01 ? 'good' : b2b < 0.99 ? 'bad' : 'neutral',
    note:
      b2b > 1.01
        ? 'Orders ran ahead of shipments, so next quarter’s revenue has support.'
        : b2b < 0.99
          ? 'Orders ran behind shipments. Next quarter’s revenue is softer than the run-rate.'
          : 'Orders kept pace with shipments.',
  });
  const reg = REGIME_TEXT[r.regime];
  signals.push({ label: 'Economy', value: reg.value, tone: reg.tone, note: reg.note });
  const running = s.initiatives.filter((a) => a.status === 'running').length;
  if (running)
    signals.push({
      label: 'Programs',
      value: `${running} running`,
      tone: 'neutral',
      note: 'Their spend is in your forecast and the Street models it, so it doesn’t count against your guide.',
    });
  // The habit the Street reads this guide against (this quarter's guide isn't in it yet).
  const habit = s.call?.from.state.street.cushion ?? DEFAULT_CUSHION;
  signals.push({
    label: 'Your habit',
    value: `guide ${(Math.max(0, habit) * 100).toFixed(1)}% under plan`,
    tone: habit > 0.06 ? 'bad' : 'neutral',
    note:
      habit > 0.06
        ? 'The Street expects a big cushion from you, and the sandbagging costs you multiple.'
        : 'The Street expects your usual cushion: guide at it and it reads as a hold; less cushion reads as a raise, more as a cut.',
  });

  const track: TrackRow[] = [];
  for (let q = s.records.length - 1; q >= 0 && track.length < 4; q--) {
    const x = s.records[q]!;
    track.push({ quarter: q, guide: x.guidance, actual: x.income.adjustedEps, street: x.consensus });
  }
  return { cfo, plan: truth, rows, view: plan.view, habit, signals, track };
}

export const GUIDE_ORDER: GuideId[] = ['stretch', 'plan', 'conservative', 'sandbag'];
