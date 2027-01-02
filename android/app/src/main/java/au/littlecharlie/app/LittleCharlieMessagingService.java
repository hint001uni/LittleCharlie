package au.littlecharlie.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Map;

public class LittleCharlieMessagingService extends FirebaseMessagingService {
    private static final String ALERTS_CHANNEL_ID = "lc_alerts";

    private void ensureAlertsChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                ALERTS_CHANNEL_ID,
                "LittleCharlie Alerts",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Partner updates, medication reminders, and alerts");
            NotificationManager nm = ctx.getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        getSharedPreferences("lc_fcm_prefs", MODE_PRIVATE)
            .edit()
            .putString("fcm_token", token)
            .apply();
        WidgetCloudSync.updateFcmEndpoint(this, token);
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        Map<String, String> data = remoteMessage.getData();
        if (data.isEmpty()) return;

        String title = data.get("title");
        String body = data.get("body");
        String tag = data.get("tag");
        String action = data.get("action");
        String startMsStr = data.get("startMs");
        String recordId = data.get("recordId");
        boolean silent = "true".equals(data.get("silent"));

        if (title == null || title.isEmpty()) title = "LittleCharlie";
        if (body == null) body = "";
        if (tag == null || tag.isEmpty()) tag = "lc-alert";

        if ("timer_start".equals(action)) {
            long startMs = System.currentTimeMillis();
            if (startMsStr != null && !startMsStr.isEmpty()) {
                try {
                    startMs = Long.parseLong(startMsStr);
                } catch (NumberFormatException ignored) {
                    // Fallback to current time
                }
            }
            int leftSec = parseIntOrDefault(data.get("leftSeconds"), -1);
            int rightSec = parseIntOrDefault(data.get("rightSeconds"), -1);
            long sideStartedMs = parseLongOrDefault(data.get("activeSideStartedMs"), -1L);
            // Enforce mutually exclusive timers on the lock screen and Home Screen widget
            if (TimerNotificationPlugin.TAG_SLEEP.equals(tag)) {
                TimerNotificationPlugin.clearActiveTimerNotification(this, TimerNotificationPlugin.TAG_FEED);
            } else if (TimerNotificationPlugin.TAG_FEED.equals(tag)) {
                TimerNotificationPlugin.clearActiveTimerNotification(this, TimerNotificationPlugin.TAG_SLEEP);
            }
            TimerNotificationPlugin.showActiveTimerNotification(
                this, tag, title, body, startMs, recordId, leftSec, rightSec, sideStartedMs, -1
            );
            return;
        }

        if ("timer_end".equals(action)) {
            TimerNotificationPlugin.clearActiveTimerNotification(this, tag);
            if (silent) {
                return;
            }
            SimpleDateFormat sdf = new SimpleDateFormat("h:mm a", Locale.getDefault());
            String timeText = sdf.format(new Date()).toLowerCase(Locale.getDefault());
            if (TimerNotificationPlugin.TAG_SLEEP.equals(tag)) {
                LittleCharlieWidgetProvider.recordLastSleepTime(this, timeText);
            } else if (TimerNotificationPlugin.TAG_FEED.equals(tag)) {
                LittleCharlieWidgetProvider.recordLastFeedTime(this, timeText);
            }
        }

        showAlertNotification(tag, title, body);
    }

    private static int parseIntOrDefault(String value, int fallback) {
        if (value == null || value.isEmpty()) return fallback;
        try {
            return Integer.parseInt(value);
        } catch (NumberFormatException ignored) {
            return fallback;
        }
    }

    private static long parseLongOrDefault(String value, long fallback) {
        if (value == null || value.isEmpty()) return fallback;
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException ignored) {
            return fallback;
        }
    }

    private void showAlertNotification(String tag, String title, String body) {
        ensureAlertsChannel(this);

        Intent launchIntent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launchIntent != null) {
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        }
        int notifId = ((tag.hashCode() & 0x7fffffff) % 10000) + 4000;
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = launchIntent != null
            ? PendingIntent.getActivity(this, notifId, launchIntent, piFlags)
            : null;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, ALERTS_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_littlecharlie)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH);

        if (contentIntent != null) {
            builder.setContentIntent(contentIntent);
        }

        try {
            NotificationManagerCompat.from(this).notify(notifId, builder.build());
        } catch (SecurityException ignored) {
            // POST_NOTIFICATIONS not granted
        }
    }
}
