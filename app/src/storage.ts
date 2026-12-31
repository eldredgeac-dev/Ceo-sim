/**
 * Where games are kept (design doc §14): the autosave, three named slots, and any save an update could not open.
 * IndexedDB, or localStorage where that is blocked, or nothing at all: the game still plays, and says it isn't saved.
 * `current` stays the plain game, as it has always been, so that every older save is found.
 */
import { SLOTS, readSave, saveInfo, type SaveInfo, type SaveRead } from '../../game/saves';
import { serialize, type Session } from '../../game/session';

const DB = 'the-street';
const STORE = 'saves';
const KEY = 'current';
const META = 'current-meta';
const LS = 'the-street:';
/** The build of the game: a save from another one is tried before it is trusted. */
const BUILD = __VERSION_NOTE__;

interface Meta {
  savedAt: number;
  build: string;
}
/** A game in a slot, or one set aside because this version could not open it. */
export interface Kept extends Meta {
  name: string;
  info?: SaveInfo;
  /** Why it could not be opened. */
  why?: string;
}
type Stored = Kept & { json: string };
export interface Slot extends Kept {
  id: string;
}
export const slotIds = Array.from({ length: SLOTS }, (_, i) => `slot-${i + 1}`);
const isKept = (id: string) => id.startsWith('kept-');

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest | void): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve((req ? req.result : undefined) as T);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Read one entry, wherever it is. */
async function get<T>(key: string): Promise<T | null> {
  try {
    const x = await idb<T | undefined>('readonly', (s) => s.get(key));
    if (x !== undefined) return x;
  } catch {
    /* fall through */
  }
  try {
    const x = localStorage.getItem(LS + key);
    return x === null ? null : key === KEY ? (x as T) : (JSON.parse(x) as T);
  } catch {
    return null;
  }
}
async function keys(): Promise<string[]> {
  const out = new Set<string>();
  try {
    for (const k of await idb<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) out.add(String(k));
  } catch {
    /* fall through */
  }
  try {
    for (let i = 0; i < localStorage.length; i++) if (localStorage.key(i)!.startsWith(LS)) out.add(localStorage.key(i)!.slice(LS.length));
  } catch {
    /* none */
  }
  return [...out];
}

let queue: Promise<unknown> = Promise.resolve();
/** Changes run one after another and each all at once: an older save never lands after a newer one, and none is half written. False when nothing could be saved. */
function change(set: Record<string, unknown>, drop: string[] = []): Promise<boolean> {
  const next = queue.then(async () => {
    try {
      await idb('readwrite', (st) => {
        for (const [k, v] of Object.entries(set)) st.put(v, k);
        for (const k of drop) st.delete(k);
      });
      try {
        // A copy left from when only localStorage worked would come back from the dead.
        for (const k of [...Object.keys(set), ...drop]) localStorage.removeItem(LS + k);
      } catch {
        /* none */
      }
      return true;
    } catch {
      /* fall through */
    }
    try {
      for (const [k, v] of Object.entries(set)) localStorage.setItem(LS + k, typeof v === 'string' ? v : JSON.stringify(v));
      for (const k of drop) localStorage.removeItem(LS + k);
      return true;
    } catch {
      return false;
    }
  });
  queue = next;
  return next;
}

// ------------------------------------------------------------------ the autosave

export interface SaveStatus {
  /** When the last save landed. */
  at: number | null;
  /** The last save did not land. */
  failed: boolean;
}
let status: SaveStatus = { at: null, failed: false };
const watchers = new Set<() => void>();
export const saveStatus = () => status;
export function watchSaves(f: () => void): () => void {
  watchers.add(f);
  return () => watchers.delete(f);
}
const tell = (s: SaveStatus) => {
  status = s;
  watchers.forEach((f) => f());
};

let asked = false;
/** Save the game in play, and say so once it is really saved. */
export async function saveGame(s: Session): Promise<void> {
  const at = Date.now();
  const ok = await change({ [KEY]: serialize(s), [META]: { savedAt: at, build: BUILD } satisfies Meta });
  tell(ok ? { at, failed: false } : { ...status, failed: true });
  if (ok && !asked) {
    // Ask the browser not to clear the games when the phone runs low on space.
    asked = true;
    void navigator.storage?.persist?.().catch(() => false);
  }
}

export interface Loaded {
  game: Session | null;
  /** The autosave could not be opened: it was set aside, and this says why. */
  lost?: Slot;
}
export async function loadGame(): Promise<Loaded> {
  const json = await get<string>(KEY);
  if (!json) return { game: null };
  const meta = await get<Meta>(META);
  const r = readSave(json, meta?.build !== BUILD);
  if (r.ok) {
    if (meta) tell({ at: meta.savedAt, failed: false });
    return { game: r.session };
  }
  const id = `kept-${Date.now()}`;
  const kept: Kept = { name: r.info ? `${r.info.company}, ${r.info.when}` : 'A game from before an update', savedAt: meta?.savedAt ?? Date.now(), build: meta?.build ?? '', why: r.text, ...(r.info ? { info: r.info } : {}) };
  // Copied and removed in one go. If that fails it stays where it was, and nothing is written over it until a new game starts.
  await change({ [id]: { ...kept, json } satisfies Stored }, [KEY, META]);
  return { game: null, lost: { id, ...kept } };
}

// ------------------------------------------------------------------ slots

/** What is in each slot, and the games set aside. */
export async function listSaves(): Promise<{ slots: (Slot | null)[]; kept: Slot[] }> {
  await queue;
  const read = async (id: string): Promise<Slot | null> => {
    const x = await get<Stored>(id);
    if (!x) return null;
    const { json: _, ...rest } = x;
    return { id, ...rest };
  };
  const slots = await Promise.all(slotIds.map(read));
  const kept = await Promise.all((await keys()).filter(isKept).sort().reverse().map(read));
  return { slots, kept: kept.filter((x): x is Slot => !!x) };
}
export const saveSlot = (id: string, name: string, s: Session): Promise<boolean> =>
  change({ [id]: { name, savedAt: Date.now(), build: BUILD, info: saveInfo(s), json: serialize(s) } satisfies Stored });
export const removeSave = (id: string): Promise<boolean> => change({}, [id]);
/** An imported game, as it came: opened now to be sure that it plays, saved as it was. */
export const importSlot = (id: string, name: string, savedAt: number, json: string, info: SaveInfo): Promise<boolean> =>
  change({ [id]: { name, savedAt, build: '', info, json } satisfies Stored });
/** Open a saved game. It is tried first when another version of the game made it. */
export async function openSave(id: string): Promise<SaveRead | null> {
  const x = await get<Stored>(id);
  return x && readSave(x.json, x.build !== BUILD || isKept(id));
}
export async function rawSave(id: string): Promise<Stored | null> {
  return get<Stored>(id);
}

// ------------------------------------------------------------------ files

type Downloads = { save: (f: { filename: string; data: string | Blob }) => Promise<unknown> };
let downloads: Promise<Downloads | null> | undefined;
/** Inside Claude, files leave through the viewer's own dialog. Asked for early: the answer can take a while. */
export function readyDownloads(): Promise<Downloads | null> {
  const use = (globalThis as { claude?: { use?: (x: string) => Promise<Downloads | null> } }).claude?.use;
  return (downloads ??= use ? use('downloads').catch(() => null) : Promise.resolve(null));
}
const inFrame = () => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
};
export type Exported = 'saved' | 'copied' | 'cancelled' | 'failed';
/** Hand the file over: the viewer's dialog, the phone's share sheet, a download, or the clipboard. */
export async function exportFile(text: string, filename: string): Promise<Exported> {
  const wait = new Promise<null>((r) => setTimeout(() => r(null), 4000));
  const d = await Promise.race([readyDownloads(), wait]);
  if (d) {
    try {
      await d.save({ filename, data: text });
      return 'saved';
    } catch (e) {
      if (/declin|cancel|abort|denied/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`)) return 'cancelled';
    }
  }
  if (!inFrame()) {
    const file = new File([text], filename, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return 'saved';
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'cancelled';
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    return 'saved';
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
