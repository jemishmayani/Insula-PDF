package com.insula.pdf;

import android.app.*;
import android.content.Context;
import android.os.Build;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;

/** A small file on this phone with the times and reasons of earlier stops. It is read only for the problem report in Settings. */
final class Trouble {
    private static boolean on;
    private static File file(Context c) { return new File(c.getFilesDir(), "stops.txt"); }
    private static String when(long t) { return new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(new Date(t)); }

    /** Notes the reason before the app stops because of a fault in its own code. */
    static void watch(final Context a) {
        if (on) return; on = true; final Context c = a.getApplicationContext(); final Thread.UncaughtExceptionHandler was = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() { @Override public void uncaughtException(Thread t, Throwable e) {
            try { StringWriter w = new StringWriter(); e.printStackTrace(new PrintWriter(w)); String s = w.toString(); write(c, "app fault " + s.substring(0, Math.min(1500, s.length()))); mark(c, System.currentTimeMillis()); } catch (Throwable x) { }
            if (was != null) was.uncaughtException(t, e);
        } });
    }
    static void write(Context c, String s) {
        try { String old = text(c); if (old.length() > 9000) old = old.substring(old.length() - 6000); FileOutputStream o = new FileOutputStream(file(c)); o.write((old + when(System.currentTimeMillis()) + "  " + s.trim() + "\n").getBytes("UTF-8")); o.close(); } catch (IOException e) { }
    }
    private static void mark(Context c, long t) { c.getSharedPreferences("stops", Context.MODE_PRIVATE).edit().putLong("fault", t).commit(); }
    private static String text(Context c) { try { InputStream in = new FileInputStream(file(c)); ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[4096]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); in.close(); return o.toString("UTF-8"); } catch (IOException e) { return ""; } }

    /** True when the app stopped because of a fault within the last ten minutes and has not been told so before. */
    static boolean recent(Context c) {
        android.content.SharedPreferences p = c.getSharedPreferences("stops", Context.MODE_PRIVATE); long t = p.getLong("fault", 0), told = p.getLong("told", 0), now = System.currentTimeMillis();
        if (Build.VERSION.SDK_INT >= 30) try { List<ApplicationExitInfo> l = exits(c, 1); if (!l.isEmpty() && fault(l.get(0).getReason())) t = Math.max(t, l.get(0).getTimestamp()); } catch (Exception e) { }
        if (t <= told || now - t > 600000) return false; p.edit().putLong("told", now).commit(); return true;
    }
    private static List<ApplicationExitInfo> exits(Context c, int n) { return ((ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE)).getHistoricalProcessExitReasons(c.getPackageName(), 0, n); }
    private static boolean fault(int r) { return r == ApplicationExitInfo.REASON_CRASH || r == ApplicationExitInfo.REASON_CRASH_NATIVE || r == ApplicationExitInfo.REASON_ANR; }

    static String screen = "";
    static String read(Context c) {
        StringBuilder s = new StringBuilder(Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE); android.content.pm.PackageInfo w = Build.VERSION.SDK_INT >= 26 ? android.webkit.WebView.getCurrentWebViewPackage() : null; if (w != null) s.append(", web view ").append(w.versionName);
        ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo(); ((ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(m); s.append("\nMemory ").append(m.totalMem >> 20).append(" MB, free ").append(m.availMem >> 20).append(" MB").append(m.lowMemory ? ", low" : ""); if (!screen.isEmpty()) s.append("\nScreen: ").append(screen);
        if (Build.VERSION.SDK_INT >= 30) try { for (ApplicationExitInfo e : exits(c, 6)) s.append("\nStopped ").append(when(e.getTimestamp())).append(": ").append(name(e.getReason())).append(e.getDescription() == null ? "" : " (" + e.getDescription() + ")").append(", using ").append(e.getPss() >> 10).append(" MB"); } catch (Exception e) { }
        String t = text(c); return t.isEmpty() ? s.toString() : s + "\n" + t;
    }
    private static String name(int r) { switch (r) { case ApplicationExitInfo.REASON_CRASH: return "fault"; case ApplicationExitInfo.REASON_CRASH_NATIVE: return "fault in system code"; case ApplicationExitInfo.REASON_ANR: return "did not answer"; case ApplicationExitInfo.REASON_LOW_MEMORY: return "phone needed memory"; case ApplicationExitInfo.REASON_USER_REQUESTED: return "closed by you"; case ApplicationExitInfo.REASON_EXIT_SELF: return "closed itself"; case ApplicationExitInfo.REASON_SIGNALED: return "closed by the system"; default: return "reason " + r; } }
}
