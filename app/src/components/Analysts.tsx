import { FIRMS, coverageView, firmOf, isUpgrade } from '../../../game/analysts';
import type { Session } from '../../../game/session';
import { dollars, pct, wholeDollars } from '../../../game/format';

/** The eight firms that cover you: the average target against your price, and each one's rating and reason. */
export function Analysts({ session: s }: { session: Session }) {
  const v = coverageView(s);
  if (!v) return null;
  const price = s.state.street.price;
  const calls = [...s.analysts!.calls].sort((a, b) => Number(!!b.was) - Number(!!a.was) || b.target - a.target);
  const targets = calls.map((c) => c.target);
  const [lo, hi] = [Math.min(price, ...targets), Math.max(price, ...targets)];
  const at = (x: number) => `${(100 * (x - lo)) / Math.max(1, hi - lo)}%`;
  return (
    <>
      <div className="panel analysts" data-testid="analysts">
        <div className="target-head">
          <div>
            <span className="small muted">Average target</span>
            <strong data-testid="average-target">{wholeDollars(v.target)}</strong>
          </div>
          <div>
            <span className="small muted">Your price</span>
            <strong>{dollars(price)}</strong>
          </div>
          <div>
            <span className="small muted">{v.upside >= 0 ? 'Room to rise' : 'Above target by'}</span>
            <strong className={v.upside >= 0 ? 'gain' : 'loss'}>{pct(Math.abs(v.upside))}</strong>
          </div>
        </div>
        <div className="target-line" role="img" aria-label={`Targets run from ${wholeDollars(Math.min(...targets))} to ${wholeDollars(Math.max(...targets))}; the stock is at ${dollars(price)}`}>
          {calls.map((c) => (
            <span key={c.id} className={`target-dot ${c.rating}`} style={{ left: at(c.target) }} />
          ))}
          <span className="target-price" style={{ left: at(price) }} />
        </div>
        <div className="target-key small muted" aria-hidden="true">
          <span>Each dot is one firm’s target</span>
          <span>
            <i /> Your price
          </span>
        </div>
        <p className="small" data-testid="analyst-story">
          {v.counts.Buy} Buy, {v.counts.Hold} Hold, {v.counts.Sell} Sell. {v.story}
        </p>
        {calls.map((c) => {
          const f = firmOf(c.id);
          return (
            <div className="analyst" key={c.id} data-testid="analyst" data-rating={c.rating}>
              <div className="analyst-head">
                <span className="n">{f.firm}</span>
                <span className={`call-chip ${c.rating}`}>{c.rating}</span>
                <strong>{wholeDollars(c.target)}</strong>
              </div>
              <div className="small">{c.reason}</div>
              <div className="small muted">
                {f.name}. Looks at: {f.style.toLowerCase()}
                {c.was ? <span className={isUpgrade(c) ? 'gain' : 'loss'}>. {isUpgrade(c) ? 'Upgraded' : 'Downgraded'} from {c.was}</span> : null}
              </div>
            </div>
          );
        })}
        <p className="small muted">{calls.length < FIRMS.length ? `Only ${calls.length === 3 ? 'three' : 'five'} firms cover a company your size. They` : `All ${FIRMS.length}`} work from your results, with past quarters adjusted for anything you bought or sold. Their ratings don’t move your stock.</p>
      </div>
    </>
  );
}
