import { Component, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Session } from '../../../game/session';
import { serialize } from '../../../game/session';
import { NAME_MAX, REFUSED, fileName, fromFile, readSave, saveInfo, saveName, toFile, type SaveInfo } from '../../../game/saves';
import { exportFile, importSlot, listSaves, openSave, rawSave, readyDownloads, removeSave, saveSlot, saveStatus, slotIds, watchSaves, type Slot } from '../storage';
import { Icon } from '../components/bits';
import { whenSaved } from '../components/SavedAt';

type Ask = { id: string; what: 'load' | 'over' | 'delete' };
const line = (i?: SaveInfo) => (i ? `${i.company}, ${i.when}` : 'Contents unknown');

/** The autosave, three slots, files, and any game an update could not open (design doc §14). */
export function Saves({ session, onBack, onLoad }: { session: Session | null; onBack: () => void; onLoad: (s: Session) => void }) {
  const s = session;
  const auto = useSyncExternalStore(watchSaves, saveStatus);
  const [list, setList] = useState<{ slots: (Slot | null)[]; kept: Slot[] } | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [name, setName] = useState('');
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null);
  const [incoming, setIncoming] = useState<{ json: string; name: string; savedAt: number; info: SaveInfo } | null>(null);
  const [text, setText] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const refresh = () => listSaves().then(setList);
  useEffect(() => {
    void refresh();
    void readyDownloads();
  }, []);
  const say = (t: string, bad = false) => setSaid({ text: t, ...(bad ? { bad } : {}) });
  const begin = (a: Ask, n = '') => {
    setSaid(null);
    setName(n);
    setAsk(a);
  };

  const save = async (id: string) => {
    if (!s) return;
    const as = name.trim() || saveName(saveInfo(s));
    const ok = await saveSlot(id, as, s);
    setAsk(null);
    await refresh();
    say(ok ? `Saved as “${as}”.` : 'It couldn’t be saved. This device may be out of space, or private browsing may be on.', !ok);
  };
  const load = async (x: Slot) => {
    const r = await openSave(x.id);
    setAsk(null);
    if (r?.ok) return onLoad(r.session);
    say(`“${x.name}” can’t be continued. ${r ? r.text : 'It is no longer here.'} It is still kept here.`, true);
  };
  const remove = async (x: Slot) => {
    await removeSave(x.id);
    setAsk(null);
    await refresh();
    say(`“${x.name}” is deleted.`);
  };
  const send = async (json: string, as: string, at: number) => {
    const r = await exportFile(toFile(json, as, at), fileName(as));
    if (r === 'saved') say('The file is on its way. Keep it somewhere safe. Import reads it on this or another device.');
    else if (r === 'copied') say('Files can’t leave this window, so the game is copied instead. Paste it into a note or a file to keep it. “Paste a copied game” reads it back.');
    else if (r === 'cancelled') say('Export cancelled. Nothing was saved to a file.');
    else say('The export didn’t work here. Your game is still saved on this device.', true);
  };
  const receive = (raw: string) => {
    setSaid(null);
    setIncoming(null);
    const f = fromFile(raw.trim());
    if (!f) return say(REFUSED.notASave, true);
    const r = readSave(f.json);
    if (!r.ok) return say(`“${f.name}” can’t be continued. ${r.text} The file is unchanged.`, true);
    setIncoming({ ...f, info: r.info });
  };
  const put = async (id: string) => {
    const f = incoming!;
    const ok = await importSlot(id, f.name, f.savedAt, f.json, f.info);
    setIncoming(null);
    setText('');
    await refresh();
    say(ok ? `“${f.name}” is in slot ${slotIds.indexOf(id) + 1}. Tap Load to play it.` : 'It couldn’t be saved on this device.', !ok);
  };

  const card = (x: Slot, over: boolean) => (
    <section className="panel slot" key={x.id} data-testid="slot" data-slot={x.id} aria-label={x.name}>
      <div>
        <strong className="slot-name">{x.name}</strong>
        <small>
          {line(x.info)}. Saved {whenSaved(x.savedAt)}.
        </small>
        {x.why ? <p className="small loss" data-testid="kept-why">{x.why}</p> : null}
      </div>
      {ask?.id === x.id ? (
        <div className="slot-ask" role="group" aria-label="Are you sure?" data-testid="slot-ask">
          {ask.what === 'over' ? (
            <>
              <p>
                This replaces {line(x.info)}, saved {whenSaved(x.savedAt)}, with the game you’re playing: {line(saveInfo(s!))}. The old one is gone for good.
              </p>
              <label htmlFor={`n-${x.id}`}>Name this save</label>
              <input id={`n-${x.id}`} value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} data-testid="slot-name" />
            </>
          ) : (
            <p>
              {ask.what === 'delete'
                ? `Delete “${x.name}” for good?`
                : `This replaces the game you’re playing: ${line(saveInfo(s!))}. If you want to keep it, save it to a slot first.`}
            </p>
          )}
          <div className="btn-row">
            <button className="btn btn-outline" onClick={() => setAsk(null)}>
              Cancel
            </button>
            <button className={`btn ${ask.what === 'load' ? 'btn-primary' : 'btn-danger'}`} onClick={() => void (ask.what === 'over' ? save(x.id) : ask.what === 'delete' ? remove(x) : load(x))} data-testid="slot-yes">
              {ask.what === 'over' ? 'Save over it' : ask.what === 'delete' ? 'Delete' : 'Load it'}
            </button>
          </div>
        </div>
      ) : (
        <div className="slot-acts">
          <button onClick={() => (s && s.phase !== 'ended' ? begin({ id: x.id, what: 'load' }) : void load(x))} data-testid="slot-load">
            {x.why ? 'Try again' : 'Load'}
          </button>
          {over && s ? (
            <button onClick={() => begin({ id: x.id, what: 'over' }, saveName(saveInfo(s)))} data-testid="slot-over">
              Save over
            </button>
          ) : null}
          <button onClick={() => void rawSave(x.id).then((r) => r && send(r.json, r.name, r.savedAt))} data-testid="slot-export">
            Export
          </button>
          <button className="loss" onClick={() => begin({ id: x.id, what: 'delete' })} data-testid="slot-delete">
            Delete
          </button>
        </div>
      )}
    </section>
  );

  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Saved games</div>
      </header>
      <div className="page saves">
        <h1>Saved games</h1>
        {said ? (
          <p className={`save-said${said.bad ? ' bad' : ''}`} role="status" data-testid="save-said">
            {said.text}
          </p>
        ) : null}
        {s ? (
          <section className="panel slot now" aria-label="The game you’re playing" data-testid="save-now">
            <div>
              <small>You’re playing</small>
              <strong className="slot-name">{line(saveInfo(s))}</strong>
              <small data-testid="autosave">{auto.failed ? 'The last save didn’t work. Export it to be safe.' : auto.at ? `Saved ${whenSaved(auto.at)}. It saves itself after every choice.` : 'It saves itself after every choice.'}</small>
            </div>
            <div className="slot-acts">
              <button onClick={() => void send(serialize(s), saveName(saveInfo(s)), Date.now())} data-testid="export-now">
                Export to a file
              </button>
            </div>
          </section>
        ) : null}

        <h2>Your slots</h2>
        {list?.slots.map((x, i) => {
          const id = slotIds[i]!;
          if (x) return card(x, true);
          return (
            <section className="panel slot empty" key={id} data-testid="slot" data-slot={id} aria-label={`Slot ${i + 1}, empty`}>
              {ask?.id === id ? (
                <div className="slot-ask">
                  <label htmlFor={`n-${id}`}>Name this save</label>
                  <input id={`n-${id}`} value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} data-testid="slot-name" />
                  <div className="btn-row">
                    <button className="btn btn-outline" onClick={() => setAsk(null)}>
                      Cancel
                    </button>
                    <button className="btn btn-primary" onClick={() => void save(id)} data-testid="slot-yes">
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <div className="slot-line">
                  <span className="muted">Slot {i + 1} is empty</span>
                  {s ? (
                    <button className="slot-save" onClick={() => begin({ id, what: 'over' }, saveName(saveInfo(s)))} data-testid="slot-save">
                      Save here
                    </button>
                  ) : null}
                </div>
              )}
            </section>
          );
        })}

        {list?.kept.length ? (
          <>
            <h2>Kept from before an update</h2>
            <p className="small muted">This version of the game can’t continue these. They stay until you delete them, and a later version may open them.</p>
            {list.kept.map((x) => card(x, false))}
          </>
        ) : null}

        <h2>Bring a game in</h2>
        <section className="panel slot">
          {incoming ? (
            <div className="slot-ask" data-testid="incoming">
              <p>
                <strong>{incoming.name}</strong> is ready: {line(incoming.info)}. Which slot?
              </p>
              {slotIds.map((id, i) => {
                const x = list?.slots[i];
                return (
                  <button key={id} className="btn btn-outline" onClick={() => void put(id)} data-testid={`put-${id}`}>
                    {x ? `Replace “${x.name}”` : `Slot ${i + 1}, empty`}
                  </button>
                );
              })}
              <button className="btn btn-ghost" onClick={() => setIncoming(null)}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              <p className="small muted">Open a file you exported here or on another device. It goes into a slot, and the game you’re playing stays as it is.</p>
              <button className="btn btn-outline" onClick={() => picker.current?.click()} data-testid="import">
                Import from a file
              </button>
              <input
                ref={picker}
                type="file"
                accept=".json,application/json,text/plain"
                hidden
                data-testid="import-file"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void f.text().then(receive, () => say('That file couldn’t be read.', true));
                }}
              />
              <details className="paste">
                <summary>Paste a copied game</summary>
                <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="The copied game" rows={3} data-testid="paste-text" />
                <button className="btn btn-outline" disabled={!text.trim()} onClick={() => receive(text)} data-testid="paste-go">
                  Read it
                </button>
              </details>
            </>
          )}
        </section>
        <p className="small muted">Games are kept on this device, in this browser. Export one now and then as a backup.</p>
      </div>
    </>
  );
}

/** Taking a new job would write over the autosave: keep it in a slot first, or let it go. */
export function Replace({ saved, onBack, onGo, onSaves }: { saved: Session; onBack: () => void; onGo: () => void; onSaves: () => void }) {
  const [free, setFree] = useState<string | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void listSaves().then((l) => setFree(slotIds.find((_, i) => !l.slots[i]) ?? null));
  }, []);
  const info = saveInfo(saved);
  return (
    <>
      <header className="backbar">
        <button className="iconbtn" aria-label="Back to the job on offer" onClick={onBack}>
          {Icon.back}
        </button>
        <div className="small muted">Before you start</div>
      </header>
      <div className="page" data-testid="replace">
        <h1>You have a game under way</h1>
        <p>
          {line(info)}. There is one autosave, and a new career takes its place.
          {free === null ? ' All three save slots are full.' : ''}
        </p>
        {failed ? <p className="loss">It couldn’t be saved to a slot, so nothing has changed.</p> : null}
      </div>
      <div className="start-actions">
        {free ? (
          <button className="btn btn-primary" onClick={() => void saveSlot(free, saveName(info), saved).then((ok) => (ok ? onGo() : setFailed(true)))} data-testid="keep-and-start">
            Keep it in slot {slotIds.indexOf(free) + 1}, then start
          </button>
        ) : free === null ? (
          <button className="btn btn-primary" onClick={onSaves}>
            Open saved games
          </button>
        ) : null}
        <button className="btn btn-outline" onClick={onGo} data-testid="lose-and-start">
          Start and lose it
        </button>
      </div>
    </>
  );
}

/** Something broke. The save is untouched, so say that and offer ways out. */
export function Broken({ onHome, onSaves }: { onHome: () => void; onSaves: () => void }) {
  return (
    <div className="screen">
      <div className="page" data-testid="broken">
        <h1>Something went wrong</h1>
        <p>That is a fault in the game, not something you did. Your game is safe: it is saved as it was before this.</p>
      </div>
      <div className="start-actions">
        <button className="btn btn-primary" onClick={onHome}>
          Back to the start
        </button>
        <button className="btn btn-outline" onClick={onSaves}>
          Saved games
        </button>
      </div>
    </div>
  );
}
/** Catches a screen that can't be drawn. `at` changes with the screen, which clears it. */
export class Guard extends Component<{ at: unknown; fallback: ReactNode; children: ReactNode }, { broken: unknown }> {
  override state = { broken: undefined as unknown };
  static getDerivedStateFromError = () => ({ broken: true });
  override componentDidUpdate(was: { at: unknown }) {
    if (this.state.broken && was.at !== this.props.at) this.setState({ broken: undefined });
  }
  override render() {
    return this.state.broken ? this.props.fallback : this.props.children;
  }
}
