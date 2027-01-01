import { BACKGROUNDS, PAR, SKILLS, SKILL_IDS, backgroundOf, labelOf, perkOf, type BackgroundId, type PerkId, type SkillId } from '../../../data/ceo';
import { careerQuarter, evidence, levelName, nextPerk, perkOffers, perkPicked, raisedBy, skillEffect, learnedNow } from '../../../game/ceo';
import { standing } from '../../../game/career';
import type { Session } from '../../../game/session';
import { Fold, Icon } from '../components/bits';

const year = (at: number) => Math.floor(at / 4) + 1;

function Bar({ id, value, was }: { id: SkillId; value: number; was?: number | undefined }) {
  return (
    <div className="skill-bar" role="img" aria-label={`${SKILLS[id].label}: ${Math.round(value)} of 100. An ordinary CEO has ${PAR}.`}>
      <span className="skill-fill" style={{ width: `${value}%` }} />
      {was !== undefined && Math.round(value - was) > 0 ? <span className="skill-gain" style={{ left: `${was}%`, width: `${value - was}%` }} /> : null}
      <span className="skill-par" style={{ left: `${PAR}%` }} />
    </div>
  );
}

/** Before the first job: where you come from. */
export function Who({ onPick, onBack }: { onPick: (id: BackgroundId) => void; onBack: () => void }) {
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to the start" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">A new career</div>
      </header>
      <div className="page board">
        <h1>Who were you before you were CEO?</h1>
        <p>It sets what you are good at on day one, and one weakness you will always be slower to fix. Everything else you learn on the job. Tap one to begin.</p>
        <div className="who-list">
          {BACKGROUNDS.map((b) => (
            <button key={b.id} className="strategy-pick who" onClick={() => onPick(b.id)} data-testid={`who-${b.id}`}>
              <span className="strategy-top">
                <strong>{b.label}</strong>
              </span>
              <span className="small">{b.about}</span>
              <span className="who-skills">
                {SKILL_IDS.map((id) => (
                  <span className="who-skill small" key={id}>
                    <span>{SKILLS[id].label}{id === b.weak ? <span className="loss block-note">Weak spot</span> : null}</span>
                    <Bar id={id} value={b.skills[id]} />
                    <b className={id === b.strong ? 'gain' : id === b.weak ? 'loss' : ''}>{b.skills[id]}</b>
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
        <p className="small muted">The line marks an ordinary CEO, at {PAR}. All four start with the same total.</p>
      </div>
    </>
  );
}

/** One skill: how good you are, what it does and what raised it. */
function Skill({ s, id }: { s: Session; id: SkillId }) {
  const f = s.ceoFile!;
  const x = s.ceo!.skills[id];
  const from = backgroundOf(f.background);
  const raised = raisedBy(f, id);
  const won = raised.reduce((a, r) => a + r.points, 0);
  const top = raised.slice(0, 6);
  const rest = raised.slice(6).reduce((a, r) => a + r.points, 0);
  return (
    <section className="panel my-skill" aria-label={SKILLS[id].label} data-testid="my-skill" data-id={id}>
      <div className="confidence-head">
        <span>
          {SKILLS[id].label}
          <span className="small muted block-note">{levelName(x)}{id === from.weak ? ', and your weak spot' : ''}</span>
        </span>
        <strong>{Math.round(x)}</strong>
      </div>
      <Bar id={id} value={x} was={x - won} />
      <p className="small">{skillEffect(id, x)}</p>
      {raised.length ? (
        <Fold title="What raised it" value={`+${won.toFixed(won < 10 ? 1 : 0)}`} testid={`raised-${id}`}>
          <div className="points-line small">
            <span>You started at</span>
            <strong>{from.skills[id]}</strong>
          </div>
          {top.map((r) => (
            <div className="points-line small" key={r.text} data-testid="raised-line">
              <span>
                {r.text}
                {r.times > 1 ? <span className="muted">, {r.times} {r.text.startsWith('Calls') ? 'quarters' : 'times'}</span> : null}
                {r.good ? null : <span className="muted">. A mistake, and a lesson</span>}
              </span>
              <strong className="gain">+{r.points.toFixed(1)}</strong>
            </div>
          ))}
          {rest >= 0.05 ? (
            <div className="points-line small">
              <span>Smaller things</span>
              <strong className="gain">+{rest.toFixed(1)}</strong>
            </div>
          ) : null}
        </Fold>
      ) : null}
    </section>
  );
}

/** What you are known for, what it rests on and who cares. */
function Reputation({ s }: { s: Session }) {
  const f = s.ceoFile!;
  const labels = s.ceo!.labels.map(labelOf);
  const name = standing(s);
  return (
    <>
      <p className="small" data-testid="standing">
        {name >= 65 ? 'Any company would talk to you, even one that is winning.' : name >= 45 ? 'Companies that need a change may call at a year-end.' : name >= 30 ? 'Only a company in trouble would call.' : 'Nobody is calling.'} That rests on your return over the whole career, your credibility and how your jobs ended.
      </p>
      {labels.length ? null : <p className="small muted" data-testid="no-labels">You are not known for anything yet. Labels come from what you do over a few years, good or bad.</p>}
      {labels.map((l) => {
        const why = evidence(f, l.id);
        const list = [...new Set(why.map((x) => x.text))].slice(0, 3);
        return (
          <section className={`panel my-label ${l.good ? 'good' : 'bad'}`} key={l.id} data-testid="my-label" data-id={l.id}>
            <h3>{l.label}</h3>
            <p className="small">{l.id === 'ousted' && list.length ? null : `${l.because}. `}{list.length ? <span className="muted">{list.join('. ')}.</span> : null}</p>
            <dl className="who-cares small">
              <div><dt>Job offers</dt><dd>{l.jobs}</dd></div>
              <div><dt>People</dt><dd>{l.hires}</dd></div>
              <div><dt>Investors and boards</dt><dd>{l.investors}</dd></div>
            </dl>
          </section>
        );
      })}
    </>
  );
}

/** You, on one page: skills, perks and reputation. The career history follows it (Career.tsx). */
export function Me({ session: s }: { session: Session }) {
  const f = s.ceoFile!;
  const now = careerQuarter(s);
  const next = nextPerk(s);
  const b = backgroundOf(f.background);
  return (
    <>
      <h1>{b.was} turned CEO</h1>
      {f.rebuilt ? <p className="small muted" data-testid="rebuilt">This career began before skills were in the game, so yours were worked out from what you have done so far.</p> : null}
      <h2>Your skills</h2>
      <p className="small muted">The line marks an ordinary CEO, and gold is what you have learned since you started. You learn from what you do yourself, and a little from mistakes. What you leave to your team teaches you nothing.</p>
      <div className="my-skills">
        {SKILL_IDS.map((id) => (
          <Skill key={id} s={s} id={id} />
        ))}
      </div>
      <h2>Your perks</h2>
      {s.ceo!.perks.map((p) => {
        const d = perkOf(p.id);
        return (
          <section className="panel my-perk" key={p.id} data-testid="my-perk">
            <div className="resume-head">
              <strong>{d.label}</strong>
              <span className="small muted nowrap">Year {year(p.at)}</span>
            </div>
            <p className="small"><b className="gain">+</b> {d.gain}</p>
            <p className="small"><b className="loss">−</b> {d.cost}</p>
          </section>
        );
      })}
      <p className="small muted" data-testid="next-perk">
        {next >= 40 ? 'You have picked your last perk.' : next <= now ? 'A perk is waiting on “The year ahead”.' : `You pick ${s.ceo!.perks.length ? 'the next' : 'your first'} one at the start of career year ${year(next)}.`}
      </p>
      <h2>Your reputation</h2>
      <Reputation s={s} />
    </>
  );
}

/** One of three, every two years, on the year-ahead screen. */
export function PerkPicker({ session: s, onPick }: { session: Session; onPick: (id: PerkId) => void }) {
  const offers = perkOffers(s);
  const now = perkPicked(s);
  if (!offers.length) return null;
  return (
    <>
      <h2>Pick a perk</h2>
      <p>You have been a CEO for {Math.floor(careerQuarter(s) / 4)} years, and it shows. Each one has a price, and you keep it for good.</p>
      <div className="strategies perks" role="group" aria-label="Perk">
        {offers.map(({ perk: p, why }) => (
          <button key={p.id} className="strategy-pick" aria-pressed={p.id === now} onClick={() => onPick(p.id)} data-testid="perk" data-id={p.id}>
            <span className="strategy-top">
              <strong>{p.label}</strong>
            </span>
            <span className="small"><b className="gain">+</b> {p.gain}</span>
            <span className="small"><b className="loss">−</b> {p.cost}</span>
            <span className="small muted">{why}</span>
          </button>
        ))}
      </div>
      <p className="small muted">{now ? 'You can change it until you report the quarter.' : 'Not sure? It will wait for you until next year.'}</p>
    </>
  );
}

/** What the quarter taught you, on one line. */
export function Learned({ session: s }: { session: Session }) {
  const all = learnedNow(s);
  if (!all.length) return null;
  const top = all[0]!;
  return (
    <p className="small learned" data-testid="learned">
      <strong>What you learned:</strong> {all.map((x) => `${SKILLS[x.skill].short} +${x.points.toFixed(1)}`).join(', ')}. <span className="muted">Most from: {top.from.charAt(0).toLowerCase() + top.from.slice(1)}.</span>
    </p>
  );
}

/** For the end of a career: what you became. */
export function Became({ session: s }: { session: Session }) {
  if (!s.ceo || !s.ceoFile) return null;
  const b = backgroundOf(s.ceoFile.background);
  return (
    <>
      <h2>What you became</h2>
      <div className="panel became" data-testid="became">
        {SKILL_IDS.map((id) => (
          <div className="who-skill small" key={id}>
            <span>{SKILLS[id].label}</span>
            <Bar id={id} value={s.ceo!.skills[id]} was={Math.min(b.skills[id], s.ceo!.skills[id])} />
            <b>{Math.round(s.ceo!.skills[id])}</b>
          </div>
        ))}
        <p className="small muted">The line marks an ordinary CEO. Gold is what you learned on the way.</p>
        <p className="small"><strong>Known as:</strong> {s.ceo.labels.length ? s.ceo.labels.map((l) => labelOf(l).label.toLowerCase()).join(', ') : 'nothing in particular'}</p>
        {s.ceo.perks.length ? <p className="small"><strong>Perks:</strong> {s.ceo.perks.map((p) => perkOf(p.id).label.toLowerCase()).join(', ')}</p> : null}
      </div>
    </>
  );
}
