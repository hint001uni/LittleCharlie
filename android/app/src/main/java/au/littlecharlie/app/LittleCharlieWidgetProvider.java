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
    private static final String KEY_ACTIVE = "active";
    private static final String KEY_TITLE = "title";
    private static final String KEY_START_MS = "startMs";

    public static void saveStateAndUpdate(Context ctx, boolean active, String title, long startMs) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit()
            .putBoolean(KEY_ACTIVE, active)
            .putString(KEY_TITLE, title != null ? title : "")
            .putLong(KEY_START_MS, startMs)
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
        boolean active = prefs.getBoolean(KEY_ACTIVE, false);
        String title = prefs.getString(KEY_TITLE, "LittleCharlie");
        long startMs = prefs.getLong(KEY_START_MS, System.currentTimeMillis());

        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_littlecharlie);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        Intent openIntent = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (openIntent != null) {
            openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent openPi = PendingIntent.getActivity(ctx, 3000, openIntent, piFlags);
            views.setOnClickPendingIntent(R.id.widget_root, openPi);
        }

        Intent sleepIntent = new Intent(ctx, TimerActionReceiver.class);
        sleepIntent.setAction(TimerActionReceiver.ACTION_QUICK_SLEEP);
        views.setOnClickPendingIntent(
            R.id.btn_widget_sleep,
            PendingIntent.getBroadcast(ctx, 3001, sleepIntent, piFlags)
        );

        Intent feedIntent = new Intent(ctx, TimerActionReceiver.class);
        feedIntent.setAction(TimerActionReceiver.ACTION_QUICK_FEED);
        views.setOnClickPendingIntent(
            R.id.btn_widget_feed,
            PendingIntent.getBroadcast(ctx, 3002, feedIntent, piFlags)
        );

        if (active) {
            views.setTextViewText(R.id.widget_status, title);
            long elapsed = Math.max(0L, System.currentTimeMillis() - startMs);
            long base = SystemClock.elapsedRealtime() - elapsed;
            views.setChronometer(R.id.widget_chronometer, base, null, true);
            views.setViewVisibility(R.id.widget_chronometer, View.VISIBLE);
            views.setViewVisibility(R.id.widget_idle_hint, View.GONE);
        } else {
            views.setTextViewText(R.id.widget_status, "LittleCharlie");
            views.setChronometer(R.id.widget_chronometer, SystemClock.elapsedRealtime(), null, false);
            views.setViewVisibility(R.id.widget_chronometer, View.GONE);
            views.setViewVisibility(R.id.widget_idle_hint, View.VISIBLE);
        }

        mgr.updateAppWidget(appWidgetId, views);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateWidget(context, appWidgetManager, id);
        }
    }
}
