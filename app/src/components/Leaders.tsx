import { money } from '../../../game/format';
import { useState, type ReactNode } from 'react';
import type { Session } from '../../../game/session';
import { TRAITS, shownOvr, shownPotential, shownSkill, type Exec, type Seen, type Trait } from '../../../game/execs';
import { COACH_COST, COACH_SLOTS, stageOf } from '../../../game/growth';
import { candorRecord, knowHow, skillEffect, type Leader } from '../../../game/leaders';
import { JOBS, JOB_TITLE, SKILL_KEYS, SKILL_LABEL, blocked, cameUp, gradeOf, jobOf, type SkillKey } from '../../../game/skills';
import type { TeamOrders } from '../../../game/execs';
import { ExecAvatar, Icon } from './bits';

export const range = (r: Seen) => (r.lo === r.hi ? `${r.lo}` : `${r.lo}–${r.hi}`);
const grades = (r: Seen) => (gradeOf(r.lo) === gradeOf(r.hi) ? gradeOf(r.lo) : `${gradeOf(r.hi)} to ${gradeOf(r.lo)}`);
const level = (x: number) => (x >= 75 ? 'high' : x >= 58 ? 'mid' : 'low');
const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

/** Someone's name with their one number beside it, and what it may become. */
export function LeaderHead({ s, e, sub, at = s.quarter, size = 44, flags }: { flags?: ReactNode; s: Session; e: Leader & Pick<Exec, 'initials' | 'color'>; sub: ReactNode; at?: number; size?: number }) {
  const seen = { quarter: at };
  const o = shownOvr(seen, e);
  const p = shownPotential(seen, e);
  const stage = stageOf(e.age);
  const moved = e.year && s.quarter - e.year.quarter <= 4 ? Math.round(e.year.to) - Math.round(e.year.from) : 0;
  return (
    <>
      <div className="exec-head">
        <ExecAvatar e={e} size={size} />
        <div className="exec-id">
          <div className="n">{e.name}</div>
          <div className="small muted">{sub}</div>
        </div>
        <div className={`ovr ${level(o.mid)}`} data-testid="ovr">
          <strong>{range(o)}</strong>
          <span>OVR</span>
        </div>
      </div>
      {e.interim ? null : (
        <div className="small growth-line" data-testid="growth">
          <span>
            <strong>Age {e.age}</strong> · {stage.label}
          </span>
          {e.age < 55 ? (
            <span>
              Potential <strong>{grades(p)}</strong>
            </span>
          ) : null}
          {moved ? <span className={moved > 0 ? 'gain' : 'loss'}>{`${moved > 0 ? '▲' : '▼'} ${Math.abs(moved)} last year`}</span> : null}
          {flags}
        </div>
      )}
    </>
  );
}

/** A row on the roster: their number and what matters now, and everything else when you tap it. */
export function LeaderCard({ head, notes, children, ...rest }: { head: ReactNode; notes?: ReactNode; children: ReactNode } & Record<`data-${string}`, string>) {
  const [open, setOpen] = useState(false);
  return (
    <div className="panel exec-card" {...rest}>
      <button className="card-toggle" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="open-card">
        {head}
        <span className={`open-hint${open ? ' open' : ''}`} aria-hidden="true">{Icon.chevron}</span>
      </button>
      {notes}
      {open ? children : null}
    </div>
  );
}
/** A small flag on a roster row. */
export const Flag = ({ on, tone = '', children }: { on: boolean; tone?: string; children: ReactNode }) => (on ? <span className={`small flag ${tone}`}>{children}</span> : null);

/** The seven skills behind the OVR, and what the same person would rate in other jobs. Closed until you ask. */
export function Skills({ s, e, at = s.quarter, fit = true }: { s: Session; e: Leader; at?: number; fit?: boolean }) {
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState<SkillKey | null>(null);
  const seen = { quarter: at };
  const job = jobOf(e);
  const mine = JOBS.filter((j) => !blocked(e, j));
  const shut = JOBS.filter((j) => blocked(e, j));
  const p = shownPotential(seen, e);
  return (
    <div>
      <button className="skills-toggle" aria-expanded={show} onClick={() => setShow(!show)} data-testid="skills-toggle">
        <span>{knowHow(seen, e)}</span>
        <strong>{show ? 'Hide skills' : 'Skills'}</strong>
      </button>
      {show ? (
        <div className="skills" data-testid="skills">
          <div className="ratings">
            {[...SKILL_KEYS].sort((a, b) => skillEffect(seen, e, b).counts - skillEffect(seen, e, a).counts).map((k) => {
              const r = shownSkill(seen, e, k);
              const { counts } = skillEffect(seen, e, k);
              return (
                <button className={`rating${counts ? '' : ' idle'}`} key={k} aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)} data-testid="rating" data-rating={k}>
                  <span className="rating-lbl">{SKILL_LABEL[k]}</span>
                  <span className="rating-track" aria-hidden="true">
                    <span className="rating-fill" style={{ left: `${r.lo}%`, width: `${Math.max(2, r.hi - r.lo)}%` }} />
                  </span>
                  <span className="rating-num">{range(r)}</span>
                  <span className="rating-does">{counts ? `${Math.round(100 * counts)}% of this OVR` : 'Not used in this job'}</span>
                </button>
              );
            })}
            {open ? <p className="tap-note" data-testid="rating-note"><strong>{SKILL_LABEL[open]}.</strong> {skillEffect(seen, e, open).long}</p> : null}
          </div>
          {fit && !e.interim ? (
            <div className="fit" data-testid="fit">
              <div className="small">
                <strong>{cap(cameUp(e.background))} background.</strong> {e.age < 55 ? `Could reach about ${p.lo === p.hi ? p.lo : `${p.lo} to ${p.hi}`} in a job that suits them.` : null}
              </div>
              <div className="fit-row">
                {mine.map((j) => (
                  <span className={`fit-chip${j === job ? ' on' : ''}`} key={j}>
                    {JOB_TITLE[j]} <strong>{shownOvr(seen, e, j).mid}</strong>
                  </span>
                ))}
              </div>
              <div className="small muted">Can’t do {shut.map((j) => (j === 'president' ? 'group president' : JOB_TITLE[j])).join(', ')}: no background for {shut.length > 1 ? 'those jobs' : 'that job'}.</div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Trait chips. Tap one to see what it does. */
export function TraitChips({ traits }: { traits: Trait[] }) {
  const [open, setOpen] = useState<Trait | null>(null);
  if (!traits.length) return null;
  return (
    <div>
      <div className="traits">
        {traits.map((t) => (
          <button className="trait-btn" key={t} aria-expanded={open === t} onClick={() => setOpen(open === t ? null : t)} data-testid="trait">
            <span className={`trait ${t}`}>{TRAITS[t].label}</span>
          </button>
        ))}
      </div>
      {open ? <p className="tap-note" data-testid="trait-note"><strong>{TRAITS[open].label}.</strong> {TRAITS[open].blurb}</p> : null}
    </div>
  );
}

/** What their record says about whether they tell you things. */
export function Candor({ s, e }: { s: Session; e: Leader }) {
  const { told, hid } = candorRecord(s, e.id);
  if (!told && !hid) return null;
  const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
  return (
    <div className="small" data-testid="candor">
      {hid ? <span className="loss">Kept trouble from you {times(hid)}.</span> : null}
      {hid && told ? ' ' : null}
      {told ? <span className="gain">Brought you bad news early {times(told)}.</span> : null}
    </div>
  );
}

/** Who you are coaching, as the orders stand. */
export const coachingNow = (s: Session, o: TeamOrders = s.teamOrders): string[] => o.coach ?? s.team.coaching ?? [];

/** Coach someone, or stop. Two at a time. */
export function CoachButton({ s, e, orders, onOrders }: { s: Session; e: Leader; orders: TeamOrders; onOrders: (o: TeamOrders) => void }) {
  if (e.interim) return null;
  const list = coachingNow(s, orders);
  const on = list.includes(e.id);
  const full = !on && list.length >= COACH_SLOTS;
  const set = (next: string[]) => {
    const was = s.team.coaching ?? [];
    const same = next.length === was.length && next.every((id) => was.includes(id));
    const { coach: _old, ...rest } = orders;
    onOrders(same ? rest : { ...rest, coach: next });
  };
  return (
    <button className={`btn btn-outline small-btn${on ? ' on' : ''}`} aria-pressed={on} disabled={full} onClick={() => set(on ? list.filter((x) => x !== e.id) : [...list, e.id])} data-testid="coach" title={`${money(COACH_COST)} a year`}>
      {on ? 'Coaching ✓' : full ? 'Coaching full' : 'Coach'}
    </button>
  );
}
