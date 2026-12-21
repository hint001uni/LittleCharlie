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

    public static void setActiveTimer(Context ctx, String tag, String title, long startMs) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit()
            .putString(KEY_ACTIVE_TAG, tag != null ? tag : "lc-active-sleep")
            .putString(KEY_TITLE, title != null ? title : "Timer running")
            .putLong(KEY_START_MS, startMs)
            .apply();
        updateAllWidgets(ctx);
    }

    public static long getActiveStartMs(Context ctx, long fallbackMs) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long saved = prefs.getLong(KEY_START_MS, 0L);
        return saved > 0L ? saved : fallbackMs;
    }

    public static String toggleNursingTitleSide(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String cur = prefs.getString(KEY_TITLE, "Nursing (L)");
        if (cur != null && cur.contains("(L)")) {
            return cur.replace("(L)", "(R)");
        }
        if (cur != null && cur.contains("(R)")) {
            return cur.replace("(R)", "(L)");
        }
        return "Nursing (R)";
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

    public static void saveSummary(Context ctx, String summary) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String prev = prefs.getString(KEY_SUMMARY, "");
        String next = summary != null ? summary : "";
        if (next.equals(prev)) return;
        prefs.edit().putString(KEY_SUMMARY, next).apply();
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
            views.setViewVisibility(R.id.widget_chronometer, View.VISIBLE);
            views.setTextViewText(R.id.widget_idle_hint, summary);
            views.setViewVisibility(R.id.widget_idle_hint, View.VISIBLE);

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
            views.setViewVisibility(R.id.widget_chronometer, View.VISIBLE);
            views.setTextViewText(R.id.widget_idle_hint, summary);
            views.setViewVisibility(R.id.widget_idle_hint, View.VISIBLE);

            views.setTextViewText(R.id.btn_widget_sleep, "Switch Side");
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
