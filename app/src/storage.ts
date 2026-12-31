/**
 * Save and resume (design doc §14: saves in IndexedDB). Falls back to localStorage, and to
 * nothing at all, where storage is blocked: the game still plays, it just can't resume.
 */
import { deserialize, serialize, type Session } from '../../game/session';
import { withShareHistory } from '../../game/investors';

const DB = 'the-street';
const STORE = 'saves';
const KEY = 'current';
const LS_KEY = 'the-street:current';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result as T);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** The saved game, brought up to date. */
export async function loadGame(): Promise<Session | null> {
  const s = await read();
  return s && withShareHistory(s);
}

async function read(): Promise<Session | null> {
  try {
    const json = await idb<string | undefined>('readonly', (s) => s.get(KEY));
    if (json) return deserialize(json);
  } catch {
    /* fall through */
  }
  try {
    const json = localStorage.getItem(LS_KEY);
    return json ? deserialize(json) : null;
  } catch {
    return null;
  }
}

let queue: Promise<void> = Promise.resolve();

/** Saves run one after another, so an older save can never land after a newer one. */
export function saveGame(s: Session | null): Promise<void> {
  const json = s ? serialize(s) : null;
  queue = queue.then(() => write(json));
  return queue;
}

async function write(json: string | null): Promise<void> {
  try {
    await idb('readwrite', (st) => (json ? st.put(json, KEY) : st.delete(KEY)));
    return;
  } catch {
    /* fall through */
  }
  try {
    if (json) localStorage.setItem(LS_KEY, json);
    else localStorage.removeItem(LS_KEY);
  } catch {
    /* no storage: play without resume */
  }
}
