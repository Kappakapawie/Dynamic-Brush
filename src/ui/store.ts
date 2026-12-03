/** Tiny IndexedDB key-value store. Falls back to memory when IndexedDB is unavailable. */
const DB = 'dynamic-brush'
const STORE = 'kv'
const memory = new Map<string, unknown>()

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

let dbp: Promise<IDBDatabase | null> | null = null
const db = () => (dbp ??= open())

export async function get<T>(key: string): Promise<T | undefined> {
  const d = await db()
  if (!d) return memory.get(key) as T | undefined
  return new Promise((resolve) => {
    const req = d.transaction(STORE).objectStore(STORE).get(key)
    req.onsuccess = () => resolve(req.result as T | undefined)
    req.onerror = () => resolve(undefined)
  })
}

export async function set(key: string, value: unknown): Promise<void> {
  const d = await db()
  if (!d) { memory.set(key, value); return }
  return new Promise((resolve) => {
    const tx = d.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}
