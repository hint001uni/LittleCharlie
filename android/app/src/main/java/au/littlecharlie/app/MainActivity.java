package au.littlecharlie.app;

import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {
    private static final String META_PREFS = "lc_app_meta";
    private static final String KEY_LAST_VERSION_CODE = "last_version_code";

    private long getInstalledVersionCode() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return info.getLongVersionCode();
            }
            //noinspection deprecation
            return info.versionCode;
        } catch (Exception e) {
            return -1L;
        }
    }

    private static void deleteRecursive(File target) {
        if (target == null || !target.exists()) return;
        File[] children = target.listFiles();
        if (children != null) {
            for (File child : children) {
                deleteRecursive(child);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        target.delete();
    }

    /**
     * Clears stale WebView Service Worker / Cache Storage on APK upgrade without touching
     * IndexedDB or LocalStorage, so bundled web updates always appear immediately.
     */
    private void clearStaleWebViewServiceWorkerOnUpgrade() {
        SharedPreferences prefs = getSharedPreferences(META_PREFS, MODE_PRIVATE);
        long currentVersion = getInstalledVersionCode();
        long lastVersion = prefs.getLong(KEY_LAST_VERSION_CODE, -1L);
        if (currentVersion > 0 && lastVersion == currentVersion) return;

        File dataDir = new File(getApplicationInfo().dataDir);
        File defaultProfile = new File(dataDir, "app_webview/Default");
        deleteRecursive(new File(defaultProfile, "Service Worker"));
        deleteRecursive(new File(defaultProfile, "Cache Storage"));
        deleteRecursive(new File(dataDir, "app_webview/Service Worker"));

        if (currentVersion > 0) {
            prefs.edit().putLong(KEY_LAST_VERSION_CODE, currentVersion).apply();
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        EdgeToEdge.enable(this);
        clearStaleWebViewServiceWorkerOnUpgrade();
        registerPlugin(TimerNotificationPlugin.class);
        super.onCreate(savedInstanceState);
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().clearCache(true);
        }
    }
}
