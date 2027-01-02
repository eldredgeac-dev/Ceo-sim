import { useState, type CSSProperties } from 'react';
import { lengthOf, type Session } from '../../../game/session';
import {
  CAREER_QUARTERS,
  JOB_END,
  RENEW_BAR,
  boardView,
  careerMoment,
  careerReturn,
  careerView,
  follower,
  grantValue,
  jobLine,
  offerFacts,
  renewal,
  retire,
  salePay,
  served,
  unvested,
  type Contract,
  type JobOffer,
} from '../../../game/career';
import { nameOf } from '../../../game/campaign';
import { ROLE_INFO, firstName } from '../../../game/execs';
import { dollars, dollarsDelta, money, pct, quarterShort, salary, span } from '../../../game/format';
import { rivalSpec } from '../../../game/rivals';
import { shortOf } from '../../../game/units';
import { Logo, brandOf } from '../brand';
import { Icon, Row } from '../components/bits';
import { Became, Me } from './Me';
import { WARN_BAR, boardLine, probationText } from '../../../game/board';
import { GoalTable, Meter, Points } from '../components/BoardBits';

const Terms = ({ c }: { c: Contract }) => (
  <>
    <Row label="Contract">{span(c.until - c.from)}</Row>
    <Row label="Salary and bonus">{salary(c.cash)} a year</Row>
    <Row label="Stock, if you see it through">{money(grantValue(c))} at today’s price</Row>
  </>
);

function Offer({ session, o, forfeits, onTake }: { session: Session; o: JobOffer; forfeits: boolean; onTake: () => void }) {
  const [sure, setSure] = useState(false);
  const spec = rivalSpec(o.rivalId);
  const brand = brandOf(spec);
  const rival = session.rivals.find((r) => r.id === o.rivalId)!;
  const units = rival.state.units.filter((u) => !u.gone).sort((a, b) => b.quarterlyRevenue - a.quarterlyRevenue);
  const all = units.reduce((a, u) => a + u.quarterlyRevenue, 0);
  const facts = offerFacts(o).join(', ');
  return (
    <section className="panel offer" data-testid="job-offer" aria-label={spec.name} style={{ '--brand': brand.brand } as CSSProperties}>
      <div className="offer-head">
        <h3>
          <Logo brand={brand} size={40} />
        </h3>
      </div>
      <p>{o.why}</p>
      <p className="small muted">{facts.charAt(0).toUpperCase() + facts.slice(1)}. Sells {units.map((u) => `${shortOf(u.id)} (${Math.round((100 * u.quarterlyRevenue) / all)}%)`).join(', ')}.</p>
      <Terms c={o.contract} />
      {o.signing ? <Row label="To sign, toward the stock you leave behind">{money(o.signing)}</Row> : null}
      <button className={`btn ${sure ? 'btn-primary' : 'btn-outline'}`} onClick={() => (sure ? onTake() : setSure(true))} data-testid="take-job">
        {sure ? `Tap again to leave for ${spec.short}` : `Take the job at ${spec.short}`}
      </button>
      {sure ? (
        <p className="small muted">
          You can’t come back from this. {forfeits ? 'You break your contract and lose its stock. ' : ''}{spec.short} becomes your company as it stands, and {session.state.config.ticker} becomes a rival.
        </p>
      ) : null}
    </section>
  );
}

/** A year-end when your own job is the decision: the contract is up, a rival is calling, or both. */
export function Board({ session, onStay, onTake, onRetire, onReview }: { session: Session; onStay: () => void; onTake: (rivalId: string) => void; onRetire: () => void; onReview: () => void }) {
  const [sure, setSure] = useState(false);
  const s = session;
  const m = careerMoment(s)!;
  const { board, offers, due } = m;
  const out = due && !board.renews;
  const deal = due && board.renews ? renewal(s) : null;
  const ticker = s.state.config.ticker;
  const friend = offers.length ? follower(s) : null;
  const calling = offers.map((o) => rivalSpec(o.rivalId).short).join(' and ');
  const left = lengthOf(s) - s.quarter;
  const before = s.history.at(-1)?.cards.find((c) => c.camp)?.camp?.offer?.before ?? s.sold?.close ?? 1;
  const wait = board.fired ? (4 - (s.quarter % 4)) % 4 : 0;
  return (
    <>
      <header className="topbar">
        <div className="name">{board.sold ? 'The company is sold' : board.fired ? 'You are out' : due ? 'Your contract is up' : 'A call about a job'}</div>
        <div className="when">Career year {Math.ceil((s.career!.before + s.quarter) / 4)} of {CAREER_QUARTERS / 4}</div>
      </header>
      <div className="page board">
        <h1 data-testid="board-verdict">{board.sold ? `${s.state.config.name} belongs to ${nameOf(s.sold!.buyer)}` : board.fired ? 'You lost your job' : out ? 'The board lets you go' : due ? 'The board wants you to stay' : `${calling} ${offers.length > 1 ? 'want' : 'wants'} you`}</h1>
        <p>
          {board.sold
            ? `Your holders get ${dollars(s.sold!.price)} a share, ${pct(Math.abs(s.sold!.price / before - 1), 0)} ${s.sold!.price >= before ? 'above' : 'below'} the price before the bid${s.sold!.willing ? '' : ', and they sold against your advice'}. Your job here is over.${offers.length ? ` ${calling} ${offers.length > 1 ? 'want' : 'wants'} you next.` : ' Nobody is offering you another company, so your career ends here.'}`
            : board.fired
            ? `${s.state.config.name} ended your contract${board.left > 0 ? ` ${span(board.left)} early` : ''}. You keep the ${Math.round(100 * served(s))}% of your stock you had earned. Being fired takes 10 points off your career score.${offers.length ? ` You can start somewhere else${wait ? ` in the new year, after ${wait === 1 ? 'a quarter' : `${wait} quarters`} out of work` : ''}.` : ' Nobody is calling.'}`
            : out
            ? `${board.stage === 'probation' ? 'You are on probation' : `The board’s confidence is ${board.confidence}, and a new contract takes ${RENEW_BAR}`}, so ${ticker} wants someone else. The stock you were granted is still yours.`
            : due
              ? `They offer you ${span(deal!.until - deal!.from)} more.${offers.length ? ` ${calling} ${offers.length > 1 ? 'are' : 'is'} calling too.` : ''}`
              : `Your contract at ${ticker} has ${span(board.left)} to run. Walk out and you lose the stock, and a little of your career score.`}
        </p>

        {board.sold ? (
          <section className="panel" aria-label="Your payout" data-testid="sale-pay">
            <Row label="Your payout, stock and salary">{money(salePay(s, s.sold!.price, s.sold!.close, s.sold!.willing))}</Row>
          </section>
        ) : null}
        {board.fired || board.sold ? null : (
          <section className="panel confidence" aria-label="Board confidence">
            <div className="confidence-head">
              <span>The board’s confidence in you</span>
              <strong>{board.confidence}</strong>
            </div>
            <Meter value={board.confidence} />
          </section>
        )}
        <button className="quiet-link" onClick={onReview} data-testid="job-review">
          What made your return, and which decisions did it. <span className="link">See the full review</span>
        </button>

        {!out ? (
          <section className="panel offer mine" data-testid="stay-offer">
            <h3>Stay at {s.state.config.name}</h3>
            {deal ? <Terms c={deal} /> : <p className="small muted">Your {salary(s.career!.contract.cash)} a year goes on, and your stock, worth {money(unvested(s))} today, is yours in {span(board.left)}.</p>}
            <button className="btn btn-primary" onClick={onStay} data-testid="stay">
              {deal ? `Sign for ${span(deal.until - deal.from)}` : 'Stay'}
            </button>
          </section>
        ) : null}

        {offers.length ? <h2>{board.sold ? 'Your next company' : out ? 'Who will still have you' : offers.length > 1 ? 'Your other choices' : 'Your other choice'}</h2> : null}
        {offers.map((o) => (
          <Offer key={o.rivalId} session={s} o={o} forfeits={!due} onTake={() => onTake(o.rivalId)} />
        ))}
        {friend ? <p className="small muted">{friend.name}, your {ROLE_INFO[friend.role].title}, would come with you.</p> : null}

        {due ? (
          <button className="btn btn-outline" onClick={() => (sure ? onRetire() : setSure(true))} data-testid="retire">
            {sure ? `Tap again to retire, ${span(left)} early` : `Retire now with a career score of ${careerView(retire(s)).score}`}
          </button>
        ) : null}
      </div>
    </>
  );
}

/** What $100 became, following you from job to job, and in the rivals. */
function Hundred({ you, peers }: { you: number; peers: number }) {
  const top = Math.max(you, peers, 100);
  return (
    <div className="panel hundred" data-testid="hundred">
      {(
        [
          ['With you', you, 'you'],
          ['In your rivals', peers, 'them'],
        ] as const
      ).map(([label, x, k]) => (
        <div className="hundred-row" key={k}>
          <span>{label}</span>
          <span className="hundred-track" aria-hidden="true">
            <span className={`hundred-fill ${k}`} style={{ width: `${(100 * x) / top}%` }} />
          </span>
          <strong>${Math.round(x).toLocaleString('en-US')}</strong>
        </div>
      ))}
    </div>
  );
}

function Resume({ session }: { session: Session }) {
  const v = careerView(session);
  const running = !session.career!.end;
  return (
    <div className="panel resume" data-testid="resume">
      {v.jobs.map((j, i) => (
        <div className="resume-job" key={i} data-testid="resume-job">
          <div className="resume-head">
            <strong>{j.company}</strong>
            <span className="small muted nowrap">{running && i === v.jobs.length - 1 ? 'Now' : span(j.quarters)}</span>
          </div>
          <div className="small">
            {j.quarters ? `${jobLine(j)}. ` : 'Just started. '}
            {running && i === v.jobs.length - 1 ? '' : <span className={j.end === 'fired' ? 'loss' : 'muted'}>{JOB_END[j.end]}.</span>}
          </div>
          {j.best ? <div className="small muted">Best call: {j.best.title} ({dollarsDelta(j.best.value)} a share)</div> : null}
          {j.worst ? <div className="small muted">Worst call: {j.worst.title} ({dollarsDelta(j.worst.value)} a share)</div> : null}
        </div>
      ))}
    </div>
  );
}

export type CareerPart = 'you' | 'board';
/** You and your career so far on one side, your board and contract on the other. From the briefing. */
export function CareerPage({ session, part: first = 'you', onBack }: { session: Session; part?: CareerPart; onBack: () => void }) {
  const [part, setPart] = useState<CareerPart>(session.ceoFile ? first : 'board');
  const s = session;
  const c = s.career!;
  const board = boardView(s)!;
  const r = careerReturn(s);
  const elapsed = c.before + s.quarter;
  const last = s.board!.log.at(-1);
  const history = (
    <>
      <h2>Your career so far</h2>
      <Resume session={s} />
      {r.quarters >= 4 ? (
        <>
          <h2>What $100 has become</h2>
          <Hundred you={100 * r.you} peers={100 * r.peers} />
        </>
      ) : null}
    </>
  );
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to briefing" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">
          Your career · year {Math.floor(elapsed / 4) + 1} of {CAREER_QUARTERS / 4}
        </div>
      </header>
      {s.ceoFile ? (
        <div className="block">
          <div className="segmented career-parts" role="group" aria-label="What to show">
            {(['you', 'board'] as const).map((x) => (
              <button key={x} className="seg" aria-pressed={part === x} onClick={() => setPart(x)} data-testid={`part-${x}`}>
                {x === 'you' ? 'You' : 'Board and contract'}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {part === 'you' ? (
        <div className="page board" data-testid="you-page">
          <Me session={s} />
          {history}
        </div>
      ) : (
      <div className="page board">
        <h1>{s.quarter === c.contract.from && !s.board!.log.length ? 'You just signed' : boardLine(s.board!)}</h1>
        <p>
          Your contract ends in {span(board.left)}. {s.quarter + board.left >= lengthOf(s) ? 'It is your last: after it you retire.' : `Then the board renews you if its confidence is ${RENEW_BAR} or more.`} It can fire you sooner: a warning under {WARN_BAR}, then probation, then out.
        </p>
        <section className="panel confidence" aria-label="Board confidence">
          <div className="confidence-head">
            <span>Confidence in you</span>
            <strong>{board.confidence}</strong>
          </div>
          <Meter value={board.confidence} />
          {s.board!.probation ? <p className="small">{probationText(s.board!.probation)}, or you are fired.</p> : null}
        </section>
        {last ? (
          <>
            {s.quarter % 4 ? (
              <>
                <h2>This year’s goals</h2>
                <GoalTable session={s} />
              </>
            ) : null}
            <h2>Last quarter</h2>
            <Points testid="board-points" start={last.from} startLabel={`Before ${quarterShort(last.quarter)}`} lines={last.lines} total={last.to} totalLabel="Confidence now" />
          </>
        ) : null}
        <h2>What you’re paid</h2>
        <div className="panel">
          <Terms c={c.contract} />
          <Row label="Paid out before this contract">{money(c.earned)}</Row>
        </div>
        {s.ceoFile ? null : history}
      </div>
      )}
    </>
  );
}

/** The end of a career: one score, and how you got there. */
export function CareerEnd({ session, onReview, onNew }: { session: Session; onReview: () => void; onNew: () => void }) {
  const v = careerView(session);
  return (
    <>
      <header className="topbar">
        <div className="name">Your career</div>
        <div className="when">{span(4 * v.years)}</div>
      </header>
      <section className="result">
        <div className="small muted">Career score, out of 100</div>
        <div className="score" data-testid="career-score">
          {v.score}
        </div>
        <h1 className="career-title">{v.title}</h1>
        <p className="story" data-testid="career-verdict">
          {v.verdict}
        </p>
      </section>
      <div className="page board">
        <h2>What $100 became</h2>
        <Hundred you={v.you} peers={v.peers} />
        <h2>Your résumé</h2>
        <Resume session={session} />
        <Became session={session} />
        <h2>How the score adds up</h2>
        <Points testid="career-points" start={45} startLabel="Every career starts at" lines={v.lines} total={v.score} totalLabel="Your score" />
        <div className="panel">
          <Row label="What you were paid">{money(v.earned)}</Row>
        </div>
      </div>
      <div className="btn-single stack">
        <button className="btn btn-primary" onClick={onNew} data-testid="play-again">
          Start a new career
        </button>
        <button className="btn btn-outline" onClick={onReview} data-testid="job-review">
          Review your last job at {session.state.config.ticker}
        </button>
      </div>
    </>
  );
}

export const contractLine = (s: Session): string => {
  const b = boardView(s)!;
  return s.quarter === s.career!.contract.from ? `Your contract runs ${span(b.left)}.` : `Your contract ends in ${span(b.left)}.`;
};
/** The person who came with you, for the welcome. */
export const cameAlong = (s: Session): string | null => {
  const e = s.career?.with && s.team.seats[s.career.with];
  return e ? `${firstName(e)} came with you as ${ROLE_INFO[e.role].title}` : null;
};
