import { useMemo } from 'react';
import { withFlex } from '../../../game/allocation';
import { bookNow } from '../../../game/bu';
import { money, pct } from '../../../game/format';
import type { Session } from '../../../game/session';
import { ALL_IN, FOCUS_COST, GROUPS, KEPT, STRATEGIES, fitText, groupRead, planFit, quartersToBuild, repick, strategyDef, strategyNow, suitOf, type FitRead, type Piece, type Read, type StrategyId } from '../../../game/strategy';
import { Fold } from './bits';

/** "Works with Premium brand: customers pay more for the better one". Nothing without a main strategy. `what` names the choice where a card shows several. */
export function FitTag({ session, read, quiet, what }: { session: Session; read: Read | null | undefined; quiet?: boolean; what?: string }) {
  const id = strategyNow(session);
  if (id === 'mixed') return null;
  const name = strategyDef(id).label;
  if (!read || !read.score) return quiet ? null : <p className="small muted fit-tag" data-testid="fit-tag" data-fit="none">No effect on your {name} strategy.</p>;
  const good = read.score > 0;
  return (
    <p className={`small fit-tag ${good ? 'with' : 'against'}`} data-testid="fit-tag" data-fit={good ? 'with' : 'against'}>
      <span className="fit-mark" aria-hidden="true">{good ? '✓' : '✕'}</span>
      <span>
        <strong>{what ? `${what} works ${good ? 'with' : 'against'}` : good ? 'Works with' : 'Works against'} {name}:</strong> {read.why}.
      </span>
    </p>
  );
}

const SUITS = { well: ['Suits this company', 'gain'], fair: ['Could work', 'muted'], poor: ['A hard fit here', 'loss'] } as const;

/** The year's pick, on the year-ahead screen. */
export function StrategyPicker({ session: s, onPick }: { session: Session; onPick: (id: StrategyId) => void }) {
  const now = strategyNow(s);
  const reads = useMemo(() => Object.fromEntries(STRATEGIES.map((x) => [x.id, { fit: planFit(s, x.id), suit: suitOf(s, bookNow(s), x.id) }])) as Record<StrategyId, { fit: FitRead; suit: ReturnType<typeof suitOf> }>, [s]);
  const had = s.strategy && s.strategy.id !== 'mixed' ? s.strategy : undefined;
  const revenue = 4 * s.state.units.reduce((a, u) => a + (u.gone ? 0 : u.quarterlyRevenue), 0);
  const order = [...STRATEGIES.slice(1), STRATEGIES[0]!];
  return (
    <div className="strategies" role="group" aria-label="Main strategy">
      {order.map((d) => {
        const { fit, suit } = reads[d.id];
        const on = d.id === now;
        const [suits, tone] = SUITS[suit.read];
        return (
          <button key={d.id} className="strategy-pick" aria-pressed={on} onClick={() => onPick(d.id)} data-testid={`strategy-${d.id}`}>
            <span className="strategy-top">
              <strong>{d.label}{had?.id === d.id ? <span className="strategy-had">Yours now</span> : null}</strong>
              {d.id === 'mixed' ? null : <span className={`small ${tone}`}>{suits}</span>}
            </span>
            <span className="small">{d.blurb}</span>
            {d.id === 'mixed' ? null : <span className="small muted">What you run today: {fitText(fit.aim)}</span>}
            {on && had && now !== had.id && had.built > 0.02 ? (
              <span className="small loss strategy-switch" data-testid="switch-warning">
                Leaving {strategyDef(had.id).label} loses most of the fit you have built: {pct(had.built)} now, {now === 'mixed' ? 'nothing' : pct(KEPT * had.built)} after.
              </span>
            ) : null}
            {on && d.id !== 'mixed' ? (
              <span className="strategy-more small">
                <span><b>Pays</b><span>{d.pays}, once it is built</span></span>
                <span><b>Wants</b><span>{d.wants}</span></span>
                <span><b>Costs</b><span>{money(FOCUS_COST * revenue)} a year from day one, and what doesn’t fit works against you</span></span>
                <span><b>Risk</b><span>{d.risk}</span></span>
                <span><b>Here</b><span>{suits}: {suit.why}</span></span>
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

const SPOT: [number, number][] = [[56, 30], [56, 118], [56, 206], [284, 30], [284, 118], [284, 206]];
const lower = (x: string) => (/^(Prices|Buybacks|Payouts|Plant|Cash|Companies|No money|The )/.test(x) ? x[0]!.toLowerCase() + x.slice(1) : x);

/** The plan in one picture: each kind of choice, tied to the strategy or pulling against it. */
function Wheel({ fit }: { fit: FitRead }) {
  const label = strategyDef(fit.id).label;
  return (
    <svg className="plan-wheel" viewBox="0 0 340 236" role="img" aria-label={`${label}: ${GROUPS.map((g) => `${g.label}, ${groupRead(fit, g.id).say.toLowerCase()}`).join('; ')}`} data-testid="plan-wheel">
      {GROUPS.map((g, i) => {
        const [x, y] = SPOT[i]!;
        const v = fit.groups[g.id];
        const { kind } = groupRead(fit, g.id);
        return <line key={g.id} x1={x} y1={y} x2={170} y2={118} className={`tie ${kind}`} strokeWidth={kind === 'none' ? 1.5 : 2.5 + 6 * Math.abs(v)} />;
      })}
      <circle cx={170} cy={118} r={45} className={`hub${fit.aim < -0.02 ? ' bad' : ''}`} />
      <text x={170} y={115} className="hub-num">{fit.aim < -0.02 ? '✕' : pct(Math.max(0, fit.aim))}</text>
      <text x={170} y={133} className="hub-text">{fit.aim < -0.02 ? 'pulling apart' : 'lined up'}</text>
      {GROUPS.map((g, i) => {
        const [x, y] = SPOT[i]!;
        const { kind, say, with: good, against } = groupRead(fit, g.id);
        return (
          <g key={g.id} className={`node ${kind}`} data-testid="plan-node" data-id={g.id} data-fit={kind}>
            <rect x={x - 54} y={y - 23} width={108} height={46} rx={10} />
            <text x={x} y={y - 3} className="node-name">{g.label}</text>
            <text x={x} y={y + 14} className="node-say">
              {good && against ? <><tspan className="says-with">{say.split(', ')[0]}</tspan>, <tspan className="says-against">{say.split(', ')[1]}</tspan></> : <>{kind === 'with' ? '✓ ' : kind === 'against' ? '✕ ' : ''}{say}</>}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function PieceRow({ p }: { p: Piece }) {
  const good = p.points > 0;
  return (
    <div className="piece" data-testid="piece" data-fit={good ? 'with' : 'against'}>
      <span className={`fit-mark ${good ? 'gain' : 'loss'}`} aria-hidden="true">{good ? '✓' : '✕'}</span>
      <span>
        <strong>{p.label}</strong>
        <span className="small">{p.why[0]!.toUpperCase() + p.why.slice(1)}</span>
      </span>
    </div>
  );
}

/** How the plan fits together: the picture, the strongest link, the biggest conflict and what would fix it. */
export function PlanPicture({ session }: { session: Session }) {
  const s = useMemo(() => withFlex(session), [session]);
  const fit = useMemo(() => planFit(s), [s]);
  if (fit.id === 'mixed') return null;
  const def = strategyDef(fit.id);
  const book = repick(s.strategy, fit.id, s.quarter)!;
  const n = quartersToBuild(book, fit.aim);
  const built = Math.max(0, book.built);
  const same = Math.abs(fit.aim - book.built) < 0.02;
  const { best, second, worst } = fit;
  const against = worst?.group === 'leaders' ? fit.pieces.filter((p) => p.group === 'leaders' && p.points < 0).length : 0;
  return (
    <div className="panel plan-picture" data-testid="plan-picture">
      <div className="plan-side">
      <div className="plan-name">{def.label}</div>
      <Wheel fit={fit} />
      <div className="built" data-testid="built">
        <div className="built-track" aria-hidden="true">
          <span className="built-fill" style={{ width: `${100 * built}%` }} />
          <span className="built-aim" style={{ left: `${100 * Math.min(0.995, Math.max(0, fit.aim))}%` }} />
        </div>
        <div className="small">
          <strong>{book.built < -0.02 ? 'Pulling apart now.' : `${pct(built)} built.`}</strong>{' '}
          {same ? 'It holds here on this plan.' : fit.aim > book.built ? `Sales and margins follow as it builds: about ${n} quarter${n === 1 ? '' : 's'} to ${pct(Math.max(0, fit.aim))}.` : fit.aim < -0.02 ? 'On this plan it comes apart, and costs you sales and margin.' : fit.aim < 0.005 ? `On this plan that fades away in about ${n} quarter${n === 1 ? '' : 's'}.` : `On this plan it slips to ${pct(fit.aim)} in about ${n} quarter${n === 1 ? '' : 's'}.`}
        </div>
      </div>
      </div>
      <dl className="plan-reads">
        <div data-testid="strongest-link">
          <dt className="gain">Strongest link</dt>
          <dd>
            {best && second ? <><strong>{best.label}</strong> and <strong>{lower(second.label)}</strong>. Together they {def.engine}.</> : best ? <><strong>{best.label}</strong>: {best.why}. Nothing backs it up yet.</> : 'None yet: nothing in your plan works with this strategy.'}
          </dd>
        </div>
        <div data-testid="biggest-conflict">
          <dt className={worst ? 'loss' : 'muted'}>Biggest conflict</dt>
          <dd>{worst ? <><strong>{worst.label}</strong>: {worst.why}.{against > 2 ? ` ${against} of your leaders work against it.` : ''}</> : 'None. Nothing in your plan works against it.'}</dd>
        </div>
        <div data-testid="plan-fix">
          <dt>{worst ? 'What would fix it' : 'What would add most'}</dt>
          <dd>{worst?.fix ?? nextStep(fit)}</dd>
        </div>
        <div data-testid="plan-risk">
          <dt>If the market turns</dt>
          <dd>{fit.aim > ALL_IN ? `This plan is all in, so you are exposed. ${def.risk}` : 'You aren’t all in, so a bad market costs you nothing extra.'}</dd>
        </div>
      </dl>
      <Fold title="Every piece of your plan" value={fit.pieces.length} testid="plan-pieces">
        {([[1, 'Works with it'], [-1, 'Works against it']] as const).map(([sign, title]) => {
          const list = fit.pieces.filter((p) => p.points * sign > 0);
          return list.length ? (
            <div key={title}>
              <h3 className={sign > 0 ? 'gain' : 'loss'}>{title}: {list.length}</h3>
              {list.map((p) => <PieceRow key={p.id} p={p} />)}
            </div>
          ) : null;
        })}
        <p className="small muted">Strongest first. What isn’t listed makes no difference to this strategy.</p>
      </Fold>
    </div>
  );
}

/** With nothing working against it: the kind of choice with the most left to give. */
function nextStep(fit: FitRead): string {
  const w = strategyDef(fit.id).weight;
  const open = [...GROUPS].sort((a, b) => w[b.id] * (1 - fit.groups[b.id]) - w[a.id] * (1 - fit.groups[a.id]))[0]!;
  return `${open.label} have the most room left.`.replace('R&D have', 'R&D has').replace('Capital have', 'The capital plan has') + ` This strategy wants: ${strategyDef(fit.id).wants[0]!.toLowerCase() === 'r' ? strategyDef(fit.id).wants : strategyDef(fit.id).wants[0]!.toLowerCase() + strategyDef(fit.id).wants.slice(1)}.`;
}
