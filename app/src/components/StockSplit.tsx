import { declineSplit, splitAsk, splitDone, splitNews, splitOffer, splitStock } from '../../../game/splits';
import type { Session } from '../../../game/session';

/** The board's offer to split a high-priced stock, or the note that it is done. Nothing has to be decided: left alone, nothing happens. */
export function StockSplitPanel({ session: s, onChange }: { session: Session; onChange: (s: Session) => void }) {
  const [offer, done] = [splitOffer(s), splitNews(s)];
  if (!offer && !done) return null;
  return (
    <section className="decisions" aria-label="Stock split" data-testid="split">
      <div className="panel stock-split">
      <h2>{offer ? `Split the stock ${offer.ratio} for 1?` : `Your stock split ${done!.ratio} for 1`}</h2>
      <p className="small" data-testid="split-text">
        {offer ? splitAsk(offer) : splitDone(done!)}
      </p>
      {offer ? (
        <div className="split-picks">
          <button className="btn btn-outline" onClick={() => onChange(declineSplit(s))} data-testid="split-no">
            Not now
          </button>
          <button className="btn btn-primary" onClick={() => onChange(splitStock(s))} data-testid="split-yes">
            Split {offer.ratio} for 1
          </button>
        </div>
      ) : null}
      </div>
    </section>
  );
}
