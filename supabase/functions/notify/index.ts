// Optional: background push notifications. Triggered by a Database Webhook on INSERT into `activity`.
// Deploy:  supabase functions deploy notify --no-verify-jwt
// Secrets: supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3'

Deno.serve(async (req) => {
  const { record: a } = await req.json()
  if (!a?.group_id) return new Response('ignored')

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!)

  const [{ data: group }, { data: actor }, { data: members }] = await Promise.all([
    sb.from('groups').select('name').eq('id', a.group_id).single(),
    a.actor ? sb.from('profiles').select('name').eq('id', a.actor).single() : Promise.resolve({ data: null }),
    sb.from('group_members').select('user_id').eq('group_id', a.group_id),
  ])
  const who = actor?.name ?? 'Someone'
  const amt = a.meta?.amount != null ? ` · ₹${a.meta.amount}` : ''
  const body = ({
    expense_added: `${who} added “${a.summary}”${amt}`,
    expense_edited: `${who} edited “${a.summary}”${amt}`,
    expense_deleted: `${who} deleted “${a.summary}”`,
    settled: `${who} recorded a payment${amt}`,
    member_joined: `A new member joined`,
    commented: `${who} commented on “${a.summary}”`,
  } as Record<string, string>)[a.action] ?? a.summary

  const ids = (members ?? []).map((m) => m.user_id).filter((u) => u !== a.actor)
  if (!ids.length) return new Response('no recipients')
  const { data: subs } = await sb.from('push_subscriptions').select('*').in('user_id', ids)

  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: group?.name ?? 'SplitIt', body, url: `/g/${a.group_id}` }),
      )
    } catch (e) {
      if ([404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)) await sb.from('push_subscriptions').delete().eq('id', s.id)
    }
  }))
  return new Response('sent')
})
