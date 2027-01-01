package au.littlecharlie.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.UUID;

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
        String recordId = null;
        long timerStartMs = nowMs;
        String nursingSide = "L";
        int leftSec = 0;
        int rightSec = 0;
        int pausedTotalSec = 0;
        String prevOppositeId = null;
        long prevOppositeStartMs = 0L;
        int prevFeedLeftSec = 0;
        int prevFeedRightSec = 0;
        int prevSleepPausedSec = 0;

        if (ACTION_START_SLEEP.equals(action)) {
            if (LittleCharlieWidgetProvider.isFeedActive(context)) {
                prevOppositeId = LittleCharlieWidgetProvider.getActiveRecordId(context);
                prevOppositeStartMs = LittleCharlieWidgetProvider.getActiveStartMs(context, nowMs);
                prevFeedLeftSec = LittleCharlieWidgetProvider.getFeedSideSeconds(context, "L", nowMs);
                prevFeedRightSec = LittleCharlieWidgetProvider.getFeedSideSeconds(context, "R", nowMs);
                LittleCharlieWidgetProvider.recordLastFeedTime(context, formatLocalTime(nowMs));
            }
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-feed");
            recordId = "sl-" + UUID.randomUUID().toString();
            String title = "Sleeping · since " + formatLocalTime(nowMs);
            TimerNotificationPlugin.showActiveTimerNotification(
                context,
                "lc-active-sleep",
                title,
                "Tap to open timer",
                nowMs,
                recordId
            );
            mapped = "start_sleep";
        } else if (ACTION_STOP_SLEEP.equals(action)) {
            recordId = LittleCharlieWidgetProvider.getActiveRecordId(context);
            timerStartMs = LittleCharlieWidgetProvider.getActiveStartMs(context, nowMs);
            pausedTotalSec = LittleCharlieWidgetProvider.getPausedTotalSeconds(context);
            LittleCharlieWidgetProvider.recordLastSleepTime(context, formatLocalTime(nowMs));
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-sleep");
            mapped = "stop_sleep";
        } else if (ACTION_START_FEED.equals(action)) {
            if (LittleCharlieWidgetProvider.isSleepActive(context)) {
                prevOppositeId = LittleCharlieWidgetProvider.getActiveRecordId(context);
                prevOppositeStartMs = LittleCharlieWidgetProvider.getActiveStartMs(context, nowMs);
                prevSleepPausedSec = LittleCharlieWidgetProvider.getPausedTotalSeconds(context);
                LittleCharlieWidgetProvider.recordLastSleepTime(context, formatLocalTime(nowMs));
            }
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-sleep");
            recordId = "fd-" + UUID.randomUUID().toString();
            String title = "Nursing (L) · since " + formatLocalTime(nowMs);
            TimerNotificationPlugin.showActiveTimerNotification(
                context,
                "lc-active-feed",
                title,
                "Tap to open timer",
                nowMs,
                recordId
            );
            mapped = "start_feed";
        } else if (ACTION_STOP_FEED.equals(action)) {
            recordId = LittleCharlieWidgetProvider.getActiveRecordId(context);
            timerStartMs = LittleCharlieWidgetProvider.getActiveStartMs(context, nowMs);
            leftSec = LittleCharlieWidgetProvider.getFeedSideSeconds(context, "L", nowMs);
            rightSec = LittleCharlieWidgetProvider.getFeedSideSeconds(context, "R", nowMs);
            LittleCharlieWidgetProvider.recordLastFeedTime(context, formatLocalTime(nowMs));
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-feed");
            mapped = "stop_feed";
        } else if (ACTION_SWITCH_FEED.equals(action)) {
            recordId = LittleCharlieWidgetProvider.getActiveRecordId(context);
            String nextTitle = LittleCharlieWidgetProvider.toggleNursingTitleSide(context, nowMs);
            nursingSide = LittleCharlieWidgetProvider.getNursingSide(context);
            leftSec = LittleCharlieWidgetProvider.getFeedSideSeconds(context, "L", nowMs);
            rightSec = LittleCharlieWidgetProvider.getFeedSideSeconds(context, "R", nowMs);
            timerStartMs = LittleCharlieWidgetProvider.getActiveStartMs(context, nowMs);
            TimerNotificationPlugin.showActiveTimerNotification(
                context,
                "lc-active-feed",
                nextTitle,
                "Tap to open timer",
                timerStartMs,
                recordId
            );
            mapped = "switch_feed";
        }

        if (mapped == null) return;

        // Persist to SharedPreferences first (with synchronous commit) so actions survive
        // offline periods and process kills; WidgetCloudSync syncs directly to cloud and
        // notifies JS afterward so foreground WebViews never race and send duplicate pushes.
        String pendingActionId = TimerNotificationPlugin.enqueuePendingAction(context, mapped, nowMs, recordId);

        WidgetCloudSync.dispatchFromReceiver(
            context,
            goAsync(),
            new WidgetCloudSync.ActionPayload(
                pendingActionId,
                mapped,
                nowMs,
                recordId,
                timerStartMs,
                nursingSide,
                leftSec,
                rightSec,
                pausedTotalSec,
                prevOppositeId,
                prevOppositeStartMs,
                prevFeedLeftSec,
                prevFeedRightSec,
                prevSleepPausedSec
            )
        );
    }
}
