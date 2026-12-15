package com.scofen.modeler;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/** Serve the packaged UI at the same origin as the Modeler API and WebSocket. */
public final class MainActivity extends Activity {
    private static final String ORIGIN = "http://47.117.110.143";
    private static final String BASE = "/scofen/modelerStudio/";
    private static final String HOME = ORIGIN + BASE;
    private WebView web;
    private Documents documents;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xff1c2635);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets fit = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(fit.left, fit.top, fit.right, fit.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web = new WebView(this);
        root.addView(web);
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(false);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        WebView.setWebContentsDebuggingEnabled(false);
        documents = new Documents(this);
        web.setWebChromeClient(documents);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isEntry(request.getUrl());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!isLocalOrigin(uri)) return rejected();
                String file = uri.getPath().substring(BASE.length());
                if (file.contains("..") || file.contains("\\") || file.indexOf('\0') >= 0) return rejected();
                if (!request.isForMainFrame() && (file.startsWith("api/") || file.startsWith("ws/"))) {
                    return null;
                }
                if (!"GET".equals(request.getMethod()) || (request.isForMainFrame() && !isEntry(uri))) {
                    return rejected();
                }
                if (file.isEmpty()) file = "index.html";
                String type = contentType(file);
                if (type == null) return rejected();
                Map<String,String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-store");
                headers.put("X-Content-Type-Options", "nosniff");
                if (file.equals("index.html")) {
                    headers.put("Content-Security-Policy", "default-src 'none'; script-src " + HOME
                            + "assets/; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
                            + "img-src 'self' blob: data:; font-src 'self' data:; frame-src 'self' blob:; "
                            + "connect-src 'self' blob: " + ORIGIN.replace("http:", "ws:") + BASE
                            + "ws/; base-uri 'none'; form-action 'none'");
                }
                try {
                    return new WebResourceResponse(type, type.startsWith("image/") ? null : "UTF-8",
                            200, "OK", headers, getAssets().open("web/" + file));
                } catch (IOException missing) {
                    return rejected();
                }
            }

            @Override public void onPageFinished(WebView view, String url) {
                if (isEntry(Uri.parse(url))) documents.connect(view, Uri.parse(ORIGIN));
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && !isFinishing()) {
                    new AlertDialog.Builder(MainActivity.this).setTitle("无法打开工作区")
                            .setMessage("请检查 Android System WebView 是否已更新。")
                            .setPositiveButton("重试", (d, i) -> web.loadUrl(HOME))
                            .setNegativeButton("关闭", (d, i) -> finish()).show();
                }
            }
        });
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        web.loadUrl(HOME);
    }

    private static boolean isLocalOrigin(Uri uri) {
        return ORIGIN.equals(uri.getScheme() + "://" + uri.getEncodedAuthority())
                && uri.getPath() != null && uri.getPath().startsWith(BASE);
    }

    private static boolean isEntry(Uri uri) {
        return isLocalOrigin(uri) && (BASE.equals(uri.getPath()) || (BASE + "index.html").equals(uri.getPath()));
    }

    private static String contentType(String file) {
        if (file.equals("index.html")) return "text/html";
        if (file.endsWith(".js") || file.endsWith(".mjs")) return "text/javascript";
        if (file.endsWith(".css")) return "text/css";
        if (file.endsWith(".svg")) return "image/svg+xml";
        if (file.endsWith(".png")) return "image/png";
        if (file.endsWith(".ico")) return "image/x-icon";
        if (file.endsWith(".md")) return "text/plain";
        return null;
    }

    private static WebResourceResponse rejected() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                null, new ByteArrayInputStream(new byte[0]));
    }

    private void back() {
        web.evaluateJavascript("window.modelerBack && window.modelerBack()", result -> {
            if (!"true".equals(result)) moveTaskToBack(true);
        });
    }

    @Override public void onBackPressed() { back(); }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        documents.handleResult(code, result, data);
    }

    @Override protected void onDestroy() {
        documents.close();
        ((FrameLayout) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
