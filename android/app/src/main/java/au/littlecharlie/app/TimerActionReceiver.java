package au.littlecharlie.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class TimerActionReceiver extends BroadcastReceiver {
    public static final String ACTION_START_SLEEP = "au.littlecharlie.app.ACTION_START_SLEEP";
    public static final String ACTION_STOP_SLEEP = "au.littlecharlie.app.ACTION_STOP_SLEEP";
    public static final String ACTION_START_FEED = "au.littlecharlie.app.ACTION_START_FEED";
    public static final String ACTION_STOP_FEED = "au.littlecharlie.app.ACTION_STOP_FEED";
    public static final String ACTION_SWITCH_FEED = "au.littlecharlie.app.ACTION_SWITCH_FEED";

    private static String formatLocalTime(long ms) {
        SimpleDateFormat sdf = new SimpleDateFormat("h:mm a", Locale.getDefault());
        return sdf.format(new Date(ms)).toLowerCase(Locale.getDefault());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        long nowMs = System.currentTimeMillis();

        String mapped = null;
        if (ACTION_START_SLEEP.equals(action)) {
            if (LittleCharlieWidgetProvider.isFeedActive(context)) {
                LittleCharlieWidgetProvider.recordLastFeedTime(context, formatLocalTime(nowMs));
            }
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-feed");
            String title = "Sleeping · since " + formatLocalTime(nowMs);
            TimerNotificationPlugin.showActiveTimerNotification(
                context,
                "lc-active-sleep",
                title,
                "Tap to open timer",
                nowMs
            );
            mapped = "start_sleep";
        } else if (ACTION_STOP_SLEEP.equals(action)) {
            LittleCharlieWidgetProvider.recordLastSleepTime(context, formatLocalTime(nowMs));
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-sleep");
            mapped = "stop_sleep";
        } else if (ACTION_START_FEED.equals(action)) {
            if (LittleCharlieWidgetProvider.isSleepActive(context)) {
                LittleCharlieWidgetProvider.recordLastSleepTime(context, formatLocalTime(nowMs));
            }
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-sleep");
            String title = "Nursing (L) · since " + formatLocalTime(nowMs);
            TimerNotificationPlugin.showActiveTimerNotification(
                context,
                "lc-active-feed",
                title,
                "Tap to open timer",
                nowMs
            );
            mapped = "start_feed";
        } else if (ACTION_STOP_FEED.equals(action)) {
            LittleCharlieWidgetProvider.recordLastFeedTime(context, formatLocalTime(nowMs));
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-feed");
            mapped = "stop_feed";
        } else if (ACTION_SWITCH_FEED.equals(action)) {
            String nextTitle = LittleCharlieWidgetProvider.toggleNursingTitleSide(context);
            long feedStartMs = LittleCharlieWidgetProvider.getActiveStartMs(context, nowMs);
            TimerNotificationPlugin.showActiveTimerNotification(
                context,
                "lc-active-feed",
                nextTitle,
                "Tap to open timer",
                feedStartMs
            );
            mapped = "switch_feed";
        }

        if (mapped == null) return;

        // Always persist to SharedPreferences first (with synchronous commit) so actions survive
        // overnight/frozen background WebViews and process kills, then nudge JS to drain & ack.
        TimerNotificationPlugin.enqueuePendingAction(context, mapped, nowMs);
        TimerNotificationPlugin.notifyPendingActionsAvailable();
    }
}
