import { Tip } from '../components/Tip';
import { STEPS, open } from '../../../game/size';
import { Fragment, useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { ownedUnits, shortOf } from '../../../game/units';
import {
  INITIATIVES,
  bandwidth,
  cannotStart,
  freeSlots,
  freshness,
  boltLoad,
  initiativeDef,
  initiativeTitle,
  statusLabel,
  SCALE_COST,
  SCALE_PAYOFF,
  SCALE_RISK,
  planCost,
  programOf,
  progress,
  quarterCost,
  running,
  withOrders,
  type Initiative,
  type Orders,
} from '../../../game/initiatives';
import { epsDelta, halfCent, midSentence, money, pct, quarterTag } from '../../../game/format';
import { programRead } from '../../../game/forecasts';
import { programCase, programToDate, type ProgramCase } from '../../../game/payback';
import { ROLE_INFO, firstName } from '../../../game/execs';
import { bestProgram, programFit, strategyNow } from '../../../game/strategy';
import { FitTag } from '../components/MainStrategy';
import { Fold, Icon } from '../components/bits';
import { meter } from '../../../game/integration';
import { IntegrationMeter } from '../components/Integration';
import { Ventures, oddsText } from '../components/Ventures';
import { isVenture } from '../../../game/ventures';

/** A progress bar with the next milestone, as on the briefing. */
export function InitiativeProgress({ session, a }: { session: Session; a: Initiative }) {
  const p = progress(session, a);
  const def = programOf(a);
  const isNew = a.start === session.quarter;
  const now = p.next !== null && !isNew && a.start + p.next.at === session.quarter;
  return (
    <div className="init" data-testid="initiative-progress">
      <div className="init-head">
        <span className="init-name">
          <span>{initiativeTitle(a)}</span>
          {a.by ? <span className="chip by">{ROLE_INFO[a.by].title}’s pick</span> : null}
        </span>
        <span className="small muted nowrap">
          {p.done} of {p.total} qtrs
        </span>
      </div>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.done} aria-label={`${def.name} progress`}>
        <div className="progress-fill" style={{ width: `${(100 * p.done) / p.total}%` }} />
        {def.milestones.map((m) => (
          <span key={m.at} className={`progress-tick${m.gate ? ' gate' : ''}`} style={{ left: `${(100 * (m.at + 0.5)) / p.total}%` }} />
        ))}
      </div>
      <div className="small muted">
        {isNew ? 'Starts this quarter. ' : ''}
        {p.next ? (
          <>
            {now ? 'This quarter' : 'Next'}: {p.next.text}
            {now ? '' : ` (${quarterTag(a.start + p.next.at)})`}
            {!p.next.gate ? '' : now && isVenture(a.defId) ? `, ${oddsText(session, a)} odds it works` : ', can fail here'}
          </>
        ) : null}
      </div>
    </div>
  );
}

/** What a program you ran has earned so far. */
function ToDate({ s, id, over }: { s: Session; id: string; over: boolean }) {
  const p = programToDate(s, id);
  if (!p) return null;
  return (
    <div className="small" data-testid="program-to-date">
      <strong className={p.eps > halfCent() ? 'gain' : p.eps < -halfCent() ? 'loss' : 'muted'}>{epsDelta(p.eps)} EPS so far</strong>
      {p.paidBack !== null ? `, paid back in ${quarterTag(p.paidBack)}` : over ? '' : ', not paid back yet'}
    </div>
  );
}

/** When a program should pay back, on its owner's read. */
function Case({ c, who }: { c: ProgramCase; who: string }) {
  return (
    <div className="kv" data-testid="program-case">
      <span>Payback</span>
      <span>
        <strong>{c.payback !== null ? `By ${quarterTag(c.payback)}` : 'Not within your tenure'}</strong>, with {epsDelta(c.total)} EPS in all by the end of your tenure. That is {who}’s expected case, if it clears its gate.
      </span>
    </div>
  );
}

/** The first line under a program's name in the menu: what it should earn, and when it has paid for itself. */
function Payoff({ c }: { c: ProgramCase }) {
  const tone = c.total > halfCent() ? 'gain' : c.total < -halfCent() ? 'loss' : 'muted';
  return (
    <div className="payoff" data-testid="program-payoff">
      <strong className={tone}>{epsDelta(c.total)} EPS</strong>
      <span>
        {' '}in all, if it works{c.payback === null ? ', not paid back in time' : ''}
      </span>
    </div>
  );
}

/** How many programs of each kind show before the rest, a tap away. */
const MENU_TOP = 3;

export function Strategy({ session, onBack, onOrders }: { session: Session; onBack: () => void; onOrders: (o: Orders) => void }) {
  const s = session;
  const o = s.orders;
  const list = withOrders(s);
  const active = running(list);
  const past = s.initiatives.filter((a) => a.status !== 'running' || o.kill.includes(a.id));
  const free = freeSlots(s);
  const helps = strategyNow(s) === 'mixed' ? undefined : bestProgram(strategyNow(s), list);
  const held = ownedUnits(s.state);
  const [units, setUnits] = useState<Record<string, string>>({});
  const unitFor = (d: (typeof INITIATIVES)[number]) => (d.scope === 'unit' ? (held.find((u) => u.id === units[d.id]) ?? held[0]!).id : undefined);
  // What each program should earn, on its owner's read.
  const cases = useMemo(
    () => Object.fromEntries(INITIATIVES.map((d) => [d.id, programCase(s, d.id, unitFor(d), programRead(s, d.id, unitFor(d)).payoff.mid)])),
    [s, units],
  );
  // Biggest payoff first, set as the screen opens: a row never moves while you look at another unit or start one.
  const [menu] = useState(() => [...INITIATIVES].sort((a, b) => cases[b.id]!.total - cases[a.id]!.total));

  const toggle = (key: 'scale' | 'kill', id: string) =>
    onOrders({ ...o, [key]: o[key].includes(id) ? o[key].filter((x) => x !== id) : [...o[key], id] });
  const start = (defId: string, unitId?: string) => onOrders({ ...o, start: [...o.start, unitId ? { defId, unitId } : { defId }] });
  const unstart = (a: Initiative) => onOrders({ ...o, start: o.start.filter((x) => !(x.defId === a.defId && x.unitId === a.unitId)) });

  const row = (d: (typeof INITIATIVES)[number]) => {
          const unitId = unitFor(d);
          const why = cannotStart(s, d.id, unitId);
          const cost = planCost(s, d, unitId);
          const read = programRead(s, d.id, unitId);
          const who = firstName(read.exec);
          const fresh = freshness(s.initiatives, d.id, unitId, s.quarter);
          const staleHere = fresh.now < 1;
          const riskRange = read.risk ? `${Math.round(100 * read.risk.lo)}–${Math.round(100 * read.risk.hi)}%` : null;
          return (
            <details className="menu-item" key={d.id} data-testid="strategy-menu-item">
              <summary>
                <div>
                  <div className="t">{d.name}{unitId ? `: ${shortOf(unitId)}` : ''}</div>
                  <Payoff c={cases[d.id]!} />
                  <div className="s">
                    {money(cost.opex + cost.capex)} over {d.duration} qtrs · {riskRange ? `${riskRange} risk` : 'risk unknown'}
                    {staleHere ? (
                      <>
                        {' '}
                        · <span className="stale nowrap" data-testid="freshness">{pct(fresh.now)} fresh</span>
                      </>
                    ) : null}
                  </div>
                  <FitTag session={s} read={programFit(strategyNow(s), d.id)} quiet />
                  {d.id === helps ? <p className="small fit-most">Helps your strategy most</p> : null}
                </div>
                {Icon.chevron}
              </summary>
              <div className="menu-body">
                <p>{d.blurb}</p>
                <Case c={cases[d.id]!} who={who} />
                <div className="kv" data-testid="freshness-detail">
                  <span>Freshness</span>
                  <span>
                    {fresh.fullAt === null
                      ? `100%${unitId ? ` in ${shortOf(unitId)}` : ''}: it can find its whole plan.`
                      : `${pct(fresh.now)}${unitId ? ` in ${shortOf(unitId)}` : ''}. Started now, it finds that share of its plan. Fully back by ${quarterTag(fresh.fullAt)}.`}
                  </span>
                </div>
                <div className="kv">
                  <span>Payoff</span>
                  <span>{d.payoff(s, unitId)}</span>
                </div>
                {d.id === 'boltOn' && unitId ? (
                  <div className="kv" data-testid="bolt-load">
                    <span>Load</span>
                    <span>Each of its two deals adds about {boltLoad(s, unitId)} to your integration load, in quarters 4 and 7. By then today’s {meter(s).load} will have eased.</span>
                  </div>
                ) : null}
                <div className="kv">
                  <span>Costs</span>
                  <span>
                    {d.upfront ? `${money(cost.upfront)} up front, ` : ''}
                    {money(cost.perQuarter)} a quarter
                    {cost.capex ? `, ${money(cost.capex)} of capex in quarter ${d.capex!.at + 1}` : ''}
                  </span>
                </div>
                <div className="kv" data-testid="program-read">
                  <span>{who}’s read</span>
                  <span>
                    {(read.payoff.lo * fresh.now).toFixed(1)}x to {(read.payoff.hi * fresh.now).toFixed(1)}x the plan’s payoff, if started now ({read.confidence} confidence, {read.exec.interim ? 'acting' : ROLE_INFO[read.exec.role].title})
                    {read.bias ? <span className="bias" data-testid="bias">{read.bias.text}</span> : null}
                  </span>
                </div>
                <div className="kv">
                  <span>Risk</span>
                  <span>
                    {riskRange
                      ? `${who} puts the odds it fails at “${d.milestones.find((m) => m.gate)!.text}” at ${riskRange}.`
                      : `It can fail at “${d.milestones.find((m) => m.gate)!.text}”; ${who} can’t size the odds.`}{' '}
                    {d.failure}
                  </span>
                </div>
                <ol className="milestones">
                  {d.milestones.map((m) => (
                    <li key={m.at}>
                      <span className="muted nowrap">Q+{m.at}</span> {m.text}
                      {m.gate ? <span className="gate-tag">gate</span> : null}
                    </li>
                  ))}
                </ol>
                {d.scope === 'unit' ? (
                  <div className="segmented" style={{ gridTemplateColumns: `repeat(${held.length}, 1fr)` }}>
                    {held.map((u) => (
                      <button key={u.id} className="seg" aria-pressed={unitId === u.id} onClick={() => setUnits({ ...units, [d.id]: u.id })}>
                        {u.short}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button className="btn btn-primary" disabled={!!why} onClick={() => start(d.id, unitId)} data-testid="start-initiative">
                  {why ?? `Start ${midSentence(d.name)}`}
                </button>
              </div>
            </details>
          );
  };

  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Strategy slot</div>
      </header>
      <div className="page folds">
        <Tip id="strategy" />
        <h1>Strategy</h1>
        <div className="bandwidth" data-testid="bandwidth">
          <div className="pips" aria-hidden="true">
            {Array.from({ length: bandwidth(s) }, (_, i) => (
              <span key={i} className={`pip${i < active.length ? ' on' : ''}`} />
            ))}
          </div>
          <div className="small">
            <strong>
              {active.length} of {bandwidth(s)}
            </strong>{' '}
            management slots in use. {bandwidth(s) < 3 ? (open(s, 'coverage') ? 'A third opens in Year 2.' : `A third opens at ${money(STEPS[1]!.at)} in sales.`) : ''} Choosing what not to do matters.
          </div>
        </div>

        <IntegrationMeter session={s} />

        <h2>Running</h2>
        {active.length === 0 ? <p className="small muted">Nothing running. Pick from the menu below.</p> : null}
        {active.map((a) => {
          const isNew = a.start === s.quarter;
          const cost = quarterCost(s, a, s.quarter - a.start);
          const trialAhead = isVenture(a.defId) && programOf(a).milestones.some((m) => m.gate && a.start + m.at >= s.quarter);
          const scaling = o.scale.includes(a.id);
          return (
            <div className="panel init-panel" key={a.id} data-testid="initiative-running">
              <InitiativeProgress session={s} a={a} />
              <FitTag session={s} read={programFit(strategyNow(s), a.defId)} quiet />
              <div className="small muted">
                {money(cost.opex)} this quarter{cost.capex ? ` plus ${money(cost.capex)} of capex` : ''}
                {a.scale > 1 ? '. Scaled up.' : '.'}
                {a.fresh !== undefined ? ` Started at ${pct(a.fresh)} freshness, so it finds that share of its plan.` : ''}
              </div>
              <div className="init-actions">
                {isNew ? (
                  <button className="seg" onClick={() => unstart(a)}>
                    Undo start
                  </button>
                ) : (
                  <>
                    {a.scale === 1 || scaling ? (
                      <button className="seg" aria-pressed={scaling} onClick={() => toggle('scale', a.id)} data-testid="scale">
                        {scaling ? 'Scaling up' : 'Scale up'}
                      </button>
                    ) : null}
                    <button className="seg" onClick={() => toggle('kill', a.id)} data-testid="kill">
                      Kill
                    </button>
                  </>
                )}
              </div>
              {(!isNew && a.scale === 1) || scaling ? (
                <p className="small muted scale-note" data-testid="scale-note">
                  {trialAhead ? `${oddsText(s, a)} odds it works. ` : ''}Scaling up costs {scaling ? `${Math.round(100 * (SCALE_COST - 1))}% more` : `${money(cost.opex * (SCALE_COST - 1))} more`} a quarter from now on, for {isVenture(a.defId) ? `a market ${Math.round(100 * (SCALE_PAYOFF - 1))}% bigger` : `a payoff ${Math.round(100 * (SCALE_PAYOFF - 1))}% bigger`}
                  {programOf(a).milestones.some((m) => m.gate && a.start + m.at >= s.quarter) ? ` and ${Math.round(100 * SCALE_RISK)} points less risk` : ''}. Killing it stops the costs and earns nothing back.
                </p>
              ) : null}
            </div>
          );
        })}
        {past.length > 0 ? (
            <Fold title="Finished" note={past.length === 1 ? initiativeTitle(past[0]!) : `${past.length} programs`} testid="finished" open={o.kill.length > 0}>
              {past.map((a) => (
                <div className="init-past" key={a.id}>
                  <div className="init-head">
                    <span className="init-name">{initiativeTitle(a)}</span>
                    {o.kill.includes(a.id) ? (
                      <button className="seg small-seg" onClick={() => toggle('kill', a.id)}>
                        Undo kill
                      </button>
                    ) : (
                      <span className={`chip ${a.status}`}>{statusLabel(a)}</span>
                    )}
                  </div>
                  <div className="small muted">{o.kill.includes(a.id) ? 'Killed this quarter. Costs stop.' : a.log.at(-1)?.text}</div>
                  <ToDate s={s} id={a.id} over={a.status === 'failed'} />
                </div>
              ))}
            </Fold>
        ) : null}

        {free > 0 ? null : (
          <p className="slots-full" data-testid="slots-full">
            All {bandwidth(s)} slots are full. Finish or kill something to start another.
          </p>
        )}
        <Ventures session={s} onStart={start} />

        <h2>Programs you could start</h2>
        {(['unit', 'company'] as const).map((scope) => {
          const all = menu.filter((d) => d.scope === scope && !(scope === 'company' && running(s.initiatives).some((a) => a.defId === d.id)));
          // The one that would help the main strategy most is always in view.
          const shown = all.filter((d, i) => i < MENU_TOP || d.id === helps);
          const rest = all.filter((d) => !shown.includes(d));
          return (
            <Fragment key={scope}>
              <h3 className="menu-group">{scope === 'unit' ? 'In one business' : 'Across the company'}</h3>
              {shown.map(row)}
              {rest.length ? (
                <Fold title={`${rest.length} more with a smaller payoff`} testid="menu-more">
                  {rest.map(row)}
                </Fold>
              ) : null}
            </Fragment>
          );
        })}
        <Fold title="How to read these">
          <p className="small muted">Biggest payoff first. The green figure is all the EPS a program should add by the end of your tenure, costs taken off, if it passes its big test. “Risk unknown” means whoever would run it can’t judge the odds: a stronger leader could. A program that pays off uses up half its freshness there: run it again too soon and it finds less.</p>
        </Fold>
        <p className="small muted">
          {free > 0 ? `${free} slot${free > 1 ? 's' : ''} free this quarter.` : 'All slots in use.'} Orders take effect when you report the quarter.
        </p>
      </div>
    </>
  );
}
