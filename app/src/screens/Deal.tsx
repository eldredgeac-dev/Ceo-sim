import { Tip } from '../components/Tip';
import { useMemo, useState } from 'react';
import { TARGET_BY_ID } from '../../../data/targets';
import { buildOrBuy } from '../../../game/buildbuy';
import { marketDef, type MarketId } from '../../../game/markets';
import { deputyOf } from '../../../game/presidents';
import { bossName } from '../../../game/bosses';
import { rivalSpec } from '../../../game/rivals';
import { industryOf } from '../../../game/industries';
import { NewIndustry } from '../components/Industry';
import { unitDef } from '../../../game/units';
import { promisedNot } from '../components/DealLink';
import type { Session } from '../../../game/session';
import {
  BIDS,
  COST_QUARTERS,
  EARNOUT_DELAY,
  EARNOUT_UPLIFT,
  PAY_STEP,
  SIZE_LABEL,
  SYNERGY_QUARTERS,
  assetWords,
  bidOdds,
  cashForDeal,
  cfoPick,
  dealRead,
  dealVoices,
  debtKind,
  debtPart,
  debtTarget,
  diligence,
  fitPick,
  fitWord,
  ownNo,
  marketCap,
  payLimits,
  paymentWords,
  priceOf,
  spanText,
  stockDiscount,
  offerTurns,
  type BidId,
  type DealPick,
  type Span,
} from '../../../game/mna';
import { unitShort } from '../../../game/events';
import { firstName, seat } from '../../../game/execs';
import { debtMove, dollarsDelta, halfCent, money, multiple, pct, pctDelta, quarterLabel } from '../../../game/format';
import { IntegrationMeter } from '../components/Integration';
import { Fold, Icon, Row, Voice } from '../components/bits';

const tone = (x: number, eps = 0.0005) => (x >= eps ? 'gain' : x <= -eps ? 'loss' : '');

/** What it is worth, worst case to best, with the price marked on it. */
function WorthBar({ worth, price }: { worth: Span; price: number }) {
  const lo = Math.min(worth[0], price);
  const hi = Math.max(worth[1], price);
  const span = hi - lo || 1;
  const at = (x: number) => `${(100 * (x - lo)) / span}%`;
  const mid = (price - lo) / span;
  return (
    <div className="worth" role="img" aria-label={`Worth ${spanText(worth)} to you, against a price of ${money(price)}`} data-testid="worth-bar">
      <div className="worth-price" style={{ left: at(price), transform: `translateX(${mid < 0.2 ? '0%' : mid > 0.8 ? '-100%' : '-50%'})` }}>
        Price {money(price)}
      </div>
      <div className="worth-track">
        <div className="worth-range" style={{ left: at(worth[0]), width: `calc(${at(worth[1])} - ${at(worth[0])})` }} />
        <span className="worth-mark" style={{ left: at(price) }} />
      </div>
      <div className="worth-ends" style={price > worth[1] ? { width: `max(232px, ${at(worth[1])})` } : price < worth[0] ? { marginLeft: 'auto', width: `max(232px, calc(100% - ${at(worth[0])}))` } : undefined}>
        <span>Likely low {money(worth[0])}</span>
        <span>Likely high {money(worth[1])}</span>
      </div>
    </div>
  );
}

/** A company for sale: what it is worth, what to bid, how to pay, and what the Street makes of each. */
export function Deal({ session, onBack, onPick }: { session: Session; onBack: () => void; onPick: (p: DealPick | undefined) => void }) {
  const s = session;
  const o = s.offer!;
  const [pick, setPick] = useState<DealPick>(() => s.dealPick ?? ({ ...cfoPick(s, o), ...(industryOf(o.own) && !ownNo(s, o) ? { own: true } : {}) }));
  const [passing, setPassing] = useState(!!s.dealSeen && !s.dealPick);
  const d = useMemo(() => diligence(s, o, pick.own), [s, o, pick.own]);
  const r = useMemo(() => dealRead(s, o, pick), [s, o, pick]);
  const l = payLimits(s, o, pick);
  const voices = dealVoices(s, o, r, pick.own);
  const build = useMemo(() => buildOrBuy(s, o, pick, r), [s, o, pick, r]);
  const target0 = o.own ? TARGET_BY_ID[o.own] : undefined;
  const industry = industryOf(o.own);
  const noOwn = ownNo(s, o);
  const leader = useMemo(() => (o.own ? deputyOf(s, o.own, s.quarter + 1) : null), [s, o.own]);
  const unit = unitShort(o.unitId);
  const debt = debtPart(pick);
  const target = debtTarget(s);
  const cfo = firstName(seat(s, 'cfo'));
  const gc = firstName(seat(s, 'gc'));
  const ours = cfoPick(s, o, pick.bid);
  const same = ours.cash === pick.cash && ours.stock === pick.stock && ours.earnout === pick.earnout;
  const set = (p: Partial<DealPick>) => setPick(fitPick(s, o, { ...pick, ...p }));
  const bid = (b: BidId) => {
    setPassing(false);
    // The CFO's mix follows the bid until you change it.
    setPick(same ? { ...cfoPick(s, o, b), ...(pick.own ? { own: true } : {}) } : fitPick(s, o, { ...pick, bid: b }));
  };
  // Each source steps by a tenth of the price; whatever is left is borrowed.
  const sources: { id: 'cash' | 'stock' | 'earnout'; label: string; note: string; max: number; min: number }[] = [
    { id: 'cash', label: 'Cash', note: `${money(cashForDeal(s))} to spare, so ${pct(l.cash)} at most`, max: Math.min(l.cash, 1 - pick.stock - pick.earnout), min: 0 },
    { id: 'stock', label: 'New stock', note: pick.stock > 0 ? `${pct(r.dilution, 1)} more shares, sold ${pct(stockDiscount(s))} below today’s price` : `Sold ${pct(stockDiscount(s))} below today’s price`, max: 1 - pick.cash - pick.earnout, min: l.minStock },
    ...(l.earnout ? [{ id: 'earnout' as const, label: 'Earnout', note: pick.earnout > 0 ? `${money(EARNOUT_UPLIFT * pick.earnout * r.price)} due ${quarterLabel(s.quarter + EARNOUT_DELAY)}, only if it hits its targets` : 'Paid later, only if it hits its targets', max: Math.min(l.earnout, 1 - pick.cash - pick.stock), min: 0 }] : []),
  ];
  const total = r.street.deal + r.street.financing;
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">For sale · {quarterLabel(s.quarter)}</div>
      </header>
      <div className="page deal">
        <Tip id="deal" />
        <span className="chip deal-size">{SIZE_LABEL[o.size]}</span>
        <h1>Buy {o.name}?</h1>
        {promisedNot(s) ? <p className="loss"><strong>{promisedNot(s)}, and your holders would vote.</strong></p> : null}
        <p>
          It makes {o.makes}{target0 ? '' : `, and would join ${unit}`}. The owners want {money(o.ask)}, {pct(o.premium)} above what the market values it at today.
        </p>
        <div className="panel bu-stats deal-facts">
          <div>
            <div className="stat-label">Sales a year</div>
            <div className="bu-value">{money(o.revenue)}</div>
          </div>
          <div>
            <div className="stat-label">EBITDA margin</div>
            <div className="bu-value">{pct(o.margin, 1)}</div>
          </div>
          <div>
            <div className="stat-label">Asking price</div>
            <div className="bu-value">{multiple(o.ask / (o.revenue * o.margin))} EBITDA</div>
          </div>
        </div>

        {industry ? <NewIndustry session={s} industry={industry} unitId={o.own!} text={pick.own ? 'Its own people stay and know the trade. The further from home, the wider every guess below, and the bigger the surprise either way.' : 'Nobody in your units has ever run one. Folded in, most of what makes it work is lost.'} /> : null}
        {target0 ? (
          <>
            <h2>Keep it separate, or fold it in?</h2>
            <div className="segmented exit-pair" role="group" aria-label="What to do with it">
              <button className="seg" aria-pressed={!!pick.own} disabled={!!noOwn} onClick={() => set({ own: true })} data-testid="deal-own">
                Keep it separate
              </button>
              <button className="seg" aria-pressed={!pick.own} onClick={() => set({ own: false })} data-testid="deal-fold">
                Fold into {unit}
              </button>
            </div>
            {noOwn ? <p className="small muted">{noOwn}</p> : null}
            <div className="panel" data-testid="deal-plan">
              {industry && pick.own ? null : <Row label={<span>{fitWord(o.fit)} with {unit}<span className="small muted block-note">{target0.why}</span></span>}><span className={(o.fit ?? 1) >= 0.95 ? 'gain' : (o.fit ?? 1) < 0.65 ? 'loss' : ''}>{pct(o.fit ?? 1)}</span></Row>}
              <Row label={<span>How fast it grows<span className="small muted block-note">{Object.entries(target0.mix).sort((a, b) => b[1]! - a[1]!).map(([m, x]) => `${marketDef(m as MarketId).short} ${pct(x!)}`).join(', ')}</span></span>}>{pctDelta(target0.unit.matureGrowth + (o.growth - (target0.unit.matureGrowth - unitDef(target0.kin)!.matureGrowth)))} a year</Row>
              {pick.own && leader ? <Row label={<span>Units you would run<span className="small muted block-note">{leader.name} stays on as its president</span></span>}>{s.state.units.filter((u) => !u.gone).length + 1}</Row> : null}
            </div>
            <p className="small muted">{pick.own ? 'It keeps its name, people and customers, and you set its direction like any other unit. Few savings, and one more unit to watch.' : (o.fit ?? 1) >= 0.95 ? 'Its plants and sales teams join yours, which is where the savings are. The name goes.' : 'You save on plants and people, but some of its customers leave, and it’s likelier to go wrong.'}</p>
          </>
        ) : null}
        <h2>What it’s worth to us</h2>
        <div className="panel" data-testid="diligence">
          <WorthBar worth={d.worth} price={r.price} />
          <Row label={<span>The business as it is<span className="small muted block-note">{cfo}’s view of its profits, at the {multiple(offerTurns(s, o))} the Street pays for {industry ? 'businesses like it' : unit}. On its own it gets less</span></span>}>{spanText(d.alone)}</Row>
          <Row label={<span>{pick.own ? 'Savings on buying and banking' : 'Savings from joining us'}<span className="small muted block-note">{cfo}, {spanText(d.savings)} a year by {quarterLabel(s.quarter + SYNERGY_QUARTERS)}, less the cost of getting them</span></span>}>+ {spanText(d.savingsWorth)}</Row>
          <Row label={<span>Hidden problems<span className="small muted block-note">{gc}, {d.found ? 'found in their files' : 'nothing found so far'}</span></span>}>− {spanText(d.hidden)}</Row>
          <Row label="Odds you overpay at this price"><span className={r.overpay >= 0.55 ? 'loss' : r.overpay < 0.4 ? 'gain' : ''} data-testid="overpay">{pct(r.overpay)}</span></Row>
        </div>
        {voices.map((v) => (
          <Voice key={v.who} who={v.who}>
            {v.text}
          </Voice>
        ))}

        <h2>Your bid</h2>
        <div className="segmented deal-bids" role="group" aria-label="Your bid">
          <button className="seg day-seg" aria-pressed={passing} onClick={() => setPassing(true)} data-testid="bid-pass">
            <span className="day-level">Walk away</span>
            <span className="day-goal">$0</span>
            <span className="day-odds">no deal</span>
          </button>
          {(Object.keys(BIDS) as BidId[]).map((b) => (
            <button key={b} className="seg day-seg" aria-pressed={!passing && pick.bid === b} onClick={() => bid(b)} data-testid={`bid-${b}`}>
              <span className="day-level">{BIDS[b].label}</span>
              <span className="day-goal">{money(priceOf(o, b))}</span>
              <span className="day-odds">{pct(bidOdds({ ...pick, bid: b }, o))} odds</span>
            </button>
          ))}
        </div>
        {o.seller ? <p className="small" data-testid="seller"><strong>{rivalSpec(o.seller).name} is the seller.</strong> {bossName(s.rivals.find((r) => r.id === o.seller))} trusts you, so you heard first and the price is about 8% lower.</p> : null}
        {o.contested ? <p className="small" data-testid="contested"><strong>{rivalSpec(o.rivalId).name} is bidding too.</strong> A low bid will probably lose, and then they get it.</p> : null}
        {passing ? (
          <p className="small muted">Nothing changes. {o.contested ? `${rivalSpec(o.rivalId).short} will buy it.` : o.size === 'tuckIn' ? 'A rival may pick it up.' : 'Another one may come up later.'}</p>
        ) : (
          <>
            {r.vote !== null ? (
              <p className="small" data-testid="vote">
                {o.size === 'transform' ? <>A deal this big needs your holders’ vote: <strong className={r.vote < 0.4 ? 'loss' : ''}>{pct(r.vote)} odds</strong> they approve{passing ? '' : `, so ${pct(r.vote * bidOdds(pick, o))} that it all comes together`}. A no costs you credibility and the bankers’ fees.</> : <>This far from home, your board has to agree: <strong className={r.vote < 0.4 ? 'loss' : ''}>{pct(r.vote)} odds</strong>{passing ? '' : `, so ${pct(r.vote * bidOdds(pick, o))} that it all comes together`}. A no costs only the bankers’ fees.</>}
              </p>
            ) : null}

            <Fold title="How you pay" note={`${same ? `${cfo}’s mix: ` : 'Your mix: '}${[...sources.filter((x) => pick[x.id] > 0.001).map((x) => `${pct(pick[x.id])} ${x.label.toLowerCase()}`), ...(debt > 0.001 ? [`${pct(debt)} new debt`] : [])].join(', ')}`} testid="pay-fold">
              {sources.map((x) => (
                <div className="impact-row pay-row" key={x.id}>
                  <span>
                    <strong>{x.label}</strong> {pick[x.id] > 0 ? money(pick[x.id] * r.price) : ''}
                    <span className="small muted block-note">{x.note}</span>
                  </span>
                  <div className="stepper">
                    <button className="seg" aria-label={`Less ${x.label.toLowerCase()}`} disabled={pick[x.id] <= x.min + 0.001} onClick={() => set({ [x.id]: pick[x.id] - PAY_STEP })} data-testid={`less-${x.id}`}>
                      −
                    </button>
                    <span className="stepper-value" data-testid={`pay-${x.id}`}>{pct(pick[x.id])}</span>
                    <button className="seg" aria-label={`More ${x.label.toLowerCase()}`} disabled={pick[x.id] >= x.max - 0.001} onClick={() => set({ [x.id]: pick[x.id] + PAY_STEP })} data-testid={`more-${x.id}`}>
                      +
                    </button>
                  </div>
                </div>
              ))}
              <div className="impact-row pay-row">
                <span>
                  <strong>New debt</strong> {debt > 0 ? money(debt * r.price) : ''}
                  <span className="small muted block-note">{r.rate !== null ? `The rest: a ${debtKind(s, o) === 'bond' ? '10-year bond' : 'bank loan'} at ${pct(r.rate, 1)}` : 'Covers whatever is left'}</span>
                </span>
                <span className="stepper-value pay-debt" data-testid="pay-debt">{pct(debt)}</span>
              </div>
            </Fold>
            {same ? null : (
              <button className="quiet-link" onClick={() => setPick({ ...ours, ...(pick.own ? { own: true } : {}) })} data-testid="cfo-mix">
                <span className="link">Use {cfo}’s mix</span>
              </button>
            )}

            <h2>What the Street will say</h2>
            <div className="panel" data-testid="street-says">
              <Row label={<span>The business at this price<span className="small muted block-note" data-testid="asset-words">{assetWords(o, r, marketCap(s))}</span></span>}><span className={tone(r.street.deal)}>{pctDelta(r.street.deal)}</span></Row>
              <Row label={<span>How you pay<span className="small muted block-note" data-testid="payment-words">{paymentWords(r)}</span></span>}><span className={tone(r.street.financing)}>{pctDelta(r.street.financing)}</span></Row>
              <Row label="Your stock on the news"><span className={tone(total)}>{pctDelta(total)}</span></Row>
              <Row label="EPS, next 4 quarters"><span className={tone(r.eps4, halfCent())}>{Math.abs(r.eps4) < halfCent() ? 'no change' : dollarsDelta(r.eps4)}</span></Row>
              <Row label={<span>EPS in year 3, if it goes to plan{r.epsY3 < -halfCent() ? <span className="small muted block-note">{pick.stock > 0.5 ? 'The new shares cost more than it earns' : 'The interest costs more than it earns'}</span> : null}</span>}><span className={tone(r.epsY3, 0.005)}>{Math.abs(r.epsY3) < 0.005 ? 'no change' : dollarsDelta(r.epsY3)}</span></Row>
              <Row label="Net debt / EBITDA">
                {debtMove(r.leverage.before, r.leverage.after)}
                <span className="small muted block-note">{r.rating.before === r.rating.after ? `Rating stays ${r.rating.after}` : `Rating ${r.rating.before} → ${r.rating.after}`}</span>
              </Row>
            </div>
            {target !== undefined && r.leverage.after > target + 0.05 ? (
              <p className="small loss" data-testid="target-warning">You promised the Street net debt of at most {multiple(target)} EBITDA. This puts you above it, so you’d have to pay it down in time.</p>
            ) : null}

            <h2>Can the team take it on?</h2>
            <div className="panel deal-load">
              <IntegrationMeter session={s} extra={r.load} />
              <p className="small muted">{pick.own ? 'Linking it to your books and banks' : 'Joining it up'} costs about {money((d.savings[0] + d.savings[1]) / 2)} over {COST_QUARTERS} quarters. The savings arrive over {SYNERGY_QUARTERS}. If it turns out worth much less than you paid, you write off the difference.</p>
            </div>

            {build ? (
              <details className="panel build-buy" data-testid="build-buy">
                <summary><strong>Or spend it on your own labs?</strong><span className="small muted block-note">{build.build}, from your own labs, side by side</span>{Icon.chevron}</summary>
                <table className="table">
                  <thead><tr><th /><th>{build.buy}</th><th>{build.build}</th></tr></thead>
                  <tbody>
                    {build.rows.map((x) => (
                      <tr key={x.id} data-id={x.id}><td>{x.label}</td><td className={x.better === 'buy' ? 'gain' : ''}>{x.buy}</td><td className={x.better === 'build' ? 'gain' : ''}>{x.build}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="small">{build.text}</p>
                <p className="small muted">Green is the better one on that line. You start a build under Strategy, Programs.</p>
              </details>
            ) : null}
          </>
        )}
      </div>
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => onPick(passing ? undefined : pick)} data-testid="deal-done">
          {passing ? 'Walk away' : `Bid ${money(r.price)}`}
        </button>
      </div>
    </>
  );
}
