import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { PERIODS, epsView, revenueView, type BridgePeriod } from '../../../game/bridges';
import { dollars, pct, quarterLabel } from '../../../game/format';
import { Waterfall } from '../components/Waterfall';
import { Icon } from '../components/bits';

const sign = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '');
const epsDelta = (x: number) => {
  const c = Math.round(x * 100) / 100;
  return `${sign(c)}$${Math.abs(c).toFixed(2)}`;
};
const mil = (x: number) => `$${Math.abs(Math.round(x)).toLocaleString('en-US')}M`;
const milDelta = (x: number) => `${sign(Math.round(x))}${mil(x)}`;

/** Where growth came from: the EPS and revenue bridges, over three periods. */
export function GrowthBridges({ session }: { session: Session }) {
  const s = session;
  const [period, setPeriod] = useState<BridgePeriod>('year');
  const eps = useMemo(() => epsView(s, period), [s, period]);
  const rev = useMemo(() => revenueView(s, period), [s, period]);
  const q = s.records.at(-1)!.quality;
  return (
    <>
      <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr 1fr' }} role="group" aria-label="Compare with">
        {PERIODS.map((p) => (
          <button key={p.id} className="seg small-text" aria-pressed={period === p.id} onClick={() => setPeriod(p.id)} data-testid={`period-${p.id}`}>
            {p.label}
          </button>
        ))}
      </div>

      <section className="moved flush" aria-label="Earnings per share, by source">
        <h2>EPS, by source</h2>
        <p className="small" data-testid="eps-story">
          {eps.story}
        </p>
        <Waterfall
          testid="eps-bridge"
          bridge={eps}
          level={dollars}
          delta={epsDelta}
          note={(r) => (r.id === 'shares' ? `Buybacks ${epsDelta(eps.buybacks)}, stock comp ${epsDelta(eps.dilution)}` : null)}
        />
        <div className="src-split" data-testid="eps-split">
          <div>
            <span className="src-tag quality">quality</span>
            <strong className={eps.quality >= 0 ? 'gain' : 'loss'}>{epsDelta(eps.quality)}</strong>
            <span className="small muted">volume, price, margin, SG&amp;A</span>
          </div>
          <div>
            <span className="src-tag engineering">financial engineering</span>
            <strong className={eps.engineering >= 0 ? 'gain' : 'loss'}>{epsDelta(eps.engineering)}</strong>
            <span className="small muted">tax, share count, one-timers</span>
          </div>
        </div>
      </section>
      <p className="small muted">
        {eps.other !== 0 ? `R&D and interest count as neither (${epsDelta(eps.other)}). ` : ''}
        This is reported EPS, one-time charges included. Adjusted EPS, which the Street quotes, was {dollars(eps.adjusted)}.
        {q.discounted > 0.001 ? ` About ${pct(q.share)} of its growth over the year is financial engineering, so the Street is paying less for it.` : ''}
      </p>

      <section className="moved flush" aria-label="Revenue by business unit">
        <h2>Revenue, by business unit</h2>
        <Waterfall testid="unit-bridge" bridge={rev.byUnit} level={mil} delta={milDelta} />
      </section>
      <section className="moved flush" aria-label="Revenue by driver">
        <h2>Revenue, by driver</h2>
        <Waterfall testid="driver-bridge" bridge={rev.byDriver} level={mil} delta={milDelta} />
        <table className="table">
          <thead>
            <tr>
              <th>$M</th>
              <th>Volume</th>
              <th>Price</th>
              <th>Acquired</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {rev.table.map((r) => (
              <tr key={r.id}>
                <td>{r.label}</td>
                {[r.volume, r.price, r.acquisitions, r.total].map((x, i) => (
                  <td key={i} className={x < 0 ? 'loss' : ''}>
                    {sign(x)}
                    {Math.abs(x).toLocaleString('en-US')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

/** The bridges as a screen: a step of the quarter recap, or opened from the Company tab. */
export function BridgeScreen({ session, onNext, onBack }: { session: Session; onNext?: () => void; onBack?: () => void }) {
  return (
    <>
      {onBack ? (
        <header className="backbar">
          <button className="iconbtn" aria-label="Back to company" onClick={onBack}>
            {Icon.back}
          </button>
          <div className="small muted">Growth, by source · {quarterLabel(session.quarter - 1)}</div>
        </header>
      ) : (
        <header className="topbar">
          <div className="name">Where growth came from</div>
          <div className="when">{quarterLabel(session.quarter - 1)}</div>
        </header>
      )}
      <div className="page">
        <GrowthBridges session={session} />
      </div>
      {onNext ? (
        <div className="btn-single">
          <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="bridge-next">
            Your decisions at work
          </button>
        </div>
      ) : null}
    </>
  );
}
