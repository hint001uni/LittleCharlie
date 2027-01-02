package au.littlecharlie.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.SharedPreferences;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Syncs Android widget and lock-screen timer actions directly to Supabase and triggers
 * partner push notifications in the background without requiring the WebView/app to open.
 * Shares a single synchronized Supabase Auth storage SharedPreferences key with JS so
 * rotated refresh tokens never conflict.
 */
public final class WidgetCloudSync {
    public static final String SYNC_CFG_PREFS = "lc_widget_sync_cfg";
    public static final String AUTH_STORAGE_PREFS = "lc_supabase_auth";
    public static final Object AUTH_LOCK = new Object();
    private static final Object REFRESH_LOCK = new Object();

    private static final String KEY_SUPABASE_URL = "supabaseUrl";
    private static final String KEY_SUPABASE_ANON_KEY = "supabaseAnonKey";
    private static final String KEY_HOUSEHOLD_ID = "householdId";
    private static final String KEY_ACTIVE_CHILD_ID = "activeChildId";
    private static final String KEY_AUTH_STORAGE_KEY = "authStorageKey";
    private static final String KEY_FCM_ENDPOINT = "fcmEndpoint";

    private static final int CONNECT_TIMEOUT_MS = 2500;
    private static final int READ_TIMEOUT_MS = 3000;
    private static final long RECEIVER_DEADLINE_MS = 7500L;

    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final ScheduledExecutorService WATCHDOG = Executors.newSingleThreadScheduledExecutor();

    private WidgetCloudSync() {}

    public static final class ActionPayload {
        public final String pendingActionId;
        public final String action;
        public final long nowMs;
        public final String recordId;
        public final long startMs;
        public final String nursingSide;
        public final int leftSec;
        public final int rightSec;
        public final int pausedTotalSeconds;
        public final String prevOppositeId;
        public final long prevOppositeStartMs;
        public final int prevFeedLeftSec;
        public final int prevFeedRightSec;
        public final int prevSleepPausedSec;

        public ActionPayload(
            String pendingActionId,
            String action,
            long nowMs,
            String recordId,
            long startMs,
            String nursingSide,
            int leftSec,
            int rightSec,
            int pausedTotalSeconds,
            String prevOppositeId,
            long prevOppositeStartMs,
            int prevFeedLeftSec,
            int prevFeedRightSec,
            int prevSleepPausedSec
        ) {
            this.pendingActionId = pendingActionId;
            this.action = action;
            this.nowMs = nowMs;
            this.recordId = recordId;
            this.startMs = startMs;
            this.nursingSide = nursingSide;
            this.leftSec = leftSec;
            this.rightSec = rightSec;
            this.pausedTotalSeconds = Math.max(0, pausedTotalSeconds);
            this.prevOppositeId = prevOppositeId;
            this.prevOppositeStartMs = prevOppositeStartMs;
            this.prevFeedLeftSec = prevFeedLeftSec;
            this.prevFeedRightSec = prevFeedRightSec;
            this.prevSleepPausedSec = Math.max(0, prevSleepPausedSec);
        }
    }

    public static void saveConfig(
        Context ctx,
        String supabaseUrl,
        String supabaseAnonKey,
        String householdId,
        String activeChildId,
        String authStorageKey,
        String fcmEndpoint
    ) {
        SharedPreferences prefs = ctx.getSharedPreferences(SYNC_CFG_PREFS, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();
        if (supabaseUrl != null && !supabaseUrl.isEmpty()) editor.putString(KEY_SUPABASE_URL, trimTrailingSlash(supabaseUrl));
        if (supabaseAnonKey != null && !supabaseAnonKey.isEmpty()) editor.putString(KEY_SUPABASE_ANON_KEY, supabaseAnonKey);
        if (householdId != null && !householdId.isEmpty()) editor.putString(KEY_HOUSEHOLD_ID, householdId);
        if (activeChildId != null && !activeChildId.isEmpty()) editor.putString(KEY_ACTIVE_CHILD_ID, activeChildId);
        if (authStorageKey != null && !authStorageKey.isEmpty()) editor.putString(KEY_AUTH_STORAGE_KEY, authStorageKey);
        if (fcmEndpoint != null && !fcmEndpoint.isEmpty()) editor.putString(KEY_FCM_ENDPOINT, fcmEndpoint);
        editor.apply();
    }

    public static void updateFcmEndpoint(Context ctx, String token) {
        if (token == null || token.isEmpty()) return;
        ctx.getSharedPreferences(SYNC_CFG_PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_FCM_ENDPOINT, "fcm:" + token)
            .apply();
    }

    public static void clearConfigAndAuth(Context ctx) {
        ctx.getSharedPreferences(SYNC_CFG_PREFS, Context.MODE_PRIVATE).edit().clear().apply();
        synchronized (AUTH_LOCK) {
            ctx.getSharedPreferences(AUTH_STORAGE_PREFS, Context.MODE_PRIVATE).edit().clear().commit();
        }
    }

    public static String getAuthItem(Context ctx, String key) {
        synchronized (AUTH_LOCK) {
            return ctx.getSharedPreferences(AUTH_STORAGE_PREFS, Context.MODE_PRIVATE).getString(key, null);
        }
    }

    public static void setAuthItem(Context ctx, String key, String value) {
        synchronized (AUTH_LOCK) {
            ctx.getSharedPreferences(AUTH_STORAGE_PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString(key, value)
                .commit();
        }
    }

    public static void removeAuthItem(Context ctx, String key) {
        synchronized (AUTH_LOCK) {
            ctx.getSharedPreferences(AUTH_STORAGE_PREFS, Context.MODE_PRIVATE)
                .edit()
                .remove(key)
                .commit();
        }
    }

    public static void dispatchFromReceiver(
        Context context,
        BroadcastReceiver.PendingResult pendingResult,
        ActionPayload payload
    ) {
        final Context appCtx = context.getApplicationContext();
        final AtomicBoolean finished = new AtomicBoolean(false);
        final Runnable finishOnce = () -> {
            if (pendingResult != null && finished.compareAndSet(false, true)) {
                try {
                    pendingResult.finish();
                } catch (Exception ignored) {
                    // Already finished
                }
            }
        };
        // Guarantee BroadcastReceiver finishes well under Android's ~10s ANR window
        WATCHDOG.schedule(finishOnce, RECEIVER_DEADLINE_MS, TimeUnit.MILLISECONDS);
        EXECUTOR.execute(() -> {
            try {
                syncActionBlocking(appCtx, payload);
            } catch (Exception ignored) {
                // Offline-first: pending action remains queued for JS drain on next open
            } finally {
                // Notify JS after cloud sync attempt so foreground WebView never races and double-pushes
                TimerNotificationPlugin.notifyPendingActionsAvailable();
                finishOnce.run();
            }
        });
    }

    private static void syncActionBlocking(Context ctx, ActionPayload p) {
        SharedPreferences cfg = ctx.getSharedPreferences(SYNC_CFG_PREFS, Context.MODE_PRIVATE);
        String supabaseUrl = cfg.getString(KEY_SUPABASE_URL, "");
        String anonKey = cfg.getString(KEY_SUPABASE_ANON_KEY, "");
        String householdId = cfg.getString(KEY_HOUSEHOLD_ID, "");
        String childId = cfg.getString(KEY_ACTIVE_CHILD_ID, "");
        String authKey = cfg.getString(KEY_AUTH_STORAGE_KEY, "");
        String fcmEndpoint = cfg.getString(KEY_FCM_ENDPOINT, "");
        if (fcmEndpoint.isEmpty()) {
            String fcmToken = ctx.getSharedPreferences("lc_fcm_prefs", Context.MODE_PRIVATE).getString("fcm_token", "");
            if (fcmToken != null && !fcmToken.isEmpty()) {
                fcmEndpoint = "fcm:" + fcmToken;
            }
        }

        if (supabaseUrl.isEmpty() || !supabaseUrl.startsWith("https://")
            || anonKey.isEmpty() || householdId.isEmpty() || childId.isEmpty() || authKey.isEmpty()) {
            return;
        }
        if (p.recordId == null || p.recordId.isEmpty()) {
            return;
        }

        String accessToken = getValidAccessToken(ctx, supabaseUrl, anonKey, authKey);
        if (accessToken == null || accessToken.isEmpty()) {
            return;
        }

        String nowIso = toUtcIso(p.nowMs);
        String localTime = formatLocalTime(p.nowMs);
        boolean syncOk = false;

        try {
            if ("start_sleep".equals(p.action)) {
                // Close mutually exclusive active nursing feed first if one was running
                if (p.prevOppositeId != null && !p.prevOppositeId.isEmpty()) {
                    long feedStartMs = p.prevOppositeStartMs > 0L ? p.prevOppositeStartMs : p.nowMs;
                    JSONObject closedFeed = buildFeedRecord(
                        p.prevOppositeId,
                        childId,
                        toUtcIso(feedStartMs),
                        nowIso,
                        p.prevFeedLeftSec,
                        p.prevFeedRightSec,
                        null,
                        null,
                        nowIso
                    );
                    if (upsertSyncRecord(supabaseUrl, anonKey, accessToken, householdId, "feeds", p.prevOppositeId, closedFeed)) {
                        sendPartnerPush(
                            supabaseUrl, anonKey, accessToken, householdId, fcmEndpoint,
                            "feed-end-switch-" + p.prevOppositeId,
                            "Nursing ended",
                            "Ended at " + localTime,
                            p.nowMs, p.prevOppositeId, true
                        );
                    }
                }

                JSONObject sleepRec = new JSONObject();
                sleepRec.put("id", p.recordId);
                sleepRec.put("childId", childId);
                sleepRec.put("startUtc", nowIso);
                sleepRec.put("kind", inferSleepKind(p.nowMs));
                sleepRec.put("pausedTotalSeconds", 0);
                sleepRec.put("updatedAt", nowIso);

                syncOk = upsertSyncRecord(supabaseUrl, anonKey, accessToken, householdId, "sleeps", p.recordId, sleepRec);
                if (syncOk) {
                    deletePushReminder(supabaseUrl, anonKey, accessToken, householdId, "nap-" + childId);
                    sendPartnerPush(
                        supabaseUrl, anonKey, accessToken, householdId, fcmEndpoint,
                        "sleep-start-" + p.recordId,
                        "Sleeping \u00b7 since " + localTime,
                        "Tap to open timer",
                        p.nowMs, p.recordId, false
                    );
                }
            } else if ("stop_sleep".equals(p.action)) {
                long startMs = p.startMs > 0L && p.startMs <= p.nowMs ? p.startMs : p.nowMs;
                JSONObject sleepRec = new JSONObject();
                sleepRec.put("id", p.recordId);
                sleepRec.put("childId", childId);
                sleepRec.put("startUtc", toUtcIso(startMs));
                sleepRec.put("endUtc", nowIso);
                sleepRec.put("kind", inferSleepKind(startMs));
                sleepRec.put("pausedTotalSeconds", p.pausedTotalSeconds);
                sleepRec.put("updatedAt", nowIso);

                syncOk = upsertSyncRecord(supabaseUrl, anonKey, accessToken, householdId, "sleeps", p.recordId, sleepRec);
                if (syncOk) {
                    int mins = Math.max(1, (int) Math.round(((p.nowMs - startMs) / 60000.0) - (p.pausedTotalSeconds / 60.0)));
                    sendPartnerPush(
                        supabaseUrl, anonKey, accessToken, householdId, fcmEndpoint,
                        "sleep-end-" + p.recordId,
                        "Sleep ended (" + formatDurationMinutes(mins) + ")",
                        "Ended at " + localTime,
                        p.nowMs, p.recordId, false
                    );
                }
            } else if ("start_feed".equals(p.action)) {
                if (p.prevOppositeId != null && !p.prevOppositeId.isEmpty()) {
                    long sleepStartMs = p.prevOppositeStartMs > 0L ? p.prevOppositeStartMs : p.nowMs;
                    JSONObject closedSleep = new JSONObject();
                    closedSleep.put("id", p.prevOppositeId);
                    closedSleep.put("childId", childId);
                    closedSleep.put("startUtc", toUtcIso(sleepStartMs));
                    closedSleep.put("endUtc", nowIso);
                    closedSleep.put("kind", inferSleepKind(sleepStartMs));
                    closedSleep.put("pausedTotalSeconds", p.prevSleepPausedSec);
                    closedSleep.put("updatedAt", nowIso);
                    if (upsertSyncRecord(supabaseUrl, anonKey, accessToken, householdId, "sleeps", p.prevOppositeId, closedSleep)) {
                        sendPartnerPush(
                            supabaseUrl, anonKey, accessToken, householdId, fcmEndpoint,
                            "sleep-end-switch-" + p.prevOppositeId,
                            "Sleep ended",
                            "Ended at " + localTime,
                            p.nowMs, p.prevOppositeId, true
                        );
                    }
                }

                String side = (p.nursingSide != null && !p.nursingSide.isEmpty()) ? p.nursingSide : "L";
                JSONObject feedRec = buildFeedRecord(
                    p.recordId, childId, nowIso, null, 0, 0, side, nowIso, nowIso
                );
                syncOk = upsertSyncRecord(supabaseUrl, anonKey, accessToken, householdId, "feeds", p.recordId, feedRec);
                if (syncOk) {
                    sendPartnerPush(
                        supabaseUrl, anonKey, accessToken, householdId, fcmEndpoint,
                        "feed-start-" + p.recordId,
                        "Nursing (" + side + ") \u00b7 since " + localTime,
                        "Tap to open timer",
                        p.nowMs, p.recordId, false
                    );
                }
            } else if ("switch_feed".equals(p.action)) {
                long startMs = p.startMs > 0L && p.startMs <= p.nowMs ? p.startMs : p.nowMs;
                String side = (p.nursingSide != null && !p.nursingSide.isEmpty()) ? p.nursingSide : "L";
                JSONObject feedRec = buildFeedRecord(
                    p.recordId, childId, toUtcIso(startMs), null, p.leftSec, p.rightSec, side, nowIso, nowIso
                );
                syncOk = upsertSyncRecord(supabaseUrl, anonKey, accessToken, householdId, "feeds", p.recordId, feedRec);
                if (syncOk) {
                    long effectiveStartMs = p.nowMs - ((long) (p.leftSec + p.rightSec) * 1000L);
                    sendPartnerPush(
                        supabaseUrl, anonKey, accessToken, householdId, fcmEndpoint,
                        "feed-start-side-" + p.recordId + "-" + p.nowMs,
                        "Nursing (" + side + ") \u00b7 since " + formatLocalTime(startMs),
                        "Tap to open timer",
                        effectiveStartMs > 0L ? effectiveStartMs : startMs, p.recordId, false
                    );
                }
            } else if ("stop_feed".equals(p.action)) {
                long startMs = p.startMs > 0L && p.startMs <= p.nowMs ? p.startMs : p.nowMs;
                JSONObject feedRec = buildFeedRecord(
                    p.recordId, childId, toUtcIso(startMs), nowIso, p.leftSec, p.rightSec, null, null, nowIso
                );
                syncOk = upsertSyncRecord(supabaseUrl, anonKey, accessToken, householdId, "feeds", p.recordId, feedRec);
                if (syncOk) {
                    int totalSec = Math.max(0, p.leftSec + p.rightSec);
                    int mins = totalSec > 0
                        ? Math.max(1, (int) Math.round(totalSec / 60.0))
                        : Math.max(1, (int) Math.round((p.nowMs - startMs) / 60000.0));
                    sendPartnerPush(
                        supabaseUrl, anonKey, accessToken, householdId, fcmEndpoint,
                        "feed-end-" + p.recordId,
                        "Nursing ended (" + formatDurationMinutes(mins) + ")",
                        "Ended at " + localTime,
                        p.nowMs, p.recordId, false
                    );
                }
            }
        } catch (Exception ignored) {
            syncOk = false;
        }

        if (syncOk && p.pendingActionId != null && !p.pendingActionId.isEmpty()) {
            TimerNotificationPlugin.markPendingActionCloudSynced(ctx, p.pendingActionId);
        }
    }

    private static JSONObject buildFeedRecord(
        String id,
        String childId,
        String startUtc,
        String endUtc,
        int leftSec,
        int rightSec,
        String activeSide,
        String activeSideStartedUtc,
        String updatedAt
    ) throws Exception {
        JSONObject rec = new JSONObject();
        rec.put("id", id);
        rec.put("childId", childId);
        rec.put("startUtc", startUtc);
        if (endUtc != null) {
            rec.put("endUtc", endUtc);
        }
        rec.put("mode", "breast");
        String sideSummary;
        if (leftSec > 0 && rightSec > 0) {
            sideSummary = "both";
        } else if (activeSide != null) {
            sideSummary = activeSide;
        } else {
            sideSummary = rightSec > leftSec ? "R" : "L";
        }
        rec.put("side", sideSummary);
        rec.put("leftSeconds", Math.max(0, leftSec));
        rec.put("rightSeconds", Math.max(0, rightSec));
        if (activeSide != null) {
            rec.put("activeSide", activeSide);
            if (activeSideStartedUtc != null) {
                rec.put("activeSideStartedUtc", activeSideStartedUtc);
            }
            rec.put("lastSide", activeSide);
        } else {
            rec.put("activeSide", JSONObject.NULL);
            rec.put("lastSide", rightSec > leftSec ? "R" : "L");
        }
        rec.put("updatedAt", updatedAt);
        return rec;
    }

    private static String getValidAccessToken(Context ctx, String supabaseUrl, String anonKey, String authKey) {
        String raw = getAuthItem(ctx, authKey);
        if (raw == null || raw.isEmpty()) return null;
        try {
            JSONObject session = new JSONObject(raw);
            String accessToken = session.optString("access_token", "");
            long expiresAt = session.optLong("expires_at", 0L);
            long nowSec = System.currentTimeMillis() / 1000L;
            if (!accessToken.isEmpty() && expiresAt > nowSec + 60L) {
                return accessToken;
            }
        } catch (Exception ignored) {
            return null;
        }

        // Perform network refresh under REFRESH_LOCK without holding AUTH_LOCK across network I/O
        synchronized (REFRESH_LOCK) {
            String latestRaw = getAuthItem(ctx, authKey);
            if (latestRaw == null || latestRaw.isEmpty()) return null;
            try {
                JSONObject session = new JSONObject(latestRaw);
                String accessToken = session.optString("access_token", "");
                String refreshToken = session.optString("refresh_token", "");
                long expiresAt = session.optLong("expires_at", 0L);
                long nowSec = System.currentTimeMillis() / 1000L;
                if (!accessToken.isEmpty() && expiresAt > nowSec + 60L) {
                    return accessToken;
                }
                if (refreshToken.isEmpty()) {
                    return accessToken.isEmpty() ? null : accessToken;
                }

                JSONObject reqBody = new JSONObject();
                reqBody.put("refresh_token", refreshToken);
                HttpResult res = httpJson(
                    "POST",
                    supabaseUrl + "/auth/v1/token?grant_type=refresh_token",
                    anonKey,
                    null,
                    null,
                    reqBody.toString()
                );
                if (res.status >= 200 && res.status < 300 && res.body != null && !res.body.isEmpty()) {
                    JSONObject nextSession = new JSONObject(res.body);
                    String nextAccess = nextSession.optString("access_token", "");
                    if (!nextAccess.isEmpty()) {
                        if (!nextSession.has("expires_at") || nextSession.optLong("expires_at", 0L) <= 0L) {
                            long expiresIn = nextSession.optLong("expires_in", 3600L);
                            nextSession.put("expires_at", (System.currentTimeMillis() / 1000L) + expiresIn);
                        }
                        setAuthItem(ctx, authKey, nextSession.toString());
                        return nextAccess;
                    }
                }
            } catch (Exception ignored) {
                // Fall through
            }
            return null;
        }
    }

    private static boolean upsertSyncRecord(
        String supabaseUrl,
        String anonKey,
        String accessToken,
        String householdId,
        String table,
        String recordId,
        JSONObject payload
    ) throws Exception {
        JSONObject row = new JSONObject();
        row.put("id", table + ":" + recordId);
        row.put("household_id", householdId);
        row.put("record_type", table);
        row.put("payload", payload);
        row.put("deleted", false);
        // Use monotonic flush time so pullFromSupabase cursor always sees this write
        row.put("updated_at", toUtcIso(System.currentTimeMillis()));

        JSONArray arr = new JSONArray();
        arr.put(row);

        HttpResult res = httpJson(
            "POST",
            supabaseUrl + "/rest/v1/sync_records?on_conflict=id",
            anonKey,
            accessToken,
            "resolution=merge-duplicates,return=minimal",
            arr.toString()
        );
        return res.status >= 200 && res.status < 300;
    }

    private static void deletePushReminder(
        String supabaseUrl,
        String anonKey,
        String accessToken,
        String householdId,
        String reminderId
    ) {
        try {
            String encodedId = URLEncoder.encode(reminderId, "UTF-8");
            String encodedHh = URLEncoder.encode(householdId, "UTF-8");
            httpJson(
                "DELETE",
                supabaseUrl + "/rest/v1/push_reminders?id=eq." + encodedId + "&household_id=eq." + encodedHh,
                anonKey,
                accessToken,
                null,
                null
            );
        } catch (Exception ignored) {
            // Best effort
        }
    }

    private static void sendPartnerPush(
        String supabaseUrl,
        String anonKey,
        String accessToken,
        String householdId,
        String excludeEndpoint,
        String reminderId,
        String title,
        String body,
        long eventMs,
        String recordId,
        boolean silent
    ) {
        try {
            // Shift due_at 5s into the past to avoid client-ahead clock skew
            String dueIso = toUtcIso(System.currentTimeMillis() - 5000L);
            String nowIso = toUtcIso(System.currentTimeMillis());

            JSONObject rem = new JSONObject();
            rem.put("id", reminderId);
            rem.put("household_id", householdId);
            rem.put("category", "partnerUpdates");
            rem.put("urgent", true);
            rem.put("due_at", dueIso);
            rem.put("title", title);
            rem.put("body", body);
            rem.put("sent_at", JSONObject.NULL);
            rem.put("updated_at", nowIso);

            JSONArray arr = new JSONArray();
            arr.put(rem);

            HttpResult upsertRes = httpJson(
                "POST",
                supabaseUrl + "/rest/v1/push_reminders?on_conflict=id",
                anonKey,
                accessToken,
                "resolution=merge-duplicates,return=minimal",
                arr.toString()
            );
            if (upsertRes.status < 200 || upsertRes.status >= 300) {
                return;
            }

            JSONObject fnBody = new JSONObject();
            fnBody.put("mode", "cron");
            fnBody.put("householdId", householdId);
            fnBody.put("reminderId", reminderId);
            if (excludeEndpoint != null && !excludeEndpoint.isEmpty()) {
                fnBody.put("excludeEndpoint", excludeEndpoint);
            }
            if (eventMs > 0L) {
                fnBody.put("startMs", eventMs);
            }
            if (recordId != null && !recordId.isEmpty()) {
                fnBody.put("recordId", recordId);
            }
            if (silent) {
                fnBody.put("silent", true);
            }

            httpJson(
                "POST",
                supabaseUrl + "/functions/v1/send-push",
                anonKey,
                accessToken,
                null,
                fnBody.toString()
            );
        } catch (Exception ignored) {
            // Best effort
        }
    }

    private static final class HttpResult {
        final int status;
        final String body;
        HttpResult(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private static HttpResult httpJson(
        String method,
        String urlStr,
        String anonKey,
        String bearerToken,
        String preferHeader,
        String jsonBody
    ) throws Exception {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("apikey", anonKey);
            conn.setRequestProperty("Content-Type", "application/json");
            if (bearerToken != null && !bearerToken.isEmpty()) {
                conn.setRequestProperty("Authorization", "Bearer " + bearerToken);
            }
            if (preferHeader != null && !preferHeader.isEmpty()) {
                conn.setRequestProperty("Prefer", preferHeader);
            }
            if (jsonBody != null) {
                conn.setDoOutput(true);
                byte[] bytes = jsonBody.getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }
            }
            int code = conn.getResponseCode();
            InputStream is = code >= 200 && code < 400 ? conn.getInputStream() : conn.getErrorStream();
            StringBuilder sb = new StringBuilder();
            if (is != null) {
                try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = br.readLine()) != null) {
                        sb.append(line);
                    }
                }
            }
            return new HttpResult(code, sb.toString());
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    static String trimTrailingSlash(String s) {
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }

    static String toUtcIso(long ms) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(new Date(ms));
    }

    private static String formatLocalTime(long ms) {
        SimpleDateFormat sdf = new SimpleDateFormat("h:mm a", Locale.getDefault());
        return sdf.format(new Date(ms)).toLowerCase(Locale.getDefault());
    }

    static String inferSleepKind(long ms) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(ms);
        double hour = cal.get(Calendar.HOUR_OF_DAY) + (cal.get(Calendar.MINUTE) / 60.0);
        return (hour >= 18.5 || hour < 6.0) ? "night" : "nap";
    }

    static String formatDurationMinutes(int totalMins) {
        if (totalMins < 60) return totalMins + "m";
        int h = totalMins / 60;
        int m = totalMins % 60;
        return m > 0 ? (h + "h " + m + "m") : (h + "h");
    }
}
