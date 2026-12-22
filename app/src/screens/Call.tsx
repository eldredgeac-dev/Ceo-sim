import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, STREET } from '../../../game/session';
import { DEFAULT_CUSHION, addCredibility } from '../../../engine/street';
import { GUIDES, TONES, callQuestions, guideFor, logAnswer, toneEffect, type Answer, type CallAnswerLog, type CallLog, type GuideId, type ToneId } from '../../../game/call';
import { ANALYSTS, callSummary, callWrap, credScore } from '../../../game/explain';
import { openCommitments } from '../../../game/promises';
import { dollars, grade, money, pct, pctDelta, points, quarterShort, quarterTag } from '../../../game/format';

type Step = { kind: 'remarks' } | { kind: 'question'; i: number; answered?: Answer };

const READ_TEXT = { raise: 'a raise', hold: 'held', cut: 'a cut' } as const;

function CredMeter({ value, delta }: { value: number; delta?: number }) {
  const score = credScore(value);
  return (
    <div className="cred-meter" data-testid="cred-meter" aria-label={`Credibility ${score} of 100`}>
      <span className="cred-label">Credibility</span>
      <span className="cred-bar" aria-hidden="true">
        <i style={{ width: `${Math.max(2, Math.min(100, score))}%` }} />
      </span>
      <strong data-testid="cred-score">{score}</strong>
      <span className="cred-grade">{grade(value)}</span>
      {delta !== undefined && Math.round(delta * 100) !== 0 ? (
        <span className={delta > 0 ? 'beat' : 'miss'}>
          {delta > 0 ? '+' : '−'}
          {Math.abs(Math.round(delta * 100))}
        </span>
      ) : null}
    </div>
  );
}

/** Effect chips for an answer once given. */
function Effects({ a }: { a: Answer }) {
  const cred = Math.round(a.credibility * 100);
  return (
    <div className="call-effects">
      {cred !== 0 ? <span className={`fx ${cred > 0 ? 'up' : 'down'}`}>Credibility {cred > 0 ? `+${cred}` : `−${-cred}`}</span> : null}
      {Math.abs(a.sentiment) >= 0.0005 ? (
        <span className={`fx ${a.sentiment > 0 ? 'up' : 'down'}`}>Stock {pctDelta(Math.exp(a.sentiment) - 1)} today</span>
      ) : null}
      {a.later ? (
        <span className="fx later">
          {a.kind === 'promise' ? 'Promise' : 'Checked'} {quarterTag(a.later.fireAt - 1)}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The earnings call (M2): prepared remarks (guidance and tone), then 2–3 analyst questions.
 * The choices close the quarter (finishCall) when the line closes.
 */
export function EarningsCall({ session, onFinish }: { session: Session; onFinish: (call: CallLog) => void }) {
  const s = session;
  const c = useMemo(() => callSummary(s), [s]);
  const r = s.records.at(-1)!;
  const q = s.quarter - 1;
  const options = s.call?.options ?? [];
  const [guide, setGuide] = useState<GuideId>(guideFor(s.policy.sandbag));
  const [tone, setTone] = useState<ToneId>('balanced');
  const [step, setStep] = useState<Step>({ kind: 'remarks' });
  const [answers, setAnswers] = useState<CallAnswerLog[]>([]);
  // The habit the Street read this call's guide against (this quarter's guide isn't in it yet).
  const usual = s.call?.from.state.street.cushion ?? DEFAULT_CUSHION;
  const opt = options.find((o) => o.id === guide)!;
  const questions = useMemo(() => callQuestions(s, guide), [s, guide]);
  const toneFx = toneEffect(tone, r, opt.read);
  // Credibility as the call goes: the quarter's result, plus tone and answers so far.
  const cred = addCredibility(r.credibility, toneFx.credibility + answers.reduce((a, x) => a + x.credibility, 0), STREET);
  const honeymoon = q < STREET.honeymoonQuarters && r.surprise < -0.01;
  const credDelta = cred - r.credibilityBefore;

  const finish = (all: CallAnswerLog[]) =>
    onFinish({ guide, tone, toneSentiment: toneFx.sentiment, toneCredibility: toneFx.credibility, answers: all });

  const header = (
    <header className="topbar">
      <div className="name">{quarterShort(q)} earnings call</div>
      <div className="live">
        <i aria-hidden="true" />
        {step.kind === 'remarks' ? 'Prepared remarks' : `Live, question ${step.i + 1} of ${questions.length}`}
      </div>
    </header>
  );

  const numbers = (
    <section className="call-numbers">
      <div>
        <div className="lbl">EPS vs. Street {dollars(c.consensus)}</div>
        <div className="num" data-testid="call-eps">
          {dollars(c.eps)} <span className={c.epsBeat ? 'beat' : 'miss'}>{c.epsBeat ? 'beat' : 'miss'}</span>
        </div>
      </div>
      <div>
        <div className="lbl">Revenue vs. {money(c.revenueEstimate)}</div>
        <div className="num">
          {money(c.revenue)} <span className={c.revenueBeat ? 'beat' : 'miss'}>{c.revenueBeat ? 'beat' : 'miss'}</span>
        </div>
      </div>
      <div className="wide">
        You had guided {dollars(c.guidance)} a share.
        {honeymoon ? <span data-testid="honeymoon"> You’re new: this miss cost half the usual credibility.</span> : null}
      </div>
    </section>
  );

  if (step.kind === 'remarks') {
    return (
      <>
        {header}
        {numbers}
        <section className="answers" aria-label="Guidance for next quarter">
          <h2>Guide {quarterShort(s.quarter)} at</h2>
          <p className="call-help">
            The Street expects a guide near {dollars(opt.view)}: your plan, less your usual {pct(Math.max(0, usual), 1)} cushion. Guide with less cushion than usual and it reads as a raise; with more, as a cut.
          </p>
          {options.map((o) => {
            const g = GUIDES.find((x) => x.id === o.id)!;
            return (
              <button key={o.id} className="answer guide-opt" aria-pressed={guide === o.id} onClick={() => setGuide(o.id)} data-testid={`guide-${o.id}`}>
                <span className="a">
                  {dollars(o.nextGuidance)} <span className={`read ${o.read}`}>{o.read === 'hold' ? 'hold' : o.read}</span>
                  <span className="g-label">{g.label}</span>
                </span>
                <span className="n">
                  {g.blurb} Reads as {READ_TEXT[o.read]} ({pctDelta(o.change)} vs. the Street): {pctDelta(Math.exp(o.move) - 1)} on the stock today.
                </span>
              </button>
            );
          })}
        </section>
        <section className="answers" aria-label="Tone">
          <h2>Tone</h2>
          <div className="tone-row">
            {TONES.map((t) => (
              <button key={t.id} className="tone" aria-pressed={tone === t.id} onClick={() => setTone(t.id)} data-testid={`tone-${t.id}`}>
                {t.label}
              </button>
            ))}
          </div>
          <p className="call-help">{TONES.find((t) => t.id === tone)!.blurb}</p>
        </section>
        <div className="spacer" />
        <div className="call-foot">
          <CredMeter value={cred} delta={credDelta} />
          <button
            className="btn btn-light"
            style={{ width: '100%', marginTop: 12 }}
            data-testid="open-line"
            onClick={() => (questions.length ? setStep({ kind: 'question', i: 0 }) : finish([]))}
          >
            Open the line for questions
          </button>
        </div>
      </>
    );
  }

  const question = questions[step.i]!;
  const a = ANALYSTS[question.analyst];
  const last = step.i === questions.length - 1;
  return (
    <>
      {header}
      <section className="analyst">
        <div className="analyst-id">
          <div className="avatar" aria-hidden="true">
            {a.initials}
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>
              {a.name}, {a.firm}
            </div>
            <div className="small" style={{ color: 'var(--night-muted)' }}>
              {a.stance}
            </div>
          </div>
        </div>
        <p className="analyst-q" data-testid="analyst-q">
          {question.text}
        </p>
      </section>

      {step.answered ? (
        <section className="answers" aria-live="polite">
          <h2>You said</h2>
          <div className="answer said">
            <span className="a">{step.answered.label}</span>
          </div>
          <p className="analyst-reply">
            <strong>{a.name.split(' ')[0]}:</strong> “{step.answered.reply}”
          </p>
          <Effects a={step.answered} />
        </section>
      ) : (
        <section className="answers">
          <h2>Your answer</h2>
          {question.answers.map((ans) => (
            <button
              key={ans.kind}
              className="answer"
              data-testid="answer"
              data-kind={ans.kind}
              onClick={() => {
                setAnswers([...answers, logAnswer(question, ans)]);
                setStep({ kind: 'question', i: step.i, answered: ans });
              }}
            >
              <span className="a">{ans.kind === 'spin' || ans.kind === 'promise' ? `“${ans.label}”` : ans.label}</span>
              <span className={`n ${ans.kind}`}>{ans.note}</span>
            </button>
          ))}
        </section>
      )}

      <div className="spacer" />
      <div className="call-foot">
        <CredMeter value={cred} delta={credDelta} />
        {step.answered ? (
          <button
            className="btn btn-light"
            style={{ width: '100%', marginTop: 12 }}
            data-testid="call-next"
            onClick={() => (last ? finish(answers) : setStep({ kind: 'question', i: step.i + 1 }))}
          >
            {last ? 'Close the line' : 'Next question'}
          </button>
        ) : null}
      </div>
    </>
  );
}

/** How the call landed: the guide, the Street's read, the earnings-day move and credibility. */
export function CallWrap({ session, onNext }: { session: Session; onNext: () => void }) {
  const s = session;
  const w = callWrap(s);
  const q = s.quarter - 1;
  const total = w.surprise + w.guidance + w.call;
  const made = openCommitments(s).filter((x) => x.said.startsWith(quarterTag(q)));
  const rows: [string, number][] = [
    ['EPS surprise', w.surprise],
    [`Guidance, read as ${READ_TEXT[w.read as keyof typeof READ_TEXT] ?? 'held'}`, w.guidance],
    ['Your answers and tone', w.call],
  ];
  return (
    <>
      <header className="topbar">
        <div className="name">{quarterShort(q)} call: the line is closed</div>
        <div className="live">{COMPANY.ticker}</div>
      </header>
      <section className="call-numbers">
        <div>
          <div className="lbl">{quarterShort(s.quarter)} guidance</div>
          <div className="num" data-testid="wrap-guide">
            {dollars(w.nextGuidance)}
          </div>
        </div>
        <div>
          <div className="lbl">Earnings-day reaction</div>
          <div className={`num ${total >= 0 ? 'beat' : 'miss'}`} data-testid="wrap-move">
            {points(total)} pts
          </div>
        </div>
        <div className="wide">The rest of the quarter’s move (market, earnings power, luck) is on “What moved the stock”.</div>
      </section>
      <section className="answers">
        <h2>What the call did to the stock</h2>
        {rows.map(([label, v]) => (
          <div className="wrap-row" key={label}>
            <span>{label}</span>
            <strong className={v >= 0 ? 'beat' : 'miss'}>{points(v)}</strong>
          </div>
        ))}
        <h2 style={{ marginTop: 8 }}>Credibility</h2>
        <CredMeter value={w.credAfter} delta={w.credAfter - w.credBefore} />
        <p className="call-help">
          Was {credScore(w.credBefore)}. Beats and candor build it slowly, and above 85 slower still, with a little fading each quarter; misses, spin that gets caught and broken promises cost it fast. Higher credibility makes your guide move the stock more and keeps your multiple up.
        </p>
        {made.length ? (
          <>
            <h2 style={{ marginTop: 8 }}>On the record</h2>
            {made.map((m, i) => (
              <div className="wrap-row" key={i}>
                <span>{m.promise ? m.text : `Spin: ${m.text}`}</span>
                <span className="muted-night nowrap">{quarterTag(m.due)}</span>
              </div>
            ))}
          </>
        ) : null}
      </section>
      <div className="spacer" />
      <div className="call-foot">
        <button className="btn btn-light" style={{ width: '100%' }} onClick={onNext} data-testid="wrap-next">
          Your decisions at work
        </button>
      </div>
    </>
  );
}
