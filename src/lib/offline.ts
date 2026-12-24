/** Keeps the last answer to every read, and serves it when there is no connection. */
const CACHE = 'splitit-data'

export const offlineFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const read = (init?.method ?? 'GET') === 'GET' && url.includes('/rest/v1/') && 'caches' in globalThis
  if (!read) return fetch(input, init)
  // .single() and list reads of one URL answer differently, so the Accept header is part of the key.
  const key = `${url}${url.includes('?') ? '&' : '?'}accept=${encodeURIComponent(new Headers(init?.headers).get('accept') ?? '')}`
  try {
    const res = await fetch(input, init)
    if (res.ok) (await caches.open(CACHE)).put(key, res.clone()).catch(() => {})
    return res
  } catch (e) {
    const saved = await (await caches.open(CACHE)).match(key)
    if (saved) return saved
    throw e
  }
}

/** Saved data belongs to one person: drop it when they sign out or someone else signs in. */
export async function forgetOnUserChange(uid: string | null) {
  const last = localStorage.getItem('splitit-user')
  if (uid === last) return
  if (uid) localStorage.setItem('splitit-user', uid); else localStorage.removeItem('splitit-user')
  if (last && 'caches' in globalThis) await caches.delete(CACHE)
}

/** The signed-in session as stored on this device, for when it cannot be refreshed offline. */
export function storedSession() {
  try {
    const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k))
    const s = key ? JSON.parse(localStorage.getItem(key)!) : null
    return s?.user ? s : null
  } catch { return null }
}
