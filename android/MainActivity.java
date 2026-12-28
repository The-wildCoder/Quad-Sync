package at.quadsync.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.*;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.util.Scanner;
import org.json.JSONArray;
import org.json.JSONObject;

/** Shows the web version from the app's own files. Everything runs on the phone; the internet is only used to look for updates. */
public class MainActivity extends Activity {
    // A made-up https address, so the page counts as secure and may read the videos it opens.
    private static final String HOST = "appassets.androidplatform.net";
    private ValueCallback<Uri[]> picking;
    private OutputStream out;
    private Uri saved;
    private WebView page;
    private String updateUrl;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        WebView web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(this, "Android");
        // Work goes on while another app is in front.
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        page = web;
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!HOST.equals(url.getHost())) return "https".equals(url.getScheme()) || "http".equals(url.getScheme())
                    ? new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", null, null) : null; // the page itself never goes online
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

    /* Long work: a service in the foreground keeps Android from stopping the app. */
    @JavascriptInterface public void work(boolean on) {
        runOnUiThread(() -> {
            Intent service = new Intent(this, WorkService.class);
            if (!on) { stopService(service); return; }
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
                requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 2);
            try { startForegroundService(service); } catch (Exception e) { /* already in the background: works on without it */ }
        });
    }

    /* Updates from the GitHub releases. Android itself checks that they carry the same signature. */
    @JavascriptInterface public void checkUpdate() {
        new Thread(() -> {
            try (Scanner in = new Scanner(new URL("https://api.github.com/repos/The-wildCoder/Quad-Sync/releases/latest").openStream(), "utf-8").useDelimiter("\\A")) {
                JSONObject release = new JSONObject(in.next());
                String version = release.getString("tag_name").replaceFirst("^v", ""), mine = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
                if (!version.matches("[0-9.]+") || !newer(version, mine)) return;
                JSONArray files = release.getJSONArray("assets");
                for (int i = 0; i < files.length(); i++) if (files.getJSONObject(i).getString("name").endsWith("-android.apk")) {
                    updateUrl = files.getJSONObject(i).getString("browser_download_url");
                    tell("Web.handlers['update-ready']?.(null,'" + version + "')");
                }
            } catch (Exception e) { /* offline: next time */ }
        }).start();
    }
    private static boolean newer(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int p = i < x.length ? Integer.parseInt(x[i]) : 0, q = i < y.length ? Integer.parseInt(y[i]) : 0;
            if (p != q) return p > q;
        }
        return false;
    }
    private void tell(String script) { runOnUiThread(() -> page.evaluateJavascript(script, null)); }
    @JavascriptInterface public void installUpdate() {
        new Thread(() -> {
            PackageInstaller installer = getPackageManager().getPackageInstaller();
            try {
                int id = installer.createSession(new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL));
                try (PackageInstaller.Session session = installer.openSession(id)) {
                    try (InputStream in = new URL(updateUrl).openStream(); OutputStream to = session.openWrite("app", 0, -1)) {
                        byte[] part = new byte[65536];
                        for (int n; (n = in.read(part)) > 0;) to.write(part, 0, n);
                        session.fsync(to);
                    }
                    Intent back = new Intent(this, MainActivity.class).setAction("installed");
                    session.commit(PendingIntent.getActivity(this, 0, back, Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT : PendingIntent.FLAG_UPDATE_CURRENT).getIntentSender());
                }
            } catch (Exception e) { tell("say('The update could not be loaded.',true)"); }
        }).start();
    }
    // The installer answers: usually Android wants to ask the user first.
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (!"installed".equals(intent.getAction())) return;
        if (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -1) == PackageInstaller.STATUS_PENDING_USER_ACTION) startActivity((Intent) intent.getParcelableExtra(Intent.EXTRA_INTENT));
        else tell("say('The update could not be loaded.',true)");
    }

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
