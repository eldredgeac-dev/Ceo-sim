import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { previewOption } from '../../../game/session';
import { cardView } from '../../../game/cards';
import { creditRating, dollarsDelta, multiple, pctDelta } from '../../../game/format';
import { Icon, Row, Voice } from '../components/bits';

export function Decision({
  session,
  cardId,
  onBack,
  onChoose,
}: {
  session: Session;
  cardId: string;
  onBack: () => void;
  onChoose: (choice: string) => void;
}) {
  const index = session.cards.findIndex((c) => c.id === cardId);
  const card = session.cards[index]!;
  const v = cardView(session, card);
  const initial = v.options.find((o) => o.id === card.choice)?.id ?? v.suggested ?? v.options[0]!.id;
  const [selected, setSelected] = useState(initial);
  const option = v.options.find((o) => o.id === selected)!;
  const p = useMemo(() => previewOption(session, cardId, selected), [session, cardId, selected]);

  const eps = p.with.eps4 - p.without.eps4;
  const rev = p.with.revenue4 / p.without.revenue4 - 1;
  const reaction = (p.with.valueAfterQuarter / p.without.valueAfterQuarter) * Math.exp(p.with.news - p.without.news) - 1;
  const morale = p.with.morale4 - p.without.morale4;
  const r0 = creditRating(p.with.leverageNow);
  const r1 = creditRating(p.with.leverageAfter);

  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">
          Decision {index + 1} of {session.cards.length}
        </div>
      </header>

      <section className="intro">
        <div className="small muted">{v.context}</div>
        <h1 className="headline">{v.headline}</h1>
        <p className="body">{v.body}</p>
      </section>

      <section className="block">
        <h2>{v.question}</h2>
        <div className="segmented" style={{ gridTemplateColumns: `repeat(${v.options.length}, minmax(0, 1fr))` }} role="group" aria-label={v.question}>
          {v.options.map((o) => (
            <button key={o.id} className="seg" aria-pressed={o.id === selected} onClick={() => setSelected(o.id)}>
              {o.label}
            </button>
          ))}
        </div>
        <div className="small muted">{option.note}</div>
      </section>

      <section className="impact" aria-label="Forecast against passing" data-testid="impact">
        <Row label="EPS, next 4 quarters">
          <span className={eps > 0.004 ? 'gain' : eps < -0.004 ? 'loss' : ''}>{dollarsDelta(eps)}</span>
        </Row>
        <Row label="Revenue, next 4 quarters">
          <span className={rev > 0.0005 ? 'gain' : rev < -0.0005 ? 'loss' : ''}>{Math.abs(rev) < 0.0005 ? 'No change' : pctDelta(rev)}</span>
        </Row>
        <Row label="Net debt / EBITDA">
          {multiple(p.with.leverageNow)} to {multiple(p.with.leverageAfter)}
        </Row>
        <Row label="Credit rating">{r0 === r1 ? `Stays ${r0}` : `${r0} to ${r1}`}</Row>
        <Row label="Likely Street reaction">{Math.abs(reaction) < 0.0025 ? 'About flat' : pctDelta(reaction)}</Row>
        {Math.abs(morale) >= 0.5 ? (
          <Row label="Morale in a year">
            <span className={morale > 0 ? 'gain' : 'loss'}>
              {morale > 0 ? '+' : '−'}
              {Math.abs(morale).toFixed(0)} pts
            </span>
          </Row>
        ) : null}
      </section>

      <section className="voices">
        {v.voices.map((x) => (
          <Voice key={x.who} who={x.who}>
            {x.text}
          </Voice>
        ))}
      </section>

      <div className="spacer" />
      <div className="btn-row">
        <button className="btn btn-outline" onClick={() => onChoose('pass')}>
          {v.passLabel}
        </button>
        <button className="btn btn-primary" onClick={() => onChoose(selected)} data-testid="commit">
          {option.action}
        </button>
      </div>
    </>
  );
}
