"use client";

const DB_NAME = "adn_user_cache_v1";
const DB_VERSION = 1;
const STORE_NAME = "entries";
const DEFAULT_TTL_MS = 5 * 60 * 1000;

const SENSITIVE_FIELD_NAMES = new Set([
  "aadhar",
  "aadharnumber",
  "aadhaar",
  "aadhaarnumber",
  "aadharencrypted",
  "aadhar_number",
  "aadhaar_number",
  "idnumber",
  "passportnumber",
  "pannumber",
  "password",
  "passwordhash",
  "token",
  "secret",
  "sessioncookie",
]);

export interface UserCacheEntry<T = unknown> {
  key: string;
  uid: string;
  role: string;
  scopeKey: string;
  value: T;
  updatedAt: number;
  expiresAt: number;
}

const memoryCache = new Map<string, UserCacheEntry<unknown>>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

export function buildUserCacheKey(uid: string, role: string, scopeKey: string): string {
  return `${uid}:${role}:${scopeKey}`;
}

export function sanitizeForUserCache<T>(input: T): T {
  if (input === null || input === undefined || typeof input !== "object") {
    return input;
  }
  if (input instanceof Date) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeForUserCache(item)) as unknown as T;
  }
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_FIELD_NAMES.has(key.toLowerCase())) {
      continue;
    }
    result[key] = sanitizeForUserCache(val);
  }
  return result as T;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function deleteFromIdb(db: IDBDatabase, key: string): Promise<void> {
  return new Promise((resolve) => {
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
}

export async function getUserCache<T>(
  uid: string,
  role: string,
  scopeKey: string,
): Promise<T | null> {
  if (!uid || !role || !scopeKey) return null;
  const key = buildUserCacheKey(uid, role, scopeKey);
  const now = Date.now();

  const mem = memoryCache.get(key);
  if (mem) {
    if (mem.expiresAt > now) {
      return mem.value as T;
    }
    memoryCache.delete(key);
  }

  const db = await openDb();
  if (!db) return null;

  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const entry = req.result as UserCacheEntry<T> | undefined;
        if (!entry) {
          resolve(null);
          return;
        }
        if (entry.expiresAt <= Date.now()) {
          void deleteFromIdb(db, key);
          resolve(null);
          return;
        }
        memoryCache.set(key, entry);
        resolve(entry.value);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setUserCache<T>(
  uid: string,
  role: string,
  scopeKey: string,
  value: T,
  ttlMs: number = DEFAULT_TTL_MS,
): Promise<void> {
  if (!uid || !role || !scopeKey) return;
  const key = buildUserCacheKey(uid, role, scopeKey);
  const now = Date.now();
  const entry: UserCacheEntry<T> = {
    key,
    uid,
    role,
    scopeKey,
    value: sanitizeForUserCache(value),
    updatedAt: now,
    expiresAt: now + Math.max(1000, ttlMs),
  };

  memoryCache.set(key, entry);

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function invalidateUserCachePrefix(
  uid: string,
  role: string,
  scopePrefix: string,
): Promise<void> {
  if (!uid || !role) return;
  const prefix = `${uid}:${role}:${scopePrefix}`;

  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result ?? []) as string[];
        for (const key of keys) {
          if (typeof key === "string" && key.startsWith(prefix)) {
            store.delete(key);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearUserCache(uid: string): Promise<void> {
  if (!uid) return;
  const prefix = `${uid}:`;

  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result ?? []) as string[];
        for (const key of keys) {
          if (typeof key === "string" && key.startsWith(prefix)) {
            store.delete(key);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllUserCaches(): Promise<void> {
  memoryCache.clear();

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

