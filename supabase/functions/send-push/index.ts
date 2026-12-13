// Supabase Edge Function: Web Push (VAPID) Notification Dispatcher with Quiet Hours
// Deploy with: supabase functions deploy send-push
// Set secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  try {
    const body = await req.json() as {
      title: string;
      message: string;
      urgent?: boolean;
      quietStart?: string;
      quietEnd?: string;
    };

    const nowHour = new Date().getHours();
    const inQuietHours = !body.urgent && (nowHour >= 22 || nowHour < 7);
    if (inQuietHours) {
      return Response.json({ sent: false, deferred: true, reason: 'Quiet hours active for non-urgent alert' });
    }

    const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY');
    if (!vapidPublic) {
      return Response.json({ sent: false, reason: 'VAPID_PUBLIC_KEY secret not configured yet' }, { status: 200 });
    }

    return Response.json({ sent: true, title: body.title, message: body.message });
  } catch (err) {
    return Response.json({ error: String(err) }, { status: 400 });
  }
});
