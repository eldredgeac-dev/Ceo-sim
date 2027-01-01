import { Fragment, useLayoutEffect, useMemo, useState } from 'react';
import { ROLE_INFO, firstName, rangeText, type TeamOrders } from '../../../game/execs';
import { salary } from '../../../game/format';
import { askOf, chainFrom, field, fitFor, hrPick, jobName, knownAt, ovrFor, put, signingOf, sourceOf, withOrders, type Job, type Move, type Person, type Source } from '../../../game/moves';
import { STYLE } from '../../../game/presidents';
import { rivalSpec } from '../../../game/rivals';
import type { Session } from '../../../game/session';
import { LeaderHead, Skills } from '../components/Leaders';
import { ExecAvatar, Icon } from '../components/bits';

const first = (p: { name: string }) => p.name.split(' ')[0]!;
const words = (n: number) => (n === 1 ? 'this move' : n === 2 ? 'both moves' : `all ${n} moves`);
export const cancelWords = (n: number) => (n === 1 ? 'Cancel this move' : n === 2 ? 'Cancel both' : `Cancel all ${n}`);

/** Whether someone suits a job, and why. */
export const Fit = ({ good, text }: { good: boolean; text: string }) => (
  <div className={`small job-fit ${good ? 'good' : 'poor'}`} data-testid="job-fit" data-good={good}>
    <span aria-hidden="true">{good ? '✓' : '✕'}</span> {text}
  </div>
);

/** One move in a line or two: who goes where, who leaves for it, and what it costs. */
export function MoveRow({ s, m, n }: { s: Session; m: Move; n?: number }) {
  const title = m.job.role ? `becomes your ${ROLE_INFO[m.job.role].title}` : `runs ${jobName(s, m.job)}`;
  const from = m.from ? `Leaves the ${m.from.role ? `${jobName(s, m.from)} job` : `top job at ${jobName(s, m.from)}`}. ` : sourceOf(m.who) === 'outside' ? 'Joins from outside. ' : m.byDefault ? 'The deputy steps up. ' : 'from' in m.who && m.who.from === 'deputy' ? 'Steps up from deputy. ' : 'Up from your bench. ';
  const signing = signingOf(m.who);
  return (
    <div className="move-row" data-testid="move-row">
      {n ? <span className="move-n" aria-hidden="true">{n}</span> : null}
      <ExecAvatar e={m.who} size={32} />
      <span>
        <strong>{m.who.name}</strong> {title}
        <span className="small muted move-why">
          OVR {rangeText(ovrFor(s, m.who))} {m.job.role ? `as ${jobName(s, m.job)}` : 'in this job'}. {from}
          {m.out ? `${m.out.name} leaves with ${salary(m.out.severance)} severance. ` : ''}
          {signing ? `Signing costs ${salary(signing)}.` : ''}
        </span>
      </span>
    </div>
  );
}

const SECTIONS: { id: Source; title: string }[] = [
  { id: 'bench', title: 'Ready to step up' },
  { id: 'leaders', title: 'Your other leaders' },
  { id: 'outside', title: 'From outside' },
];

function whereFrom(s: Session, p: Person): string {
  if ('style' in p) return p.from === 'deputy' ? 'The deputy here' : p.from === 'bench' ? 'On your bench' : p.from === 'own' ? `Runs ${jobName(s, { unitId: p.id.slice('unit-'.length) })} for you` : p.from ? `Runs it at ${rivalSpec(p.from).short}` : 'From outside';
  return p.bench ? 'On your bench' : p.unitId ? `Runs ${jobName(s, { unitId: p.unitId })} for you` : p.seat ? `Your ${ROLE_INFO[p.seat].title}` : p.from ? `${ROLE_INFO[p.role].title} at ${rivalSpec(p.from).short}` : 'From outside';
}

function Candidate({ s, job, p, onPick }: { s: Session; job: Job; p: Person; onPick: () => void }) {
  const signing = signingOf(p);
  return (
    <div className="panel exec-card candidate" data-testid="backfill-candidate" data-source={sourceOf(p)}>
      <LeaderHead s={s} e={p} at={knownAt(s, p)} sub={`${whereFrom(s, p)}${'style' in p ? ` · ${STYLE[p.style].label}` : ''}`} />
      <Fit {...fitFor(s, job, p)} />
      <div className="small">
        <strong>Asks {salary(askOf(p))} a year</strong>
        {signing ? `, and ${salary(signing)} to sign` : ', no signing fee'}
        {sourceOf(p) === 'leaders' ? <span className="muted"> · leaves a job you then fill</span> : null}
      </div>
      <Skills s={s} e={p} at={knownAt(s, p)} fit={false} />
      <button className="btn btn-primary" onClick={onPick} data-testid="backfill">
        Give {first(p)} the job
      </button>
    </div>
  );
}

/**
 * Promote someone and fill the job they leave, in one go: first who takes over, then both moves on one page to confirm or cancel.
 * Nothing is ordered until you confirm.
 */
export function MoveScreen({ session, job, id, onDone, onCancel }: { session: Session; job: Job; id: string; onDone: (o: TeamOrders) => void; onCancel: () => void }) {
  // Every step keeps the orders as they stood, so that going back is exact.
  const [steps, setSteps] = useState<TeamOrders[]>(() => [put(session.teamOrders, job, id)]);
  const s = useMemo(() => withOrders(session, steps.at(-1)!), [session, steps]);
  const { moves, open } = useMemo(() => chainFrom(s, job), [s, job]);
  const people = useMemo(() => (open ? field(s, open) : []), [s, open]);
  const chief = s.team.seats.chro;
  // In braces: newer browsers return a promise here, and React would try to run it as a cleanup.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [steps.length]);
  const pick = (p: Person) => setSteps([...steps, put(s.teamOrders, open!, p.id)]);
  const back = () => (steps.length > 1 ? setSteps(steps.slice(0, -1)) : onCancel());
  const cost = moves.reduce((a, m) => a + m.cost, 0);
  const lead = moves[0]!;
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label={steps.length > 1 ? 'Back a step' : 'Back to the team'} onClick={back}>
          {Icon.back}
        </button>
        <div className="small muted">{open ? `Step ${moves.length + 1}: fill the job that opens` : 'Check and confirm'}</div>
      </header>
      <div className="page" data-testid="move-screen">
        <h1>{open ? `Who takes over ${open.role ? `as ${jobName(s, open)}` : jobName(s, open)}?` : moves.length > 1 ? `Make ${words(moves.length)}?` : `${lead.job.role ? `Make ${first(lead.who)} your ${jobName(s, lead.job)}` : `Put ${first(lead.who)} in charge of ${jobName(s, lead.job)}`}?`}</h1>
        <section className="panel moves" data-testid="moves" aria-label="Moves so far">
          {moves.map((m, i) => (
            <Fragment key={`${m.job.role ?? m.job.unitId}`}>
              <MoveRow s={s} m={m} {...(moves.length > 1 || open ? { n: i + 1 } : {})} />
              {open ? null : <Fit {...fitFor(s, m.job, m.who)} />}
            </Fragment>
          ))}
          {open ? (
            <div className="move-row waiting">
              <span className="move-n" aria-hidden="true">{moves.length + 1}</span>
              <span className="muted">{jobName(s, open)} needs someone</span>
            </div>
          ) : null}
        </section>

        {open ? (
          <>
            <button className="btn btn-outline" onClick={() => pick(hrPick(s, open)!)} data-testid="hr-pick">
              Let the HR chief choose
            </button>
            <p className="small muted hr-note">{chief.interim ? 'Nobody holds that seat, so the acting chief reads people poorly.' : `${firstName(chief)} weighs rating, fit and cost.`} You see the pick before anything happens.</p>
            {open.unitId ? <p className="small muted hr-note">OVR is skill, and it matters most. A style that fits adds a little growth or margin on top. A poor fit only misses that extra.</p> : null}
            {SECTIONS.map(({ id: from, title }) => {
              const list = people.filter((p) => sourceOf(p) === from).sort((a, b) => ovrFor(s, b).mid - ovrFor(s, a).mid);
              return list.length ? (
                <section key={from} className="backfills" aria-label={title}>
                  <h2>{title}</h2>
                  <div className="backfill-grid">
                    {list.map((p) => (
                      <Candidate key={p.id} s={s} job={open} p={p} onPick={() => pick(p)} />
                    ))}
                  </div>
                </section>
              ) : null;
            })}
          </>
        ) : (
          <>
            <div className="panel">
              <div className="impact-row">
                <span>One-time cost this quarter</span>
                <strong data-testid="moves-cost">{cost ? salary(cost) : 'None'}</strong>
              </div>
              {moves.map((m) => (
                <div className="impact-row" key={m.who.id}>
                  <span>{m.who.name}’s pay</span>
                  <strong>{salary(askOf(m.who))} a year</strong>
                </div>
              ))}
            </div>
            {moves.some((m) => m.from) ? null : sourceOf(lead.who) === 'bench' ? <p className="small muted hr-note">Nobody has to replace {first(lead.who)}: the bench refills at the end of the year.</p> : null}
            <p className="small muted hr-note">{moves.length > 1 ? 'They start' : `${first(lead.who)} starts`} next quarter. Until you report, you can still cancel on the Team tab.</p>
            <button className="btn btn-primary" onClick={() => onDone(s.teamOrders)} data-testid="confirm-moves">
              Confirm {words(moves.length)}
            </button>
            {steps.length > 1 ? (
              <button className="btn btn-outline" onClick={back} data-testid="pick-again">
                Pick someone else for {jobName(s, moves.at(-1)!.job)}
              </button>
            ) : null}
          </>
        )}
        <button className="btn btn-outline" onClick={onCancel} data-testid="cancel-moves">
          {cancelWords(moves.length + (open ? 1 : 0))}
        </button>
      </div>
    </>
  );
}

export type StartMove = (job: Job, id: string) => void;
