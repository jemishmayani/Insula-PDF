package android.print;

import android.os.*;
import java.io.File;

/** Writes what a print adapter would print into a file. Lives in this package because the callbacks can only be made here. */
public class PdfMaker {
    public interface Done { void on(boolean ok); }
    public static void write(final PrintDocumentAdapter a, PrintAttributes at, final File f, final Done done) {
        a.onLayout(null, at, new CancellationSignal(), new PrintDocumentAdapter.LayoutResultCallback() {
            @Override public void onLayoutFailed(CharSequence e) { done.on(false); }
            @Override public void onLayoutFinished(PrintDocumentInfo i, boolean c) {
                try {
                    final ParcelFileDescriptor d = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE | ParcelFileDescriptor.MODE_READ_WRITE);
                    a.onWrite(new PageRange[]{PageRange.ALL_PAGES}, d, new CancellationSignal(), new PrintDocumentAdapter.WriteResultCallback() {
                        private void end(boolean ok) { try { d.close(); } catch (java.io.IOException e) { } a.onFinish(); done.on(ok); }
                        @Override public void onWriteFinished(PageRange[] p) { end(p != null && p.length > 0); }
                        @Override public void onWriteFailed(CharSequence e) { end(false); }
                    });
                } catch (java.io.IOException e) { done.on(false); }
            }
        }, new Bundle());
    }
}
