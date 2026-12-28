package at.quadsync.app;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.*;
import java.io.IOException;
import java.io.OutputStream;

/** Shows the web version from the app's own files. Everything runs on the phone; the app asks for no internet permission. */
public class MainActivity extends Activity {
    // A made-up https address, so the page counts as secure and may read the videos it opens.
    private static final String HOST = "appassets.androidplatform.net";
    private ValueCallback<Uri[]> picking;
    private OutputStream out;
    private Uri saved;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        WebView web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(this, "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!HOST.equals(url.getHost())) return null;
                String path = url.getPath().substring(1);
                if (path.isEmpty()) path = "index.html";
                String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript"
                    : path.endsWith(".png") ? "image/png" : path.endsWith(".webmanifest") ? "application/manifest+json" : "text/plain";
                try {
                    return new WebResourceResponse(type, "utf-8", getAssets().open(path));
                } catch (IOException e) {
                    return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null);
                }
            }
            // Links leave the app, so no other page ever gets the bridge to the phone.
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (HOST.equals(request.getUrl().getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl())); } catch (Exception e) { /* no browser */ }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> done, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                Intent intent = params.createIntent().putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(intent, 1); } catch (Exception e) { picking = null; return false; }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (picking == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                files = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) files = new Uri[] { data.getData() };
        }
        picking.onReceiveValue(files);
        picking = null;
    }

    // Back must not throw the edit away.
    @Override public void onBackPressed() { moveTaskToBack(true); }

    /* The page hands over the finished video in pieces. */
    @JavascriptInterface public void start(String name, String type) {
        // Videos go to Movies, GIFs to Pictures, MP3s to Music.
        String mime = type.split(";")[0];
        boolean sound = mime.startsWith("audio/"), picture = mime.startsWith("image/");
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[\\\\/:*?\"<>|]", " "));
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, (sound ? "Music" : picture ? "Pictures" : "Movies") + "/Quad Sync");
        try {
            saved = getContentResolver().insert(sound ? MediaStore.Audio.Media.EXTERNAL_CONTENT_URI : picture ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v);
            out = getContentResolver().openOutputStream(saved);
        } catch (Exception e) { drop(); }
    }
    @JavascriptInterface public boolean write(String base64) {
        try { out.write(Base64.decode(base64, Base64.DEFAULT)); return true; } catch (Exception e) { drop(); return false; }
    }
    @JavascriptInterface public boolean done() {
        try { out.close(); out = null; return true; } catch (Exception e) { drop(); return false; }
    }
    // A half-written video is removed.
    private void drop() {
        try { if (out != null) out.close(); } catch (IOException e) { /* removed anyway */ }
        if (saved != null) getContentResolver().delete(saved, null, null);
        out = null; saved = null;
    }
}
