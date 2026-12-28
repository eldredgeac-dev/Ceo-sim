import type { Session } from '../../../game/session';
import type { Posture } from '../../../game/bu';
import { SEVERANCE_YEARS, type TeamOrders } from '../../../game/execs';
import { quarterLabel, salary } from '../../../game/format';
import { STYLE, SETTLING, employer, hiredPresident, liftOf, presidentMarket, shownSkill, signingFee, type President } from '../../../game/presidents';
import { postureDef } from '../../../game/bu';
import { ExecAvatar, Icon } from './bits';

const firstName = (p: President) => p.name.split(' ')[0]!;
const span = (r: { lo: number; hi: number }) => (r.lo === r.hi ? `${r.lo}` : `${r.lo}–${r.hi}`);
const skillText = (s: Pick<Session, 'quarter'>, p: President) => span(shownSkill(s, p));
const nameOf = (s: Session, unitId: string) => s.state.config.units.find((u) => u.id === unitId)!.short;
const postureOf = (s: Session, unitId: string): Posture => s.postures[unitId] ?? s.book[unitId]!.posture;
const a = (style: string) => (/^[aeiou]/i.test(style) ? 'an' : 'a');

function SkillBar({ s, p }: { s: Pick<Session, 'quarter'>; p: President }) {
  const r = shownSkill(s, p);
  return (
    <div className="rating">
      <span className="rating-lbl">Skill</span>
      <span className="rating-track" aria-hidden="true">
        <span className="rating-fill" style={{ left: `${r.lo}%`, width: `${Math.max(2, r.hi - r.lo)}%` }} />
      </span>
      <span className="rating-num">{span(r)}</span>
    </div>
  );
}

/** One line on a unit: who runs it, and whether its posture suits them. */
export function RunBy({ session, unitId, posture }: { session: Session; unitId: string; posture: Posture }) {
  const p = session.team.presidents?.[unitId];
  if (!p) return null;
  const suits = STYLE[p.style].suits.includes(posture);
  const label = STYLE[p.style].label.toLowerCase();
  return (
    <p className="small run-by" data-testid="run-by">
      <ExecAvatar e={p} size={24} />
      <span>
        Run by <strong>{p.name}</strong>, {a(label)} {label}, skill {skillText(session, p)}. {suits ? <span className="gain">{postureDef(posture).label} suits {firstName(p)}.</span> : <span className="muted">Best on {STYLE[p.style].best}.</span>}
      </span>
    </p>
  );
}

/** The group presidents on the Team tab. */
export function PresidentCards({ session, orders, onReplace }: { session: Session; orders: TeamOrders; onReplace: (unitId: string) => void }) {
  const s = session;
  const list = s.state.units.flatMap((u) => (!u.gone && s.team.presidents?.[u.id] ? [s.team.presidents[u.id]!] : []));
  if (!list.length) return null;
  return (
    <section className="presidents" aria-label="Group presidents">
      <h2>Your group presidents</h2>
      <p className="small muted">One runs each business. Skill moves its growth and margin, and style decides which posture gets the best out of them.</p>
      {list.map((p) => {
        const hire = orders.gp?.[p.unitId] ? hiredPresident(s, p.unitId) : undefined;
        const posture = postureOf(s, p.unitId);
        const suits = STYLE[p.style].suits.includes(posture);
        return (
          <div className="panel exec-card" key={p.unitId} data-testid="president-card" data-unit={p.unitId}>
            <div className="exec-head">
              <ExecAvatar e={p} size={44} />
              <div className="exec-id">
                <div className="n">{p.name}</div>
                <div className="small muted">
                  {nameOf(s, p.unitId)}
                  {p.since > 0 ? ` · since ${quarterLabel(p.since)}` : ' · inherited'}
                </div>
              </div>
              <button className="btn btn-outline small-btn" onClick={() => onReplace(p.unitId)} data-testid="replace-president">
                {hire ? 'Change' : 'Replace'}
              </button>
            </div>
            <SkillBar s={s} p={p} />
            <div className="small">
              <strong>{STYLE[p.style].label}.</strong> {STYLE[p.style].blurb} The unit is on {postureDef(posture).label}
              {suits ? <span className="gain">, which suits them.</span> : '.'}
            </div>
            <div className="small muted">
              {salary(p.pay)} a year · loyalty <span className={p.loyalty < 45 ? 'loss' : ''}>{Math.round(p.loyalty)}</span>
              {s.quarter - p.since < SETTLING ? ' · still settling in' : ''}
            </div>
            {hire ? (
              <div className="small exec-note gain" data-testid="pending-president">
                {hire.name} takes over next quarter. {firstName(p)} leaves with {salary(SEVERANCE_YEARS * p.pay)} severance.
              </div>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

/** Points to a tenth, with no sign or color on a zero. */
const tenth = (x: number) => Math.round(1000 * x) / 10;
const Pts = ({ t }: { t: number }) => (t ? <strong className={t > 0 ? 'gain' : 'loss'}>{`${t > 0 ? '+' : '−'}${Math.abs(t).toFixed(1)} pts`}</strong> : <strong>no change</strong>);

/** Who could run a unit: the deputy, an outsider, and sometimes the person who runs it at a rival. */
export function HirePresident({ session, unitId, onBack, onPick }: { session: Session; unitId: string; onBack: () => void; onPick: (id: string | null) => void }) {
  const s = session;
  const now = s.team.presidents![unitId]!;
  const picked = s.teamOrders.gp?.[unitId];
  const posture = postureOf(s, unitId);
  // What you can see: the middle of the range, for them and for whoever has the job.
  const shown = (p: President, at: number) => liftOf({ ...p, skill: shownSkill({ quarter: at }, p).mid }, posture);
  const base = shown(now, s.quarter);
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to the team" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Group president · {nameOf(s, unitId)}</div>
      </header>
      <div className="page">
        <h1>Who should run {nameOf(s, unitId)}?</h1>
        <p className="small muted" style={{ margin: 0 }}>
          {now.name} runs it now: {a(STYLE[now.style].label)} {STYLE[now.style].label.toLowerCase()}, skill {skillText(s, now)}. Replacing {firstName(now)} costs {salary(SEVERANCE_YEARS * now.pay)} in severance, and a newcomer needs {SETTLING} quarters before it shows.
        </p>
        {presidentMarket(s, unitId).map((c) => {
          const on = picked === c.id;
          const x = shown(c, c.since);
          const fee = signingFee(c);
          const [growth, margin] = [tenth(x.trend - base.trend), tenth(x.margin - base.margin)];
          return (
            <div className={`panel exec-card candidate${on ? ' picked' : ''}`} key={c.id} data-testid="president-candidate">
              <div className="exec-head">
                <ExecAvatar e={c} size={44} />
                <div className="exec-id">
                  <div className="n">{c.name}</div>
                  <div className="small muted">{employer(c.from)}</div>
                </div>
              </div>
              <SkillBar s={{ quarter: c.since }} p={c} />
              <div className="small">
                <strong>{STYLE[c.style].label}.</strong> {STYLE[c.style].blurb}
              </div>
              <div className="small" data-testid="president-gain">
                {growth || margin ? (
                  <>
                    Against {firstName(now)}, on {postureDef(posture).label}: growth a year <Pts t={growth} />, margin <Pts t={margin} />
                  </>
                ) : (
                  `Looks no better than ${firstName(now)} on ${postureDef(posture).label}.`
                )}
              </div>
              <div className="small muted">
                Asks {salary(c.pay)} a year{fee ? `, and ${salary(fee)} to sign. Their old employer won’t forget it.` : '.'}
              </div>
              <button className={`btn ${on ? 'btn-outline' : 'btn-primary'}`} onClick={() => onPick(on ? null : c.id)} data-testid="hire-president">
                {on ? 'Cancel this change' : `Give ${firstName(c)} the job`}
              </button>
            </div>
          );
        })}
      </div>
    </>
  );
}
