package com.insula.pdf;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** Hands single files from the app's private "share" folder to the camera and to apps you share with. */
public class Files extends ContentProvider {
    static File dir(Context c) { File d = new File(c.getCacheDir(), "share"); d.mkdirs(); return d; }
    static Uri uri(File f) { return new Uri.Builder().scheme("content").authority("com.insula.pdf.files").appendPath(f.getName()).build(); }
    private File file(Uri u) throws FileNotFoundException {
        String n = u.getLastPathSegment();
        if (n == null || n.contains("/") || n.contains("..")) throw new FileNotFoundException();
        return new File(dir(getContext()), n);
    }
    @Override public boolean onCreate() { return true; }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.parseMode(mode)); }
    @Override public String getType(Uri u) { String s = String.valueOf(u.getLastPathSegment()).toLowerCase(); return kind(s); }
    /** The type of a file from the end of its name, so that other apps know a picture from a PDF. */
    static String kind(String n) { String x = n.substring(n.lastIndexOf('.') + 1).toLowerCase(), t = x.equals("pdf") ? "application/pdf" : android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(x); return t == null ? "application/octet-stream" : t; }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        try { File f = file(u); c.addRow(new Object[]{f.getName(), f.length()}); } catch (FileNotFoundException e) { }
        return c;
    }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
