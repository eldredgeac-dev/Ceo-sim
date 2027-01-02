import { useMemo } from 'react';
import type { Session } from '../../../game/session';
import { IPO_SHARE, ROUTES, USES, exitBlocked, exitRead, exitTerms, type ExitPlan } from '../../../game/exits';
import { HALVES_COST, conglomerateNote, exitAdvice, spinCase, splitOf } from '../../../game/exits';
import { SALE_MOST } from '../../../game/authorization';
import { marketCap } from '../../../game/allocation';
import { spanText } from '../../../game/mna';
import { debtMove, dollars, dollarsDelta, halfCent, money, multiple, pct, pctDelta } from '../../../game/format';
import { Row, Voice } from './bits';

const tone = (x: number, eps = 0.0005) => (x >= eps ? 'gain' : x <= -eps ? 'loss' : '');

/** How a unit on Exit leaves: sold, spun off, or part of it listed. Nothing happens until you pick one. */
const points = (x: number) => `${(100 * x).toFixed(1)} points`;

export function ExitPanel({ session, unitId, name, onExit }: { session: Session; unitId: string; name: string; onExit: (x: ExitPlan | undefined) => void }) {
  const s = session;
  const x = s.exits[unitId];
  const t = useMemo(() => exitTerms(s, unitId), [s, unitId]);
  const read = useMemo(() => (x ? exitRead(s, unitId) : null), [s, unitId, x]);
  const blocked = ROUTES.map((r) => ({ id: r.id, why: exitBlocked(s, unitId, r.id) }));
  const why = [...new Set(blocked.flatMap((b) => (b.why ? [b.why] : [])))];
  const halves = x?.route === 'split' ? splitOf(unitId) : undefined;
  const leaves = x && x.route !== 'ipo' && x.route !== 'split';
  const cash = x && x.route !== 'spin' && x.route !== 'split';
  const spin = useMemo(() => spinCase(s, unitId), [s, unitId]);
  return (
    <div className="exit-panel" data-testid="exit-panel">
      <div className="segmented exit-routes" role="group" aria-label={`How ${name} leaves`}>
        {ROUTES.map((r, i) => (
          <button key={r.id} className="seg" aria-pressed={x?.route === r.id} disabled={!!blocked[i]!.why} onClick={() => onExit(x?.route === r.id ? undefined : { route: r.id, cut: x?.cut ?? true, use: x?.use ?? 'debt' })} data-testid={`exit-${r.id}`}>
            {r.label}
          </button>
        ))}
      </div>
      {why.map((w) => (
        <p className="small muted" key={w}>{w}</p>
      ))}
      {!x ? (
        <p className="small muted">Pick how it leaves, or split it and keep both halves. Until you do, it stays and runs as Maintain.</p>
      ) : (
        <>
          <p className="small">{ROUTES.find((r) => r.id === x.route)!.blurb}</p>
          <Voice who="cfo">{exitAdvice(s, unitId, x.route)}</Voice>
          {x.route === 'sell' ? (
            <>
              <Row label="A buyer pays">{spanText(t.price)}</Row>
              <Row label="Tax on the gain">{t.tax > 0 ? `about ${money(t.tax)}` : 'none: it’s a loss'}</Row>
              <Row label="Cash to you, after tax and fees">about {money(t.net)}</Row>
            </>
          ) : halves ? (
            <>
              <Row label={<span>{halves.name}<span className="small muted block-note">{pct(halves.share)} of sales. Grows {points(halves.growth / (1 - halves.share))} a year faster than the rest and keeps {points(Math.abs(halves.margin) / (1 - halves.share))} {halves.margin > 0 ? 'more' : 'less'} of each sale</span></span>}>{money(halves.share * t.revenue)}</Row>
              <Row label={<span>What is left of {name}<span className="small muted block-note">Keeps the name and the president</span></span>}>{money((1 - halves.share) * t.revenue)}</Row>
              <Row label="Cost of splitting it">{money(HALVES_COST * t.revenue)} this quarter</Row>
            </>
          ) : x.route === 'spin' ? (
            <>
              <Row label="New stock for each of your shares">{dollars(t.each[0])} to {dollars(t.each[1])}</Row>
              <Row label="Debt that goes with it">{money(t.debt)}</Row>
              <Row label="Cost of splitting it off">{money(t.splitCost)} this quarter</Row>
            </>
          ) : (
            <>
              <Row label={`Cash for ${pct(IPO_SHARE)} of it`}>{spanText(t.listing)}</Row>
              <Row label="From then on">The public gets {pct(IPO_SHARE)} of its profit</Row>
            </>
          )}
          {leaves ? (
            <>
              <Row label="Overhead it leaves behind">{money(t.stranded)} a year</Row>
              <div className="segmented exit-pair" role="group" aria-label="The overhead it leaves behind">
                <button className="seg" aria-pressed={!x.cut} onClick={() => onExit({ ...x, cut: false })} data-testid="exit-leave">
                  Leave it
                </button>
                <button className="seg" aria-pressed={x.cut} onClick={() => onExit({ ...x, cut: true })} data-testid="exit-cut">
                  Cut it for {money(t.cutCost)}
                </button>
              </div>
              <p className="small muted">{x.cut ? 'Layoffs in G&A: most of it goes, and morale takes a hit.' : 'You keep paying for it until you cut it at a later review.'}</p>
            </>
          ) : null}
          {cash ? (
            <>
              <div className="stat-label exit-use">Use the cash to</div>
              <div className="segmented exit-routes" role="group" aria-label="Use the cash to">
                {USES.map((u) => (
                  <button key={u.id} className="seg" aria-pressed={x.use === u.id} onClick={() => onExit({ ...x, use: u.id })} data-testid={`use-${u.id}`}>
                    {u.label}
                  </button>
                ))}
              </div>
              {x.use === 'buyback' ? <p className="small muted">{t.net > SALE_MOST * marketCap(s.state) ? `The board approves up to half the company, ${money(SALE_MOST * marketCap(s.state))}, along with the sale. The rest stays in the bank.` : 'The board approves this buyback along with the sale.'}</p> : null}
            </>
          ) : null}
          {read ? (
            <div className="exit-read" data-testid="exit-read">
              <Row label={x.route === 'spin' ? 'Your holders’ stake, both stocks' : 'Your stock on the news'}><span className={tone(read.holders)}>{pctDelta(read.holders)}</span></Row>
              <Row label="EPS, next 4 quarters"><span className={tone(read.eps4, halfCent())}>{dollarsDelta(read.eps4)}</span> <span className="muted">({pctDelta(read.epsPct)})</span></Row>
              <Row label="Net debt / EBITDA">{debtMove(read.leverage.before, read.leverage.after)}</Row>
            </div>
          ) : null}
          {x.route === 'spin' || x.route === 'sell' ? (
            <div className="exit-read" data-testid="spin-case">
              <div className="stat-label">Does it belong outside? {spin.yes} of 3 say yes</div>
              {spin.rows.map((w) => (
                <Row key={w.id} label={<span>{w.label}<span className="small muted block-note">{w.text}</span></span>}><span className={w.yes ? 'gain' : 'muted'}>{w.yes ? 'Yes' : 'No'}</span></Row>
              ))}
            </div>
          ) : null}
          <p className="small muted">{conglomerateNote(s, x.route)}</p>
        </>
      )}
    </div>
  );
}
