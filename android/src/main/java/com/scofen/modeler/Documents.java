package com.scofen.modeler;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** User-selected content URIs only. No filesystem access or JavaScript object injection. */
final class Documents extends WebChromeClient {
    private static final int OPEN = 21, SAVE = 22;
    private final Activity activity;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private ValueCallback<Uri[]> input;
    private WebMessagePort channel;
    private boolean choosing, busy;
    private OutputStream output; // Accessed only from io.

    Documents(Activity activity) { this.activity = activity; }

    @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (input != null || choosing) return false;
        input = callback;
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            activity.startActivityForResult(intent, OPEN);
        } catch (RuntimeException e) {
            input = null;
            callback.onReceiveValue(null);
            notice("无法打开系统文件选择器");
        }
        return true;
    }

    void connect(WebView web, Uri origin) {
        disconnect();
        WebMessagePort[] ports = web.createWebMessageChannel();
        channel = ports[0];
        channel.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override public void onMessage(WebMessagePort port, WebMessage message) {
                if (channel != port || busy || choosing || message.getData() == null) return;
                String data = message.getData();
                if (data.startsWith("save:") && input == null) {
                    String name = data.substring(5).replaceAll("[\\p{Cntrl}/\\\\:*?\"<>|]", "_");
                    if (name.isEmpty() || name.length() > 240) name = "model.bin";
                    choosing = true;
                    try {
                        activity.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                                .addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream")
                                .putExtra(Intent.EXTRA_TITLE, name), SAVE);
                    } catch (RuntimeException e) {
                        choosing = false;
                        reply(port, "cancel");
                        notice("无法打开系统保存窗口");
                    }
                } else {
                    write(port, null, data);
                }
            }
        });
        web.postWebMessage(new WebMessage("modeler.documents", new WebMessagePort[]{ports[1]}), origin);
    }

    void handleResult(int code, int result, Intent data) {
        if (result != Activity.RESULT_OK) data = null;
        Uri uri = data == null ? null : data.getData();
        if (code == OPEN && input != null) {
            ArrayList<Uri> files = new ArrayList<>();
            if (content(uri)) files.add(uri);
            else if (data != null && data.getClipData() != null) {
                for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                    Uri item = data.getClipData().getItemAt(i).getUri();
                    if (content(item)) files.add(item);
                }
            }
            input.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
            input = null;
        } else if (code == SAVE && choosing) {
            choosing = false;
            if (content(uri)) write(channel, uri, null);
            else reply(channel, "cancel");
        }
    }

    private static boolean content(Uri uri) { return uri != null && "content".equals(uri.getScheme()); }

    // Request one chunk at a time to bound memory, including for ZIP/PNG exports.
    private void write(WebMessagePort port, Uri destination, String data) {
        busy = true;
        io.execute(() -> {
            try {
                if (destination != null) {
                    output = activity.getContentResolver().openOutputStream(destination, "w");
                    if (output == null) throw new IOException();
                } else if (output == null) {
                    throw new IOException();
                } else if ("done".equals(data)) {
                    output.close();
                    output = null;
                } else {
                    if (data.length() > 131072 || data.equals("abort")) throw new IOException();
                    output.write(Base64.decode(data, Base64.NO_WRAP));
                }
                String response = output == null ? "saved" : "next";
                activity.runOnUiThread(() -> reply(port, response));
            } catch (IOException | RuntimeException e) {
                closeOutput();
                activity.runOnUiThread(() -> reply(port, "failed"));
            }
        });
    }

    private void reply(WebMessagePort port, String result) {
        if (port != channel) return;
        busy = false;
        port.postMessage(new WebMessage(result));
        if (result.equals("failed")) notice("文件保存失败");
        if (result.equals("saved")) notice("文件已保存");
    }

    private void notice(String text) { Toast.makeText(activity, text, Toast.LENGTH_SHORT).show(); }

    private void closeOutput() {
        try { if (output != null) output.close(); } catch (IOException ignored) {}
        output = null;
    }

    private void disconnect() {
        if (channel != null) channel.close();
        channel = null;
        busy = choosing = false;
        io.execute(this::closeOutput);
    }

    void close() {
        if (input != null) input.onReceiveValue(null);
        input = null;
        disconnect();
        io.shutdown();
    }
}
