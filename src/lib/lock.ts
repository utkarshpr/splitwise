import { Capacitor } from '@capacitor/core'
// Device-local biometric lock (Face ID / fingerprint / Windows Hello) via WebAuthn.
// It guards the app screen on this device; it is a privacy convenience, not server-side auth.
const KEY = 'lock-cred'
const toB64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n))

export const lockEnabled = () => !!localStorage.getItem(KEY)
// Web passkeys do not work inside the iPhone app's local address, so do not offer a lock that could not be opened.
export const lockSupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !Capacitor.isNativePlatform()
export const disableLock = () => localStorage.removeItem(KEY)

export async function enableLock(userName: string) {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: rand(32), rp: { name: 'SplitIt' },
      user: { id: rand(16), name: userName, displayName: userName },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('Cancelled')
  localStorage.setItem(KEY, toB64(cred.rawId))
}

export async function unlock(): Promise<boolean> {
  const id = localStorage.getItem(KEY)
  if (!id) return true
  try {
    await navigator.credentials.get({
      publicKey: { challenge: rand(32), allowCredentials: [{ type: 'public-key', id: fromB64(id), transports: ['internal'] }], userVerification: 'required', timeout: 60000 },
    })
    return true
  } catch { return false }
}
