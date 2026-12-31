/** Activists and bids (game/campaign.ts): the exposure meter, the fund or buyer on a decision, how holders lean, and how a quarter of it went. */
import { useMemo } from 'react';
import { BARS, FIRMS, FUNDS, type Style } from '../../../data/campaigns';
import { isRivalBuyer, nameOf, pledgeRead, shortNameOf, type Block, type CampEvent, type CampCard } from '../../../game/campaign';
import { campMeans, meritRead, voteRead, worthRead } from '../../../game/campaigncards';
import type { CardView } from '../../../game/cards';
import { exposure } from '../../../game/exposure';
import { ROLE_INFO, firstName } from '../../../game/execs';
import type { CardRead } from '../../../game/forecasts';
import { dollars, dollarsDelta, multiple, pct, pctDelta, quarterShort } from '../../../game/format';
import type { Quote } from '../../../game/quotes';
import type { CardState, Session } from '../../../game/session';
import { ExecAvatar, Fold, Row } from './bits';

const LEVEL_TONE = { Low: 'gain', Some: '', High: 'loss' } as const;

/** How exposed you are to an activist or a bid, why, and what would lower it. */
export function Exposed({ session: s }: { session: Session }) {
  const x = useMemo(() => exposure(s), [s]);
  const band = x.level === 'High' ? 'low' : x.level === 'Some' ? 'mid' : 'high';
  const top = x.reasons[0];
  const now = s.camp;
  const here = now ? (now.side === 'bid' ? `${shortNameOf(now.who)} has already bid for you` : `${shortNameOf(now.who)} is already here`) : '';
  return (
    <Fold title="How exposed are you?" note={here ? `${here}. This is how open you are to the next one` : x.safe ? 'Activists give a new CEO a year' : top ? `To activists and bids. Most of all: ${top.label.charAt(0).toLowerCase() + top.label.slice(1)}` : 'To activists and bids. No weak spots right now'} value={x.level} tone={LEVEL_TONE[x.level]} testid="exposed-fold">
      <div className="exposed">
        <div className="meter" role="img" aria-label={`Exposure ${x.score} of 100. From ${BARS.high}, it is high.`}>
          <div className="meter-track">
            <span className={`meter-fill ${band}`} style={{ width: `${Math.max(1, x.score)}%` }} />
            <span className="meter-line" style={{ left: `${BARS.some}%` }} />
            <span className="meter-line" style={{ left: `${BARS.high}%` }} />
          </div>
          <div className="meter-legend zones" aria-hidden="true">
            <span style={{ left: `${BARS.some / 2}%` }}>Low</span>
            <span style={{ left: `${(BARS.some + BARS.high) / 2}%` }}>Some</span>
            <span style={{ left: `${(BARS.high + 100) / 2}%` }}>High</span>
          </div>
        </div>
        {x.reasons.slice(0, 3).map((w) => (
          <div className="weak" key={w.id} data-testid="weak-spot" data-id={w.id}>
            <div className="weak-top">
              <strong>{w.label}</strong>
              <span className="muted">+{w.points}</span>
            </div>
            <p className="small">{w.text}</p>
            <p className="small muted">To lower it: {w.fix.charAt(0).toLowerCase() + w.fix.slice(1)}</p>
          </div>
        ))}
        <p className="small muted">{x.reasons.length ? `${x.score} of 100${x.reasons.length > 3 ? `, with ${x.reasons.length - 3} smaller reason${x.reasons.length > 4 ? 's' : ''}` : ''}. The higher it is, the likelier someone comes for you.` : 'Keep the stock with your rivals’ and your margins up, and nobody has a case.'}</p>
      </div>
    </Fold>
  );
}

/** While a promise is being measured there is no card, so the briefing says where it stands. */
export function PromiseStrip({ session: s }: { session: Session }) {
  const c = s.camp;
  if (!c || c.step !== 'watch' || !c.pledge) return null;
  const r = pledgeRead(s, c.pledge);
  const last = c.pledge.until === s.quarter;
  return (
    <section className={`camp-strip${r.ok ? '' : ' late'}`} data-testid="camp-strip" aria-label={`Your promise to ${shortNameOf(c.who)}`}>
      <strong>Your promise to {shortNameOf(c.who)}</strong>
      <p>
        {c.pledge.text}.{r.now ? ` ${r.now}.` : ''}
      </p>
      <p className="small muted">{last ? 'It is checked with this quarter’s results' : `It is checked in ${quarterShort(c.pledge.until)}`}. Break it, and your holders vote.{c.pledge.style === 'buyback' ? ' Small bolt-on buys by a program don’t count.' : ''}</p>
    </section>
  );
}

/** How each group of holders leans, as bars that add up to the vote. */
export function Holders({ blocks, against, side, done }: { blocks: Block[]; against: number; side: 'activist' | 'bid'; done?: boolean }) {
  const no = side === 'bid' ? 'To sell' : 'Against you';
  return (
    <div className="holders" data-testid="holders">
      {blocks.map((b) => (
        <div className="holder" key={b.id}>
          <div className="holder-top">
            <span>
              <strong>{b.label}</strong> <span className="small muted">{pct(b.share, 0)} of votes</span>
            </span>
            <strong className={b.against > 0.5 ? 'loss' : 'gain'}>{b.against > 0.5 ? `${pct(b.against, 0)} ${no.toLowerCase()}` : `${pct(1 - b.against, 0)} for you`}</strong>
          </div>
          <div className="holder-bar" aria-hidden="true">
            <i style={{ width: `${100 * (1 - b.against)}%` }} />
          </div>
          {done ? null : <div className="small muted">{b.why}</div>}
        </div>
      ))}
      <div className="holder total">
        <div className="holder-top">
          <strong>{done ? 'The count' : 'If they voted today'}</strong>
          <strong>
            {pct(1 - against, 0)} for you, {pct(against, 0)} {no.toLowerCase()}
          </strong>
        </div>
        <div className="holder-bar half" aria-hidden="true">
          <i style={{ width: `${100 * (1 - against)}%` }} />
        </div>
      </div>
    </div>
  );
}

function Facts({ s, c }: { s: Session; c: CampCard }) {
  if (c.side === 'bid') {
    const o = c.offer!;
    const w = worthRead(s, c);
    return (
      <section className="impact" aria-label="The offer" data-testid="camp-facts">
        <Row label="They offer">{dollars(o.price)} a share</Row>
        <Row label="The stock today">
          {dollars(c.price)} <span className="muted">({pctDelta(o.price / c.price - 1, 0)})</span>
        </Row>
        <Row label={`Worth without a bid, ${firstName(w.exec)} says`}>
          {dollars(w.lo)} to {dollars(w.hi)}
        </Row>
        <p className="small muted camp-about">{isRivalBuyer(c.who) ? `${nameOf(c.who)} makes what you make. It would close what overlaps.` : FIRMS[c.who]?.about}</p>
      </section>
    );
  }
  const m = meritRead(s, c);
  const fund = FUNDS[c.who as Style];
  return (
    <section className="impact" aria-label="The fund" data-testid="camp-facts">
      <Row label={`Are they right? ${firstName(m.exec)} says`}>{m.text}</Row>
      <p className="small muted camp-about">{fund.about}</p>
    </section>
  );
}

/** The part of the decision screen that is about a fund or a bid: who, what each answer means, how holders lean, and what the team says. */
export function CampaignDecision({ session: s, card, view: v, read, quotes, selected, answers }: { session: Session; card: CardState; view: CardView; read: CardRead; quotes: Quote[]; selected: string; answers: React.ReactNode }) {
  const c = card.camp!;
  const vote = voteRead(s, c);
  const o = read.lead.options[selected];
  const name = (id: string) => (id === 'pass' ? v.passLabel : (v.options.find((x) => x.id === id)?.label ?? id));
  const voices = [read.lead, read.second, read.president].filter((x): x is NonNullable<typeof x> => !!x);
  const split = new Set(voices.map((x) => x.pick)).size > 1;
  const showVotes = c.side === 'activist' || c.step === 'vote';
  return (
    <>
      <Facts s={s} c={c} />
      {answers}
      <section className="impact" aria-label="What it means" data-testid="camp-means">
        {campMeans(s, card, selected).map((m) => (
          <Row label={m.label} key={m.label}>
            <span className={`wraps ${m.tone ?? ''}`}>{m.value}</span>
          </Row>
        ))}
        {o && c.side === 'activist' ? (
          <>
            {Math.abs(o.eps.mid) >= 0.005 ? (
              <Row label="EPS, next 4 quarters">
                <span className={o.eps.lo > 0.004 ? 'gain' : o.eps.hi < -0.004 ? 'loss' : ''}>
                  {dollarsDelta(o.eps.lo)} to {dollarsDelta(o.eps.hi)}
                </span>
              </Row>
            ) : null}
            {Math.abs(o.leverage.mid - o.leveragePass) >= 0.05 ? (
              <Row label="Debt / EBITDA in a year">
                {multiple(o.leverage.mid)} <span className="muted">({multiple(o.leveragePass)} if you don’t)</span>
              </Row>
            ) : null}
          </>
        ) : null}
      </section>
      <section className="recs" aria-label="Recommendations" data-testid="recs">
        <h2>{split ? 'Your team disagrees' : `Your team says: ${name(voices[0]!.pick)}`}</h2>
        {voices.map((x, i) => (
          <div className="rec" key={`${x.exec.id}`}>
            <div className="rec-top">
              <ExecAvatar e={x.exec} size={28} />
              <span>
                <strong>{x === read.president ? x.exec.name : firstName(x.exec)}</strong> <span className="muted">{x === read.president ? 'Group president' : x.exec.interim ? '' : ROLE_INFO[x.exec.role].title}</span>
              </span>
              <span className="rec-pick">{name(x.pick)}</span>
            </div>
            <div className="rec-quote" data-testid="rec-quote">
              {quotes[i]?.text}
            </div>
          </div>
        ))}
      </section>
      {showVotes ? (
        <section className="block" aria-label="How your holders lean">
          <Fold title={c.step === 'vote' ? 'How your holders lean' : 'If it came to a vote'} note={`${firstName(vote.exec)} puts the odds ${c.side === 'bid' ? 'they sell' : 'you lose'} at`} value={vote.lo === vote.hi ? pct(vote.lo, 0) : `${Math.round(100 * vote.lo)}–${pct(vote.hi, 0)}`} tone={vote.mid > 0.5 ? 'loss' : ''} open={c.step === 'vote'} testid="holders-fold">
            <Holders blocks={c.blocks} against={c.against} side={c.side} />
          </Fold>
        </section>
      ) : null}
      <p className="small muted camp-leave">
        Leave it undecided and {firstName(read.lead.exec)} makes the call{c.side === 'bid' ? '. Only you can sell the company' : ''}.
      </p>
    </>
  );
}

/** How the quarter went with them, on the reaction page. */
export function CampaignPart({ event: e }: { event: CampEvent }) {
  return (
    <section className="react-part camp-part" aria-label={nameOf(e.who)} data-testid="camp-part">
      <h2 className={e.tone === 'bad' ? 'loss' : ''}>{e.title}</h2>
      <p>{e.text}</p>
      {e.vote ? <Holders blocks={e.vote.blocks} against={e.vote.against} side={e.side} done /> : null}
    </section>
  );
}
