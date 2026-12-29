import { useEffect, useRef, useState } from 'react';
import { choose, report, serialize, deserialize, setAutoCash, setAutoStrategy, setCapital, setCheck, setOrders, setPlan, setPosture, setTeamOrders, startNextQuarter, type Session } from '../../game/session';
import type { Role } from '../../game/execs';
import { careerMoment, finishCareer, newCareer, retire, stay, takeJob } from '../../game/career';
import { lengthOf } from '../../game/length';
import { withLedger } from '../../game/ledger';
import { loadGame, saveGame } from './storage';
import { Nav, TeamContext, type Tab } from './components/bits';
import { Briefing } from './screens/Briefing';
import { Decision } from './screens/Decision';
import { BusinessResults, DecisionResults } from './screens/Results';
import { BoardResults } from './screens/BoardResults';
import { Year } from './screens/Year';
import { setAsk } from '../../game/board';
import { setGuide } from '../../game/yearguide';
import { BridgeScreen, GrowthResults } from './screens/Bridges';
import { Deck } from './screens/Deck';
import { UnitReview } from './screens/Units';
import { InvestorDay } from './screens/InvestorDay';
import { Deal } from './screens/Deal';
import { Launch } from './screens/Launch';
import { Trial } from './screens/Trial';
import { readyVenture } from '../../game/ventures';
import { setLaunch, setTrial } from '../../game/launch';
import { setDealPick } from '../../game/mna';
import { setDayPicks } from '../../game/investorday';
import { Strategy } from './screens/Strategy';
import { Capital } from './screens/Capital';
import { Plan } from './screens/Plan';
import { CompanyTab, DecisionsTab, StreetTab } from './screens/Tabs';
import { HirePresident } from './components/Presidents';
import { Board, CareerEnd, CareerPage } from './screens/Career';
import { Hire, TeamTab } from './screens/Team';
import { Markets } from './screens/Markets';
import { setBets } from '../../game/session';
import { Start, TenureReview } from './screens/StartEnd';
import { Offer } from './screens/Offer';
import { nextOffer } from '../../game/origins';

type View =
  | { kind: 'loading' }
  | { kind: 'start' }
  | { kind: 'offer' }
  | { kind: 'main'; tab: Tab }
  | { kind: 'decision'; cardId: string; from: Tab }
  | { kind: 'strategy'; from: Tab }
  | { kind: 'plan'; from: Tab }
  | { kind: 'capital'; from: Tab }
  | { kind: 'hire'; role: Role; from?: Tab }
  | { kind: 'president'; unitId: string }
  | { kind: 'career'; from: Tab }
  | { kind: 'board' }
  | { kind: 'review'; from: 'board' | 'end' }
  | { kind: 'year'; from: Tab }
  | { kind: 'judged' }
  | { kind: 'bridges' }
  | { kind: 'units'; from: Tab }
  | { kind: 'markets'; from: Tab }
  | { kind: 'day'; from: Tab }
  | { kind: 'deal'; from: Tab }
  | { kind: 'launch'; from: Tab }
  | { kind: 'deck' }
  | { kind: 'growth' }
  | { kind: 'business' }
  | { kind: 'decisions' }
  | { kind: 'end' };

interface HotApi {
  data?: { save?: string };
  snapshot?: (get: () => unknown) => void;
}
const hot = (): HotApi | undefined => (globalThis as { claude?: { hot?: HotApi } }).claude?.hot;

function freshSeed(): number {
  const fromUrl = Number(new URLSearchParams(location.search).get('seed'));
  if (Number.isInteger(fromUrl) && fromUrl > 0) return fromUrl;
  return 1 + Math.floor(Math.random() * 2 ** 30);
}

/** The earnings slides are waiting for Alex's OK: until then they only show with ?deck in the address. */
const firstResults = (): View => ({ kind: new URLSearchParams(location.search).has('deck') ? 'deck' : 'growth' });

/** Where a saved game picks up. */
function resumeView(s: Session): View {
  if (s.phase === 'ended') return { kind: 'end' };
  if (s.phase === 'results') return firstResults();
  return { kind: 'main', tab: 'briefing' };
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [saved, setSaved] = useState<Session | null>(null);
  const [view, setView] = useState<View>({ kind: 'loading' });
  const latest = useRef<Session | null>(null);
  /** The job on offer: nothing is saved until you take it. */
  const [offer, setOffer] = useState<Session | null>(null);

  useEffect(() => {
    hot()?.snapshot?.(() => ({ save: latest.current ? serialize(latest.current) : undefined }));
    void loadGame().then((s) => {
      const fromHot = hot()?.data?.save ? deserialize(hot()!.data!.save!) : null;
      const found = s ?? fromHot;
      setSaved(found);
      // A finished tenure reopens on its review, until a new game starts.
      if (found?.phase === 'ended') {
        latest.current = found;
        setSession(found);
        setView({ kind: 'end' });
      } else setView({ kind: 'start' });
    });
  }, []);

  const update = (s: Session) => {
    latest.current = s;
    setSession(s);
    void saveGame(s);
  };

  const go = (v: View) => {
    setView(v);
    window.scrollTo(0, 0);
  };

  if (view.kind === 'loading') return <div className="screen" aria-busy="true" />;

  if (view.kind === 'offer' && offer) {
    return (
      <div className="screen">
        <Offer
          session={offer}
          onBack={() => go({ kind: 'start' })}
          onAnother={() => {
            setOffer(newCareer(nextOffer(offer.seed)));
            window.scrollTo(0, 0);
          }}
          onAccept={() => {
            update(offer);
            setOffer(null);
            go({ kind: 'main', tab: 'briefing' });
          }}
        />
      </div>
    );
  }

  if (view.kind === 'start' || !session) {
    return (
      <div className="screen">
        <Start
          saved={saved}
          onContinue={() => {
            if (!saved) return;
            update(saved);
            go(resumeView(saved));
          }}
          onNew={() => {
            setOffer(newCareer(freshSeed()));
            go({ kind: 'offer' });
          }}
        />
      </div>
    );
  }

  const s = session;
  const newGame = () => {
    // The last tenure review stays until the next game's first save replaces it.
    const keep = s.phase === 'ended' ? s : null;
    if (!keep) void saveGame(null);
    setSaved(keep);
    setSession(null);
    latest.current = null;
    go({ kind: 'start' });
  };
  /** The next quarter, the next job, or the end. */
  const begin = (next: Session) => {
    update(next);
    go(next.phase === 'ended' ? { kind: 'end' } : { kind: 'main', tab: 'briefing' });
  };
  const closeTheQuarter = () => {
    update(withLedger(report(s)));
    go(firstResults());
  };

  return <TeamContext.Provider value={s.team}>{screen()}</TeamContext.Provider>;

  function screen() {
  switch (view.kind) {
    case 'hire':
      return (
        <div className="screen">
          <Hire
            session={s}
            role={view.role}
            onBack={() => go({ kind: 'main', tab: view.from ?? 'team' })}
            onPick={(id) => {
              const hire = { ...s.teamOrders.hire };
              if (id) hire[view.role] = id;
              else delete hire[view.role];
              update(setTeamOrders(s, { ...s.teamOrders, hire, fire: s.teamOrders.fire.filter((r) => r !== view.role) }));
              go({ kind: 'main', tab: view.from ?? 'team' });
            }}
          />
        </div>
      );
    case 'decision':
      return (
        <div className="screen">
          <Decision
            key={view.cardId}
            session={s}
            cardId={view.cardId}
            onBack={() => go({ kind: 'main', tab: view.from })}
            onChoose={(choice) => {
              update(choose(s, view.cardId, choice));
              go({ kind: 'main', tab: view.from });
            }}
          />
        </div>
      );
    case 'year':
      return (
        <div className="screen">
          <Year session={s} onBack={() => go({ kind: 'main', tab: view.from })} onAsk={(id, a) => update(setAsk(s, id, a))} onGuide={(p) => update(setGuide(s, p))} />
        </div>
      );
    case 'bridges':
      return (
        <div className="screen">
          <BridgeScreen session={s} onBack={() => go({ kind: 'main', tab: 'company' })} />
        </div>
      );
    case 'units':
      return (
        <div className="screen">
          <UnitReview session={s} onBack={() => go({ kind: 'main', tab: view.from })} onSet={(id, p) => update(setPosture(s, id, p))} onSession={update} />
        </div>
      );
    case 'markets':
      return (
        <div className="screen">
          <Markets
            session={s}
            onBack={() => go({ kind: 'main', tab: view.from })}
            onSet={(bets) => {
              update(setBets(s, bets));
              go({ kind: 'main', tab: view.from });
            }}
          />
        </div>
      );
    case 'day':
      return (
        <div className="screen">
          <InvestorDay session={s} onBack={() => go({ kind: 'main', tab: view.from })} onSet={(picks) => update(setDayPicks(s, picks))} />
        </div>
      );
    case 'deal':
      return (
        <div className="screen">
          <Deal
            session={s}
            onBack={() => go({ kind: 'main', tab: view.from })}
            onPick={(p) => {
              update(setDealPick(s, p));
              go({ kind: 'main', tab: view.from });
            }}
          />
        </div>
      );
    case 'launch':
      // A venture has one screen at a time: when to hold its trial, or how to launch it.
      if (!readyVenture(s))
        return (
          <div className="screen">
            <Trial
              session={s}
              onBack={() => go({ kind: 'main', tab: view.from })}
              onPick={(when) => {
                update(setTrial(s, when));
                go({ kind: 'main', tab: view.from });
              }}
            />
          </div>
        );
      return (
        <div className="screen">
          <Launch
            session={s}
            onBack={() => go({ kind: 'main', tab: view.from })}
            onPick={(how) => {
              update(setLaunch(s, how));
              go({ kind: 'main', tab: view.from });
            }}
          />
        </div>
      );
    case 'strategy':
      return (
        <div className="screen">
          <Strategy session={s} onBack={() => go({ kind: 'main', tab: view.from })} onOrders={(o) => update(setOrders(s, o))} />
        </div>
      );
    case 'plan':
      return (
        <div className="screen">
          <Plan
            session={s}
            onBack={() => go({ kind: 'main', tab: view.from })}
            onLock={(p) => {
              update(setPlan(s, p));
              go({ kind: 'main', tab: view.from });
            }}
          />
        </div>
      );
    case 'capital':
      return (
        <div className="screen">
          <Capital
            session={s}
            onBack={() => go({ kind: 'main', tab: view.from })}
            onCheck={(c) => update(setCheck(s, c))}
            onSet={(p) => {
              update(setCapital(s, p));
              go({ kind: 'main', tab: view.from });
            }}
          />
        </div>
      );
    case 'deck':
      return <Deck session={s} onDone={() => go({ kind: 'growth' })} />;
    case 'growth':
      return (
        <div className="screen">
          <GrowthResults session={s} onNext={() => go({ kind: 'business' })} />
        </div>
      );
    case 'business':
      return (
        <div className="screen">
          <BusinessResults session={s} onNext={() => go({ kind: 'decisions' })} />
        </div>
      );
    case 'decisions':
      return (
        <div className="screen">
          <DecisionResults session={s} onNext={() => go({ kind: 'judged' })} />
        </div>
      );
    case 'judged':
      return (
        <div className="screen">
          <BoardResults
            session={s}
            onNext={() => {
              if (s.career && s.quarter >= lengthOf(s)) return begin(finishCareer(s));
              if (careerMoment(s)) return go({ kind: 'board' });
              begin(startNextQuarter(s));
            }}
          />
        </div>
      );
    case 'end':
      return (
        <div className="screen">
          {s.career ? <CareerEnd session={s} onNew={newGame} onReview={() => go({ kind: 'review', from: 'end' })} /> : <TenureReview session={s} onNew={newGame} />}
        </div>
      );
    case 'review':
      return (
        <div className="screen">
          <TenureReview session={s} onNew={newGame} onBack={() => go({ kind: view.from })} />
        </div>
      );
    case 'board':
      return (
        <div className="screen">
          <Board session={s} onStay={() => begin(stay(s))} onTake={(id) => begin(takeJob(s, id))} onRetire={() => begin(retire(s))} onReview={() => go({ kind: 'review', from: 'board' })} />
        </div>
      );
    case 'career':
      return (
        <div className="screen">
          <CareerPage session={s} onBack={() => go({ kind: 'main', tab: view.from })} />
        </div>
      );
    case 'president':
      return (
        <div className="screen">
          <HirePresident
            session={s}
            unitId={view.unitId}
            onBack={() => go({ kind: 'main', tab: 'team' })}
            onPick={(id) => {
              const { [view.unitId]: _, ...gp } = s.teamOrders.gp ?? {};
              update(setTeamOrders(s, { ...s.teamOrders, gp: id ? { ...gp, [view.unitId]: id } : gp }));
              go({ kind: 'main', tab: 'team' });
            }}
          />
        </div>
      );
    case 'main': {
      const open = (cardId: string) => go({ kind: 'decision', cardId, from: view.tab });
      const openStrategy = () => go({ kind: 'strategy', from: view.tab });
      const openPlan = () => go({ kind: 'plan', from: view.tab });
      const openCapital = () => go({ kind: 'capital', from: view.tab });
      const check = (c: Session['capitalCheck']) => update(setCheck(s, c));
      const openUnits = () => go({ kind: 'units', from: view.tab });
      const openDeal = () => go({ kind: 'deal', from: view.tab });
      const openLaunch = () => go({ kind: 'launch', from: view.tab });
      const openMarkets = () => go({ kind: 'markets', from: view.tab });
      const openYear = () => go({ kind: 'year', from: view.tab });
      const guide = (p: Parameters<typeof setGuide>[1]) => update(setGuide(s, p));
      const openDay = () => go({ kind: 'day', from: view.tab });
      return (
        <div className="screen">
          {view.tab === 'briefing' && <Briefing session={s} onHire={(role) => go({ kind: 'hire', role, from: 'briefing' })} onOpenCard={open} onOpenStrategy={openStrategy} onOpenPlan={openPlan} onOpenUnits={openUnits} onOpenDay={openDay} onOpenDeal={openDeal} onOpenLaunch={openLaunch} onOpenCapital={openCapital} onOpenMarkets={openMarkets} onOpenCareer={() => go({ kind: 'career', from: view.tab })} onCheck={check} onOpenYear={openYear} onGuide={guide} onClose={closeTheQuarter} />}
          {view.tab === 'decisions' && <DecisionsTab session={s} onOpenCard={open} onOpenStrategy={openStrategy} onOpenPlan={openPlan} onOpenUnits={openUnits} onOpenDay={openDay} onOpenDeal={openDeal} onOpenLaunch={openLaunch} onOpenCapital={openCapital} onOpenMarkets={openMarkets} onCheck={check} onOpenYear={openYear} onGuide={guide} />}
          {view.tab === 'company' && <CompanyTab session={s} onOpenUnits={openUnits} onOpenBridges={() => go({ kind: 'bridges' })} />}
          {view.tab === 'street' && <StreetTab session={s} />}
          {view.tab === 'team' && (
            <TeamTab
              session={s}
              onOrders={(o) => update(setTeamOrders(s, o))}
              onAutoStrategy={(on) => update(setAutoStrategy(s, on))}
              onAutoCash={(on) => update(setAutoCash(s, on))}
              onHire={(role) => go({ kind: 'hire', role })}
              onHirePresident={(unitId) => go({ kind: 'president', unitId })}
              onNewGame={newGame}
            />
          )}
          <div className="spacer" />
          <Nav tab={view.tab} onTab={(tab) => go({ kind: 'main', tab })} />
        </div>
      );
    }
  }
  }
}
