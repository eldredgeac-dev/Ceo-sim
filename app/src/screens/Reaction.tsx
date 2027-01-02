import { Tip } from '../components/Tip';
import { useMemo } from 'react';
import { PE_FLOOR } from '../../../engine/attribution';
import type { Session } from '../../../game/session';
import type { DeckData } from '../../../game/deck';
import { coverageView, firmOf, isUpgrade } from '../../../game/analysts';
import { WARN_BAR, boardLine, boardStory, probationText } from '../../../game/board';
import { credibilityChange } from '../../../game/credibility';
import { cfoMemo, priceView } from '../../../game/explain';
import { dollars, pctDelta, points, quarterLabel, quarterShort, wholeDollars } from '../../../game/format';
import { resultText } from '../../../game/investorday';
import { peerView, stockAgainst } from '../../../game/peers';
import { heldReturn } from '../../../game/spins';
import { noPeText, peMeans, valuationView } from '../../../game/valuation';
import { guideResultText } from '../../../game/yearguide';
import { CampaignPart } from '../components/Campaign';
import { GoalTable, Meter, Points } from '../components/BoardBits';
import { CredibilityCauses } from '../components/Credibility';
import { CapWhy, MarketCap, RankNote } from '../components/Investors';
import { PathTable, StackedFall } from '../components/StackedFall';
import { PeBars } from '../components/Valuation';
import { Fold, Header, Icon, Voice } from '../components/bits';
import { useWide } from '../components/wide';
import { PeerTable } from './Results';
import { Learned } from './Me';

const tone = (x: number) => (x > 0 ? 'gain' : x < 0 ? 'loss' : 'muted');
const HEAD = { warned: 'The board warns you', spared: 'The board gives you more time', probation: 'You are on probation', fired: 'The board fires you', fine: 'The board is behind you again' } as const;

/** What the board made of the quarter: where confidence stands, and anything it has told you. */
function BoardPart({ s }: { s: Session }) {
  const b = s.board!;
  const e = b.log.at(-1)!;
  const turned = e.note !== undefined;
  return (
    <section className="react-part" aria-label="The board">
      <h2 data-testid="board-head">{turned ? HEAD[e.stage === 'warned' && e.was === 'probation' ? 'spared' : e.stage === 'warned' ? 'warned' : e.stage] : boardLine(b)}</h2>
      {turned ? (
        <blockquote className={`board-note ${e.stage}`} data-testid="board-note">
          {e.note}
        </blockquote>
      ) : null}
      {e.test ? (
        <div className="probation-test" data-testid="probation-test" aria-label="Your probation test">
          <div className="small">
            {e.test.text}. {e.stage === 'fired' ? `You missed it, and confidence is under ${WARN_BAR}.` : e.test.met ? 'You made it.' : `You missed it, but confidence is back over ${WARN_BAR}.`}
          </div>
          <div className="points-line">
            <span>You</span>
            <strong className={e.test.met ? 'gain' : 'loss'}>{e.test.now}</strong>
          </div>
          <div className="points-line">
            <span>Needed</span>
            <strong>{e.test.needed}</strong>
          </div>
        </div>
      ) : null}
      <div className="confidence-head">
        <span>Confidence in you</span>
        <strong data-testid="confidence" data-from={e.from} data-to={e.to}>
          {e.from === e.to ? e.to : `${e.from} to ${e.to}`}
        </strong>
      </div>
      <Meter value={e.to} from={e.from} />
      {turned ? null : (
        <p className="small" data-testid="board-story">
          {boardStory(e)}
        </p>
      )}
      {b.probation && !turned ? (
        <p className="board-note probation" data-testid="probation-target">
          One more quarter. {probationText(b.probation)}, or you are fired.
        </p>
      ) : null}
      <Fold title="Why confidence moved" testid="board-why">
        <Points testid="board-points" start={e.from} startLabel={`Before ${quarterShort(e.quarter)}`} lines={e.lines} total={e.to} totalLabel="Confidence now" />
        <GoalTable session={s} />
      </Fold>
    </section>
  );
}

/** The one page after the slides: what the stock, the analysts and the board made of the quarter. */
export function Reaction({ session: s, deck, skipped, onSlides, onChoices, onNext }: { session: Session; deck: DeckData; skipped: boolean; onSlides: () => void; onChoices: () => void; onNext: () => void }) {
  const r = s.records.at(-1)!;
  const v = useMemo(() => priceView(s), [s]);
  const val = useMemo(() => valuationView(s), [s]);
  const coverage = useMemo(() => coverageView(s), [s]);
  const trust = useMemo(() => credibilityChange(s), [s]);
  const peers = useMemo(() => {
    const [stock, business] = [stockAgainst(s), peerView(s)];
    return stock ? [stock, ...(business?.rows ?? [])] : (business?.rows ?? []);
  }, [s]);
  const judged = s.day.results.find((x) => x.quarter === s.quarter - 1);
  const year = s.guideResults.at(-1);
  const changed = (s.analysts?.calls ?? []).filter((c) => c.was);
  const stage = s.board!.log.at(-1)!;
  const board = <BoardPart s={s} />;
  const camp = s.campNews?.quarter === s.quarter - 1 ? <CampaignPart event={s.campNews} /> : null;
  const move = pctDelta(r.priceReturn);
  const flat = !/[1-9]/.test(move);
  const wide = useWide();
  // Skip the slides, and the quarter's numbers lead.
  const numbers = (
    <section className="react-part numbers" aria-label="The quarter in numbers">
      <h2>The quarter in numbers</h2>
      <dl className="number-strip" data-testid="summary-numbers">
        {deck.highlights.metrics
          .filter((m) => m.id !== 'organic')
          .map((m) => (
            <div key={m.id}>
              <dt>{{ sales: 'Sales', margin: 'Margin', eps: 'EPS', cash: 'Free cash' }[m.id] ?? m.label}</dt>
              <dd>
                <strong>{m.now}</strong>
                <span className={m.tone}>{m.change}</span>
              </dd>
            </div>
          ))}
      </dl>
      <button className="text-link" onClick={onSlides} data-testid="open-slides">
        Open the slides {Icon.chevron}
      </button>
      <button className="text-link" onClick={onChoices} data-testid="open-choices">
        Are your decisions paying off? {Icon.chevron}
      </button>
    </section>
  );
  const stock = (
    <section className="react-part stock-part" aria-label="The stock">
      <h1>
        {s.state.config.ticker} {flat ? 'held at' : r.priceReturn > 0 ? 'rose' : 'fell'}{' '}
        {flat ? null : (
          <span className={tone(v.ret)} data-testid="big-move" data-pts={v.ret}>
            {move.slice(1)}
          </span>
        )}{' '}
        {flat ? '' : 'to '}
        {dollars(r.price)}
      </h1>
      {r.spinValue ? <p className="small" data-testid="spin-note">Your holders also got {dollars(r.spinValue)} a share of stock in the business you spun off. Counting it, they are {/[1-9]/.test(pctDelta(heldReturn(r))) ? `${heldReturn(r) > 0 ? 'up' : 'down'} ${pctDelta(heldReturn(r)).slice(1)}` : 'level'} on the quarter.</p> : null}
      <MarketCap session={s} />
      {v.noPe ? null : (
      <div className="price-split" data-testid="price-split">
        <div>
          <span>EPS did this</span>
          <strong className={tone(v.eps.pts)} data-testid="eps-part" data-pts={v.eps.pts}>
            {points(v.eps.pts)} pts
          </strong>
          <small>
            {dollars(v.eps.before)} to {dollars(v.eps.after)} a year
          </small>
        </div>
        <div>
          <span>The P/E did this</span>
          <strong className={tone(v.pe.pts)} data-testid="pe-part" data-pts={v.pe.pts}>
            {points(v.pe.pts)} pts
          </strong>
          <small>
            {v.pe.before.toFixed(1)} to {v.pe.after.toFixed(1)} times earnings
          </small>
        </div>
      </div>
      )}
      {judged ? (
        <p className="small" data-testid="day-judged">
          {resultText(judged)}
        </p>
      ) : null}
      {year?.quarter === s.quarter - 1 ? (
        <p className="small" data-testid="guide-result">
          {guideResultText(year)}
        </p>
      ) : null}
      <Fold title="Why your market cap changed" note="This quarter" testid="cap-fold">
        <CapWhy session={s} from={s.quarter - 1} start="A quarter ago" />
      </Fold>
      <Fold title={v.noPe ? 'What moved the stock' : 'What moved the P/E'} testid="stock-more">
        <p className="small" data-testid="move-story">
          {v.story}
        </p>
        <StackedFall
          testid="move"
          part="pe"
          rows={[...(v.noPe && Math.abs(v.eps.pts) >= 0.0005 ? [{ id: 'eps', label: 'Earnings', value: v.eps.pts, detail: <p className="small muted">{r.spinValue ? 'The change in what is left of the company, over the last four quarters.' : <>The part of the change in EPS above {dollars(PE_FLOOR)} a share.</>}</p> }] : []), ...v.peRows.filter((x) => [x.pts, ...x.details.map((d) => d.pts)].some((n) => Math.abs(n) >= 0.0005)).map((x) => ({
            id: x.id,
            label: x.label,
            value: x.pts,
            notYou: x.notYou,
            detail: x.details.length ? <PathTable lines={x.details.map((d) => ({ id: d.cause, label: d.label, value: d.pts }))} fmt={points} /> : <p className="small muted">{x.note ?? 'No change this quarter.'}</p>,
          }))]}
          delta={points}
          total={v.noPe ? { label: 'Stock change, in points', value: v.ret } : { label: 'P/E change, in points', value: v.pe.pts }}
        />
        {trust ? (
          <div className="trust-block">
            <div className="trust-head">
              <span>Credibility</span>
              <strong data-testid="trust-change">{trust.from === trust.to ? `Stayed at ${trust.to}` : `${trust.from} to ${trust.to}`}</strong>
            </div>
            <CredibilityCauses change={trust} />
          </div>
        ) : null}
        <Voice who="cfo">{cfoMemo(s)}</Voice>
      </Fold>
    </section>
  );
  const rivals = (
    <section className="react-part" aria-label="Against your rivals">
      <RankNote session={s} />
      {val?.means ? (
        <>
          <Fold title="Your P/E against your rivals’" note={`${val.you.pe!.toFixed(1)}x, against ${val.rivals.toFixed(1)}x`} testid="pe-fold">
          <PeBars v={val} />
          <p className="small" data-testid="pe-against">
            {val.story}
          </p>
          </Fold>
        </>
      ) : (
        <>
          <h2>No P/E to compare this quarter</h2>
          <p className="small" data-testid="no-pe">{val && peMeans(s.state) ? 'Your rivals’ profits are too close to zero for a P/E to mean anything.' : noPeText(s.state)}</p>
        </>
      )}
      {peers.length ? (
        <Fold title="The quarter against theirs" testid="peers">
          <PeerTable rows={peers} head="Against last year" />
        </Fold>
      ) : null}
    </section>
  );
  const analysts = coverage && !s.sold ? (
      <section className="react-part" aria-label="Analysts">
        {changed.length ? <h2>{`${changed.length} analyst${changed.length === 1 ? '' : 's'} changed their rating`}</h2> : null}
        <p className="small" data-testid="analyst-story">
          {coverage.counts.Buy} Buy, {coverage.counts.Hold} Hold, {coverage.counts.Sell} Sell. Average target {wholeDollars(coverage.target)}, against a price of {dollars(r.price)}.
        </p>
        {changed.map((c) => (
          <div className="call-line" key={c.id} data-testid="analyst-change">
            <span>
              <strong>{firmOf(c.id).firm}</strong>
              <small>{c.reason}</small>
            </span>
            <b className={isUpgrade(c) ? 'gain' : 'loss'}>
              {c.was} to {c.rating}
            </b>
          </div>
        ))}
      </section>
    ) : null;
  const learned = <Learned session={s} />;
  // The board comes first when it has turned on you.
  const first = stage.note !== undefined && stage.stage !== 'fine';
  // The left side is the shorter one with an activist on the right, no P/E to split, or no rating that changed. When the board has
  // turned on you the ratings sit on the right, so there it is the other way round.
  const lessLeft = first ? changed.length > 0 : !!camp || v.noPe || !changed.length;
  return (
    <>
      <Header title="How they took it" when={quarterLabel(s.quarter - 1)} />
      <div className="page reaction">
        <Tip id="reaction" />
        {skipped ? numbers : null}
        {wide ? (
          // Two columns that each run as long as they need, so neither waits for the other.
          <div className="react-sides">
            <div>
              {stock}
              {first ? rivals : analysts}
              {lessLeft ? learned : null}
            </div>
            <div>
              {first ? board : null}
              {camp}
              {first ? analysts : rivals}
              {first ? null : board}
              {lessLeft ? null : learned}
            </div>
          </div>
        ) : (
          <>
            {first ? board : null}
            {camp}
            {stock}
            {rivals}
            {analysts}
            {first ? null : board}
            {learned}
          </>
        )}
        {skipped ? null : numbers}
      </div>
      <div className="close-quarter">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={onNext} data-testid="next-quarter">
          {stage.stage === 'fired' || s.sold ? 'What happens now' : 'Continue'}
        </button>
      </div>
    </>
  );
}
