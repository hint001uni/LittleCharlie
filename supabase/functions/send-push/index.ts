// Supabase Edge Function: send-push
// Sends VAPID Web Push notifications for due reminders or on-demand test pushes.
// Required Supabase Function Secrets:
//   VAPID_PUBLIC_KEY
//   VAPID_PRIVATE_KEY
//   VAPID_SUBJECT (e.g. mailto:family@littlecharlie.local)
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

interface PushSubRow {
  endpoint: string;
  household_id: string;
  p256dh: string;
  auth: string;
  prefs: Record<string, boolean>;
  timezone: string;
  quiet_start: string;
  quiet_end: string;
}

interface ReminderRow {
  id: string;
  household_id: string;
  category: string;
  urgent: boolean;
  due_at: string;
  title: string;
  body: string;
}

function isInQuietHours(timezone: string, quietStart: string, quietEnd: string): boolean {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Australia/Adelaide',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(now);
    const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
    const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const currentMins = hh * 60 + mm;

    const [sh, sm] = (quietStart || '21:00').split(':').map(Number);
    const [eh, em] = (quietEnd || '07:00').split(':').map(Number);
    const startMins = sh * 60 + sm;
    const endMins = eh * 60 + em;

    if (startMins < endMins) {
      return currentMins >= startMins && currentMins < endMins;
    }
    return currentMins >= startMins || currentMins < endMins;
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY');
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:family@littlecharlie.local';
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!vapidPublic || !vapidPrivate || !supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'Missing VAPID or Supabase secrets' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
  const admin = createClient(supabaseUrl, serviceKey);

  let body: { mode?: string; householdId?: string; excludeEndpoint?: string } = {};
  try {
    body = await req.json();
  } catch {
    // Cron POST may have empty body
  }

  // On-demand Test Push from Settings
  if (body.mode === 'test' && body.householdId) {
    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('*')
      .eq('household_id', body.householdId);

    let sent = 0;
    for (const sub of (subs ?? []) as PushSubRow[]) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({
            title: 'LittleCharlie Test Push',
            body: 'Background notifications are working on this phone.',
            tag: 'lc-test-push'
          })
        );
        sent++;
      } catch (err: unknown) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          await admin.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, sent }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // Scheduled cron mode: dispatch due reminders
  const nowIso = new Date().toISOString();
  const { data: reminders } = await admin
    .from('push_reminders')
    .select('*')
    .is('sent_at', null)
    .lte('due_at', nowIso)
    .limit(50);

  let dispatched = 0;
  for (const rem of (reminders ?? []) as ReminderRow[]) {
    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('*')
      .eq('household_id', rem.household_id);

    for (const sub of (subs ?? []) as PushSubRow[]) {
      if (rem.category === 'partnerUpdates' && body.excludeEndpoint && sub.endpoint === body.excludeEndpoint) {
        continue;
      }
      const enabled = sub.prefs?.[rem.category] ?? true;
      if (!enabled) continue;
      if (!rem.urgent && isInQuietHours(sub.timezone, sub.quiet_start, sub.quiet_end)) {
        continue;
      }
      const tag =
        rem.category === 'partnerUpdates' && /^Sleep/i.test(rem.title)
          ? 'lc-active-sleep'
          : rem.category === 'partnerUpdates' && /^Nursing/i.test(rem.title)
            ? 'lc-active-feed'
            : `lc-${rem.category}`;
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({
            title: rem.title,
            body: rem.body,
            tag
          })
        );
        dispatched++;
      } catch (err: unknown) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          await admin.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        }
      }
    }

    await admin.from('push_reminders').update({ sent_at: nowIso }).eq('id', rem.id);
  }

  return new Response(JSON.stringify({ ok: true, dispatched }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
});
