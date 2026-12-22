/**
 * Setting guidance (the call is guidance only for now; see CALL_QA in call.ts).
 *
 * The data you guide from: your CFO's read of next quarter (a range, as tight as the CFO is good),
 * the odds each guide is beaten on that read, what the Street already expects, the signals that
 * move next quarter (orders, the economy, programs) and your own track record against your guides.
 */
import type { MacroRegime, QuarterRecord } from '../engine/types';
import { DEFAULT_CUSHION } from '../engine/street';
import { hasTrait, normalOf, seat, firstName, ROLE_INFO, type Exec } from './execs';
import { QUARTER_METRIC, confidenceOf, leanOf, skillOf, type Confidence } from './forecasts';
import type { GuideId, GuideOption } from './call';
import type { Session } from './session';

export interface CfoRead {
  name: string;
  title: string;
  confidence: Confidence;
  lo: number;
  mid: number;
  hi: number;
  /** S.d. of next quarter's EPS around the CFO's mid, luck and the CFO's own error together. */
  sd: number;
}

export interface GuideRow extends GuideOption {
  /** Chance next quarter beats this guide, on the CFO's read. */
  beatChance: number;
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

/** How much luck alone moves a quarter's EPS, as a share of it, by phase of the cycle. */
const LUCK: Record<MacroRegime, number> = { expansion: 1, recovery: 1.15, late: 1.2, recession: 1.5 };

/** The CFO's read of next quarter's adjusted EPS. `truth` is the game's no-surprise forecast. */
export function cfoRead(s: Session, truth: number, regime: MacroRegime): CfoRead {
  const e: Exec = seat(s, 'cfo');
  const m = QUARTER_METRIC.cfo;
  const scale = Math.abs(truth);
  const errSd = m.error * skillOf(e) * scale;
  let bias = 0;
  if (hasTrait(e, 'empireBuilder') || hasTrait(e, 'visionary') || hasTrait(e, 'streetDarling')) bias += 0.4;
  if (hasTrait(e, 'riskAverse')) bias -= 0.4;
  const mid = truth + leanOf(e) * bias * m.error * scale + errSd * normalOf(`${s.seed}|guide|${s.quarter}|${e.id}`);
  const luck = m.luck * LUCK[regime] * scale;
  const sd = Math.sqrt(luck ** 2 + errSd ** 2);
  return {
    name: firstName(e),
    title: e.interim ? 'Acting CFO' : ROLE_INFO.cfo.title,
    confidence: confidenceOf(e),
    lo: mid - 1.28 * sd,
    mid,
    hi: mid + 1.28 * sd,
    sd,
  };
}

const REGIME_TEXT: Record<MacroRegime, { value: string; tone: Signal['tone']; note: string }> = {
  expansion: { value: 'Expanding', tone: 'good', note: 'Demand is steady. Normal room for luck either way.' },
  recovery: { value: 'Recovering', tone: 'good', note: 'Orders are coming back, but quarters are less predictable.' },
  late: { value: 'Late cycle', tone: 'bad', note: 'Rates are up and orders soften. Misses get more likely; consider more cushion.' },
  recession: { value: 'Recession', tone: 'bad', note: 'Wide swings quarter to quarter. A tight guide is a gamble.' },
};

/** Everything the guidance screen shows. Call while the session is in the 'call' phase. */
export function guidanceOutlook(s: Session): GuidanceOutlook | null {
  const options = s.call?.options;
  const r: QuarterRecord | undefined = s.records.at(-1);
  if (!options?.length || !r) return null;
  const plan = options.find((o) => o.id === 'plan') ?? options[0]!;
  const truth = plan.nextGuidance / (1 - plan.sandbag);
  const cfo = cfoRead(s, truth, r.regime);
  const rows: GuideRow[] = options.map((o) => ({ ...o, beatChance: phi((cfo.mid - o.nextGuidance) / Math.max(1e-6, cfo.sd)) }));

  const signals: Signal[] = [];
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
  return { cfo, rows, view: plan.view, habit, signals, track };
}

export const GUIDE_ORDER: GuideId[] = ['stretch', 'plan', 'conservative', 'sandbag'];
