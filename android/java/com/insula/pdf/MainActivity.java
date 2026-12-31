package com.insula.pdf;

import android.app.Activity;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.print.*;
import android.provider.*;
import android.speech.tts.*;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.util.*;

/** Insula PDF for Android: shows the shared app from the package and connects it to files, camera, printing and speech. */
public class MainActivity extends Activity {
    private static final String HOME = "https://insula.app/";
    private static final int PICK = 1, SAVE = 2, OPEN = 3, CAMERA = 4;
    private WebView web, sheet;
    private FrameLayout root;
    private ValueCallback<Uri[]> chooser;
    private boolean ready, dirty;
    private final Map<String, File> parts = new HashMap<String, File>();
    private final Map<String, String> names = new HashMap<String, String>();
    private final Map<String, Uri> opened = new HashMap<String, Uri>();
    private final List<Uri> waiting = new ArrayList<Uri>();
    private String saving;
    private int count;
    private TextToSpeech tts;
    private boolean ttsOk;

    private static boolean gone, tested; private String why = "";
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); Trouble.watch(this); why = gone || (b == null && Trouble.recent(this)) ? "crash" : b != null ? "kill" : ""; final boolean fresh = b == null && !gone; gone = false;
        for (File f : Files.dir(this).listFiles()) if (System.currentTimeMillis() - f.lastModified() > 86400000L) f.delete();
        getSharedPreferences("claude", MODE_PRIVATE).edit().clear().commit(); try { java.security.KeyStore k = java.security.KeyStore.getInstance("AndroidKeyStore"); k.load(null); k.deleteEntry("insula.claude"); } catch (Exception e) { } // version 1.3 could keep a key here; 1.4 has no use for it
        web = new WebView(this);
        web.setBackgroundColor(0xff0d1114);
        // The page fills the area between the status bar and the navigation bar. It never changes its size for the keyboard: on some phones it was then not
        // drawn again at its full height. The page is told how tall the keyboard is, and makes room for it by itself.
        root = new FrameLayout(this); root.setBackgroundColor(0xff0d1114); root.addView(web, new FrameLayout.LayoutParams(-1, -1)); setContentView(root);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS); getWindow().setStatusBarColor(0); getWindow().setNavigationBarColor(0); bars(true);
        // Beside the camera hole the app shows its own colour, not a black strip. The page itself stays clear of it: see Space.of.
        if (Build.VERSION.SDK_INT >= 28) { WindowManager.LayoutParams l = getWindow().getAttributes(); l.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= 30 ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES; getWindow().setAttributes(l); }
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() { @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets i) {
            fill(i); settle(); return Build.VERSION.SDK_INT >= 30 ? Space.none(i) : i.consumeSystemWindowInsets(); // the page gets zeros: it must not make room for the keyboard a second time, nor keep that room later
        } });
        if (Build.VERSION.SDK_INT >= 30) Glide.watch(this, root);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); /* or the camera picture stays still after Android asks for permission */ s.setDomStorageEnabled(true); s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setSupportZoom(false); s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "InsulaAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !url.startsWith(HOME); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { return lost(d); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) { return choose(cb, p); }
            @Override public android.graphics.Bitmap getDefaultVideoPoster() { return android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888); }
            // The built-in document scanner: the camera only, and only for the app's own page.
            @Override public void onPermissionRequest(final PermissionRequest r) { runOnUiThread(new Runnable() { @Override public void run() {
                if (!r.getOrigin().toString().startsWith("https://insula.app") || !Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) { r.deny(); return; }
                if (checkSelfPermission(android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else { camera = r; requestPermissions(new String[]{android.Manifest.permission.CAMERA}, CAMERA); }
            } }); }
        });
        if (fresh) take(getIntent()); // after a restart the page opens its files again by itself
        web.loadUrl(HOME + "index.html");
        web.requestFocus(); // the camera is only given to a page that has focus
        tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() { @Override public void onInit(int st) { ttsOk = st == TextToSpeech.SUCCESS; } });
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { reply(id, true); }
            @Override public void onError(String id) { reply(id, false); }
            @Override public void onStop(String id, boolean i) { reply(id, false); }
        });
    }

    private PermissionRequest camera; private String picking; private boolean whole, lastDark = true;
    private void bars(boolean dark) { lastDark = dark; root.setSystemUiVisibility((whole ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : 0) | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | (dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10 /* light navigation bar */)); }
    // Some phones do not say when the keyboard has gone, and sometimes the page keeps an old, short height. So a moment after every change
    // the real numbers are compared again, and put right if they differ.
    private int nudges; private String seen = ""; private final Runnable check = new Runnable() { @Override public void run() { compare(); } };
    private long asked; private void settle() { if (root == null) return; asked = SystemClock.uptimeMillis(); root.removeCallbacks(check); for (int t : new int[]{80, 400, 1000}) root.postDelayed(check, t); }
    private int keyboard, fixes; private void fill(WindowInsets i) {
        int[] s = Build.VERSION.SDK_INT >= 30 ? Space.of(i) : new int[]{i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), Math.min(i.getSystemWindowInsetBottom(), i.getStableInsetBottom()), Math.max(0, i.getSystemWindowInsetBottom() - i.getStableInsetBottom())};
        keyboard = s[4]; keys();
        if (s[0] != root.getPaddingLeft() || s[1] != root.getPaddingTop() || s[2] != root.getPaddingRight() || s[3] != root.getPaddingBottom()) { root.setPadding(s[0], s[1], s[2], s[3]); root.requestLayout(); web.invalidate(); }
    }
    // While the keyboard slides, the page is told each step (insulaLift), and the last word is given when it stands still.
    private long sliding; private void keys() { web.evaluateJavascript("window.insulaKeys&&insulaKeys(" + keyboard + "," + (sliding > 0 && SystemClock.uptimeMillis() - sliding < 1500) + ")", null); }
    private static final class Glide extends WindowInsetsAnimation.Callback {
        private final MainActivity a; private int last = -1; private Glide(MainActivity a) { super(DISPATCH_MODE_CONTINUE_ON_SUBTREE); this.a = a; }
        static void watch(MainActivity a, View v) { v.setWindowInsetsAnimationCallback(new Glide(a)); }
        @Override public void onPrepare(WindowInsetsAnimation n) { if ((n.getTypeMask() & WindowInsets.Type.ime()) != 0) { a.sliding = SystemClock.uptimeMillis(); last = -1; } }
        @Override public WindowInsets onProgress(WindowInsets i, List<WindowInsetsAnimation> l) {
            if (a.sliding > 0 && a.web != null) { int k = Math.max(0, i.getInsets(WindowInsets.Type.ime()).bottom - i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()).bottom); if (k != last) { last = k; a.web.evaluateJavascript("window.insulaLift&&insulaLift(" + k + ")", null); } }
            return i;
        }
        @Override public void onEnd(WindowInsetsAnimation n) { if ((n.getTypeMask() & WindowInsets.Type.ime()) != 0) { a.sliding = 0; if (a.web != null) a.keys(); } }
    }
    private void compare() {
        if (root == null || web == null || isFinishing()) return;
        web.evaluateJavascript("(function(){var a=document.activeElement,v=window.visualViewport;return [a&&!a.readOnly&&(a.isContentEditable||a.tagName=='TEXTAREA'||a.tagName=='INPUT'&&!/^(checkbox|radio|button|range|color|file|submit)$/.test(a.type))?1:0,innerHeight*devicePixelRatio,v?v.height*v.scale*devicePixelRatio:innerHeight*devicePixelRatio,(function(){var l=document.elementsFromPoint(innerWidth/2,innerHeight-1),i,c;for(i=0;i<l.length;i++){if(/^(CANVAS|VIDEO|IMG)$/.test(l[i].tagName))return 1;c=(getComputedStyle(l[i]).backgroundColor.match(/[\\d.]+/g)||[0,0,0,0]).map(Number);if(c.length<4||c[3]>.9)return c[0]+c[1]+c[2]<24?1:0}return 1})()].join(' ')})()", new ValueCallback<String>() { @Override public void onReceiveValue(String r) {
            String[] n = r == null ? new String[0] : r.replace("\"", "").split(" "); if (n.length != 4 || isFinishing()) return; WindowInsets i = root.getRootWindowInsets();
            // Nobody is typing, so there is no keyboard to make room for, even when Android still says so. It is also told to go, in case an empty one was left on the screen.
            boolean keys = n[0].equals("1") || SystemClock.uptimeMillis() - asked < 350; if (i != null) { fill(i); if (!keys && Build.VERSION.SDK_INT >= 30 && Space.typing(i)) { android.util.Log.i("insula", "FIT a keyboard was left open"); hideKeys(); } }
            Trouble.screen = "window " + getWindow().getDecorView().getHeight() + ", page " + web.getHeight() + " (inside " + n[1] + ", " + n[2] + "), above " + root.getPaddingTop() + ", below " + root.getPaddingBottom() + ", keyboard " + keyboard + ", repairs " + fixes;
            if (keyboard > 0 && keys) return; // behind the keyboard there is nothing to see
            View all = getWindow().getDecorView(); if (all.getHeight() - root.getHeight() > 8 || root.getHeight() - root.getPaddingTop() - root.getPaddingBottom() - web.getHeight() > 8) { all.requestLayout(); root.requestLayout(); web.requestLayout(); }
            if (web.isLayoutRequested() || web.getHeight() == 0) return; float a, b; try { a = Float.parseFloat(n[1]); b = Float.parseFloat(n[2]); } catch (NumberFormatException e) { return; }
            if (Math.abs(a - web.getHeight()) < 9 && Math.abs(b - web.getHeight()) < 9) { seen = ""; if (n[3].equals("1")) nudges = 0; else painted(); return; }
            String now = web.getHeight() + " " + n[1] + " " + n[2]; if (!now.equals(seen)) { seen = now; root.removeCallbacks(check); root.postDelayed(check, 450); return; } // it may still be on its way
            android.util.Log.i("insula", "FIT the page has another height: " + now); if (nudges++ < 4) nudge(nudges > 2);
        } });
    }
    /** The heights agree, but the page may still not have been drawn down there: that part of the screen is then pure black. The page ends with a thin line in its own colour (#edge), which is never black. The line is part of the page's normal flow, so when the page is not drawn to its full height, the line is missing too. */
    private void painted() {
        final int h = web.getHeight(), w = web.getWidth(), strip = 2; if (w < 50 || h < 50 || !hasWindowFocus()) return; int[] at = new int[2]; web.getLocationInWindow(at);
        final android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(12, 2, android.graphics.Bitmap.Config.ARGB_8888);
        try { PixelCopy.request(getWindow(), new android.graphics.Rect(at[0], at[1] + h - strip, at[0] + w, at[1] + h), b, new PixelCopy.OnPixelCopyFinishedListener() { @Override public void onPixelCopyFinished(int r) {
            if (r != PixelCopy.SUCCESS || isFinishing()) return; int[] c = new int[24]; b.getPixels(c, 0, 12, 0, 0, 12, 2); b.recycle(); for (int x : c) if ((x >> 16 & 255) + (x >> 8 & 255) + (x & 255) > 9) { nudges = 0; return; }
            android.util.Log.i("insula", "FIT the bottom of the page is not drawn"); if (nudges++ < 4) nudge(nudges > 2);
        } }, new Handler(Looper.getMainLooper())); } catch (IllegalArgumentException e) { }
    }
    /** For the test on a virtual phone: leaves out the bottom of the screen, or covers it in black, as some phones did. */
    private View cover; private void spoil(boolean black) { if (!black) { root.setPadding(root.getPaddingLeft(), root.getPaddingTop(), root.getPaddingRight(), 600); return; } cover = new View(this); cover.setBackgroundColor(0xff000000); root.addView(cover, new FrameLayout.LayoutParams(-1, 600, Gravity.BOTTOM)); }
    /** Makes the page measure itself again: one point shorter for a moment, and if that is not enough, taken off the screen and put back. */
    private void nudge(final boolean hard) {
        fixes++;
        final FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) web.getLayoutParams(); p.bottomMargin = 2; web.setLayoutParams(p); if (hard) { web.setVisibility(View.INVISIBLE); if (cover != null) { root.removeView(cover); cover = null; } }
        root.postDelayed(new Runnable() { @Override public void run() { p.bottomMargin = 0; web.setLayoutParams(p); web.setVisibility(View.VISIBLE); web.invalidate(); settle(); } }, 60);
    }
    /** Android 11 and later say how much room each thing takes. In its own class, because older phones do not have these names. */
    private static final class Space {
        static int[] of(WindowInsets i) { android.graphics.Insets b = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()); int k = i.isVisible(WindowInsets.Type.ime()) ? i.getInsets(WindowInsets.Type.ime()).bottom : 0; return new int[]{b.left, b.top, b.right, b.bottom, Math.max(0, k - b.bottom)}; }
        static boolean typing(WindowInsets i) { return i.isVisible(WindowInsets.Type.ime()); }
        static WindowInsets none(WindowInsets i) { android.graphics.Insets z = android.graphics.Insets.NONE; return new WindowInsets.Builder(i).setInsets(WindowInsets.Type.systemBars(), z).setInsets(WindowInsets.Type.displayCutout(), z).setInsets(WindowInsets.Type.ime(), z).setVisible(WindowInsets.Type.ime(), false).setDisplayCutout(null).build(); }
    }
    private void hideKeys() { ((android.view.inputmethod.InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(web.getWindowToken(), 0); }
    @Override protected void onStop() { hideKeys(); super.onStop(); away(2); } // some phones lose the keyboard while the app is away, but keep its room
    private void again() { if (root == null) return; nudges = 0; seen = ""; root.requestApplyInsets(); settle(); }
    @Override public void onWindowFocusChanged(boolean on) { super.onWindowFocusChanged(on); if (on) again(); }
    private void away(int k) { if (web != null && ready && !gone) js("window.insulaAway&&insulaAway(" + k + ")"); } // the print screen waits for this: see covered() in host.js
    @Override protected void onResume() { super.onResume(); again(); away(0); }
    @Override protected void onPause() { super.onPause(); away(1); }
    @Override public void onConfigurationChanged(android.content.res.Configuration c) { super.onConfigurationChanged(c); again(); }
    @Override public void onMultiWindowModeChanged(boolean in, android.content.res.Configuration c) { super.onMultiWindowModeChanged(in, c); again(); }

    /** Everything is served from inside the app. Any other address gets an empty refusal, so nothing goes online. */
    private WebResourceResponse serve(Uri u) {
        String scheme = u.getScheme();
        if ("blob".equals(scheme) || "data".equals(scheme)) return null;
        try {
            if (u.toString().startsWith(HOME)) {
                String p = u.getPath().substring(1);
                if (p.startsWith("__open/")) { Uri f; synchronized (opened) { f = opened.remove(p.substring(7)); } if (f != null) return ok("application/octet-stream", getContentResolver().openInputStream(f)); }
                else return ok(mime(p), getAssets().open("www/" + p));
            }
        } catch (IOException e) { } catch (SecurityException e) { }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
    }
    private WebResourceResponse ok(String m, InputStream in) { Map<String, String> h = new HashMap<String, String>(); h.put("Cache-Control", "no-store"); return new WebResourceResponse(m, m.startsWith("text") ? "utf-8" : null, 200, "OK", h, in); }
    private static String mime(String p) { return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".woff2") ? "font/woff2" : "application/octet-stream"; }

    /* files coming in */
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); take(i); }
    private void take(Intent i) {
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        List<Uri> l = new ArrayList<>(); // several photos sent at once become one PDF
        if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) { List<Uri> m = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (m != null) l.addAll(m); } else l.add(Intent.ACTION_SEND.equals(i.getAction()) ? (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM) : i.getData());
        for (Uri u : l) if (u != null && "content".equals(u.getScheme())) waiting.add(u);
        if (ready) flush();
    }
    private void flush() { if (waiting.isEmpty()) return; JSONArray l = new JSONArray(); for (Uri u : waiting) l.put(new JSONArray(Arrays.asList(name(u), hand(u), keep(u)))); waiting.clear(); js("insulaOpen(" + l + ")"); }
    /** For the tests: sends the app two pictures at once, the way a gallery does. */
    private void many() {
        try {
            ArrayList<Uri> l = new ArrayList<>(); for (int k = 1; k < 3; k++) { File f = new File(Files.dir(this), "photo-" + k + ".jpg"); FileOutputStream o = new FileOutputStream(f); android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(600, 800, android.graphics.Bitmap.Config.ARGB_8888); b.eraseColor(k == 1 ? 0xffe0c080 : 0xff80c0e0); b.compress(android.graphics.Bitmap.CompressFormat.JPEG, 90, o); o.close(); l.add(Files.uri(f)); }
            startActivity(new Intent(Intent.ACTION_SEND_MULTIPLE).setClass(this, MainActivity.class).setType("image/jpeg").putParcelableArrayListExtra(Intent.EXTRA_STREAM, l)); js("insulaManyTest()");
        } catch (Exception e) { android.util.Log.e("insula", "many", e); }
    }
    private String name(Uri u) {
        String n = null, t = getContentResolver().getType(u);
        try { Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null); if (c != null) { if (c.moveToFirst()) n = c.getString(0); c.close(); } } catch (Exception e) { }
        if (n == null) n = "Document"; if (!n.contains(".")) n += t != null && t.startsWith("image/") ? ".jpg" : t != null && t.contains("epub") ? ".epub" : t != null && t.contains("mobi") ? ".mobi" : t != null && t.contains("fictionbook") ? ".fb2" : t != null && t.contains("cb") && t.contains("zip") ? ".cbz" : ".pdf"; return n;
    }
    private boolean choose(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
        if (chooser != null) chooser.onReceiveValue(null); chooser = cb;
        try {
            StringBuilder a = new StringBuilder(); for (String x : p.getAcceptTypes()) a.append(x).append(' ');
            startActivityForResult(open(a.toString(), p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE), PICK); return true;
        } catch (ActivityNotFoundException e) { chooser = null; cb.onReceiveValue(null); none(); return true; }
    }
    private void none() { Toast.makeText(this, "No app on this phone can do that", Toast.LENGTH_LONG).show(); }
    private static Intent open(String t, boolean many) {
            boolean img = t.contains("image/"), pdf = t.contains("pdf"), any = t.contains(".docx") || t.contains(".epub") || t.contains("p12") || t.contains(".txt") && pdf;
            Intent c = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(any ? "*/*" : img && !pdf ? "image/*" : pdf && !img ? "application/pdf" : t.contains("text/") ? "text/*" : "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many);
            if (img && pdf && !any) c.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "image/*"});
            return c;
    }
    @Override protected void onActivityResult(int rq, int rs, Intent d) {
        if (rq == PICK && chooser != null) {
            List<Uri> l = new ArrayList<Uri>();
            if (rs == RESULT_OK) { if (d != null) { if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri()); else if (d.getData() != null) l.add(d.getData()); } }
            chooser.onReceiveValue(l.isEmpty() ? null : l.toArray(new Uri[0])); chooser = null;
        }
        if (rq == OPEN && picking != null) {
            final String id = picking; picking = null; final List<Uri> l = new ArrayList<Uri>(); if (rs == RESULT_OK && d != null) { if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri()); else if (d.getData() != null) l.add(d.getData()); }
            new Thread() { @Override public void run() { JSONArray a = new JSONArray(); for (Uri u : l) try { a.put(new JSONObject().put("name", name(u)).put("url", hand(u)).put("path", keep(u))); } catch (org.json.JSONException e) { } reply(id, a.toString()); } }.start();
        }
        if (rq == SAVE && saving != null) {
            final String id = saving; saving = null; final File f = parts.remove(id); final Uri u = rs == RESULT_OK && d != null ? d.getData() : null;
            if (u == null) { f.delete(); reply(id, null); return; }
            new Thread() { @Override public void run() {
                try { put(f, u); reply(id, new JSONObject().put("name", name(u)).put("path", keep(u)).toString()); }
                catch (final Exception e) { runOnUiThread(new Runnable() { @Override public void run() { Toast.makeText(MainActivity.this, "Could not save: " + e.getMessage(), Toast.LENGTH_LONG).show(); } }); reply(id, null); }
                f.delete();
            } }.start();
        }
    }

    private void put(File f, Uri u) throws IOException { InputStream in = new FileInputStream(f); OutputStream o; try { o = getContentResolver().openOutputStream(u, "rwt"); } catch (Exception e) { o = getContentResolver().openOutputStream(u, "w"); } if (o == null) throw new IOException("the file is not available"); byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); o.close(); in.close(); }
    private String hand(Uri u) { String k; synchronized (opened) { k = String.valueOf(++count); opened.put(k, u); } return HOME + "__open/" + k; }
    /** The address of a file that may be written to later, or "" when it is read-only. Keeps the permission after a restart where the phone allows it. */
    private String keep(Uri u) {
        int rw = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION; try { getContentResolver().takePersistableUriPermission(u, rw); } catch (Exception e) { }
        if (checkUriPermission(u, android.os.Process.myPid(), android.os.Process.myUid(), Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != android.content.pm.PackageManager.PERMISSION_GRANTED) return "";
        try { if (DocumentsContract.isDocumentUri(this, u)) { Cursor c = getContentResolver().query(u, new String[]{DocumentsContract.Document.COLUMN_FLAGS}, null, null, null); if (c != null) { boolean ok = !c.moveToFirst() || (c.getInt(0) & DocumentsContract.Document.FLAG_SUPPORTS_WRITE) != 0; c.close(); if (!ok) return ""; } } } catch (Exception e) { }
        return u.toString();
    }
    private long length(Uri u) throws IOException { InputStream in = getContentResolver().openInputStream(u); if (in == null) return -1; byte[] b = new byte[65536]; long t = 0; int n; while ((n = in.read(b)) > 0) t += n; in.close(); return t; }
    @Override public void onRequestPermissionsResult(int rq, String[] p, int[] g) { if (rq == CAMERA && camera != null) { if (g.length > 0 && g[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) camera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else camera.deny(); camera = null; } }

    private void js(final String s) { runOnUiThread(new Runnable() { @Override public void run() { web.evaluateJavascript(s, null); } }); }
    private void reply(String id, Object v) { js("insulaReply(" + JSONObject.quote(id) + "," + (v instanceof String ? JSONObject.quote((String) v) : String.valueOf(v)) + ")"); }
    private static String safe(String n) { n = n.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_"); return n.startsWith(".") ? "_" + n : n; }

    /** What the shared app may ask of the phone. */
    private class Bridge {
        @JavascriptInterface public void ready() { runOnUiThread(new Runnable() { @Override public void run() { ready = true; keys(); flush(); if (!why.isEmpty()) return; if (getIntent().getBooleanExtra("crash", false) && !tested) { tested = true; root.postDelayed(new Runnable() { @Override public void run() { web.loadUrl("chrome://crash"); } }, 16000); } if (getIntent().getBooleanExtra("guide", false)) js("insulaMenu('guide')"); final int sp = getIntent().getIntExtra("spoil", 0); if (sp > 0) root.postDelayed(new Runnable() { @Override public void run() { spoil(sp > 1); } }, 12000); if (getIntent().getBooleanExtra("many", false)) many(); if (getIntent().getBooleanExtra("scan", false)) js("insulaMenu('scan')"); if (getIntent().getBooleanExtra("selftest", false)) js("insulaSelfTest()"); if (getIntent().getBooleanExtra("sheet", false)) js("insulaSheetTest()"); if (getIntent().getBooleanExtra("print", false)) js("insulaPrintTest()"); if (getIntent().getBooleanExtra("smooth", false)) js("insulaSmoothTest()"); } }); }
        @JavascriptInterface public void begin(String id, String name) throws IOException { File f = new File(getCacheDir(), "part" + System.nanoTime()); new FileOutputStream(f).close(); parts.put(id, f); names.put(id, safe(name)); }
        @JavascriptInterface public void chunk(String id, String b64) throws IOException { FileOutputStream o = new FileOutputStream(parts.get(id), true); o.write(Base64.decode(b64, Base64.NO_WRAP)); o.close(); }
        @JavascriptInterface public void finish(final String id, String path) { runOnUiThread(new Runnable() { @Override public void run() {
            String n = names.remove(id); saving = id;
            try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(Files.kind(n)).putExtra(Intent.EXTRA_TITLE, n), SAVE); } catch (ActivityNotFoundException e) { saving = null; reply(id, null); }
        } }); }
        /** Opens the phone's file list. Replies with [{name, url, path}]. */
        @JavascriptInterface public void pick(final String id, final String accept, final boolean many) { runOnUiThread(new Runnable() { @Override public void run() { if (picking != null) reply(picking, "[]"); picking = id; try { startActivityForResult(open(accept, many).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION), OPEN); } catch (ActivityNotFoundException e) { picking = null; reply(id, "[]"); none(); } } }); }
        /** Autosave: writes to a file that was opened here. Refuses when the file is no longer the size Insula last read or wrote. */
        @JavascriptInterface public void write(final String id, final String to, final double size) { names.remove(id); final File f = parts.remove(id); new Thread() { @Override public void run() { Object r = false; try { Uri u = Uri.parse(to); if (size >= 0 && length(u) != (long) size) r = "changed"; else { put(f, u); r = true; } } catch (Exception e) { } f.delete(); reply(id, r); } }.start(); }
        @JavascriptInterface public void share(final String id) { File f = new File(Files.dir(MainActivity.this), names.remove(id)); f.delete(); parts.remove(id).renameTo(f); Uri u = Files.uri(f); android.util.Log.i("insula", "SHARED " + Files.kind(f.getName())); Intent i = new Intent(Intent.ACTION_SEND).setType(Files.kind(f.getName())).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(ClipData.newRawUri("", u)); startActivity(Intent.createChooser(i, "Share")); }
        /** Hands a finished PDF to the phone's own print screen. Replies "ok" once that screen is asked for, "none" without a print service and "bad" for a file it cannot print. */
        @JavascriptInterface public void print(String id) { hardcopy(id, null); }
        /** With the paper that was chosen in the app: a known name or "", and whether the sheets lie on their side. */
        @JavascriptInterface public void printOn(String id, String paper, boolean wide) { PrintAttributes.MediaSize m = "A3".equals(paper) ? PrintAttributes.MediaSize.ISO_A3 : "A5".equals(paper) ? PrintAttributes.MediaSize.ISO_A5 : "B5".equals(paper) ? PrintAttributes.MediaSize.ISO_B5 : "Letter".equals(paper) ? PrintAttributes.MediaSize.NA_LETTER : "Legal".equals(paper) ? PrintAttributes.MediaSize.NA_LEGAL : "Tabloid".equals(paper) ? PrintAttributes.MediaSize.NA_TABLOID : PrintAttributes.MediaSize.ISO_A4; if ("".equals(paper) && !wide) m = null; hardcopy(id, m == null ? null : wide ? m.asLandscape() : m.asPortrait()); }
        private void hardcopy(final String id, final PrintAttributes.MediaSize want) { final File f = parts.remove(id); final String n = names.remove(id); int k = 0; boolean w = false;
            try (ParcelFileDescriptor d = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY); android.graphics.pdf.PdfRenderer r = new android.graphics.pdf.PdfRenderer(d)) { k = r.getPageCount(); android.graphics.pdf.PdfRenderer.Page p = r.openPage(0); w = p.getWidth() > p.getHeight(); p.close(); } catch (Exception e) { Trouble.write(MainActivity.this, "print: " + e); }
            final int pages = k; final boolean side = w; runOnUiThread(new Runnable() { @Override public void run() { try { PrintManager m = (PrintManager) getSystemService(PRINT_SERVICE); if (m == null) { f.delete(); reply(id, "none"); return; }
                m.print(n, new PrintDocumentAdapter() {
                    @Override public void onLayout(PrintAttributes a, PrintAttributes b, CancellationSignal c, LayoutResultCallback cb, Bundle e) { if (c.isCanceled()) { cb.onLayoutCancelled(); return; } cb.onLayoutFinished(new PrintDocumentInfo.Builder(n).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(pages > 0 ? pages : PrintDocumentInfo.PAGE_COUNT_UNKNOWN).build(), !b.equals(a)); }
                    @Override public void onWrite(PageRange[] p, final ParcelFileDescriptor d, final CancellationSignal c, final WriteResultCallback cb) { new Thread() { @Override public void run() { try (InputStream in = new FileInputStream(f); OutputStream o = new FileOutputStream(d.getFileDescriptor())) { byte[] b = new byte[65536]; int k; while ((k = in.read(b)) > 0) { if (c.isCanceled()) break; o.write(b, 0, k); } done(c.isCanceled() ? 1 : 0, null); } catch (final Exception e) { Trouble.write(MainActivity.this, "print: " + e); done(2, e.getMessage()); } }
                        void done(final int r, final String why) { runOnUiThread(new Runnable() { @Override public void run() { if (r == 0) cb.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES}); else if (r == 1) cb.onWriteCancelled(); else cb.onWriteFailed(why); } }); } }.start(); }
                    @Override public void onFinish() { f.delete(); }
                }, want != null ? new PrintAttributes.Builder().setMediaSize(want).build() : side ? new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4.asLandscape()).build() : null); reply(id, "ok");
            } catch (Exception e) { Trouble.write(MainActivity.this, "print: " + e); f.delete(); reply(id, "none"); } } }); }
        @JavascriptInterface public void link(String u) { if (u.matches("(?i)^(https?|mailto|tel):.*")) try { startActivity(new Intent(tel(u) ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, Uri.parse(u))); } catch (ActivityNotFoundException e) { } }
        private boolean tel(String u) { return u.toLowerCase().startsWith("tel:"); }
        @JavascriptInterface public void speak(String id, String t, float rate) {
            if (!ttsOk) { reply(id, false); return; }
            Locale l = Locale.getDefault(); if (t.matches("(?s).*[\\u0900-\\u097f].*")) l = new Locale("hi", "IN"); else if (t.matches("(?s).*[\\u0a80-\\u0aff].*")) l = new Locale("gu", "IN"); else if (!l.getLanguage().equals("en")) l = Locale.UK;
            tts.setLanguage(l); tts.setSpeechRate(rate); if (tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) reply(id, false);
        }
        @JavascriptInterface public void look(final String c, final boolean dark) { runOnUiThread(new Runnable() { @Override public void run() { try { root.setBackgroundColor(android.graphics.Color.parseColor(c)); bars(dark); } catch (IllegalArgumentException e) { } } }); }
        /** A PDF from an address the person typed. Secure addresses only, and only if it really is a PDF. */
        @JavascriptInterface public void grab(final String id, final String u) { new Thread() { @Override public void run() {
            String r = "offline"; File f = new File(Files.dir(MainActivity.this), "web" + System.nanoTime() + ".pdf"); java.net.HttpURLConnection c = null;
            if (!u.toLowerCase().startsWith("https://")) { reply(id, "secure"); return; }
            try { c = (java.net.HttpURLConnection) new java.net.URL(u).openConnection(); c.setConnectTimeout(30000); c.setReadTimeout(60000); c.setRequestProperty("Accept", "application/pdf,*/*;q=.5"); c.setRequestProperty("User-Agent", "Mozilla/5.0 Insula-PDF"); int s = c.getResponseCode();
                if (s != 200) r = s == 401 || s == 403 ? "private" : "missing"; else { InputStream in = new java.io.BufferedInputStream(c.getInputStream(), 65536); OutputStream o = new FileOutputStream(f); byte[] b = new byte[65536]; int n; long t = 0; String head = ""; r = ""; while ((n = in.read(b)) > 0) { if (head.length() < 1024) { head += new String(b, 0, Math.min(n, 1024), "ISO-8859-1"); if (head.length() >= 1024 && !head.contains("%PDF")) { r = "notpdf"; break; } } o.write(b, 0, n); t += n; if (t > 300000000L) { r = "big"; break; } } o.close(); in.close(); if (r.isEmpty()) { if (!head.contains("%PDF")) r = "notpdf"; else { r = hand(Files.uri(f)); } } }
            } catch (Exception e) { r = "offline"; } finally { if (c != null) c.disconnect(); } if (!r.contains("/__open/")) f.delete(); reply(id, r);
        } }.start(); }
        /** The page asks for this when a text box is left, and now and then when the screen is touched. */
        @JavascriptInterface public void fit() { runOnUiThread(new Runnable() { @Override public void run() { settle(); } }); }
        @JavascriptInterface public void full(final boolean on) { runOnUiThread(new Runnable() { @Override public void run() { whole = on; bars(lastDark); } }); }
        /** The version check, when the person asked for it. */
        @JavascriptInterface public void latest(final String id) { new Thread() { @Override public void run() {
            String r = null; try { java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL("https://api.github.com/repos/jemishmayani/Insula-PDF/releases/latest").openConnection(); c.setConnectTimeout(15000); c.setReadTimeout(15000); c.setRequestProperty("Accept", "application/vnd.github+json"); c.setRequestProperty("User-Agent", "Insula-PDF"); if (c.getResponseCode() == 200) { InputStream in = c.getInputStream(); ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0 && o.size() < 2000000) o.write(b, 0, n); r = o.toString("UTF-8"); } c.disconnect(); } catch (Exception e) { } reply(id, r);
        } }.start(); }
        /** Draws finished pages in a hidden view without scripts and saves them as a PDF. */
        @JavascriptInterface public void pdf(final String id, final float w, final float h, final float mx, final float my) { names.remove(id); final File src = parts.remove(id); runOnUiThread(new Runnable() { @Override public void run() {
            final String html; try { InputStream in = new FileInputStream(src); ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); in.close(); html = o.toString("UTF-8"); } catch (IOException e) { reply(id, null); return; } src.delete();
            if (sheet != null) { root.removeView(sheet); sheet.destroy(); } sheet = new WebView(MainActivity.this); sheet.getSettings().setJavaScriptEnabled(false); sheet.getSettings().setBlockNetworkLoads(true); sheet.getSettings().setAllowFileAccess(false); sheet.getSettings().setAllowContentAccess(false); sheet.setVisibility(View.INVISIBLE); root.addView(sheet, 0, new FrameLayout.LayoutParams(-1, -1));
            sheet.setWebViewClient(new WebViewClient() { private boolean once; @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { return lost(d); } @Override public void onPageFinished(WebView v, String u) { if (once) return; once = true; v.postDelayed(new Runnable() { @Override public void run() {
                final File f = new File(Files.dir(MainActivity.this), "made" + System.nanoTime() + ".pdf"); PrintAttributes.MediaSize m = new PrintAttributes.MediaSize("insula", "Insula", Math.round(w / 72 * 1000) + 6, Math.round(h / 72 * 1000) + 6) /* a hair larger, or rounding pushes each page onto a second sheet */;
                PrintAttributes a = new PrintAttributes.Builder().setMediaSize(m).setResolution(new PrintAttributes.Resolution("r", "r", 600, 600)).setMinMargins(new PrintAttributes.Margins(Math.round(mx / 72 * 1000), Math.round(my / 72 * 1000), Math.round(mx / 72 * 1000), Math.round(my / 72 * 1000))).setColorMode(PrintAttributes.COLOR_MODE_COLOR).build();
                PdfMaker.write(sheet.createPrintDocumentAdapter("Insula"), a, f, new PdfMaker.Done() { @Override public void on(boolean ok) { if (ok && f.length() > 100) reply(id, hand(Files.uri(f))); else reply(id, null); root.removeView(sheet); sheet.destroy(); sheet = null; } });
            } }, 300); } });
            sheet.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        } }); }
        /** Why the app is starting: "crash", "kill" (the phone had closed it to free memory) or "". */
        @JavascriptInterface public String again() { return why; }
        @JavascriptInterface public String trouble() { return Trouble.read(MainActivity.this); }
        /** A light touch of the motor. Follows the phone's own setting for touch feedback. */
        @JavascriptInterface public void tick() { runOnUiThread(new Runnable() { @Override public void run() { if (web != null) web.performHapticFeedback(android.view.HapticFeedbackConstants.VIRTUAL_KEY); } }); }
        @JavascriptInterface public void hush() { tts.stop(); }
        @JavascriptInterface public void dirty(boolean v) { dirty = v; }
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("(function(){var l=document.querySelectorAll('dialog[open]'),d=l[l.length-1];if(d){if(!(d._back&&d._back()))d.close();return 1}if(window.insulaBack)return insulaBack()?1:0;return 0})()", new ValueCallback<String>() { @Override public void onReceiveValue(String r) { if (!"1".equals(r)) moveTaskToBack(true); } });
    }
    /** The page's own process has stopped: a fault, or the phone needed the memory. The screen is built again, and the page then opens the same files. */
    private boolean lost(RenderProcessGoneDetail d) {
        if (gone || isFinishing()) return true; gone = true; android.util.Log.i("insula", "FIT the page process stopped, starting again"); Trouble.write(this, "page process " + (d.didCrash() ? "crashed" : "closed by the system for memory")); root.removeCallbacks(check);
        root.post(new Runnable() { @Override public void run() { if (!isFinishing()) recreate(); } }); return true;
    }
    @Override public void onTrimMemory(int level) { super.onTrimMemory(level); if (web == null || gone || !ready) return; int n = level >= TRIM_MEMORY_UI_HIDDEN ? 2 : level >= TRIM_MEMORY_RUNNING_LOW ? 1 : 0; if (n > 0) js("window.insulaTrim&&insulaTrim(" + n + ")"); }
    @Override public void onLowMemory() { super.onLowMemory(); if (web != null && ready && !gone) js("window.insulaTrim&&insulaTrim(1)"); }
    @Override protected void onDestroy() { if (tts != null) tts.shutdown(); if (web != null) web.destroy(); super.onDestroy(); }
}
