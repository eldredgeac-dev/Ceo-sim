import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { PERIODS, type BridgePeriod } from '../../../game/bridges';
import { choicesView, notYou, pathOf, revenueOf, scoreboard, type ChoiceRow, type ScoreGroup, type ScoreLine } from '../../../game/choices';
import { dollars, moneyDelta, ptsDelta, quarterLabel, quarterTag } from '../../../game/format';
import { PathTable, StackedFall, type FallRow } from '../components/StackedFall';

const epsDelta = (x: number) => {
  const c = Math.round(x * 100) / 100;
  return `${c > 0 ? '+' : c < 0 ? '−' : ''}$${Math.abs(c).toFixed(2)}`;
};

const metaOf = (r: { quarter?: number; by?: string }) => [r.quarter !== undefined ? quarterTag(r.quarter) : '', r.by ? `${r.by} on autopilot` : ''].filter(Boolean).join(' · ');

/** A choice's bar, without its detail. */
export function choiceBar(r: ChoiceRow): FallRow {
  const meta = r.kind === 'choice' ? metaOf(r) : '';
  return { id: r.id, label: r.label, value: r.value, notYou: notYou(r.kind), ...(meta ? { meta } : {}) };
}

const WHY: Partial<Record<ChoiceRow['kind'], string>> = {
  market: 'The sector, the cycle and interest rates: your company on its default plan, with none of its own luck.',
  luck: 'Your own surprises in demand, costs and events, measured by replaying the game with and without them.',
  overlap: 'Each bar is the effect of taking back that one choice. Choices also change each other: two cost cuts can’t save the same dollar twice, and a price rise earns more on more volume. This is that difference.',
};

/** Behind a bar: how it got to EPS, line by line, and what it did to revenue. */
export function ChoiceDetail({ row, unit, fmt, per, scale }: { row: ChoiceRow; unit: number; fmt: (x: number) => string; per: string; scale: number }) {
  if (row.inside) return <PathTable lines={row.inside.map((r) => ({ id: r.id, label: r.label, value: r.value, meta: metaOf(r) }))} fmt={fmt} />;
  const rev = revenueOf(row.effect);
  const parts = [`volume ${moneyDelta(rev.volume)}`, `price ${moneyDelta(rev.price)}`, ...(Math.abs(rev.acquired) >= 0.5 ? [`acquired ${moneyDelta(rev.acquired)}`] : [])];
  return (
    <>
      {WHY[row.kind] ? <p className="small muted">{WHY[row.kind]}</p> : null}
      <p className="small" data-testid="detail-revenue">
        <strong>Revenue {moneyDelta(rev.total)}</strong> for the quarter: {parts.join(', ')}.
      </p>
      <div className="stat-label">How it got to EPS, {per}</div>
      <PathTable lines={pathOf(row, unit, scale)} fmt={fmt} />
    </>
  );
}

/** "How your choices built EPS": from one quarter's adjusted EPS to another's, a bar for every choice. */
export function ChoicesScreen({ session, onNext }: { session: Session; onNext: () => void }) {
  const [period, setPeriod] = useState<BridgePeriod>('year');
  const v = useMemo(() => choicesView(session, period), [session, period]);
  const change = Math.round((v.to - v.from) * 100) / 100;
  return (
    <>
      <header className="topbar">
        <div className="name">How your choices built EPS</div>
        <div className="when">{quarterLabel(session.quarter - 1)}</div>
      </header>
      <div className="page">
        <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr 1fr' }} role="group" aria-label="Compare with">
          {PERIODS.map((p) => (
            <button key={p.id} className="seg small-text" aria-pressed={period === p.id} onClick={() => setPeriod(p.id)} data-testid={`period-${p.id}`}>
              {p.label}
            </button>
          ))}
        </div>
        <section className="moved flush" aria-label="Adjusted EPS, by choice">
          <h2>Adjusted EPS, by choice</h2>
          <p className="small" data-testid="choices-story">
            {v.story}
          </p>
          <div className="src-split price-split">
            <div>
              <span className="src-tag">Your choices</span>
              <strong className={v.you >= 0 ? 'gain' : 'loss'} data-testid="choices-you">
                {epsDelta(v.you)}
              </strong>
            </div>
            <div>
              <span className="src-tag outside">Not you</span>
              <strong className={v.outside >= 0 ? 'gain' : 'loss'}>{epsDelta(v.outside)}</strong>
            </div>
          </div>
          <StackedFall
            key={period}
            testid="choices"
            rows={v.rows.map((r) => ({ ...choiceBar(r), detail: <ChoiceDetail row={r} unit={0.01} fmt={epsDelta} per="$ a share" scale={1} /> }))}
            delta={epsDelta}
            level={dollars}
            from={{ label: v.fromLabel, value: v.from }}
            to={{ label: v.toLabel, value: v.to }}
            total={{ label: 'Change', value: change }}
          />
        </section>
        <p className="small muted">
          Tap a bar to see how it got there. Each choice is measured, not estimated: the same game replayed without it. A bar is how much more (or less) it did for this quarter than for the one you compare with, so an old choice can still move it. This is adjusted EPS, which leaves out one-time charges.
        </p>
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="choices-next">
          What moved the stock
        </button>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ the company scoreboard

const SHOWN = 4;
const tone = (x: number, floor: number) => (x >= floor ? 'gain' : x <= -floor ? 'loss' : 'muted');

function Marks({ l }: { l: ScoreLine }) {
  return (
    <div className="marks">
      <span className={tone(l.revenue, 0.5)}>{moneyDelta(l.revenue)}</span>
      <span className={tone(l.grossMargin, 0.0005)}>{ptsDelta(l.grossMargin)}</span>
      <span className={tone(l.operatingMargin, 0.0005)}>{ptsDelta(l.operatingMargin)}</span>
      <span className={tone(l.eps, 0.005)}>{epsDelta(l.eps)}</span>
    </div>
  );
}

const Heads = () => (
  <div className="marks heads" aria-hidden="true">
    <span>Sales</span>
    <span>Gross m.</span>
    <span>Op. m.</span>
    <span>EPS</span>
  </div>
);

function Group({ g }: { g: ScoreGroup }) {
  const [all, setAll] = useState(false);
  const lines = all ? g.lines : g.lines.slice(0, SHOWN);
  return (
    <div className="panel choice-marks" data-testid="score-group" data-unit={g.id}>
      <div className="unit-head">{g.label}</div>
      <Heads />
      {lines.map((l) => (
        <div className="score-line" key={l.id} data-testid="score-line" data-id={l.id}>
          <div className="score-title">
            {l.label} <span className="muted small">{metaOf(l)}</span>
          </div>
          <Marks l={l} />
        </div>
      ))}
      {g.lines.length > SHOWN ? (
        <button className="score-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${g.lines.length}`}
        </button>
      ) : null}
    </div>
  );
}

/** The Company tab: what each choice has done to sales, margins and EPS since you made it. */
export function ChoiceScoreboard({ session }: { session: Session }) {
  const b = useMemo(() => scoreboard(session), [session]);
  return (
    <>
      <h2>Your choices’ mark on the company</h2>
      {b ? (
        <>
          <div className="panel choice-marks" data-testid="score-total">
            <div className="unit-head">{b.total.label}</div>
            <Heads />
            <div className="score-line">
              <Marks l={b.total} />
            </div>
          </div>
          {b.groups.map((g) => (
            <Group key={g.id} g={g} />
          ))}
          <p className="small muted">
            Totals since you made each choice, against the same game replayed without it. Margins are the whole company’s over those quarters. EPS is adjusted, summed over the quarters. Single choices don’t add up to the total: they change each other.
          </p>
        </>
      ) : (
        <div className="panel">
          <p className="small muted" style={{ padding: '8px 0' }}>
            After your first quarter, each choice shows here with what it did to sales, margins and EPS.
          </p>
        </div>
      )}
    </>
  );
}
