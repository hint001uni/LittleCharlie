// Supabase Edge Function: send-push
// Sends VAPID Web Push notifications for due reminders or on-demand test pushes.
// Required Supabase Function Secrets:
//   VAPID_PUBLIC_KEY
//   VAPID_PRIVATE_KEY
//   VAPID_SUBJECT (e.g. mailto:family@littlecharlie.local)
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//   FIREBASE_SERVICE_ACCOUNT_JSON (optional, enables native Android APK FCM push)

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

interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function getFcmAccessToken(sa: FirebaseServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    })
  );
  const signingInput = `${header}.${claim}`;

  const pemBody = sa.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const keyDer = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    keyDer.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt
    })
  });
  if (!res.ok) {
    throw new Error(`FCM OAuth failed: ${res.status}`);
  }
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new Error('Missing FCM access_token');
  return json.access_token;
}

async function sendFcmDataMessage(params: {
  sa: FirebaseServiceAccount;
  accessToken: string;
  token: string;
  data: Record<string, string>;
}): Promise<{ ok: boolean; unregistered?: boolean }> {
  const res = await fetch(
    `https://fcm.googleapis.com/v1/projects/${params.sa.project_id}/messages:send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: {
          token: params.token,
          android: { priority: 'HIGH' },
          data: params.data
        }
      })
    }
  );
  if (res.ok) return { ok: true };
  const text = await res.text();
  if (
    res.status === 404 ||
    text.includes('UNREGISTERED') ||
    (res.status === 400 && text.includes('INVALID_ARGUMENT'))
  ) {
    return { ok: false, unregistered: true };
  }
  return { ok: false };
}

function isInQuietHours(timezone: string, quietStart: string, quietEnd: string): boolean {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Australia/Adelaide',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(now);
    const hh = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
    const mm = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const currentMins = hh * 60 + mm;

    const [sh, sm] = (quietStart || '21:00').split(':').map(Number);
    const [eh, em] = (quietEnd || '07:00').split(':').map(Number);
    if (
      !Number.isFinite(sh) ||
      !Number.isFinite(sm) ||
      !Number.isFinite(eh) ||
      !Number.isFinite(em) ||
      sh < 0 || sh > 23 || eh < 0 || eh > 23 || sm < 0 || sm > 59 || em < 0 || em > 59
    ) {
      return false;
    }
    const startMins = sh * 60 + sm;
    const endMins = eh * 60 + em;
    if (startMins === endMins) return false;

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

  function timingSafeEqualStr(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  }

  function isAllowedWebPushEndpoint(endpoint: string): boolean {
    try {
      const url = new URL(endpoint);
      if (url.protocol !== 'https:') return false;
      const host = url.hostname.toLowerCase();
      return (
        host === 'web.push.apple.com' ||
        host.endsWith('.push.apple.com') ||
        host === 'fcm.googleapis.com' ||
        host === 'updates.push.services.mozilla.com' ||
        host === 'push.services.mozilla.com' ||
        host.endsWith('.notify.windows.com')
      );
    } catch {
      return false;
    }
  }

  // Verify caller is either the Supabase service/cron caller or an authenticated household user
  const authHeader = req.headers.get('Authorization') ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cronSecret = Deno.env.get('CRON_SECRET');
  const cronHeader = req.headers.get('X-Cron-Secret');
  let authorized = false;
  let isPrivilegedCaller = false;
  if (bearer && timingSafeEqualStr(bearer, serviceKey)) {
    authorized = true;
    isPrivilegedCaller = true;
  } else if (
    cronSecret &&
    ((cronHeader && timingSafeEqualStr(cronHeader, cronSecret)) ||
      (bearer && timingSafeEqualStr(bearer, cronSecret)))
  ) {
    authorized = true;
    isPrivilegedCaller = true;
  } else if (bearer && bearer.split('.').length === 3) {
    const { data: userData, error: authErr } = await admin.auth.getUser(bearer);
    if (!authErr && userData?.user) {
      authorized = true;
    }
  }
  if (!authorized) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  let firebaseSa: FirebaseServiceAccount | null = null;
  let fcmAccessToken: string | null = null;
  const rawFirebaseSa = Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON');
  if (rawFirebaseSa) {
    try {
      firebaseSa = JSON.parse(rawFirebaseSa) as FirebaseServiceAccount;
    } catch {
      firebaseSa = null;
    }
  }

  async function ensureFcmToken(): Promise<string | null> {
    if (!firebaseSa) return null;
    if (!fcmAccessToken) {
      fcmAccessToken = await getFcmAccessToken(firebaseSa);
    }
    return fcmAccessToken;
  }

  async function dispatchToSub(
    sub: PushSubRow,
    payload: {
      title: string;
      body: string;
      tag: string;
      action?: string;
      startMs?: string;
      recordId?: string;
      silent?: boolean;
      urgent?: boolean;
      leftSeconds?: number;
      rightSeconds?: number;
      activeSideStartedMs?: number;
    }
  ): Promise<{ ok: boolean; channel: 'fcm' | 'webpush'; status?: number; error?: string }> {
    if (sub.endpoint.startsWith('fcm:')) {
      if (!firebaseSa) return { ok: false, channel: 'fcm', error: 'Firebase not configured' };
      try {
        const accessToken = await ensureFcmToken();
        if (!accessToken) return { ok: false, channel: 'fcm', error: 'FCM token error' };
        const token = sub.endpoint.slice(4);
        const result = await sendFcmDataMessage({
          sa: firebaseSa,
          accessToken,
          token,
          data: {
            title: payload.title,
            body: payload.body,
            tag: payload.tag,
            action: payload.action ?? 'alert',
            ...(payload.startMs ? { startMs: payload.startMs } : {}),
            ...(payload.recordId ? { recordId: payload.recordId } : {}),
            ...(payload.silent ? { silent: 'true' } : {}),
            ...(typeof payload.leftSeconds === 'number' ? { leftSeconds: String(payload.leftSeconds) } : {}),
            ...(typeof payload.rightSeconds === 'number' ? { rightSeconds: String(payload.rightSeconds) } : {}),
            ...(typeof payload.activeSideStartedMs === 'number' && Number.isFinite(payload.activeSideStartedMs)
              ? { activeSideStartedMs: String(Math.round(payload.activeSideStartedMs)) }
              : {})
          }
        });
        if (result.unregistered) {
          await admin.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        }
        return { ok: result.ok, channel: 'fcm', ...(result.unregistered ? { status: 404, error: 'UNREGISTERED' } : {}) };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'FCM send error';
        console.error('[send-push] fcm failed:', msg);
        return { ok: false, channel: 'fcm', error: msg };
      }
    }

    // Never send silent pushes to Web Push / Apple APNs: iOS Safari revokes subscriptions after 3 silent pushes
    if (payload.silent) {
      return { ok: true, channel: 'webpush' };
    }

    if (!isAllowedWebPushEndpoint(sub.endpoint)) {
      return { ok: false, channel: 'webpush', error: 'Disallowed endpoint host' };
    }

    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({
          title: payload.title,
          body: payload.body,
          tag: payload.tag,
          action: payload.action ?? 'alert'
        }),
        {
          TTL: 3600,
          urgency: payload.urgent ? 'high' : 'normal'
        }
      );
      return { ok: true, channel: 'webpush' };
    } catch (err: unknown) {
      const e = err as { statusCode?: number; body?: string; message?: string };
      const status = e?.statusCode;
      const errDetail = (e?.body || e?.message || 'WebPush error').slice(0, 120);
      let host = 'unknown';
      try {
        host = new URL(sub.endpoint).hostname;
      } catch {
        // Ignore
      }
      console.error('[send-push] webpush failed:', { host, status, errDetail });
      if (status === 404 || status === 410) {
        await admin.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
      }
      return { ok: false, channel: 'webpush', status, error: errDetail };
    }
  }

  let body: {
    mode?: string;
    householdId?: string;
    excludeEndpoint?: string;
    reminderId?: string;
    startMs?: number;
    recordId?: string;
    silent?: boolean;
    leftSeconds?: number;
    rightSeconds?: number;
    activeSideStartedMs?: number;
  } = {};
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

    const subList = (subs ?? []) as PushSubRow[];
    let sent = 0;
    const details: Array<{ channel: string; ok: boolean; status?: number; error?: string }> = [];
    for (const sub of subList) {
      const res = await dispatchToSub(sub, {
        title: 'LittleCharlie Test Push',
        body: 'Background notifications are working on this phone.',
        tag: 'lc-test-push',
        action: 'alert',
        urgent: true
      });
      details.push(res);
      if (res.ok) sent++;
    }

    return new Response(JSON.stringify({ ok: true, sent, total: subList.length, details }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  // Scheduled cron mode: dispatch due reminders
  // Unprivileged user JWTs must scope dispatch to a specific householdId
  if (!isPrivilegedCaller && !body.householdId) {
    return new Response(JSON.stringify({ error: 'householdId required for user-triggered dispatch' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }

  const nowIso = new Date().toISOString();
  let remQuery = admin
    .from('push_reminders')
    .select('*')
    .is('sent_at', null);
  if (body.reminderId && body.householdId) {
    // Immediate partner-triggered dispatch by explicit reminderId bypasses client-vs-server due_at clock skew
    remQuery = remQuery.eq('id', body.reminderId).eq('household_id', body.householdId).limit(1);
  } else {
    remQuery = remQuery.lte('due_at', nowIso).order('due_at', { ascending: true }).limit(50);
    if (body.householdId) {
      remQuery = remQuery.eq('household_id', body.householdId);
    }
  }
  const { data: reminders } = await remQuery;

  let dispatched = 0;
  for (const rem of (reminders ?? []) as ReminderRow[]) {
    // Atomically claim this reminder before sending so concurrent cron/immediate invokes cannot double-send
    const { data: claimed } = await admin
      .from('push_reminders')
      .update({ sent_at: nowIso })
      .eq('id', rem.id)
      .is('sent_at', null)
      .select('id');
    if (!claimed || claimed.length === 0) continue;

    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('*')
      .eq('household_id', rem.household_id);

    let attempted = 0;
    let sentForRem = 0;
    for (const sub of (subs ?? []) as PushSubRow[]) {
      if (rem.category === 'partnerUpdates' && body.excludeEndpoint && sub.endpoint === body.excludeEndpoint) {
        continue;
      }
      const enabled = sub.prefs?.[rem.category] ?? true;
      if (!enabled) continue;
      if (!rem.urgent && isInQuietHours(sub.timezone, sub.quiet_start, sub.quiet_end)) {
        continue;
      }
      const idStr = rem.id ?? '';
      const isSleepId = idStr.startsWith('sleep-');
      const isFeedId = idStr.startsWith('feed-');
      const tag =
        rem.category === 'partnerUpdates' && (isSleepId || /^Sleep/i.test(rem.title))
          ? 'lc-active-sleep'
          : rem.category === 'partnerUpdates' && (isFeedId || /^Nursing/i.test(rem.title))
            ? 'lc-active-feed'
            : `lc-${rem.category}`;
      const action =
        rem.category === 'partnerUpdates' &&
        (idStr.startsWith('sleep-start-') || idStr.startsWith('feed-start-') || /^(Sleeping|Nursing\s*\()/i.test(rem.title))
          ? 'timer_start'
          : rem.category === 'partnerUpdates' &&
              (idStr.startsWith('sleep-end-') || idStr.startsWith('feed-end-') || /^(Sleep|Nursing) (ended|paused|reset)/i.test(rem.title))
            ? 'timer_end'
            : 'alert';
      const isTargeted = Boolean(body.reminderId && body.reminderId === idStr);
      const silent =
        action === 'timer_end' &&
        ((isTargeted && Boolean(body.silent)) || /^(sleep|feed)-end-(pause|reset|del|switch)-/.test(idStr));
      const matchedRecordId =
        (isTargeted && typeof body.recordId === 'string' && body.recordId) ||
        idStr.match(/^(?:sleep|feed)-(?:start|end)-(?:pause-|reset-|del-|switch-|side-|resume-)?(.+)$/)?.[1] ||
        undefined;
      const bodyStartMs = isTargeted && typeof body.startMs === 'number' && Number.isFinite(body.startMs) ? body.startMs : NaN;
      const startMs =
        action === 'timer_start'
          ? String(
              Number.isFinite(bodyStartMs)
                ? Math.round(bodyStartMs)
                : Number.isFinite(Date.parse(rem.due_at))
                  ? Date.parse(rem.due_at)
                  : Date.now()
            )
          : undefined;
      attempted++;
      const res = await dispatchToSub(sub, {
        title: rem.title,
        body: rem.body,
        tag,
        action,
        startMs,
        recordId: matchedRecordId,
        silent,
        urgent: rem.urgent,
        ...(isTargeted && typeof body.leftSeconds === 'number' ? { leftSeconds: body.leftSeconds } : {}),
        ...(isTargeted && typeof body.rightSeconds === 'number' ? { rightSeconds: body.rightSeconds } : {}),
        ...(isTargeted && typeof body.activeSideStartedMs === 'number' ? { activeSideStartedMs: body.activeSideStartedMs } : {})
      });
      if (res.ok) {
        dispatched++;
        sentForRem++;
      }
    }

    // Release claim for retry on the next cron if all deliveries transiently failed (cap retries at 2h past due_at)
    const dueMs = Date.parse(rem.due_at);
    const withinRetryWindow = Number.isFinite(dueMs) && Date.now() - dueMs < 2 * 3600 * 1000;
    if (attempted > 0 && sentForRem === 0 && withinRetryWindow) {
      await admin.from('push_reminders').update({ sent_at: null }).eq('id', rem.id);
    }
  }

  return new Response(JSON.stringify({ ok: true, dispatched }), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
});
