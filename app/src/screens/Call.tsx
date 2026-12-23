import { useMemo, useState } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, STREET } from '../../../game/session';
import { versus } from '../../../engine/street';
import { GUIDES, defaultCall, guideDef, guideFor, type CallLog, type GuideId } from '../../../game/call';
import { guidanceOutlook, guideVerdict, riskWord } from '../../../game/guidance';
import { ANALYSTS, callSummary, callWrap, credScore } from '../../../game/explain';
import { openCommitments } from '../../../game/promises';
import { capitalize, dollars, grade, money, pctDelta, points, quarterShort, quarterTag } from '../../../game/format';

const READ_TEXT = { raise: 'a raise', hold: 'held', cut: 'a cut' } as const;

/** Class names and words for a number against its bar: 1 beat, 0 in line, -1 short. */
const VERDICT: Record<number, string> = { 1: 'beat', 0: 'inline', [-1]: 'miss' };
const Verdict = ({ v }: { v: number }) => <span className={VERDICT[v]}>{v === 0 ? 'in line' : VERDICT[v]}</span>;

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

/**
 * Guidance (the call is guidance only for now; the analyst Q&A is switched off, see CALL_QA).
 * The screen gives you the data to guide from: your CFO's read of next quarter, the odds each guide
 * is beaten, what the Street already expects, the signals that move next quarter and your record.
 */
export function EarningsCall({ session, onFinish }: { session: Session; onFinish: (call: CallLog) => void }) {
  const s = session;
  const c = useMemo(() => callSummary(s), [s]);
  const o = useMemo(() => guidanceOutlook(s), [s]);
  const r = s.records.at(-1)!;
  const q = s.quarter - 1;
  const options = s.call?.options ?? [];
  const [guide, setGuide] = useState<GuideId>(guideFor(s.policy.sandbag));
  const cred = r.credibility;
  const verdict = guideVerdict(r);
  const credDelta = cred - r.credibilityBefore;
  const honeymoon = q < STREET.honeymoonQuarters && r.surprise < -0.01;
  const finish = () => onFinish({ ...defaultCall(guideDef(guide).sandbag), guide });

  return (
    <>
      <header className="topbar">
        <div className="name">{quarterShort(q)} results: set guidance</div>
        <div className="live">{COMPANY.ticker}</div>
      </header>
      <section className="call-numbers">
        <div>
          <div className="lbl">EPS vs. Street {dollars(c.consensus)}</div>
          <div className="num" data-testid="call-eps">
            {dollars(c.eps)} <Verdict v={c.vsStreet} />
          </div>
        </div>
        <div>
          <div className="lbl">Revenue vs. {money(c.revenueEstimate)}</div>
          <div className="num">
            {money(c.revenue)} <Verdict v={c.revenueInLine ? 0 : c.revenueBeat ? 1 : -1} />
          </div>
        </div>
        <div className="wide">
          You had guided {dollars(c.guidance)}: {c.vsGuide > 0 ? 'you beat your own guide' : c.vsGuide === 0 ? 'you hit your own guide exactly' : 'you fell short of your own guide'}.
          {verdict ? <span data-testid="guide-verdict"> {verdict}</span> : null}
          {honeymoon ? <span data-testid="honeymoon"> You’re new: this miss cost half the usual credibility.</span> : null}
        </div>
      </section>

      {o ? (
        <section className="answers" aria-label="Next quarter outlook" data-testid="outlook">
          <h2>{quarterShort(s.quarter)} outlook</h2>
          <div className="outlook-read">
            <div>
              <div className="lbl">
                {o.cfo.name === 'Acting CFO' ? 'Acting CFO' : `${o.cfo.name}, ${o.cfo.title}`} sees
              </div>
              <div className="num" data-testid="cfo-range">
                {dollars(o.cfo.lo)}–{dollars(o.cfo.hi)}
              </div>
              <div className="lbl">{o.cfo.confidence} confidence, most likely {dollars(o.cfo.mid)}</div>
            </div>
            <div>
              <div className="lbl">Street expects</div>
              <div className="num">{dollars(o.view)}</div>
              <div className="lbl">before your guide</div>
            </div>
          </div>
          {o.signals.map((x) => (
            <div className="signal" key={x.label}>
              <span className={`dot ${x.tone}`} aria-hidden="true" />
              <div>
                <div>
                  <strong>{x.label}:</strong> {x.value}
                </div>
                <div className="n">{x.note}</div>
              </div>
            </div>
          ))}
          {o.track.length ? (
            <table className="track" aria-label="Your record against your guides">
              <thead>
                <tr>
                  <th>Qtr</th>
                  <th>Guide</th>
                  <th>Street</th>
                  <th>Actual</th>
                </tr>
              </thead>
              <tbody>
                {o.track.map((t) => (
                  <tr key={t.quarter}>
                    <td>{quarterShort(t.quarter)}</td>
                    <td>{dollars(t.guide)}</td>
                    <td>{dollars(t.street)}</td>
                    <td className={VERDICT[versus(t.actual, t.street)]}>{dollars(t.actual)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
      ) : null}

      <section className="answers" aria-label="Guidance for next quarter">
        <h2>Guide {quarterShort(s.quarter)} at</h2>
        {options.map((opt) => {
          const g = GUIDES.find((x) => x.id === opt.id)!;
          const row = o?.rows.find((x) => x.id === opt.id);
          return (
            <button key={opt.id} className="answer guide-opt" aria-pressed={guide === opt.id} onClick={() => setGuide(opt.id)} data-testid={`guide-${opt.id}`}>
              <span className="a">
                {dollars(opt.nextGuidance)} <span className={`read ${opt.read}`}>{opt.read}</span>
                <span className="g-label">
                  {row ? `${riskWord(row.beatChance)}, ${g.label}` : capitalize(g.label)}
                </span>
              </span>
              <span className="guide-nums">
                {row ? (
                  <span>
                    <strong>{Math.round(row.beatChance * 100)}%</strong> chance you beat it
                  </span>
                ) : null}
                <span>
                  <strong className={opt.move > 0.0005 ? 'beat' : opt.move < -0.0005 ? 'miss' : ''}>{pctDelta(Math.exp(opt.move) - 1)}</strong> on the stock today
                </span>
              </span>
              {row ? <span className="n">{row.stake}</span> : null}
            </button>
          );
        })}
      </section>
      <div className="spacer" />
      <div className="call-foot">
        <CredMeter value={cred} delta={credDelta} />
        <p className="call-help">Beats at your usual guide build credibility slowly, and misses cost it fast. Raise and deliver, or warn before a weak quarter, and it jumps. Higher credibility keeps your multiple up.</p>
        <button className="btn btn-light" style={{ width: '100%', marginTop: 12 }} data-testid="open-line" onClick={finish}>
          Issue guidance
        </button>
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
  ];
  return (
    <>
      <header className="topbar">
        <div className="name">{quarterShort(q)} guidance is out</div>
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
        <h2>What the release did to the stock</h2>
        {rows.map(([label, v]) => (
          <div className="wrap-row" key={label}>
            <span>{label}</span>
            <strong className={v >= 0 ? 'beat' : 'miss'}>{points(v)}</strong>
          </div>
        ))}
        <h2 style={{ marginTop: 8 }}>Credibility</h2>
        <CredMeter value={w.credAfter} delta={w.credAfter - w.credBefore} />
        <p className="call-help">
          Was {credScore(w.credBefore)}. Beats build it slowly, and above 85 slower still, with a little fading each quarter; misses cost it fast. Higher credibility makes your guide move the stock more and keeps your multiple up.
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
