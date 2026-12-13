package cn.shijian.shiqian;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Build;
import android.os.SystemClock;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.WebView;
import android.widget.EditText;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.net.ssl.HttpsURLConnection;

/** No WebView cookies or browser navigation. The dashboard queues work, native code caps it too. */
final class AiClient {
    interface Transport { HttpsURLConnection open(URL url) throws IOException; }
    final AiVault vault;
    private final Transport transport;
    private final Activity owner;
    private final WebView home;
    private final ExecutorService workers = Executors.newFixedThreadPool(5);
    private final ExecutorService closer = Executors.newSingleThreadExecutor();
    private final Map<Integer, Call> active = new HashMap<>(); // UI thread only
    private boolean destroyed;

    AiClient(Activity owner, WebView home) {
        this(owner, home, url -> (HttpsURLConnection) url.openConnection());
    }

    AiClient(Activity owner, WebView home, Transport transport) {
        this.owner = owner;
        this.home = home;
        this.transport = transport;
        vault = new AiVault(owner);
    }

    AlertDialog editKey(String id, String base) {
        if (!AiVault.validId(id) || !AiProtocol.validBase(base)) return null;
        EditText field = new EditText(owner);
        field.setHint("API Key");
        field.setSingleLine(true);
        field.setSaveEnabled(false);
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        if (Build.VERSION.SDK_INT >= 26) {
            field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
            field.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        }
        AlertDialog dialog = new AlertDialog.Builder(owner).setTitle("保存 API Key")
                .setMessage("仅向以下地址发送密钥，请确认你信任该服务。\n" + base)
                .setView(field).setNegativeButton("取消", null).setPositiveButton("加密保存", null).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.setOnDismissListener(d -> field.getText().clear());
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            try {
                vault.save(id, base, field.getText().toString().trim());
                dialog.dismiss();
                home.evaluateJavascript("window.Studio.keyChanged(" + JSONObject.quote(id) + ")", null);
            } catch (IllegalArgumentException bad) {
                field.setError("请输入有效的 API Key，不含空格或换行");
            } catch (Exception unavailable) {
                Toast.makeText(owner, "加密保存失败，请检查系统密钥库", Toast.LENGTH_LONG).show();
            }
        });
        return dialog;
    }

    void submit(String payload) {
        if (destroyed) return;
        int seq = 0;
        try {
            JSONObject spec = new JSONObject(payload);
            seq = spec.getInt("seq");
            if (active.containsKey(seq)) return;
            int seconds = spec.getInt("timeout");
            if (active.size() >= 5 || seconds < 1 || seconds > 600 || !AiProtocol.validBase(spec.getString("base")))
                throw new IllegalArgumentException();
            AiProtocol.path(spec.getString("type"));
            Call task = new Call(seq, spec, seconds * 1000);
            active.put(seq, task);
            home.postDelayed(task.expire, task.timeout);
            task.future = workers.submit(task);
        } catch (JSONException | IllegalArgumentException bad) { reply(seq, failure("请求配置无效")); }
    }

    private static JSONObject failure(String message) {
        try { return new JSONObject().put("error", message); }
        catch (JSONException impossible) { throw new AssertionError(impossible); }
    }

    private void reply(int seq, JSONObject result) {
        if (destroyed) return;
        String encoded = JSONObject.quote(result.toString()).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        home.evaluateJavascript("window.Studio.receive(" + seq + ",JSON.parse(" + encoded + "))", null);
    }

    void cancel() {
        for (Call task : active.values()) task.abort();
        active.clear();
    }

    void destroy() {
        destroyed = true;
        cancel();
        workers.shutdownNow();
        closer.shutdown();
    }

    private final class Call implements Runnable {
        final int seq, timeout;
        final long start = SystemClock.elapsedRealtime();
        final JSONObject spec;
        volatile HttpsURLConnection connection;
        volatile int http;
        volatile boolean cancelled;
        Future<?> future;
        final Runnable expire = () -> { abort(); finish(failure("请求超时")); };

        Call(int seq, JSONObject spec, int timeout) {
            this.seq = seq;
            this.spec = spec;
            this.timeout = timeout;
        }

        void abort() {
            cancelled = true;
            home.removeCallbacks(expire);
            future.cancel(true);
            HttpsURLConnection current = connection;
            if (current != null) closer.execute(current::disconnect);
        }

        void finish(JSONObject result) {
            if (active.get(seq) != this) return;
            active.remove(seq);
            home.removeCallbacks(expire);
            try {
                result.put("ms", SystemClock.elapsedRealtime() - start);
                if (http > 0) result.put("http", http);
            } catch (JSONException ignored) { }
            reply(seq, result);
        }

        @Override public void run() {
            JSONObject result;
            try {
                String base = spec.getString("base");
                String token = vault.read(spec.getString("id"), base);
                if (cancelled) return;
                result = send(base, token);
            } catch (SocketTimeoutException timeout) { result = failure("请求超时"); }
            catch (IOException network) { result = failure("连接失败，请检查网络、证书或地址"); }
            catch (JSONException invalid) { result = failure("响应格式错误，请检查接口地址与协议"); }
            catch (IllegalArgumentException invalid) { result = failure("模型或提示词无效"); }
            catch (Exception missing) { result = failure("无法读取密钥，请重新设置 API Key"); }
            finally { if (connection != null) connection.disconnect(); }
            JSONObject response = result;
            if (!cancelled) home.post(() -> finish(response));
        }

        private JSONObject send(String base, String token) throws IOException, JSONException {
            String type = spec.getString("type");
            HttpsURLConnection conn = transport.open(new URL(base + AiProtocol.path(type)));
            connection = conn;
            if (cancelled) throw new IOException();
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(timeout);
            conn.setReadTimeout(timeout);
            conn.setRequestProperty("Authorization", "Bearer " + token);
            conn.setRequestProperty("Accept", "application/json");
            if (!"models".equals(type)) {
                byte[] body = AiProtocol.body(type, spec.getString("model"), spec.getString("prompt"))
                        .toString().getBytes(StandardCharsets.UTF_8);
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setFixedLengthStreamingMode(body.length);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                if (cancelled) throw new IOException();
                try (OutputStream stream = conn.getOutputStream()) { stream.write(body); }
            }
            if (cancelled) throw new IOException();
            http = conn.getResponseCode();
            // Never forward raw server errors, headers or exception strings to the dashboard.
            if (http < 200 || http >= 300) return failure(http == 401 || http == 403 ? "密钥或模型权限不足" :
                    http == 429 ? "请求受限或额度不足" : http >= 300 && http < 400 ? "已拒绝重定向，请核对地址" : "服务请求失败");
            try (InputStream input = conn.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int n;
                while ((n = input.read(buffer)) >= 0) {
                    if (cancelled) throw new IOException();
                    if (bytes.size() + n > 2 * 1024 * 1024) return failure("响应超过 2 MB");
                    bytes.write(buffer, 0, n);
                }
                JSONObject safe = AiProtocol.parse(type, new JSONObject(bytes.toString("UTF-8")));
                String quoted = JSONObject.quote(token);
                if (safe.toString().contains(quoted.substring(1, quoted.length() - 1)))
                    return failure("响应含有密钥，已隐藏");
                return safe;
            }
        }
    }
}
