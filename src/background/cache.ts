import {
  CACHE_DB,
  CACHE_MAX_AGE_MS,
  CACHE_STORE,
  CACHE_VERSION
} from "./config";

interface CacheRecord {
  text?: unknown;
  ts?: unknown;
}

let cacheDbPromise: Promise<IDBDatabase> | null = null;

export async function cacheKey(
  model: string,
  targetLang: string,
  text: string
): Promise<string> {
  const input = [CACHE_VERSION, model, targetLang, text].join("|");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input)
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function cacheGet(key: string): Promise<string | null> {
  const db = await openCacheDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(CACHE_STORE, "readonly");
    const request = transaction.objectStore(CACHE_STORE).get(key);

    request.onsuccess = () => {
      const value = request.result as CacheRecord | undefined;
      if (
        !value ||
        typeof value.text !== "string" ||
        typeof value.ts !== "number" ||
        Date.now() - value.ts > CACHE_MAX_AGE_MS
      ) {
        resolve(null);
        return;
      }
      resolve(value.text);
    };

    request.onerror = () => reject(request.error);
  });
}

export async function cachePut(key: string, text: string): Promise<void> {
  const db = await openCacheDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(CACHE_STORE, "readwrite");
    transaction.objectStore(CACHE_STORE).put({ text, ts: Date.now() }, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function openCacheDb(): Promise<IDBDatabase> {
  if (cacheDbPromise) return cacheDbPromise;

  cacheDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(CACHE_DB, 1);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE);
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        cacheDbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => reject(request.error);
  });

  return cacheDbPromise;
}
