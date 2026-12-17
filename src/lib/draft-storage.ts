"use client";

export type StoredDraft<T = unknown> = {
  key: string;
  userId: string;
  module: string;
  recordId: string | null;
  updatedAt: number;
  baseServerUpdatedAt: number | null;
  baseServerRevision?: number;
  revision?: number;
  writerId?: string;
  synced: boolean;
  data: T;
};

const DB_NAME = "adn_admin_drafts_db";
const DB_VERSION = 1;
const STORE_NAME = "drafts";
const FALLBACK_PREFIX = "adn_draft_fallback:";

function shouldWriteDraft<T>(incoming: StoredDraft<T>, current?: StoredDraft<T>): boolean {
  if (!current) return true;
  if (incoming.writerId && current.writerId === incoming.writerId) {
    return (incoming.revision ?? 0) > (current.revision ?? 0) ||
      (incoming.revision === current.revision && incoming.synced && !current.synced);
  }
  return incoming.updatedAt > current.updatedAt ||
    (incoming.updatedAt === current.updatedAt && incoming.synced && !current.synced);
}

export function buildDraftKey(userId: string, module: string, recordId?: string | null): string {
  const safeUser = userId || "anon";
  const safeRecord = recordId ? `edit:${recordId}` : "create";
  return `uid:${safeUser}:${module}:${safeRecord}`;
}

function openDraftDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveDraft<T>(draft: StoredDraft<T>): Promise<boolean> {
  const db = await openDraftDb();
  if (db) {
    const saved = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(draft.key);
        request.onsuccess = () => {
          if (shouldWriteDraft(draft, request.result as StoredDraft<T> | undefined)) {
            store.put(draft);
          }
        };
        request.onerror = () => tx.abort();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
    db.close();
    if (saved) return true;
  }

  // Fallback to localStorage if IndexedDB is unavailable
  try {
    const storageKey = `${FALLBACK_PREFIX}${draft.key}`;
    const currentRaw = window.localStorage.getItem(storageKey);
    const current = currentRaw ? JSON.parse(currentRaw) as StoredDraft<T> : undefined;
    if (shouldWriteDraft(draft, current)) {
      window.localStorage.setItem(storageKey, JSON.stringify(draft));
    }
    return true;
  } catch {
    return false;
  }
}

export async function loadDraft<T>(key: string): Promise<StoredDraft<T> | null> {
  const db = await openDraftDb();
  if (db) {
    const found = await new Promise<StoredDraft<T> | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => {
          const result = req.result as StoredDraft<T> | undefined;
          resolve(result && typeof result === "object" && "data" in result ? result : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    db.close();
    if (found) return found;
  }

  try {
    const raw = window.localStorage.getItem(`${FALLBACK_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft<T>;
    return parsed && typeof parsed === "object" && "data" in parsed ? parsed : null;
  } catch {
    return null;
  }
}

export async function deleteDraft(key: string): Promise<void> {
  const db = await openDraftDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
    db.close();
  }

  try {
    window.localStorage.removeItem(`${FALLBACK_PREFIX}${key}`);
  } catch {
    // ignore
  }
}
