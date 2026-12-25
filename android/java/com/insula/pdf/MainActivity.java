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
import org.json.JSONObject;
import java.io.*;
import java.util.*;

/** Insula PDF for Android: shows the shared app from the package and connects it to files, camera, printing and speech. */
public class MainActivity extends Activity {
    private static final String HOME = "https://insula.app/";
    private static final int PICK = 1, SAVE = 2;
    private WebView web, sheet;
    private FrameLayout root;
    private ValueCallback<Uri[]> chooser;
    private File photo;
    private boolean ready, dirty;
    private final Map<String, File> parts = new HashMap<String, File>();
    private final Map<String, String> names = new HashMap<String, String>();
    private final Map<String, Uri> opened = new HashMap<String, Uri>();
    private final List<Uri> waiting = new ArrayList<Uri>();
    private String saving;
    private int count;
    private TextToSpeech tts;
    private boolean ttsOk;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        for (File f : Files.dir(this).listFiles()) if (System.currentTimeMillis() - f.lastModified() > 86400000L) f.delete();
        web = new WebView(this);
        web.setBackgroundColor(0xff0d1114);
        // The page fills the area that the status bar, navigation bar and keyboard leave free, measured afresh each time any of them changes.
        root = new FrameLayout(this); root.setBackgroundColor(0xff0d1114); root.addView(web, new FrameLayout.LayoutParams(-1, -1)); setContentView(root);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS); getWindow().setStatusBarColor(0); getWindow().setNavigationBarColor(0); bars(true);
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() { @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets i) {
            int l = i.getSystemWindowInsetLeft(), t = i.getSystemWindowInsetTop(), r = i.getSystemWindowInsetRight(), m = i.getSystemWindowInsetBottom();
            if (l != v.getPaddingLeft() || t != v.getPaddingTop() || r != v.getPaddingRight() || m != v.getPaddingBottom()) { v.setPadding(l, t, r, m); v.requestLayout(); web.invalidate(); }
            return i.consumeSystemWindowInsets();
        } });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setSupportZoom(false); s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "InsulaAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return !url.startsWith(HOME); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) { return choose(cb, p); }
        });
        take(getIntent());
        web.loadUrl(HOME + "index.html");
        tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() { @Override public void onInit(int st) { ttsOk = st == TextToSpeech.SUCCESS; } });
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { reply(id, true); }
            @Override public void onError(String id) { reply(id, false); }
            @Override public void onStop(String id, boolean i) { reply(id, false); }
        });
    }

    private final Map<String, java.net.HttpURLConnection> asking = new java.util.concurrent.ConcurrentHashMap<String, java.net.HttpURLConnection>(); private boolean whole, lastDark = true;
    private void bars(boolean dark) { lastDark = dark; root.setSystemUiVisibility((whole ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : 0) | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | (dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10 /* light navigation bar */)); }
    // Some phones do not say when the keyboard has gone, for example after a system box closes. Asking again puts the page back to full size.
    @Override public void onWindowFocusChanged(boolean on) { super.onWindowFocusChanged(on); if (on && root != null) { root.requestApplyInsets(); root.postDelayed(new Runnable() { @Override public void run() { root.requestApplyInsets(); } }, 400); } }
    @Override protected void onResume() { super.onResume(); if (root != null) root.requestApplyInsets(); }

    /** Everything is served from inside the app. Any other address gets an empty refusal, so nothing goes online. */
    private WebResourceResponse serve(Uri u) {
        String scheme = u.getScheme();
        if ("blob".equals(scheme) || "data".equals(scheme)) return null;
        try {
            if (u.toString().startsWith(HOME)) {
                String p = u.getPath().substring(1);
                if (p.startsWith("__open/")) { Uri f = opened.remove(p.substring(7)); if (f != null) return ok("application/octet-stream", getContentResolver().openInputStream(f)); }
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
        Uri u = Intent.ACTION_SEND.equals(i.getAction()) ? (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM) : i.getData();
        if (u == null || !"content".equals(u.getScheme())) return;
        waiting.add(u); if (ready) flush();
    }
    private void flush() { for (Uri u : waiting) { String k = String.valueOf(++count); opened.put(k, u); js("insulaOpen(" + JSONObject.quote(name(u)) + "," + JSONObject.quote(HOME + "__open/" + k) + ")"); } waiting.clear(); }
    private String name(Uri u) {
        String n = null, t = getContentResolver().getType(u);
        try { Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null); if (c != null) { if (c.moveToFirst()) n = c.getString(0); c.close(); } } catch (Exception e) { }
        if (n == null) n = "Document"; if (!n.contains(".")) n += t != null && t.startsWith("image/") ? ".jpg" : t != null && t.contains("epub") ? ".epub" : t != null && t.contains("mobi") ? ".mobi" : t != null && t.contains("fictionbook") ? ".fb2" : t != null && t.contains("cb") && t.contains("zip") ? ".cbz" : ".pdf"; return n;
    }
    private boolean choose(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
        if (chooser != null) chooser.onReceiveValue(null); chooser = cb; photo = null;
        try {
            if (p.isCaptureEnabled()) {
                photo = new File(Files.dir(this), "scan" + System.currentTimeMillis() + ".jpg"); Uri u = Files.uri(photo);
                Intent c = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, u).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION); c.setClipData(ClipData.newRawUri("", u));
                startActivityForResult(c, PICK); return true;
            }
            StringBuilder a = new StringBuilder(); for (String x : p.getAcceptTypes()) a.append(x).append(' '); String t = a.toString(); boolean img = t.contains("image/"), pdf = t.contains("pdf"), any = t.contains(".docx") || t.contains(".epub") || t.contains("p12") || t.contains(".txt") && pdf;
            Intent c = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(any ? "*/*" : img && !pdf ? "image/*" : pdf && !img ? "application/pdf" : t.contains("text/") ? "text/*" : "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);
            if (img && pdf && !any) c.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "image/*"});
            startActivityForResult(c, PICK); return true;
        } catch (ActivityNotFoundException e) { photo = null; chooser = null; cb.onReceiveValue(null); Toast.makeText(this, "No app on this phone can do that", Toast.LENGTH_LONG).show(); return true; }
    }
    @Override protected void onActivityResult(int rq, int rs, Intent d) {
        if (rq == PICK && chooser != null) {
            List<Uri> l = new ArrayList<Uri>();
            if (rs == RESULT_OK) { if (photo != null) { if (photo.length() > 0) l.add(Files.uri(photo)); } else if (d != null) { if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri()); else if (d.getData() != null) l.add(d.getData()); } }
            chooser.onReceiveValue(l.isEmpty() ? null : l.toArray(new Uri[0])); chooser = null; photo = null;
        }
        if (rq == SAVE && saving != null) {
            final String id = saving; saving = null; final File f = parts.remove(id); final Uri u = rs == RESULT_OK && d != null ? d.getData() : null;
            if (u == null) { f.delete(); reply(id, null); return; }
            new Thread() { @Override public void run() {
                try { InputStream in = new FileInputStream(f); OutputStream o; try { o = getContentResolver().openOutputStream(u, "rwt"); } catch (Exception e) { o = getContentResolver().openOutputStream(u, "w"); } byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); o.close(); in.close(); reply(id, name(u)); }
                catch (final Exception e) { runOnUiThread(new Runnable() { @Override public void run() { Toast.makeText(MainActivity.this, "Could not save: " + e.getMessage(), Toast.LENGTH_LONG).show(); } }); reply(id, null); }
                f.delete();
            } }.start();
        }
    }

    private void js(final String s) { runOnUiThread(new Runnable() { @Override public void run() { web.evaluateJavascript(s, null); } }); }
    private void reply(String id, Object v) { js("insulaReply(" + JSONObject.quote(id) + "," + (v instanceof String ? JSONObject.quote((String) v) : String.valueOf(v)) + ")"); }
    private static String safe(String n) { n = n.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_"); return n.startsWith(".") ? "_" + n : n; }

    /** What the shared app may ask of the phone. */
    private class Bridge {
        @JavascriptInterface public void ready() { runOnUiThread(new Runnable() { @Override public void run() { ready = true; flush(); if (getIntent().getBooleanExtra("guide", false)) js("insulaMenu('guide')"); if (getIntent().getBooleanExtra("selftest", false)) js("insulaSelfTest()"); } }); }
        @JavascriptInterface public void begin(String id, String name) throws IOException { File f = new File(getCacheDir(), "part" + System.nanoTime()); new FileOutputStream(f).close(); parts.put(id, f); names.put(id, safe(name)); }
        @JavascriptInterface public void chunk(String id, String b64) throws IOException { FileOutputStream o = new FileOutputStream(parts.get(id), true); o.write(Base64.decode(b64, Base64.NO_WRAP)); o.close(); }
        @JavascriptInterface public void finish(final String id, String path) { runOnUiThread(new Runnable() { @Override public void run() {
            String n = names.remove(id), x = n.substring(n.lastIndexOf('.') + 1).toLowerCase(), t = x.equals("pdf") ? "application/pdf" : MimeTypeMap.getSingleton().getMimeTypeFromExtension(x); saving = id;
            try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(t == null ? "application/octet-stream" : t).putExtra(Intent.EXTRA_TITLE, n), SAVE); } catch (ActivityNotFoundException e) { saving = null; reply(id, null); }
        } }); }
        @JavascriptInterface public void share(final String id) { File f = new File(Files.dir(MainActivity.this), names.remove(id)); f.delete(); parts.remove(id).renameTo(f); Uri u = Files.uri(f); Intent i = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(ClipData.newRawUri("", u)); startActivity(Intent.createChooser(i, "Share PDF")); }
        @JavascriptInterface public void print(final String id) { final File f = parts.remove(id); final String n = names.remove(id); runOnUiThread(new Runnable() { @Override public void run() {
            ((PrintManager) getSystemService(PRINT_SERVICE)).print(n, new PrintDocumentAdapter() {
                @Override public void onLayout(PrintAttributes a, PrintAttributes b, CancellationSignal c, LayoutResultCallback cb, Bundle e) { cb.onLayoutFinished(new PrintDocumentInfo.Builder(n).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), false); }
                @Override public void onWrite(PageRange[] p, ParcelFileDescriptor d, CancellationSignal c, WriteResultCallback cb) { try { InputStream in = new FileInputStream(f); OutputStream o = new FileOutputStream(d.getFileDescriptor()); byte[] b = new byte[65536]; int k; while ((k = in.read(b)) > 0) o.write(b, 0, k); in.close(); o.close(); cb.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES}); } catch (IOException e) { cb.onWriteFailed(e.getMessage()); } }
                @Override public void onFinish() { f.delete(); }
            }, null);
        } }); }
        @JavascriptInterface public void link(String u) { if (u.matches("(?i)^(https?|mailto|tel):.*")) try { startActivity(new Intent(tel(u) ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, Uri.parse(u))); } catch (ActivityNotFoundException e) { } }
        private boolean tel(String u) { return u.toLowerCase().startsWith("tel:"); }
        @JavascriptInterface public void speak(String id, String t, float rate) {
            if (!ttsOk) { reply(id, false); return; }
            Locale l = Locale.getDefault(); if (t.matches("(?s).*[\\u0900-\\u097f].*")) l = new Locale("hi", "IN"); else if (t.matches("(?s).*[\\u0a80-\\u0aff].*")) l = new Locale("gu", "IN"); else if (!l.getLanguage().equals("en")) l = Locale.UK;
            tts.setLanguage(l); tts.setSpeechRate(rate); if (tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) reply(id, false);
        }
        @JavascriptInterface public void look(final String c, final boolean dark) { runOnUiThread(new Runnable() { @Override public void run() { try { root.setBackgroundColor(android.graphics.Color.parseColor(c)); bars(dark); } catch (IllegalArgumentException e) { } } }); }
        /* Ask Claude. The key is encrypted with a key that never leaves the phone's key store, and is never handed back to the page. Requests can only go to Anthropic. */
        private javax.crypto.SecretKey lock() throws Exception {
            java.security.KeyStore s = java.security.KeyStore.getInstance("AndroidKeyStore"); s.load(null); javax.crypto.SecretKey k = (javax.crypto.SecretKey) s.getKey("insula.claude", null); if (k != null) return k;
            javax.crypto.KeyGenerator g = javax.crypto.KeyGenerator.getInstance("AES", "AndroidKeyStore"); g.init(new android.security.keystore.KeyGenParameterSpec.Builder("insula.claude", 3 /* encrypt and decrypt */).setBlockModes("GCM").setEncryptionPaddings("NoPadding").build()); return g.generateKey();
        }
        private android.content.SharedPreferences vault() { return getSharedPreferences("claude", MODE_PRIVATE); }
        private String readKey() { try { String[] p = vault().getString("k", "").split(":"); if (p.length != 2) return null; javax.crypto.Cipher c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding"); c.init(javax.crypto.Cipher.DECRYPT_MODE, lock(), new javax.crypto.spec.GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP))); return new String(c.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), "UTF-8"); } catch (Exception e) { return null; } }
        @JavascriptInterface public boolean keyHas() { return vault().contains("k"); }
        @JavascriptInterface public boolean keySave(String k) {
            if (k == null || k.isEmpty()) { vault().edit().clear().commit(); return true; } if (!k.matches("sk-ant-[\\w-]{20,300}")) return false;
            try { javax.crypto.Cipher c = javax.crypto.Cipher.getInstance("AES/GCM/NoPadding"); c.init(javax.crypto.Cipher.ENCRYPT_MODE, lock()); return vault().edit().putString("k", Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(c.doFinal(k.getBytes("UTF-8")), Base64.NO_WRAP)).commit(); } catch (Exception e) { return false; }
        }
        private void told(String id, String what, String v) { js("insulaAsk(" + JSONObject.quote(id) + ",'" + what + "'," + JSONObject.quote(v) + ")"); }
        @JavascriptInterface public void ask(final String id, final String body) { new Thread() { @Override public void run() {
            java.net.HttpURLConnection c = null; try {
                String k = readKey(); if (k == null) { told(id, "fail", "no key"); return; } byte[] b = body.getBytes("UTF-8");
                c = (java.net.HttpURLConnection) new java.net.URL("https://api.anthropic.com/v1/messages").openConnection(); asking.put(id, c); c.setInstanceFollowRedirects(false); c.setConnectTimeout(30000); c.setReadTimeout(180000); c.setRequestMethod("POST"); c.setDoOutput(true); c.setFixedLengthStreamingMode(b.length);
                c.setRequestProperty("x-api-key", k); c.setRequestProperty("anthropic-version", "2023-06-01"); c.setRequestProperty("content-type", "application/json"); c.setRequestProperty("User-Agent", "Insula-PDF");
                OutputStream o = c.getOutputStream(); o.write(b); o.close(); int s = c.getResponseCode(); told(id, "head", String.valueOf(s)); InputStream in = s < 400 ? c.getInputStream() : c.getErrorStream(); byte[] p = new byte[16384]; int n; if (in != null) while ((n = in.read(p)) > 0) told(id, "data", Base64.encodeToString(p, 0, n, Base64.NO_WRAP)); told(id, "end", "");
            } catch (Exception e) { told(id, "fail", String.valueOf(e.getMessage())); } finally { asking.remove(id); if (c != null) c.disconnect(); }
        } }.start(); }
        @JavascriptInterface public void askStop(String id) { final java.net.HttpURLConnection c = asking.remove(id); if (c != null) new Thread() { @Override public void run() { c.disconnect(); } }.start(); }
        /** A PDF from an address the person typed. Secure addresses only, and only if it really is a PDF. */
        @JavascriptInterface public void grab(final String id, final String u) { new Thread() { @Override public void run() {
            String r = "offline"; File f = new File(Files.dir(MainActivity.this), "web" + System.nanoTime() + ".pdf"); java.net.HttpURLConnection c = null;
            if (!u.toLowerCase().startsWith("https://")) { reply(id, "secure"); return; }
            try { c = (java.net.HttpURLConnection) new java.net.URL(u).openConnection(); c.setConnectTimeout(30000); c.setReadTimeout(60000); c.setRequestProperty("Accept", "application/pdf,*/*;q=.5"); c.setRequestProperty("User-Agent", "Mozilla/5.0 Insula-PDF"); int s = c.getResponseCode();
                if (s != 200) r = s == 401 || s == 403 ? "private" : "missing"; else { InputStream in = new java.io.BufferedInputStream(c.getInputStream(), 65536); OutputStream o = new FileOutputStream(f); byte[] b = new byte[65536]; int n; long t = 0; String head = ""; r = ""; while ((n = in.read(b)) > 0) { if (head.length() < 1024) { head += new String(b, 0, Math.min(n, 1024), "ISO-8859-1"); if (head.length() >= 1024 && !head.contains("%PDF")) { r = "notpdf"; break; } } o.write(b, 0, n); t += n; if (t > 300000000L) { r = "big"; break; } } o.close(); in.close(); if (r.isEmpty()) { if (!head.contains("%PDF")) r = "notpdf"; else { String k = String.valueOf(++count); opened.put(k, Files.uri(f)); r = HOME + "__open/" + k; } } }
            } catch (Exception e) { r = "offline"; } finally { if (c != null) c.disconnect(); } if (!r.contains("/__open/")) f.delete(); reply(id, r);
        } }.start(); }
        @JavascriptInterface public void full(final boolean on) { runOnUiThread(new Runnable() { @Override public void run() { whole = on; bars(lastDark); } }); }
        /** The version check, when the person asked for it. */
        @JavascriptInterface public void latest(final String id) { new Thread() { @Override public void run() {
            String r = null; try { java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL("https://api.github.com/repos/jemishmayani/Insula-PDF/releases/latest").openConnection(); c.setConnectTimeout(15000); c.setReadTimeout(15000); c.setRequestProperty("Accept", "application/vnd.github+json"); c.setRequestProperty("User-Agent", "Insula-PDF"); if (c.getResponseCode() == 200) { InputStream in = c.getInputStream(); ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) > 0 && o.size() < 2000000) o.write(b, 0, n); r = o.toString("UTF-8"); } c.disconnect(); } catch (Exception e) { } reply(id, r);
        } }.start(); }
        /** Draws finished pages in a hidden view without scripts and saves them as a PDF. */
        @JavascriptInterface public void pdf(final String id, final float w, final float h, final float mx, final float my) { names.remove(id); final File src = parts.remove(id); runOnUiThread(new Runnable() { @Override public void run() {
            final String html; try { InputStream in = new FileInputStream(src); ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); in.close(); html = o.toString("UTF-8"); } catch (IOException e) { reply(id, null); return; } src.delete();
            if (sheet != null) { root.removeView(sheet); sheet.destroy(); } sheet = new WebView(MainActivity.this); sheet.getSettings().setJavaScriptEnabled(false); sheet.getSettings().setBlockNetworkLoads(true); sheet.getSettings().setAllowFileAccess(false); sheet.getSettings().setAllowContentAccess(false); sheet.setVisibility(View.INVISIBLE); root.addView(sheet, 0, new FrameLayout.LayoutParams(-1, -1));
            sheet.setWebViewClient(new WebViewClient() { private boolean once; @Override public void onPageFinished(WebView v, String u) { if (once) return; once = true; v.postDelayed(new Runnable() { @Override public void run() {
                final File f = new File(Files.dir(MainActivity.this), "made" + System.nanoTime() + ".pdf"); PrintAttributes.MediaSize m = new PrintAttributes.MediaSize("insula", "Insula", Math.round(w / 72 * 1000) + 6, Math.round(h / 72 * 1000) + 6) /* a hair larger, or rounding pushes each page onto a second sheet */;
                PrintAttributes a = new PrintAttributes.Builder().setMediaSize(m).setResolution(new PrintAttributes.Resolution("r", "r", 600, 600)).setMinMargins(new PrintAttributes.Margins(Math.round(mx / 72 * 1000), Math.round(my / 72 * 1000), Math.round(mx / 72 * 1000), Math.round(my / 72 * 1000))).setColorMode(PrintAttributes.COLOR_MODE_COLOR).build();
                PdfMaker.write(sheet.createPrintDocumentAdapter("Insula"), a, f, new PdfMaker.Done() { @Override public void on(boolean ok) { if (ok && f.length() > 100) { String k = String.valueOf(++count); opened.put(k, Files.uri(f)); reply(id, HOME + "__open/" + k); } else reply(id, null); root.removeView(sheet); sheet.destroy(); sheet = null; } });
            } }, 300); } });
            sheet.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
        } }); }
        @JavascriptInterface public void hush() { tts.stop(); }
        @JavascriptInterface public void dirty(boolean v) { dirty = v; }
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("(function(){var d=document.querySelector('dialog[open]');if(d){d.close();return 1}if(window.insulaBack)return insulaBack()?1:0;return 0})()", new ValueCallback<String>() { @Override public void onReceiveValue(String r) { if (!"1".equals(r)) moveTaskToBack(true); } });
    }
    @Override protected void onDestroy() { if (tts != null) tts.shutdown(); if (web != null) web.destroy(); super.onDestroy(); }
}
