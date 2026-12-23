import { useMemo, useState, useSyncExternalStore } from 'react';
import type { Session } from '../../../game/session';
import { COMPANY, STREET } from '../../../game/session';
import { versus } from '../../../engine/street';
import { GUIDES, defaultCall, guideDef, guideFor, type CallLog, type GuideId } from '../../../game/call';
import { guidanceOutlook, guideVerdict, riskWord, type Signal } from '../../../game/guidance';
import { credibilityChange } from '../../../game/credibility';
import { CredibilityCauses } from '../components/Credibility';
import { ANALYSTS, callSummary, credScore } from '../../../game/explain';
import { capitalize, dollars, grade, money, pctDelta, points, quarterShort } from '../../../game/format';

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

/** Is the phone unfolded? The same width as the two-column layout in styles.css. */
const WIDE = '(min-width: 700px)';
const useUnfolded = () =>
  useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', changed);
      return () => m.removeEventListener('change', changed);
    },
    () => window.matchMedia(WIDE).matches,
  );

const SignalLine = ({ x }: { x: Signal }) => (
  <div className="signal">
    <span className={`dot ${x.tone}`} aria-hidden="true" />
    <div>
      <div>
        <strong>{x.label}:</strong> {x.value}
      </div>
      <div className="n">{x.note}</div>
    </div>
  </div>
);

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
  const unfolded = useUnfolded();
  // Above the choices: the CFO's early read, and anything that argues for caution. The rest waits below.
  const urgent = o ? o.signals.filter((x) => x.label === 'Next quarter' || x.tone === 'bad') : [];
  const verdict = guideVerdict(r);
  const credDelta = (credScore(cred) - credScore(r.credibilityBefore)) / 100;
  const honeymoon = q < STREET.honeymoonQuarters && r.surprise < -0.01;
  const causes = useMemo(() => credibilityChange(s), [s]);
  const picked = options.find((x) => x.id === guide);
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
          The Street’s number is the one that counts. Your own guide was {dollars(c.guidance)}: {c.vsGuide > 0 ? 'you beat it' : c.vsGuide === 0 ? 'you hit it exactly' : 'you fell short of it'}.
          {verdict ? <span data-testid="guide-verdict"> {verdict}</span> : null}
          {honeymoon ? <span data-testid="honeymoon"> You’re new: this miss cost half the usual credibility.</span> : null}
        </div>
      </section>

      <div className="call-cols">
        {o ? (
          <section className="answers call-outlook" aria-label="Next quarter outlook" data-testid="outlook">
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
                <div className="lbl">Your plan</div>
                <div className="num" data-testid="plan-eps">{dollars(o.plan)}</div>
                <div className="lbl">with no surprises</div>
              </div>
              <div>
                <div className="lbl">Street expects</div>
                <div className="num">{dollars(o.view)}</div>
                <div className="lbl">before your guide</div>
              </div>
            </div>
            {urgent.map((x) => (
              <SignalLine key={x.label} x={x} />
            ))}
          </section>
        ) : null}

        <section className="answers call-guides" aria-label="Guidance for next quarter">
          <h2>Guide {quarterShort(s.quarter)} at</h2>
          <p className="call-help">The Street blends your guide with its own forecast, so its number can land a little off yours. You’re judged on the Street’s number.</p>
          {options.map((opt) => {
            const g = GUIDES.find((x) => x.id === opt.id)!;
            const row = o?.rows.find((x) => x.id === opt.id);
            return (
              <button key={opt.id} className="answer guide-opt" aria-pressed={guide === opt.id} onClick={() => setGuide(opt.id)} data-testid={`guide-${opt.id}`}>
                <span className="a">
                  {dollars(opt.nextGuidance)} <span className={`read ${opt.read}`}>{opt.read}</span>
                  <span className="g-label">
                    {row ? `${riskWord(row.streetChance)}, ${g.label}` : capitalize(g.label)}
                  </span>
                </span>
                <span className="guide-nums">
                  {row ? (
                    <span>
                      <strong>{Math.round(row.streetChance * 100)}%</strong> chance you meet the Street’s {dollars(row.street)}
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
        {o ? (
          <details className="answers call-behind" key={unfolded ? 'open' : 'closed'} open={unfolded} data-testid="behind">
            <summary>Orders, economy and your record</summary>
            <div className="behind-body">
            {o.signals.filter((x) => !urgent.includes(x)).map((x) => (
              <SignalLine key={x.label} x={x} />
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
            </div>
          </details>
        ) : null}
      </div>
      <div className="spacer" />
      <div className="call-foot">
        <CredMeter value={cred} delta={credDelta} />
        {causes ? <CredibilityCauses change={causes} /> : null}
        <p className="call-help">Beats at your usual guide build credibility slowly, and misses cost it fast. Raise and deliver, or warn before a weak quarter, and it jumps. Higher credibility keeps your multiple up.</p>
      </div>
      <div className="call-commit">
        <button className="btn btn-light" style={{ width: '100%' }} data-testid="open-line" onClick={finish}>
          {picked ? `Guide ${quarterShort(s.quarter)} at ${dollars(picked.nextGuidance)}` : 'Issue guidance'}
        </button>
      </div>
    </>
  );
}
