package au.littlecharlie.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

public class LittleCharlieWidgetProvider extends AppWidgetProvider {
    private static final String PREFS = "lc_widget_state";
    private static final String KEY_ACTIVE_TAG = "activeTag";
    private static final String KEY_TITLE = "title";
    private static final String KEY_START_MS = "startMs";
    private static final String KEY_SUMMARY = "summary";
    private static final String KEY_LAST_SLEEP = "lastSleep";
    private static final String KEY_LAST_FEED = "lastFeed";
    private static final String KEY_NURSING_SIDE = "nursingSide";

    public static boolean isSleepActive(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return TimerNotificationPlugin.TAG_SLEEP.equals(prefs.getString(KEY_ACTIVE_TAG, "")) && prefs.getLong(KEY_START_MS, 0L) > 0L;
    }

    public static boolean isFeedActive(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return TimerNotificationPlugin.TAG_FEED.equals(prefs.getString(KEY_ACTIVE_TAG, "")) && prefs.getLong(KEY_START_MS, 0L) > 0L;
    }

    private static String buildSummaryFromTimes(String lastSleep, String lastFeed) {
        boolean hasSleep = lastSleep != null && !lastSleep.isEmpty();
        boolean hasFeed = lastFeed != null && !lastFeed.isEmpty();
        if (hasSleep && hasFeed) {
            return "Sleep " + lastSleep + " · Feed " + lastFeed;
        }
        if (hasSleep) {
            return "Last sleep " + lastSleep;
        }
        if (hasFeed) {
            return "Last feed " + lastFeed;
        }
        return "No active timer · Tap to track";
    }

    public static void recordLastSleepTime(Context ctx, String timeText) {
        if (timeText == null || timeText.isEmpty()) return;
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String lastFeed = prefs.getString(KEY_LAST_FEED, "");
        String summary = buildSummaryFromTimes(timeText, lastFeed);
        prefs.edit()
            .putString(KEY_LAST_SLEEP, timeText)
            .putString(KEY_SUMMARY, summary)
            .apply();
        updateAllWidgets(ctx);
    }

    public static void recordLastFeedTime(Context ctx, String timeText) {
        if (timeText == null || timeText.isEmpty()) return;
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String lastSleep = prefs.getString(KEY_LAST_SLEEP, "");
        String summary = buildSummaryFromTimes(lastSleep, timeText);
        prefs.edit()
            .putString(KEY_LAST_FEED, timeText)
            .putString(KEY_SUMMARY, summary)
            .apply();
        updateAllWidgets(ctx);
    }

    public static void setActiveTimer(Context ctx, String tag, String title, long startMs) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String resolvedTag = tag != null ? tag : TimerNotificationPlugin.TAG_SLEEP;
        String resolvedTitle = title != null ? title : "Timer running";
        SharedPreferences.Editor editor = prefs.edit()
            .putString(KEY_ACTIVE_TAG, resolvedTag)
            .putString(KEY_TITLE, resolvedTitle)
            .putLong(KEY_START_MS, startMs);
        if (TimerNotificationPlugin.TAG_FEED.equals(resolvedTag)) {
            editor.putString(KEY_NURSING_SIDE, resolvedTitle.contains("(R)") ? "R" : "L");
        }
        editor.apply();
        updateAllWidgets(ctx);
    }

    public static long getActiveStartMs(Context ctx, long fallbackMs) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long saved = prefs.getLong(KEY_START_MS, 0L);
        return saved > 0L ? saved : fallbackMs;
    }

    public static String toggleNursingTitleSide(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String curSide = prefs.getString(KEY_NURSING_SIDE, "L");
        String nextSide = "R".equals(curSide) ? "L" : "R";
        prefs.edit().putString(KEY_NURSING_SIDE, nextSide).apply();
        String cur = prefs.getString(KEY_TITLE, "Nursing (" + curSide + ")");
        if (cur != null && (cur.contains("(L)") || cur.contains("(R)"))) {
            return cur.replace("(L)", "(" + nextSide + ")").replace("(R)", "(" + nextSide + ")");
        }
        return "Nursing (" + nextSide + ")";
    }

    public static void clearActiveTimerForTag(Context ctx, String tag) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String currentTag = prefs.getString(KEY_ACTIVE_TAG, "");
        if (tag != null && !tag.equals(currentTag)) {
            return;
        }
        prefs.edit()
            .putString(KEY_ACTIVE_TAG, "")
            .putString(KEY_TITLE, "LittleCharlie")
            .putLong(KEY_START_MS, 0L)
            .apply();
        updateAllWidgets(ctx);
    }

    public static void saveSummary(Context ctx, String summary, String lastSleep, String lastFeed) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String prevSummary = prefs.getString(KEY_SUMMARY, "");
        String prevSleep = prefs.getString(KEY_LAST_SLEEP, "");
        String prevFeed = prefs.getString(KEY_LAST_FEED, "");
        String nextSleep = lastSleep != null ? lastSleep : "";
        String nextFeed = lastFeed != null ? lastFeed : "";
        String nextSummary = (summary != null && !summary.isEmpty())
            ? summary
            : buildSummaryFromTimes(nextSleep, nextFeed);
        if (nextSummary.equals(prevSummary) && nextSleep.equals(prevSleep) && nextFeed.equals(prevFeed)) {
            return;
        }
        prefs.edit()
            .putString(KEY_SUMMARY, nextSummary)
            .putString(KEY_LAST_SLEEP, nextSleep)
            .putString(KEY_LAST_FEED, nextFeed)
            .apply();
        updateAllWidgets(ctx);
    }

    public static void updateAllWidgets(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        ComponentName cn = new ComponentName(ctx, LittleCharlieWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        if (ids != null && ids.length > 0) {
            for (int id : ids) {
                updateWidget(ctx, mgr, id);
            }
        }
    }

    private static void updateWidget(Context ctx, AppWidgetManager mgr, int appWidgetId) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String activeTag = prefs.getString(KEY_ACTIVE_TAG, "");
        String title = prefs.getString(KEY_TITLE, "LittleCharlie");
        long startMs = prefs.getLong(KEY_START_MS, 0L);
        String summary = prefs.getString(KEY_SUMMARY, "No active timer · Tap to open");
        if (summary == null || summary.isEmpty()) {
            summary = "No active timer · Tap to open";
        }

        boolean isSleepActive = "lc-active-sleep".equals(activeTag) && startMs > 0L;
        boolean isFeedActive = "lc-active-feed".equals(activeTag) && startMs > 0L;
        boolean isActive = isSleepActive || isFeedActive;

        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_littlecharlie);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        Intent openIntent = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (openIntent != null) {
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent openPi = PendingIntent.getActivity(ctx, 3000, openIntent, piFlags);
            views.setOnClickPendingIntent(R.id.widget_root, openPi);
        }

        Intent leftBtnIntent = new Intent(ctx, TimerActionReceiver.class);
        Intent rightBtnIntent = new Intent(ctx, TimerActionReceiver.class);

        if (isSleepActive) {
            views.setTextViewText(R.id.widget_status, title);
            long elapsed = Math.max(0L, System.currentTimeMillis() - startMs);
            views.setChronometer(R.id.widget_chronometer, SystemClock.elapsedRealtime() - elapsed, null, true);
            views.setTextColor(R.id.widget_chronometer, 0xFF38BDF8);
            views.setViewVisibility(R.id.widget_chronometer, View.VISIBLE);
            views.setViewVisibility(R.id.widget_idle_hint, View.GONE);

            views.setTextViewText(R.id.btn_widget_sleep, "Stop Sleep");
            views.setInt(R.id.btn_widget_sleep, "setBackgroundResource", R.drawable.widget_btn_stop);
            leftBtnIntent.setAction(TimerActionReceiver.ACTION_STOP_SLEEP);

            views.setTextViewText(R.id.btn_widget_feed, "Start Nurse");
            views.setInt(R.id.btn_widget_feed, "setBackgroundResource", R.drawable.widget_btn_idle);
            rightBtnIntent.setAction(TimerActionReceiver.ACTION_START_FEED);
        } else if (isFeedActive) {
            views.setTextViewText(R.id.widget_status, title);
            long elapsed = Math.max(0L, System.currentTimeMillis() - startMs);
            views.setChronometer(R.id.widget_chronometer, SystemClock.elapsedRealtime() - elapsed, null, true);
            views.setTextColor(R.id.widget_chronometer, 0xFFFB923C);
            views.setViewVisibility(R.id.widget_chronometer, View.VISIBLE);
            views.setViewVisibility(R.id.widget_idle_hint, View.GONE);

            String curSide = prefs.getString(KEY_NURSING_SIDE, "L");
            String switchLabel = "R".equals(curSide) ? "Switch → L" : "Switch → R";
            views.setTextViewText(R.id.btn_widget_sleep, switchLabel);
            views.setInt(R.id.btn_widget_sleep, "setBackgroundResource", R.drawable.widget_btn_idle);
            leftBtnIntent.setAction(TimerActionReceiver.ACTION_SWITCH_FEED);

            views.setTextViewText(R.id.btn_widget_feed, "Stop Nurse");
            views.setInt(R.id.btn_widget_feed, "setBackgroundResource", R.drawable.widget_btn_stop);
            rightBtnIntent.setAction(TimerActionReceiver.ACTION_STOP_FEED);
        } else {
            views.setTextViewText(R.id.widget_status, "LittleCharlie");
            views.setChronometer(R.id.widget_chronometer, SystemClock.elapsedRealtime(), null, false);
            views.setViewVisibility(R.id.widget_chronometer, View.GONE);
            views.setTextViewText(R.id.widget_idle_hint, summary);
            views.setViewVisibility(R.id.widget_idle_hint, View.VISIBLE);

            views.setTextViewText(R.id.btn_widget_sleep, "Start Sleep");
            views.setInt(R.id.btn_widget_sleep, "setBackgroundResource", R.drawable.widget_btn_idle);
            leftBtnIntent.setAction(TimerActionReceiver.ACTION_START_SLEEP);

            views.setTextViewText(R.id.btn_widget_feed, "Start Nurse");
            views.setInt(R.id.btn_widget_feed, "setBackgroundResource", R.drawable.widget_btn_idle);
            rightBtnIntent.setAction(TimerActionReceiver.ACTION_START_FEED);
        }

        views.setOnClickPendingIntent(
            R.id.btn_widget_sleep,
            PendingIntent.getBroadcast(ctx, isActive ? 3011 : 3001, leftBtnIntent, piFlags)
        );
        views.setOnClickPendingIntent(
            R.id.btn_widget_feed,
            PendingIntent.getBroadcast(ctx, isActive ? 3012 : 3002, rightBtnIntent, piFlags)
        );

        mgr.updateAppWidget(appWidgetId, views);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateWidget(context, appWidgetManager, id);
        }
    }
}
