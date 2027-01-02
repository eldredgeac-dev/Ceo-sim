import { setStrategy } from '../../game/strategy';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { choose, report, serialize, setAutoCash, setAutoStrategy, setCapital, setCheck, setOrders, setPlan, setPosture, setTeamOrders, startNextQuarter, type Session } from '../../game/session';
import type { Role } from '../../game/execs';
import { careerMoment, finishCareer, newCareer, retire, stay, takeJob } from '../../game/career';
import { lengthOf } from '../../game/length';
import { withLedger } from '../../game/ledger';
import { loadGame, saveGame, type Slot } from './storage';
import { readSave } from '../../game/saves';
import { BrandContext, Nav, SavesContext, TeamContext, type Tab } from './components/bits';
import { Broken, Guard, Replace, Saves } from './screens/Saves';
import { Briefing } from './screens/Briefing';
import { Decision } from './screens/Decision';
import { BusinessResults, DecisionResults } from './screens/Results';
import { Reaction } from './screens/Reaction';
import { Year } from './screens/Year';
import { setAsk } from '../../game/board';
import { setGuide } from '../../game/yearguide';
import { BridgeScreen } from './screens/Bridges';
import { Rivals } from './screens/Rivals';
import { Costs } from './screens/Costs';
import { Deck } from './screens/Deck';
import { brandOf, wear } from './brand';
import { buildDeck, withDeck } from '../../game/deck';
import type { Openers } from './components/DecisionList';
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
import { MoveScreen } from './screens/Move';
import { chainFrom, put, withOrders, without, type Job } from '../../game/moves';
import { showFor } from '../../game/size';
import { Board, CareerEnd, CareerPage, type CareerPart } from './screens/Career';
import { Who } from './screens/Me';
import { setPerk } from '../../game/ceo';
import { Hire, TeamTab } from './screens/Team';
import { Markets } from './screens/Markets';
import { setBets } from '../../game/session';
import { Start, TenureReview } from './screens/StartEnd';
import { Offer } from './screens/Offer';
import { nextOffer, originFor } from '../../game/origins';

type View =
  | { kind: 'loading' }
  | { kind: 'start' }
  | { kind: 'who' }
  | { kind: 'offer' }
  | { kind: 'replace' }
  | { kind: 'saves'; from: Tab | 'start' }
  | { kind: 'broken' }
  | { kind: 'main'; tab: Tab }
  | { kind: 'decision'; cardId: string; from: Tab }
  | { kind: 'strategy'; from: Tab }
  | { kind: 'plan'; from: Tab }
  | { kind: 'capital'; from: Tab }
  | { kind: 'hire'; role: Role; from?: Tab }
  | { kind: 'president'; unitId: string }
  | { kind: 'move'; job: Job; id: string; from: Tab }
  | { kind: 'career'; from: Tab; part: CareerPart }
  | { kind: 'board' }
  | { kind: 'review'; from: 'board' | 'end' }
  | { kind: 'year'; from: Tab }
  | { kind: 'bridges' }
  | { kind: 'costs' }
  | { kind: 'rivals' }
  | { kind: 'units'; from: Tab }
  | { kind: 'markets'; from: Tab }
  | { kind: 'day'; from: Tab }
  | { kind: 'deal'; from: Tab }
  | { kind: 'launch'; from: Tab }
  | { kind: 'deck' }
  | { kind: 'pastDeck'; index: number }
  | { kind: 'reaction'; skipped: boolean }
  | { kind: 'numbers' }
  | { kind: 'choices'; from: 'reaction' | 'company' }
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

/** Where a saved game picks up. */
function resumeView(s: Session): View {
  if (s.phase === 'ended') return { kind: 'end' };
  if (s.phase === 'results') return { kind: 'deck' };
  return { kind: 'main', tab: 'briefing' };
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [saved, setSaved] = useState<Session | null>(null);
  const [view, setView] = useState<View>({ kind: 'loading' });
  const latest = useRef<Session | null>(null);
  /** The job on offer: nothing is saved until you take it. */
  const [offer, setOffer] = useState<Session | null>(null);
  /** The autosave an update could not open: set aside, never lost. */
  const [lost, setLost] = useState<Slot | null>(null);

  useEffect(() => {
    hot()?.snapshot?.(() => ({ save: latest.current ? serialize(latest.current) : undefined }));
    void loadGame().then(({ game, lost: gone }) => {
      const live = hot()?.data?.save ? readSave(hot()!.data!.save!) : null;
      const found = game ?? (live?.ok ? live.session : null);
      setSaved(found);
      setLost(gone ?? null);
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

  /** Where you were on a tab, so that coming back from a decision puts you there and not at the top. */
  const place = useRef<{ tab: Tab; y: number } | null>(null);
  const back = useRef(0);
  const go = (v: View) => {
    if (view.kind === 'main' && v.kind !== 'main') place.current = { tab: view.tab, y: window.scrollY };
    back.current = v.kind === 'main' && view.kind !== 'main' && place.current?.tab === v.tab ? place.current.y : 0;
    if (v.kind === 'deck' || v.kind === 'main') place.current = null;
    setView(v);
  };
  useLayoutEffect(() => {
    window.scrollTo(0, back.current);
  }, [view]);

  const accept = () => {
    update(offer!);
    setOffer(null);
    go({ kind: 'main', tab: 'briefing' });
  };

  // The whole game wears the colors of the company you run, or the one on offer.
  const company = view.kind === 'offer' || view.kind === 'replace' ? offer : view.kind === 'start' ? null : session;
  const brand = company ? brandOf(company.state.config) : null;
  if (company) showFor(company.state);
  useLayoutEffect(() => wear(brand), [brand?.brand]);

  /** Back to the start screen. The game stays saved until another one takes its place. */
  const toStart = () => {
    setSaved(latest.current ?? saved);
    setSession(null);
    latest.current = null;
    go({ kind: 'start' });
  };

  if (view.kind === 'loading') return <div className="screen" aria-busy="true" />;

  if (view.kind === 'who') {
    return (
      <div className="screen">
        <Who
          onBack={() => go(offer ? { kind: 'offer' } : { kind: 'start' })}
          onPick={(id) => {
            const seed = offer?.seed ?? freshSeed();
            setOffer(newCareer(seed, originFor(seed, offer?.start?.origin?.size ?? 'large'), id));
            go({ kind: 'offer' });
          }}
        />
      </div>
    );
  }

  if (view.kind === 'offer' && offer) {
    return (
      <div className="screen">
        <Offer
          session={offer}
          onBack={() => go({ kind: 'start' })}
          onAnother={() => {
            const size = offer.start?.origin?.size ?? 'large';
            const seed = nextOffer(offer.seed, size);
            setOffer(newCareer(seed, originFor(seed, size), offer.ceoFile!.background));
            window.scrollTo(0, 0);
          }}
          onSize={(size) => setOffer(newCareer(offer.seed, originFor(offer.seed, size), offer.ceoFile!.background))}
          onWho={() => go({ kind: 'who' })}
          onAccept={() => (saved && saved.phase !== 'ended' ? go({ kind: 'replace' }) : accept())}
        />
      </div>
    );
  }

  if (view.kind === 'broken') return <Broken onHome={toStart} onSaves={() => go({ kind: 'saves', from: 'start' })} />;

  if (view.kind === 'replace' && offer && saved) {
    return (
      <div className="screen">
        <Replace saved={saved} onBack={() => go({ kind: 'offer' })} onGo={accept} onSaves={() => go({ kind: 'saves', from: 'start' })} />
      </div>
    );
  }

  if (view.kind === 'saves') {
    const { from } = view;
    return (
      <div className="screen">
        <Saves
          session={session ?? saved}
          onBack={() => go(from === 'start' ? { kind: 'start' } : { kind: 'main', tab: from })}
          onLoad={(g) => {
            setLost(null);
            update(g);
            go(resumeView(g));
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
          lost={lost}
          onSaves={() => go({ kind: 'saves', from: 'start' })}
          onContinue={() => {
            if (!saved) return;
            update(saved);
            go(resumeView(saved));
          }}
          onNew={() => {
            setOffer(null);
            go({ kind: 'who' });
          }}
        />
      </div>
    );
  }

  const s = session;
  /** The next quarter, the next job, or the end. */
  const begin = (make: () => Session) => {
    const next = safely(make);
    if (!next) return;
    update(next);
    go(next.phase === 'ended' ? { kind: 'end' } : { kind: 'main', tab: 'briefing' });
  };
  /** Nothing is saved over a game that can't take its next step. */
  const safely = (make: () => Session): Session | null => {
    try {
      return make();
    } catch (e) {
      console.error(e);
      go({ kind: 'broken' });
      return null;
    }
  };
  const closeTheQuarter = () => {
    const done = safely(() => report(s));
    if (!done) return;
    // What explains the quarter is worked out by playing it again. If an older game trips that up, the quarter still counts.
    let told = done;
    for (const add of [withLedger, withDeck]) {
      try {
        told = add(told);
      } catch (e) {
        console.error(e);
      }
    }
    update(told);
    go({ kind: 'deck' });
  };

  /** The slides of the quarter just reported: as saved, or made now for a game saved before there were any. */
  const deckNow = () => {
    const d = s.decks?.at(-1);
    return d && d.quarter === s.quarter - 1 && d.company.ticker === s.state.config.ticker ? d : buildDeck(s);
  };

  /** Someone for a job, or nobody after all. If they already have a job here, who takes that one comes next. */
  const fill = (job: Job, id: string | null, from: Tab) => {
    const orders = id ? put(s.teamOrders, job, id) : without(s.teamOrders, job);
    if (id && chainFrom(withOrders(s, orders), job).open) return go({ kind: 'move', job, id, from });
    update(setTeamOrders(s, orders));
    go({ kind: 'main', tab: from });
  };

  return (
    <TeamContext.Provider value={s.team}>
      <BrandContext.Provider value={brand!}>
        <SavesContext.Provider value={view.kind === 'main' ? () => go({ kind: 'saves', from: view.tab }) : null}>
          <Guard at={view} fallback={<Broken onHome={toStart} onSaves={() => go({ kind: 'saves', from: 'start' })} />}>
            <Screen draw={screen} />
          </Guard>
        </SavesContext.Provider>
      </BrandContext.Provider>
    </TeamContext.Provider>
  );

  function screen() {
  switch (view.kind) {
    case 'hire':
      return (
        <div className="screen">
          <Hire
            session={s}
            role={view.role}
            onBack={() => go({ kind: 'main', tab: view.from ?? 'team' })}
            onPick={(id) => fill({ role: view.role }, id, view.from ?? 'team')}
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
          <Year session={s} onBack={() => go({ kind: 'main', tab: view.from })} onStrategy={(id) => update(setStrategy(s, id))} onAsk={(id, a) => update(setAsk(s, id, a))} onGuide={(p) => update(setGuide(s, p))} onPerk={(id) => update(setPerk(s, id))} />
        </div>
      );
    case 'bridges':
      return (
        <div className="screen">
          <BridgeScreen session={s} onBack={() => go({ kind: 'main', tab: 'company' })} />
        </div>
      );
    case 'costs':
      return (
        <div className="screen">
          <Costs session={s} onBack={() => go({ kind: 'main', tab: 'company' })} />
        </div>
      );
    case 'rivals':
      return (
        <div className="screen">
          <Rivals session={s} onBack={() => go({ kind: 'main', tab: 'street' })} />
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
            onAsk={update}
            onSet={(p) => {
              update(setCapital(s, p));
              go({ kind: 'main', tab: view.from });
            }}
          />
        </div>
      );
    case 'deck':
      return <Deck data={deckNow()} onDone={(skipped) => go({ kind: 'reaction', skipped })} />;
    case 'pastDeck':
      return <Deck past data={s.decks![view.index]!} onDone={() => go({ kind: 'main', tab: 'company' })} />;
    case 'numbers':
      return (
        <div className="screen">
          <BusinessResults session={s} onBack={() => go({ kind: 'main', tab: 'company' })} />
        </div>
      );
    case 'choices':
      return (
        <div className="screen">
          <DecisionResults session={s} onBack={() => go(view.from === 'company' ? { kind: 'main', tab: 'company' } : { kind: 'reaction', skipped: false })} />
        </div>
      );
    case 'reaction':
      return (
        <div className="screen">
          <Reaction
            session={s}
            deck={deckNow()}
            skipped={view.skipped}
            onSlides={() => go({ kind: 'deck' })}
            onChoices={() => go({ kind: 'choices', from: 'reaction' })}
            onNext={() => {
              if (s.career && s.quarter >= lengthOf(s)) return begin(() => finishCareer(s));
              if (careerMoment(s)) return go({ kind: 'board' });
              begin(() => startNextQuarter(s));
            }}
          />
        </div>
      );
    case 'end':
      return (
        <div className="screen">
          {s.career ? <CareerEnd session={s} onNew={toStart} onReview={() => go({ kind: 'review', from: 'end' })} /> : <TenureReview session={s} onNew={toStart} />}
        </div>
      );
    case 'review':
      return (
        <div className="screen">
          <TenureReview session={s} onNew={toStart} onBack={() => go({ kind: view.from })} />
        </div>
      );
    case 'board':
      return (
        <div className="screen">
          <Board session={s} onStay={() => begin(() => stay(s))} onTake={(id) => begin(() => takeJob(s, id))} onRetire={() => begin(() => retire(s))} onReview={() => go({ kind: 'review', from: 'board' })} />
        </div>
      );
    case 'career':
      return (
        <div className="screen">
          <CareerPage session={s} part={view.part} onBack={() => go({ kind: 'main', tab: view.from })} />
        </div>
      );
    case 'president':
      return (
        <div className="screen">
          <HirePresident
            session={s}
            unitId={view.unitId}
            onBack={() => go({ kind: 'main', tab: 'team' })}
            onPick={(id) => fill({ unitId: view.unitId }, id, 'team')}
          />
        </div>
      );
    case 'move':
      return (
        <div className="screen">
          <MoveScreen
            session={s}
            job={view.job}
            id={view.id}
            onCancel={() => go({ kind: 'main', tab: view.from })}
            onDone={(o) => {
              update(setTeamOrders(s, o));
              go({ kind: 'main', tab: view.from });
            }}
          />
        </div>
      );
    case 'main': {
      const from = view.tab;
      const on: Openers = {
        onOpenCard: (cardId) => go({ kind: 'decision', cardId, from }),
        onOpenStrategy: () => go({ kind: 'strategy', from }),
        onOpenPlan: () => go({ kind: 'plan', from }),
        onOpenCapital: () => go({ kind: 'capital', from }),
        onOpenUnits: () => go({ kind: 'units', from }),
        onOpenDeal: () => go({ kind: 'deal', from }),
        onOpenLaunch: () => go({ kind: 'launch', from }),
        onOpenMarkets: () => go({ kind: 'markets', from }),
        onOpenYear: () => go({ kind: 'year', from }),
        onOpenDay: () => go({ kind: 'day', from }),
        onHire: (role) => go({ kind: 'hire', role, from }),
        onCheck: (c) => update(setCheck(s, c)),
        onGuide: (p) => update(setGuide(s, p)),
      };
      return (
        <div className="screen">
          {view.tab === 'briefing' && <Briefing session={s} on={on} onOpenCareer={(part) => go({ kind: 'career', from, part })} onClose={closeTheQuarter} onChange={update} />}
          {view.tab === 'decisions' && <DecisionsTab session={s} on={on} />}
          {view.tab === 'company' && <CompanyTab session={s} onOpenUnits={on.onOpenUnits} onOpenBridges={() => go({ kind: 'bridges' })} onOpenCosts={() => go({ kind: 'costs' })} onOpenChoices={() => go({ kind: 'choices', from: 'company' })} onOpenNumbers={() => go({ kind: 'numbers' })} onOpenDeck={(index) => go({ kind: 'pastDeck', index })} />}
          {view.tab === 'street' && <StreetTab session={s} onOpenRivals={() => go({ kind: 'rivals' })} />}
          {view.tab === 'team' && (
            <TeamTab
              session={s}
              onOrders={(o) => update(setTeamOrders(s, o))}
              onAutoStrategy={(on) => update(setAutoStrategy(s, on))}
              onAutoCash={(on) => update(setAutoCash(s, on))}
              onHire={(role) => go({ kind: 'hire', role })}
              onHirePresident={(unitId) => go({ kind: 'president', unitId })}
              onMove={(job, id) => go({ kind: 'move', job, id, from })}
              onNewGame={toStart}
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

/** Drawn inside the guard, so that a screen that can't even be put together is caught too. */
const Screen = ({ draw }: { draw: () => ReactNode }) => <>{draw()}</>;
