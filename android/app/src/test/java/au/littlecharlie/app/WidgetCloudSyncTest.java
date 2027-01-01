package au.littlecharlie.app;

import static org.junit.Assert.assertEquals;

import java.util.Calendar;
import org.junit.Test;

public class WidgetCloudSyncTest {
    @Test
    public void trimTrailingSlashRemovesSingleTrailingSlashOnly() {
        assertEquals("https://demo.supabase.co", WidgetCloudSync.trimTrailingSlash("https://demo.supabase.co/"));
        assertEquals("https://demo.supabase.co", WidgetCloudSync.trimTrailingSlash("https://demo.supabase.co"));
    }

    @Test
    public void toUtcIsoFormatsCanonicalUtcTimestamp() {
        assertEquals("1970-01-01T00:00:00.000Z", WidgetCloudSync.toUtcIso(0L));
        assertEquals("2027-01-01T12:30:45.123Z", WidgetCloudSync.toUtcIso(1798806645123L));
    }

    @Test
    public void formatDurationMinutesHandlesSubHourExactHourAndMixed() {
        assertEquals("1m", WidgetCloudSync.formatDurationMinutes(1));
        assertEquals("45m", WidgetCloudSync.formatDurationMinutes(45));
        assertEquals("1h", WidgetCloudSync.formatDurationMinutes(60));
        assertEquals("1h 35m", WidgetCloudSync.formatDurationMinutes(95));
        assertEquals("9h", WidgetCloudSync.formatDurationMinutes(540));
    }

    @Test
    public void inferSleepKindMatchesJsNightAndNapBoundaries() {
        Calendar cal = Calendar.getInstance();
        cal.set(2027, Calendar.JANUARY, 1, 5, 59, 0);
        assertEquals("night", WidgetCloudSync.inferSleepKind(cal.getTimeInMillis()));

        cal.set(2027, Calendar.JANUARY, 1, 6, 0, 0);
        assertEquals("nap", WidgetCloudSync.inferSleepKind(cal.getTimeInMillis()));

        cal.set(2027, Calendar.JANUARY, 1, 18, 29, 0);
        assertEquals("nap", WidgetCloudSync.inferSleepKind(cal.getTimeInMillis()));

        cal.set(2027, Calendar.JANUARY, 1, 18, 30, 0);
        assertEquals("night", WidgetCloudSync.inferSleepKind(cal.getTimeInMillis()));
    }

    @Test
    public void actionPayloadClampsNegativePausedSecondsToZero() {
        WidgetCloudSync.ActionPayload payload = new WidgetCloudSync.ActionPayload(
            "act-1",
            "stop_sleep",
            1000L,
            "sl-1",
            500L,
            "L",
            0,
            0,
            -25,
            null,
            0L,
            0,
            0,
            -10
        );
        assertEquals(0, payload.pausedTotalSeconds);
        assertEquals(0, payload.prevSleepPausedSec);
    }
}
