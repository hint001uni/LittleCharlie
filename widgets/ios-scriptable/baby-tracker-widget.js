// Baby Tracker iPhone 16 Home Screen Widget (Scriptable - $0)
// Setup on iPhone: paste into Scriptable, set your Supabase URL, Anon Key, and Family Passphrase once.

const SUPABASE_URL = "https://YOUR_PROJECT.supabase.co";
const SUPABASE_ANON_KEY = "YOUR_ANON_KEY";
const FAMILY_EMAIL = "family@babytracker.local";
const FAMILY_PASSPHRASE = "YOUR_FAMILY_PASSPHRASE";
const APP_URL = "https://your-baby-tracker.pages.dev";

async function fetchLatestSummary() {
  try {
    const authReq = new Request(`${SUPABASE_URL}/auth/v1/token?grant_type=password`);
    authReq.method = "POST";
    authReq.headers = { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" };
    authReq.body = JSON.stringify({ email: FAMILY_EMAIL, password: FAMILY_PASSPHRASE });
    const auth = await authReq.loadJSON();
    if (!auth.access_token) throw new Error("Auth failed");

    const dataReq = new Request(
      `${SUPABASE_URL}/rest/v1/sync_records?deleted=eq.false&order=updated_at.desc&limit=30`
    );
    dataReq.headers = {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${auth.access_token}`
    };
    const rows = await dataReq.loadJSON();
    const latest = (type) => rows.find((r) => r.record_type === type)?.payload;

    const minsAgo = (iso) => {
      if (!iso) return "--";
      const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
      const h = Math.floor(m / 60);
      return h > 0 ? `${h}h ${m % 60}m` : `${m}m ago`;
    };

    const sleep = latest("sleeps");
    const feed = latest("feeds");
    const nappy = latest("nappies");
    return {
      sleep: sleep && !sleep.endUtc ? "Sleeping" : minsAgo(sleep?.endUtc || sleep?.startUtc),
      feed: feed && !feed.endUtc ? "Feeding" : minsAgo(feed?.endUtc || feed?.startUtc),
      nappy: minsAgo(nappy?.timestampUtc),
      status: "Live"
    };
  } catch {
    return { sleep: "--", feed: "--", nappy: "--", status: "Offline" };
  }
}

async function createWidget() {
  const data = await fetchLatestSummary();
  const w = new ListWidget();
  w.backgroundColor = new Color("#111318");
  w.setPadding(14, 16, 14, 16);
  w.url = APP_URL;

  const header = w.addStack();
  header.layoutHorizontally();
  const title = header.addText("Baby Tracker");
  title.font = Font.semiboldSystemFont(14);
  title.textColor = new Color("#F3F4F6");
  header.addSpacer();
  const badge = header.addText(data.status);
  badge.font = Font.mediumSystemFont(12);
  badge.textColor = new Color(data.status === "Live" ? "#34D399" : "#FBBF24");

  w.addSpacer(10);

  const row = w.addStack();
  row.layoutHorizontally();
  row.spacing = 8;

  const cards = [
    { label: "Sleep", value: data.sleep, color: "#818CF8" },
    { label: "Feed", value: data.feed, color: "#F59E0B" },
    { label: "Nappy", value: data.nappy, color: "#34D399" }
  ];

  for (const c of cards) {
    const box = row.addStack();
    box.layoutVertically();
    box.backgroundColor = new Color("#1A1E26");
    box.cornerRadius = 12;
    box.setPadding(8, 10, 8, 10);
    const l = box.addText(c.label);
    l.font = Font.regularSystemFont(11);
    l.textColor = new Color("#A8B1C2");
    const v = box.addText(c.value);
    v.font = Font.boldSystemFont(14);
    v.textColor = new Color(c.color);
  }

  return w;
}

const widget = await createWidget();
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();
