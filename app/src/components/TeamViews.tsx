/** What each leader makes of a decision, what they leave out, and, behind a tap, what the team would do. */
import { blindSpot } from '../../../game/angles';
import type { CardView } from '../../../game/cards';
import { ROLE_INFO, firstName } from '../../../game/execs';
import type { CardRead } from '../../../game/forecasts';
import type { Quote } from '../../../game/quotes';
import type { CardState, Session } from '../../../game/session';
import { unitDef } from '../../../game/units';
import { ExecAvatar, Fold, Row } from './bits';

export const answerName = (v: CardView, id: string) => (id === 'pass' ? v.passLabel : (v.options.find((x) => x.id === id)?.label ?? id));

/** Each leader's own reasons. Their pick isn't spelled out: that is what the fold below is for. */
export function TeamViews({ session: s, card, read, quotes }: { session: Session; card: CardState; read: CardRead; quotes: Quote[] }) {
  // On an activist or a bid, the group president speaks too.
  const people = [read.lead, read.second, card.camp ? read.president : null].filter((x): x is NonNullable<typeof x> => !!x);
  return (
    <section className="recs" aria-label="What your leaders think" data-testid="recs">
      <h2>What your leaders think</h2>
      {people.map((x, i) => {
        const president = x === read.president;
        return (
          <div className="rec" key={x.exec.id}>
            <div className="rec-top">
              <ExecAvatar e={x.exec} size={28} />
              <span>
                <strong>{president ? x.exec.name : firstName(x.exec)}</strong> <span className="muted">{president ? 'Group president' : x.exec.interim ? '' : ROLE_INFO[x.exec.role].title}</span>
              </span>
            </div>
            <div className="rec-quote" data-testid="rec-quote">
              {quotes[i]?.text}
            </div>
            <div className="small rec-blind" data-testid="blind-spot">
              <strong>Leaves out:</strong> {president ? 'what it means for the other units' : blindSpot(s, card, x.exec)}
            </div>
          </div>
        );
      })}
    </section>
  );
}

/** Who would choose what, and who decides if you don't. Closed until you ask. */
export function TeamPick({ card, view: v, read, leave }: { card: CardState; view: CardView; read: CardRead; leave: string }) {
  const rows = [read.lead, read.second, read.president].filter((x): x is NonNullable<typeof x> => !!x);
  return (
    <section className="block" aria-label="What the team would do">
      <Fold title="See what the team would do" note="Decide for yourself first, if you like" testid="team-pick">
        {rows.map((x) => (
          <Row key={x.exec.id} label={x === read.president ? `${x.exec.name}, ${card.unitId ? `runs ${unitDef(card.unitId)!.short}` : 'group president'}` : `${firstName(x.exec)}${x.exec.interim ? '' : `, ${ROLE_INFO[x.exec.role].title}`}`}>
            {answerName(v, x.pick)}
          </Row>
        ))}
        <p className="small muted">{leave}</p>
      </Fold>
    </section>
  );
}
