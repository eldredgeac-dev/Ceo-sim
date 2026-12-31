import { unitDef } from '../../../game/units';
import { useMemo, useState, type ReactNode } from 'react';
import { decisionPlace, type Session } from '../../../game/session';
import { cardView } from '../../../game/cards';
import { cardRead, type OptionRead, type Range } from '../../../game/forecasts';
import { tradeoff } from '../../../game/tradeoff';
import { cardQuotes } from '../../../game/quotes';
import { ROLE_INFO, firstName } from '../../../game/execs';
import { creditRating, dollars, dollarsDelta, multiple, pctDelta } from '../../../game/format';
import { CampaignDecision } from '../components/Campaign';
import { cardDeal } from '../../../game/integration';
import { answerFit } from '../../../game/strategy';
import { FitTag } from '../components/MainStrategy';
import { IntegrationMeter } from '../components/Integration';
import { ExecAvatar, Icon, Row, Voice } from '../components/bits';

/** A range as "lo to hi", breaking only around the "to", or one figure when the exec is sure enough that both ends read the same. */
function span(r: Range, f: (x: number) => string): ReactNode {
  const lo = f(r.lo);
  const hi = f(r.hi);
  return lo === hi ? lo : <><span className="nowrap">{lo}</span> to <span className="nowrap">{hi}</span></>;
}
const tone = (r: Range, eps: number) => (r.lo > eps ? 'gain' : r.hi < -eps ? 'loss' : '');
const pts = (x: number) => (Math.round(x) === 0 ? '0' : `${x > 0 ? '+' : '−'}${Math.abs(Math.round(x))}`);
const odds = (r: Range) => `${Math.round(100 * Math.max(0, r.lo))}–${Math.round(100 * Math.min(1, r.hi))}%`;
const CONFIDENCE = { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence' };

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
  const card = session.cards.find((c) => c.id === cardId)!;
  const at = decisionPlace(session, cardId);
  const v = cardView(session, card);
  const read = useMemo(() => cardRead(session, cardId), [session, cardId]);
  const quotes = useMemo(() => cardQuotes(session, cardId, read), [session, cardId, read]);
  const initial = card.choice === 'pass' ? 'pass' : v.options.find((o) => o.id === card.choice)?.id ?? v.suggested ?? v.options[0]!.id;
  const [selected, setSelected] = useState(initial);
  // Doing nothing is an answer like the others: what they are all measured against.
  const passing = selected === 'pass';
  const answers = [...v.options, { id: 'pass', label: v.passLabel, action: v.passLabel, note: `${v.passSummary}.` }];
  const option = answers.find((o) => o.id === selected)!;
  const lead = read.lead;
  // A deal, or trouble with one: what the team is already integrating matters here.
  const deal = card.kind === 'integration' || v.options.some((x) => cardDeal(card, x.id) !== null);
  const o: OptionRead = lead.options[passing ? v.options[0]!.id : selected]!;
  const r0 = creditRating(o.leverageNow);
  const r1 = creditRating(o.leverage.mid);
  const labelOf = (choice: string) => (choice === 'pass' ? v.passLabel : (v.options.find((x) => x.id === choice)?.label ?? choice));
  const recs = [read.lead, read.second].filter((x): x is NonNullable<typeof x> => !!x);
  // What the forecast compares with, in the words on the button.
  const against = v.versus ?? (v.passLabel === 'Pass' ? 'passing' : `“${v.passLabel}”`);
  const disagree = recs.length === 2 && recs[0]!.pick !== recs[1]!.pick;

  const ask = (
    <section className="block">
      <h2>{v.question}</h2>
      <div className={`segmented answers-${answers.length}`} role="group" aria-label={v.question}>
        {answers.map((x) => (
          <button key={x.id} className="seg" aria-pressed={x.id === selected} onClick={() => setSelected(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      <div className="small muted">{option.note}</div>
      <FitTag session={session} read={answerFit(session, card, selected)} quiet />
      {deal ? <IntegrationMeter session={session} extra={passing ? 0 : (cardDeal(card, selected) ?? 0)} /> : null}
    </section>
  );

  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">
          Decision {at.n} of {at.of}
        </div>
      </header>

      <section className="intro">
        <div className="small muted">{v.context}</div>
        <h1 className="headline">{v.headline}</h1>
        <p className="body">{v.body}</p>
      </section>

      {card.camp ? <CampaignDecision session={session} card={card} view={v} read={read} quotes={quotes.recs} selected={selected} answers={ask} /> : ask}

      {card.camp ? null : (
        <>
      <section className="impact" aria-label={`Forecast against ${against}`} data-testid="impact">
        <div className="forecast-by" data-testid="forecast-by">
          <ExecAvatar e={lead.exec} size={24} />
          <span>
            Forecast by <strong>{firstName(lead.exec)}</strong>
            {lead.exec.interim ? '' : `, ${ROLE_INFO[lead.exec.role].title}`}
          </span>
          <span className={`conf ${lead.confidence}`}>{CONFIDENCE[lead.confidence]}</span>
        </div>
        {read.bias && !passing && (read.bias.trait !== 'streetDarling' || Math.abs(o.rerating) >= 0.0025) ? <div className="bias bias-row" data-testid="bias">{read.bias.text}</div> : null}
        <div className="tradeoff" data-testid="tradeoff">
          {passing ? 'The yardstick: every other answer’s forecast is the change from this one.' : tradeoff(o, read.baseEps4)}
          {passing ? null : <div className="compared">Compared with {against}</div>}
        </div>
        {read.situation ? (
          <div className="one-off small muted" data-testid="one-off">
            A one-off: nobody can be sure how it turns out. Where the options’ ranges overlap, it’s your judgment.
          </div>
        ) : null}
        {passing ? (
          <>
            <Row label="EPS, next 4 quarters">About {dollars(read.baseEps4)}</Row>
            <Row label="Net debt / EBITDA in a year">
              <div className="versus-row">{multiple(o.leveragePass)}</div>
              <div className="small muted versus">
                <span className="nowrap">{multiple(o.leverageNow)} now</span>
              </div>
            </Row>
            {v.plainRisk?.pass ? <div className="risks"><div className="risk bad">{v.plainRisk.pass}.</div></div> : null}
          </>
        ) : (
          <>
        <Row label="EPS, next 4 quarters">
          <span className={tone(o.eps, 0.004)}>{span(o.eps, (x) => (Math.abs(x) < 0.005 ? 'no change' : dollarsDelta(x)))}</span>
        </Row>
        <Row label="Revenue, next 4 quarters">
          <span className={tone(o.revenue, 0.0005)}>{span(o.revenue, (x) => pctDelta(x))}</span>
        </Row>
        <div className="long-view" data-testid="long-view">
          <div className="lv-head">
            3-year view <span className="muted">against {against}</span>
          </div>
          <div className="lv-grid">
            {(
              [
                ['Revenue', o.revenueY3, (x: number) => pctDelta(x), 0.0005],
                ['EPS', o.epsY3, dollarsDelta, 0.004],
                ['Value a share', o.valueY3, (x: number) => pctDelta(x), 0.0005],
              ] as const
            ).map(([label, r, f, eps]) => (
              <div key={label}>
                <div className="stat-label">{label}</div>
                <div className={`lv-value ${tone(r, eps)}`}>{span(r, f)}</div>
              </div>
            ))}
          </div>
        </div>
        <Row label="Net debt / EBITDA in a year">
          <div className="versus-row">{span(o.leverage, multiple)}</div>
          <div className="small muted versus" data-testid="leverage-pass">
            <span className="nowrap">{multiple(o.leveragePass)} {against === 'passing' ? 'if you pass' : `with ${against}`}</span>
            <span className="nowrap">{multiple(o.leverageNow)} now</span>
          </div>
        </Row>
        <Row label="Credit rating">{r0 === r1 ? `Stays ${r0}` : `${r0} to ${r1}`}</Row>
        {Math.abs(o.rerating) >= 0.0025 ? (
          <Row label="Re-rates your P/E">
            <span className={o.rerating > 0 ? 'gain' : 'loss'} data-testid="rerating">
              {pctDelta(o.rerating)}
            </span>
          </Row>
        ) : null}
        {Math.abs(o.morale.mid) >= 0.5 ? (
          <Row label="Morale in a year">
            <span className={tone(o.morale, 0.5)}>{span(o.morale, (x) => `${pts(x)} pts`)}</span>
          </Row>
        ) : null}
        <div className="risks" data-testid="risks">
          {v.plainRisk?.[selected] ? (
            <div className="risk bad">{v.plainRisk[selected]}.</div>
          ) : read.riskSeen ? (
            o.risks.length ? (
              o.risks.map((k) => (
                <div className={`risk ${k.good ? 'good' : 'bad'}`} key={k.kind}>
                  <strong>{odds(k.odds)}</strong> odds {k.text}, in {k.delay === 1 ? 'a quarter' : `${k.delay} quarters`}
                </div>
              ))
            ) : (
              <div className="risk none">No delayed risks, {firstName(read.riskExec)} says.</div>
            )
          ) : (
            <div className="risk hidden">
              {firstName(read.riskExec)} can’t tell you what could come back from this. A stronger {ROLE_INFO[read.riskExec.role].title} would.
            </div>
          )}
        </div>
          </>
        )}
      </section>

      <section className="recs" aria-label="Recommendations" data-testid="recs">
        <h2>{disagree ? 'Your team disagrees' : recs.length > 1 ? `Your team says: ${labelOf(recs[0]!.pick)}` : 'Recommendation'}</h2>
        {recs.map((x, i) => (
          <div className="rec" key={x.exec.role}>
            <div className="rec-top">
              <ExecAvatar e={x.exec} size={28} />
              <span>
                <strong>{firstName(x.exec)}</strong> <span className="muted">{x.exec.interim ? '' : ROLE_INFO[x.exec.role].title}</span>
              </span>
              <span className="rec-pick">{labelOf(x.pick)}</span>
            </div>
            <div className="rec-quote" data-testid="rec-quote">
              {quotes.recs[i]!.text}
            </div>
          </div>
        ))}
        {read.president ? (
          <div className="small" data-testid="president-pick">
            <strong>{read.president.exec.name}</strong> runs {unitDef(card.unitId!)!.short} and would choose <strong>{labelOf(read.president.pick)}</strong>.
          </div>
        ) : null}
        <div className="small muted">Leave it undecided and {firstName((read.president ?? lead).exec)} {read.situation ? 'makes the call as it unfolds, and acts only if the case is clear.' : 'makes the call when you report.'}</div>
      </section>
        </>
      )}

      {quotes.others.length ? (
        <section className="voices">
          {quotes.others.map((x) => (
            <Voice key={x.who} who={x.who}>
              {x.text}
            </Voice>
          ))}
        </section>
      ) : null}

      <div className="spacer" />
      <div className="btn-single">
        <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => onChoose(selected)} data-testid="commit">
          {option.action}
        </button>
      </div>
    </>
  );
}
