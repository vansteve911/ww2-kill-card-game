package com.vansteve911.ww2kill;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {

    private static final String GAME_URL = BuildConfig.GAME_URL;
    private static final String APP_UA_TOKEN = " WW2KillApp/1.0";
    private static final long BACK_EXIT_INTERVAL_MS = 2000L;
    private static final int UPDATE_TIMEOUT_MS = 6000;

    private WebView webView;
    private long lastBackPressedAt = 0L;
    private String gameHost;
    private volatile boolean updateChecking = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        Uri parsed = Uri.parse(GAME_URL);
        gameHost = parsed.getHost() != null ? parsed.getHost().toLowerCase() : "ww2.vansteve911.com";

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0C0906"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0C0906"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setVerticalScrollBarEnabled(false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);

        String defaultUa = settings.getUserAgentString();
        if (defaultUa == null) defaultUa = "";
        if (!defaultUa.contains("WW2KillApp")) {
            settings.setUserAgentString(defaultUa + APP_UA_TOKEN);
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.addJavascriptInterface(new AndroidBridge(), "WW2KillAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                return handleUri(uri);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    showOfflineFallback();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("二战杀")
                        .setMessage(message)
                        .setPositiveButton("确定", (dialog, which) -> result.confirm())
                        .setOnCancelListener(dialog -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("二战杀")
                        .setMessage(message)
                        .setPositiveButton("确定", (dialog, which) -> result.confirm())
                        .setNegativeButton("取消", (dialog, which) -> result.cancel())
                        .setOnCancelListener(dialog -> result.cancel())
                        .show();
                return true;
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(root);
        applyImmersiveFullscreen();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(GAME_URL);
        }

        checkForAppUpdate();
    }

    private final class AndroidBridge {
        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(() -> {
                CookieManager.getInstance().flush();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    finishAndRemoveTask();
                } else {
                    finish();
                }
            });
        }
    }

    private void checkForAppUpdate() {
        if (updateChecking) return;
        updateChecking = true;
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                String base = GAME_URL.endsWith("/") ? GAME_URL.substring(0, GAME_URL.length() - 1) : GAME_URL;
                URL url = new URL(base + "/api/android/version?v=" + BuildConfig.VERSION_CODE);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(UPDATE_TIMEOUT_MS);
                conn.setReadTimeout(UPDATE_TIMEOUT_MS);
                conn.setRequestProperty("Cache-Control", "no-cache");
                if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) return;

                StringBuilder sb = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                }
                JSONObject json = new JSONObject(sb.toString());
                int remoteCode = json.optInt("versionCode", 0);
                if (remoteCode <= BuildConfig.VERSION_CODE) {
                    File oldApk = new File(getCacheDir(), ApkFileProvider.UPDATE_FILE_NAME);
                    if (oldApk.exists()) {
                        // 已经是最新版，清理旧缓存安装包
                        // noinspection ResultOfMethodCallIgnored
                        oldApk.delete();
                    }
                    return;
                }
                String remoteName = json.optString("versionName", String.valueOf(remoteCode));
                String rawApkUrl = json.optString("apkUrl", "/downloads/ww2kill-android.apk");
                String apkUrl = rawApkUrl.startsWith("http://") || rawApkUrl.startsWith("https://")
                        ? rawApkUrl
                        : base + (rawApkUrl.startsWith("/") ? rawApkUrl : "/" + rawApkUrl);
                String notes = json.optString("notes", "");
                boolean force = json.optBoolean("force", false);

                runOnUiThread(() -> showUpdateDialog(remoteName, notes, apkUrl, force));
            } catch (Exception ignored) {
                // 静默忽略网络异常，不影响游戏正常游玩
            } finally {
                if (conn != null) conn.disconnect();
                updateChecking = false;
            }
        }).start();
    }

    private void showUpdateDialog(String versionName, String notes, String apkUrl, boolean force) {
        if (isFinishing() || isDestroyed()) return;
        StringBuilder msg = new StringBuilder("检测到「二战杀」客户端新版本 v").append(versionName);
        if (notes != null && !notes.trim().isEmpty()) {
            msg.append("\n\n更新内容：\n").append(notes.trim());
        }
        AlertDialog.Builder builder = new AlertDialog.Builder(this)
                .setTitle("发现新版本")
                .setMessage(msg.toString())
                .setCancelable(!force)
                .setPositiveButton("立即更新", (dialog, which) -> downloadAndInstallApk(apkUrl));
        if (!force) {
            builder.setNegativeButton("稍后再说", null);
        }
        builder.show();
    }

    private void downloadAndInstallApk(String apkUrl) {
        Toast.makeText(this, "正在下载新版本安装包…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            HttpURLConnection conn = null;
            File outFile = new File(getCacheDir(), ApkFileProvider.UPDATE_FILE_NAME);
            File tmpFile = new File(getCacheDir(), ApkFileProvider.UPDATE_FILE_NAME + ".part");
            try {
                URL url = new URL(apkUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(30000);
                if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    throw new IllegalStateException("HTTP " + conn.getResponseCode());
                }
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(tmpFile)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                    }
                    out.flush();
                }
                if (outFile.exists()) {
                    // noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }
                if (!tmpFile.renameTo(outFile)) {
                    throw new IllegalStateException("Rename failed");
                }
                runOnUiThread(this::installDownloadedApk);
            } catch (Exception e) {
                if (tmpFile.exists()) {
                    // noinspection ResultOfMethodCallIgnored
                    tmpFile.delete();
                }
                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "下载更新失败，请稍后重试或通过浏览器下载",
                        Toast.LENGTH_LONG
                ).show());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void installDownloadedApk() {
        try {
            Uri uri = ApkFileProvider.getUpdateApkUri();
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, ApkFileProvider.APK_MIME);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "无法调起系统安装器，请通过浏览器下载安装", Toast.LENGTH_LONG).show();
        }
    }

    private boolean handleUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            openExternal(uri);
            return true;
        }
        String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
        if (host.equals(gameHost) || "localhost".equals(host) || "127.0.0.1".equals(host)) {
            return false;
        }
        openExternal(uri);
        return true;
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
        }
    }

    private void showOfflineFallback() {
        String html = "<!doctype html><html><head><meta charset='utf-8'>"
                + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>html,body{margin:0;height:100%;background:#0c0906;color:#f2e6d2;"
                + "display:flex;align-items:center;justify-content:center;font-family:serif;}"
                + ".box{text-align:center;padding:24px 32px;border:1px solid #c9a46a;border-radius:12px;"
                + "background:#1b1713;max-width:420px;}"
                + "h2{margin:0 0 10px;color:#f3ca6b;font-size:20px;}"
                + "p{margin:0 0 18px;font-size:14px;color:#d6c8ad;line-height:1.6;}"
                + "button{padding:10px 26px;font-size:15px;font-weight:700;border-radius:8px;"
                + "border:1px solid #f0c975;background:#9c6c25;color:#fff8e6;}"
                + "</style></head><body><div class='box'>"
                + "<h2>无法连接至二战杀服务器</h2>"
                + "<p>请检查手机网络连接后重试。</p>"
                + "<button onclick=\"location.href='" + GAME_URL + "'\">重新连接</button>"
                + "</div></body></html>";
        webView.loadDataWithBaseURL(GAME_URL, html, "text/html", "UTF-8", null);
    }

    private void applyImmersiveFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            }
        } else {
            @SuppressWarnings("deprecation")
            int flags = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN;
            getWindow().getDecorView().setSystemUiVisibility(flags);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveFullscreen();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
        applyImmersiveFullscreen();
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onStop() {
        CookieManager.getInstance().flush();
        super.onStop();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        long now = System.currentTimeMillis();
        if (now - lastBackPressedAt < BACK_EXIT_INTERVAL_MS) {
            finish();
        } else {
            lastBackPressedAt = now;
            Toast.makeText(this, "再按一次退出「二战杀」", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
