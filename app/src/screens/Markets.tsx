import { useMemo, useState } from 'react';
import { setBets, type Session } from '../../../game/session';
import { MAX_BETS, betShift, betNow, betWorth, betsText, isBetQuarter, lastYear, marketDef, marketRows, outlookOf, unitsIn, type MarketId } from '../../../game/markets';
import { unitDef } from '../../../game/units';
import { firstName, seat } from '../../../game/execs';
import { biasFlag } from '../../../game/forecasts';
import { money, moneyDelta, pct, quarterLabel } from '../../../game/format';
import { Icon } from '../components/bits';
import { Spark } from '../components/Talent';

export const rate = (x: number) => { const n = Math.round(100 * x); return n ? `${n < 0 ? '−' : '+'}${Math.abs(n)}%` : '0%'; };
const tone = (x: number) => (x > 0.005 ? 'gain' : x < -0.005 ? 'loss' : 'muted');
const push = (n: number) => [1, 0.75, 0.6][Math.max(0, n - 1)]!;
const same = (a: MarketId[], b: MarketId[]) => [...a].sort().join() === [...b].sort().join();

/** Your end markets on the briefing: how fast each grew last quarter, and what the order books say now. */
export function MarketTable({ session: s, onOpen }: { session: Session; onOpen: () => void }) {
  const rows = marketRows(s).slice(0, 5);
  return (
    <section className="decisions" aria-label="Your end markets" data-testid="market-table">
      <div className="section-head">
        <h2>Your markets</h2>
        <div className="small muted">Growth a year</div>
      </div>
      <div className="panel mk-table">
        <div className="mk-row mk-head small muted">
          <span>Bets, then biggest</span>
          <span>Last qtr</span>
          <span>Orders</span>
        </div>
        {rows.map((r) => (
          <div className="mk-row" key={r.def.id} data-testid="market-row">
            <span>
              {r.def.name}
              {r.bet ? <span className="mk-tag">Bet</span> : null}
              <span className="small muted mk-sub">{money(r.sales)} of your sales</span>
            </span>
            <span className={r.growth === null ? 'muted' : tone(r.growth)}>{r.growth === null ? '–' : rate(r.growth)}</span>
            <span className={tone(r.orders)}>{rate(r.orders)}</span>
          </div>
        ))}
        <button className="mk-all" onClick={onOpen} data-testid="markets-open">
          All your markets {Icon.chevron}
        </button>
      </div>
    </section>
  );
}

/** Pick up to three end markets to bet on for the year. */
export function Markets({ session, onBack, onSet }: { session: Session; onBack: () => void; onSet: (bets: MarketId[]) => void }) {
  const s = session;
  const open = isBetQuarter(s.quarter);
  const [bets, setPick] = useState<MarketId[]>(s.bets);
  const cmo = seat(s, 'cmo');
  const flag = biasFlag(cmo, { growth: true });
  const order = useMemo(() => marketRows(s).map((r) => r.def.id), [s]);
  const shift = betShift(setBets(s, bets), bets).filter((x) => Math.abs(x.amount) >= 1);
  const toggle = (id: MarketId) => setPick(bets.includes(id) ? bets.filter((x) => x !== id) : bets.length < MAX_BETS ? [...bets, id] : bets);
  const worthAll = bets.reduce((a, id) => a + betWorth(s, id, outlookOf(s, id), bets.length), 0);
  const net = shift.reduce((a, x) => a + x.amount, 0);
  const full = bets.length >= MAX_BETS;
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Priority markets · {quarterLabel(s.quarter)}</div>
      </header>
      <div className="page">
        <h1>{open ? 'Where will you bet this year?' : 'Your end markets'}</h1>
        <p className="small muted" style={{ margin: 0 }}>
          {open
            ? 'Pick up to three. R&D, sales and capex move toward them, you win share there, and their ups and downs hit you harder. Everything else gets a little less.'
            : `You’re betting on ${s.bets.length ? betsText(s.bets) : 'no market in particular'}. You can change this in Q1 next year.`}
        </p>
        {open ? (
          <div className="panel mk-cmo" data-testid="cmo-bets">
            <div className="small">
              <strong>{firstName(cmo)}’s draft:</strong> {betsText(s.betsDefault)}. It runs unless you change it.
            </div>
            {flag ? <div className="small bias" data-testid="bias">{flag.text}</div> : null}
          </div>
        ) : null}
        {order.map((id) => {
          const m = marketDef(id);
          const on = bets.includes(id);
          const row = marketRows(s).find((r) => r.def.id === id)!;
          const past = s.markets.past.slice(-8).map((p) => 100 * p.growth[id]);
          const year = lastYear(s, id);
          const worth = betWorth(s, id, outlookOf(s, id), Math.max(1, on ? bets.length : Math.min(MAX_BETS, bets.length + 1)));
          return (
            <div className={`panel mk-card${on ? ' picked' : ''}`} key={id} data-testid="market" data-market={id}>
              <div className="mk-title">
                <div>
                  <div className="n">{m.name}</div>
                  <div className="small muted">{m.blurb}</div>
                </div>
                {open ? (
                  <button className={`btn small-btn ${on ? 'btn-primary' : 'btn-outline'}`} aria-pressed={on} disabled={!on && full} onClick={() => toggle(id)} data-testid="bet">
                    {on ? 'Betting' : 'Bet'}
                  </button>
                ) : on ? (
                  <span className="mk-tag">Bet</span>
                ) : null}
              </div>
              <div className="mk-facts">
                <div>
                  <div className="stat-label">Usual year</div>
                  <div className="mk-num">{rate(m.trend)}</div>
                </div>
                {year === null ? null : (
                  <div>
                    <div className="stat-label">Last year</div>
                    <div className={`mk-num ${tone(year)}`}>{rate(year)}</div>
                  </div>
                )}
                <div>
                  <div className="stat-label">Orders now</div>
                  <div className={`mk-num ${tone(row.orders)}`}>{rate(row.orders)}</div>
                </div>
                <Spark values={past} zero span={10} width={72} label={`${m.name}: growth each quarter, now ${past.at(-1)?.toFixed(0)}%`} />
              </div>
              <div className="small muted">
                {row.sales >= 1 ? (
                  <>
                    {money(row.sales)} of your sales: {unitsIn(s, id).slice(0, 3).map((u) => `${pct(u.share)} of ${unitDef(u.unitId)!.short}`).join(', ')}.{' '}
                    {open ? <>A bet looks worth about <strong className={worth > 0 ? 'gain' : 'loss'}>{moneyDelta(worth)}</strong> of sales a year, if orders hold up.</> : null}
                  </>
                ) : (
                  'You sell almost nothing here.'
                )}
              </div>
              {!open && on ? (
                <div className="small" data-testid="bet-now">
                  <strong>Your bet:</strong> adding about <strong className={betNow(s, id).worth > 0 ? 'gain' : 'loss'}>{moneyDelta(betNow(s, id).worth)}</strong> of sales a year at last quarter’s growth, with {pct(Math.min(1, betNow(s, id).push / push(bets.length)))} of the push in place.
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="spacer" />
      {open ? (
        <div className="mk-foot">
          <div className="small" data-testid="bet-shift">
            {bets.length ? (
              <>
                Together about <strong className={worthAll > 0 ? 'gain' : 'loss'}>{moneyDelta(worthAll)}</strong> of sales a year.{bets.length > 1 ? ' More bets, less push behind each.' : ''} {shift.length ? <>Budgets a year: {shift.map((x, i) => <span key={x.unitId}>{i ? ', ' : ''}<span className="nowrap">{unitDef(x.unitId)!.short} {moneyDelta(x.amount)}</span></span>)}{Math.abs(net) >= 1 ? `, ${moneyDelta(net)} in all` : ''}.</> : null}
              </>
            ) : (
              'No bets: budgets stay spread evenly.'
            )}
          </div>
          <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => onSet(bets)} data-testid="bets-lock">
            {bets.length ? `Bet on ${bets.length === 1 ? marketDef(bets[0]!).short : `${bets.length} markets`}` : 'Make no bets'}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** The year's bets among your decisions. */
export function MarketLink({ session: s, onOpen }: { session: Session; onOpen: () => void }) {
  if (!isBetQuarter(s.quarter)) return null;
  const yours = !same(s.bets, s.betsDefault);
  return (
    <button className={`card-link${s.betsSet ? ' done' : ''}`} onClick={onOpen} data-testid="markets-card">
      <div>
        <div className="t">
          <span className="tag-cat strategy">Markets</span>
          Bet on up to three end markets
        </div>
        <div className="s">{yours ? 'Your bets' : `${firstName(seat(s, 'cmo'))}’s draft`}: {betsText(s.bets)}</div>
      </div>
      {s.betsSet ? Icon.check : Icon.chevron}
    </button>
  );
}
