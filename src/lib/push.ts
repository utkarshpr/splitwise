import { supabase } from './supabase'

export const notifSupported = () => 'Notification' in window
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window
const urlB64 = (s: string) => {
  const p = '='.repeat((4 - (s.length % 4)) % 4)
  const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Android only allows notifications through the service worker: `new Notification()` throws there. */
export async function showNotification(body: string, title = 'SplitIt') {
  const options = { body, icon: '/icon-192.png', badge: '/icon-192.png' }
  const reg = await navigator.serviceWorker?.getRegistration()
  if (reg) return reg.showNotification(title, options)
  new Notification(title, options)
}

/** Asks permission, and — if a VAPID key is configured — registers this device for background push. */
export async function enableNotifications(): Promise<string> {
  if (!notifSupported()) return 'Notifications are not supported on this device'
  const perm = await Notification.requestPermission()
  if (perm === 'denied') return 'Notifications are blocked. Allow them for this site in your browser settings, then tap again.'
  if (perm !== 'granted') return 'Permission was not granted'
  try {
    await showNotification('Notifications are working 🔔')
  } catch (e) {
    return `Could not show a notification: ${e instanceof Error ? e.message : String(e)}`
  }
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  if (!key || !pushSupported()) return 'Alerts on while the app is open. Add a VAPID key for background push.'
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) }))
    const j = sub.toJSON()
    const { error } = await supabase.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth }, { onConflict: 'endpoint' })
    return error ? error.message : 'Push notifications enabled 🔔'
  } catch (e) {
    return `Alerts on while the app is open. Background alerts failed: ${e instanceof Error ? e.message : String(e)}`
  }
}
