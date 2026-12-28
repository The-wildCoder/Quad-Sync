package at.quadsync.app;

import android.app.*;
import android.content.Intent;
import android.os.IBinder;
import android.os.PowerManager;

/** Runs while videos are synchronized or exported, so Android lets the app work on in the background. */
public class WorkService extends Service {
    private PowerManager.WakeLock lock;

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("work", "Quad Sync", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        startForeground(1, new Notification.Builder(this, "work").setSmallIcon(android.R.drawable.stat_notify_sync).setContentTitle("Quad Sync is working").setContentIntent(open).setOngoing(true).build());
        if (lock == null) {
            lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "quadsync:work");
            lock.acquire(3 * 3600 * 1000L);
        }
        return START_NOT_STICKY;
    }
    // Android allows this only for some hours a day and then asks to stop.
    @Override public void onTimeout(int id, int type) { stopSelf(); }
    @Override public void onDestroy() { if (lock != null && lock.isHeld()) lock.release(); }
    @Override public IBinder onBind(Intent intent) { return null; }
}
