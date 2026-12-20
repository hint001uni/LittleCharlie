package au.littlecharlie.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class TimerActionReceiver extends BroadcastReceiver {
    public static final String ACTION_STOP_SLEEP = "au.littlecharlie.app.ACTION_STOP_SLEEP";
    public static final String ACTION_STOP_FEED = "au.littlecharlie.app.ACTION_STOP_FEED";
    public static final String ACTION_SWITCH_FEED = "au.littlecharlie.app.ACTION_SWITCH_FEED";
    public static final String ACTION_QUICK_SLEEP = "au.littlecharlie.app.ACTION_QUICK_SLEEP";
    public static final String ACTION_QUICK_FEED = "au.littlecharlie.app.ACTION_QUICK_FEED";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();

        String mapped = null;
        if (ACTION_STOP_SLEEP.equals(action)) {
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-sleep");
            mapped = "stop_sleep";
        } else if (ACTION_STOP_FEED.equals(action)) {
            TimerNotificationPlugin.clearActiveTimerNotification(context, "lc-active-feed");
            mapped = "stop_feed";
        } else if (ACTION_SWITCH_FEED.equals(action)) {
            mapped = "switch_feed";
        } else if (ACTION_QUICK_SLEEP.equals(action)) {
            mapped = "quick_sleep";
        } else if (ACTION_QUICK_FEED.equals(action)) {
            mapped = "quick_feed";
        }

        if (mapped == null) return;

        TimerNotificationPlugin.storePendingAction(context, mapped);
        TimerNotificationPlugin.dispatchPendingActionIfLoaded(mapped);

        Intent launchIntent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launchIntent != null) {
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            context.startActivity(launchIntent);
        }
    }
}
