package au.littlecharlie.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "TimerNotification")
public class TimerNotificationPlugin extends Plugin {
    public static final String TAG_SLEEP = "lc-active-sleep";
    public static final String TAG_FEED = "lc-active-feed";
    private static final String CHANNEL_ID = "lc_active_timers";
    private static final String PENDING_PREFS = "lc_pending_actions";
    private static final String KEY_PENDING_QUEUE = "queue_v2";
    private static final int SLEEP_NOTIF_ID = 1001;
    private static final int FEED_NOTIF_ID = 1002;
    private static final int REQ_POST_NOTIF = 4001;
    private static volatile TimerNotificationPlugin activeInstance;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    public static synchronized String enqueuePendingAction(Context ctx, String action, long timestampMs) {
        return enqueuePendingAction(ctx, action, timestampMs, null);
    }

    public static synchronized String enqueuePendingAction(Context ctx, String action, long timestampMs, String recordId) {
        SharedPreferences prefs = ctx.getSharedPreferences(PENDING_PREFS, Context.MODE_PRIVATE);
        String id = UUID.randomUUID().toString();
        try {
            JSONArray queue = new JSONArray(prefs.getString(KEY_PENDING_QUEUE, "[]"));
            JSONObject item = new JSONObject();
            item.put("id", id);
            item.put("action", action);
            item.put("timestampMs", timestampMs);
            if (recordId != null && !recordId.isEmpty()) {
                item.put("recordId", recordId);
            }
            item.put("cloudSynced", false);
            queue.put(item);
            prefs.edit().putString(KEY_PENDING_QUEUE, queue.toString()).commit();
        } catch (Exception ignored) {
            // Ignore serialization errors
        }
        return id;
    }

    public static synchronized void markPendingActionCloudSynced(Context ctx, String actionId) {
        if (actionId == null || actionId.isEmpty()) return;
        SharedPreferences prefs = ctx.getSharedPreferences(PENDING_PREFS, Context.MODE_PRIVATE);
        try {
            JSONArray arr = new JSONArray(prefs.getString(KEY_PENDING_QUEUE, "[]"));
            boolean changed = false;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.getJSONObject(i);
                if (actionId.equals(item.optString("id", ""))) {
                    item.put("cloudSynced", true);
                    changed = true;
                }
            }
            if (changed) {
                prefs.edit().putString(KEY_PENDING_QUEUE, arr.toString()).commit();
            }
        } catch (Exception ignored) {
            // Ignore
        }
    }

    public static void notifyPendingActionsAvailable() {
        TimerNotificationPlugin inst = activeInstance;
        if (inst != null && inst.hasListeners("timerAction")) {
            JSObject data = new JSObject();
            data.put("pending", true);
            inst.notifyListeners("timerAction", data, false);
        }
    }

    private static int notificationIdForTag(String tag) {
        return TAG_FEED.equals(tag) ? FEED_NOTIF_ID : SLEEP_NOTIF_ID;
    }

    private static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Active Timers",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Live ticking Sleep and Nursing timers");
            channel.setShowBadge(false);
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    public static void showActiveTimerNotification(
        Context ctx,
        String tag,
        String title,
        String body,
        long startMs
    ) {
        showActiveTimerNotification(ctx, tag, title, body, startMs, null);
    }

    public static void showActiveTimerNotification(
        Context ctx,
        String tag,
        String title,
        String body,
        long startMs,
        String recordId
    ) {
        showActiveTimerNotification(ctx, tag, title, body, startMs, recordId, -1, -1, -1L, -1);
    }

    public static void showActiveTimerNotification(
        Context ctx,
        String tag,
        String title,
        String body,
        long startMs,
        String recordId,
        int leftSec,
        int rightSec,
        long sideStartedMs,
        int pausedTotalSec
    ) {
        // Always update the Home Screen widget first even if notification permission is denied
        LittleCharlieWidgetProvider.setActiveTimer(
            ctx, tag, title, startMs, recordId, leftSec, rightSec, sideStartedMs, pausedTotalSec
        );

        ensureChannel(ctx);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        Intent launchIntent = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (launchIntent != null) {
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        }
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = launchIntent != null
            ? PendingIntent.getActivity(ctx, notificationIdForTag(tag), launchIntent, piFlags)
            : null;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_littlecharlie)
            .setContentTitle(title)
            .setContentText(body)
            .setWhen(startMs)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS);

        if (contentIntent != null) {
            builder.setContentIntent(contentIntent);
        }

        if ("lc-active-feed".equals(tag)) {
            Intent switchIntent = new Intent(ctx, TimerActionReceiver.class);
            switchIntent.setAction(TimerActionReceiver.ACTION_SWITCH_FEED);
            builder.addAction(
                0,
                "Switch Side",
                PendingIntent.getBroadcast(ctx, 2001, switchIntent, piFlags)
            );
            Intent stopIntent = new Intent(ctx, TimerActionReceiver.class);
            stopIntent.setAction(TimerActionReceiver.ACTION_STOP_FEED);
            builder.addAction(
                0,
                "Stop",
                PendingIntent.getBroadcast(ctx, 2002, stopIntent, piFlags)
            );
        } else {
            Intent stopIntent = new Intent(ctx, TimerActionReceiver.class);
            stopIntent.setAction(TimerActionReceiver.ACTION_STOP_SLEEP);
            builder.addAction(
                0,
                "Stop",
                PendingIntent.getBroadcast(ctx, 2003, stopIntent, piFlags)
            );
        }

        NotificationManagerCompat.from(ctx).notify(notificationIdForTag(tag), builder.build());
    }

    public static void clearActiveTimerNotification(Context ctx, String tag) {
        NotificationManagerCompat.from(ctx).cancel(notificationIdForTag(tag));
        LittleCharlieWidgetProvider.clearActiveTimerForTag(ctx, tag);
    }

    @PluginMethod
    public void updateWidgetSummary(PluginCall call) {
        String summary = call.getString("summary", "");
        String lastSleep = call.getString("lastSleep", "");
        String lastFeed = call.getString("lastFeed", "");
        LittleCharlieWidgetProvider.saveSummary(getContext(), summary, lastSleep, lastFeed);
        call.resolve();
    }

    @PluginMethod
    public void peekPendingActions(PluginCall call) {
        JSArray out = new JSArray();
        synchronized (TimerNotificationPlugin.class) {
            SharedPreferences prefs = getContext().getSharedPreferences(PENDING_PREFS, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_PENDING_QUEUE, "[]");
            try {
                JSONArray arr = new JSONArray(raw);
                boolean mutated = false;
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject item = arr.getJSONObject(i);
                    if (!item.has("id") || item.optString("id", "").isEmpty()) {
                        item.put("id", UUID.randomUUID().toString());
                        mutated = true;
                    }
                    out.put(item);
                }
                if (mutated) {
                    prefs.edit().putString(KEY_PENDING_QUEUE, arr.toString()).commit();
                }
            } catch (Exception ignored) {
                // Ignore
            }
        }
        JSObject ret = new JSObject();
        ret.put("actions", out);
        call.resolve(ret);
    }

    @PluginMethod
    public void ackPendingActions(PluginCall call) {
        JSArray idsArr = call.getArray("ids");
        Set<String> ackIds = new HashSet<>();
        if (idsArr != null) {
            for (int i = 0; i < idsArr.length(); i++) {
                String id = idsArr.optString(i, "");
                if (!id.isEmpty()) ackIds.add(id);
            }
        }
        if (!ackIds.isEmpty()) {
            synchronized (TimerNotificationPlugin.class) {
                SharedPreferences prefs = getContext().getSharedPreferences(PENDING_PREFS, Context.MODE_PRIVATE);
                String raw = prefs.getString(KEY_PENDING_QUEUE, "[]");
                try {
                    JSONArray arr = new JSONArray(raw);
                    JSONArray remaining = new JSONArray();
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject item = arr.getJSONObject(i);
                        String id = item.optString("id", "");
                        if (!ackIds.contains(id)) {
                            remaining.put(item);
                        }
                    }
                    if (remaining.length() == 0) {
                        prefs.edit().remove(KEY_PENDING_QUEUE).commit();
                    } else {
                        prefs.edit().putString(KEY_PENDING_QUEUE, remaining.toString()).commit();
                    }
                } catch (Exception ignored) {
                    // Ignore
                }
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void showTimer(PluginCall call) {
        String tag = call.getString("tag", "lc-active-sleep");
        String title = call.getString("title", "Timer running");
        String body = call.getString("body", "Active timer");
        String recordId = call.getString("recordId", null);
        Long startMsObj = call.getLong("startMs");
        long startMs = startMsObj != null ? startMsObj : System.currentTimeMillis();
        Integer leftSecObj = call.getInt("leftSeconds");
        Integer rightSecObj = call.getInt("rightSeconds");
        Long sideStartedObj = call.getLong("activeSideStartedMs");
        Integer pausedSecObj = call.getInt("pausedTotalSeconds");
        int leftSec = leftSecObj != null ? leftSecObj : -1;
        int rightSec = rightSecObj != null ? rightSecObj : -1;
        long sideStartedMs = sideStartedObj != null ? sideStartedObj : -1L;
        int pausedTotalSec = pausedSecObj != null ? pausedSecObj : -1;

        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED && getActivity() != null) {
                ActivityCompat.requestPermissions(
                    getActivity(),
                    new String[] { Manifest.permission.POST_NOTIFICATIONS },
                    REQ_POST_NOTIF
                );
            }
        }

        // Always update the Home Screen widget (and post notification if permission is granted)
        showActiveTimerNotification(
            ctx, tag, title, body, startMs, recordId, leftSec, rightSec, sideStartedMs, pausedTotalSec
        );
        call.resolve();
    }

    @PluginMethod
    public void configureWidgetSync(PluginCall call) {
        WidgetCloudSync.saveConfig(
            getContext(),
            call.getString("supabaseUrl", ""),
            call.getString("supabaseAnonKey", ""),
            call.getString("householdId", ""),
            call.getString("activeChildId", ""),
            call.getString("authStorageKey", ""),
            call.getString("fcmEndpoint", "")
        );
        call.resolve();
    }

    @PluginMethod
    public void clearWidgetSync(PluginCall call) {
        WidgetCloudSync.clearConfigAndAuth(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getAuthStorageItem(PluginCall call) {
        String key = call.getString("key", "");
        JSObject ret = new JSObject();
        ret.put("value", key != null && !key.isEmpty() ? WidgetCloudSync.getAuthItem(getContext(), key) : null);
        call.resolve(ret);
    }

    @PluginMethod
    public void setAuthStorageItem(PluginCall call) {
        String key = call.getString("key", "");
        String value = call.getString("value", "");
        if (key != null && !key.isEmpty() && value != null) {
            WidgetCloudSync.setAuthItem(getContext(), key, value);
        }
        call.resolve();
    }

    @PluginMethod
    public void removeAuthStorageItem(PluginCall call) {
        String key = call.getString("key", "");
        if (key != null && !key.isEmpty()) {
            WidgetCloudSync.removeAuthItem(getContext(), key);
        }
        call.resolve();
    }

    @PluginMethod
    public void clearTimer(PluginCall call) {
        String tag = call.getString("tag", "lc-active-sleep");
        clearActiveTimerNotification(getContext(), tag);
        call.resolve();
    }

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        boolean ignoring = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                ignoring = pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
            }
        }
        JSObject ret = new JSObject();
        ret.put("ignoring", ignoring);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Context ctx = getContext();
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(ctx.getPackageName())) {
                try {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                    intent.setData(Uri.parse("package:" + ctx.getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(intent);
                } catch (Exception e) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        ctx.startActivity(fallback);
                    } catch (Exception ignored) {
                        // Ignore if device blocks battery settings intent
                    }
                }
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void getFcmToken(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED && getActivity() != null) {
                ActivityCompat.requestPermissions(
                    getActivity(),
                    new String[] { Manifest.permission.POST_NOTIFICATIONS },
                    REQ_POST_NOTIF
                );
            }
        }

        try {
            FirebaseMessaging.getInstance().getToken()
                .addOnCompleteListener(task -> {
                    if (!task.isSuccessful() || task.getResult() == null) {
                        call.reject("Failed to get FCM token");
                        return;
                    }
                    JSObject ret = new JSObject();
                    ret.put("token", task.getResult());
                    call.resolve(ret);
                });
        } catch (Exception e) {
            call.reject("Firebase not configured: " + e.getMessage());
        }
    }
}
