import { supabase } from './supabase'

export const notifSupported = () => 'Notification' in window
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window
const urlB64 = (s: string) => {
  const p = '='.repeat((4 - (s.length % 4)) % 4)
  const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Asks permission, and — if a VAPID key is configured — registers this device for background push. */
export async function enableNotifications(): Promise<string> {
  if (!notifSupported()) return 'Notifications are not supported on this device'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return 'Permission was not granted'
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined
  if (!key || !pushSupported()) return 'Alerts on while the app is open. Add a VAPID key for background push.'
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) }))
  const j = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth }, { onConflict: 'endpoint' })
  return error ? error.message : 'Push notifications enabled 🔔'
}
