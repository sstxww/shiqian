package cn.shijian.shiqian;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** All actions originate in the bundled dashboard. It never supplies an APK, URL or package name. */
final class AppUpdates {
    private static WeakReference<AppUpdates> owner = new WeakReference<>(null);
    private static final long SIX_HOURS = 6 * 60 * 60 * 1000L;
    private final MainActivity activity;
    private final WebView home;
    private final SharedPreferences prefs;
    private final PackageInfo current;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final File file;
    private GitHubRelease release;
    private String state = "idle", message = "";
    private int percent, sessionId = -1;
    private long retryAfter;
    private boolean destroyed, waitingSettings, automaticAttempt;

    AppUpdates(MainActivity activity, WebView home) {
        this.activity = activity;
        this.home = home;
        prefs = activity.getSharedPreferences("updates", Context.MODE_PRIVATE);
        file = new File(activity.getCacheDir(), "shiqian-update.apk");
        try {
            current = activity.getPackageManager().getPackageInfo(activity.getPackageName(), PackageManager.GET_SIGNATURES);
        } catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); }
        if (!current.versionName.equals(prefs.getString("installed", ""))) {
            file.delete();
            prefs.edit().remove("metadata").remove("last").remove("attempted")
                    .putString("installed", current.versionName).apply();
        } else if (file.exists()) {
            try {
                release = GitHubRelease.parse(new JSONObject(prefs.getString("metadata", "")), current.versionName);
                if (release != null && file.length() == release.size) {
                    state = "ready";
                    message = "已下载 v" + release.version + "，安装前将再次校验";
                } else release = null;
            } catch (Exception ignored) { file.delete(); }
        }
        owner = new WeakReference<>(this);
    }

    private boolean enabled() { return prefs.getBoolean("enabled", true); }
    private boolean auto() { return Build.VERSION.SDK_INT >= 31 && prefs.getBoolean("auto", false); }
    private boolean permitted() {
        return Build.VERSION.SDK_INT < 26 || activity.getPackageManager().canRequestPackageInstalls();
    }
    private boolean busy() {
        return "checking".equals(state) || "downloading".equals(state) || "installing".equals(state);
    }

    private void show(String phase, String text) {
        state = phase;
        message = text;
        render();
    }

    private void render() {
        if (destroyed) return;
        try {
            JSONObject info = new JSONObject().put("current", current.versionName).put("state", state)
                    .put("message", message).put("enabled", enabled()).put("auto", auto())
                    .put("supported", Build.VERSION.SDK_INT >= 31).put("allowed", permitted())
                    .put("progress", percent).put("last", prefs.getLong("last", 0));
            if (release != null) info.put("version", release.version).put("notes", release.notes);
            home.evaluateJavascript("window.updateStatus && window.updateStatus(" + info + ")", null);
        } catch (org.json.JSONException ignored) { }
    }

    void action(String command) {
        if (destroyed || command == null) return;
        if ("startup".equals(command)) {
            long age = System.currentTimeMillis() - prefs.getLong("last", 0);
            if (enabled() && !busy() && (age >= SIX_HOURS || age < 0 || (release == null && prefs.contains("metadata")))
                    && android.os.SystemClock.elapsedRealtime() >= retryAfter
                    && activity.checkSelfPermission("android.permission.INTERNET") == PackageManager.PERMISSION_GRANTED) {
                check(true);
            } else {
                render();
                if ("ready".equals(state)) tryAutomatic();
            }
            return;
        }
        if (!activity.canUpdate() || busy()) { render(); return; }
        switch (command) {
            case "check": check(false); break;
            case "enable":
            case "disable":
                boolean on = "enable".equals(command);
                SharedPreferences.Editor edit = prefs.edit().putBoolean("enabled", on);
                if (!on) edit.putBoolean("auto", false);
                edit.apply();
                render();
                break;
            case "automatic":
                if (Build.VERSION.SDK_INT >= 31 && enabled()) {
                    prefs.edit().putBoolean("auto", true).apply();
                    if (!permitted()) settings(false);
                }
                render();
                break;
            case "confirm":
                prefs.edit().putBoolean("auto", false).apply();
                render();
                break;
            case "permission": settings(false); break;
            case "install":
                if (!"ready".equals(state)) return;
                if (!permitted()) settings(true);
                else install(false);
                break;
            case "idleInstall":
                if ("ready".equals(state) && automaticAttempt && auto() && enabled() && permitted()) install(true);
                break;
            default: render();
        }
    }

    private void settings(boolean installAfter) {
        if (Build.VERSION.SDK_INT < 26) return;
        waitingSettings = installAfter;
        try {
            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())));
        } catch (RuntimeException e) {
            waitingSettings = false;
            show(state, "请在系统设置中允许拾签安装应用");
        }
    }

    void resume() {
        if (waitingSettings) {
            waitingSettings = false;
            if (permitted() && "ready".equals(state) && activity.canUpdate()) install(false);
            else show(state, "需要允许拾签安装应用才能继续");
        } else render();
    }

    private void tryAutomatic() {
        if (release == null || !enabled() || !auto() || !permitted() || !activity.canUpdate()
                || release.version.equals(prefs.getString("attempted", ""))) return;
        automaticAttempt = true;
        home.evaluateJavascript("window.installWhenIdle && window.installWhenIdle()", null);
    }

    private void check(boolean startup) {
        automaticAttempt = false;
        percent = 0;
        release = null;
        show("checking", "正在检查 GitHub 正式版…");
        worker.execute(() -> {
            File part = null;
            try {
                GitHubRelease next = GitHubRelease.latest(current.versionName);
                if (next != null) {
                    post(() -> { release = next; show("downloading", "正在下载新版"); });
                    part = File.createTempFile("update-", ".apk", activity.getCacheDir());
                    next.download(part, value -> post(() -> { percent = value; render(); }));
                    verify(next, part);
                    if (Thread.currentThread().isInterrupted() || !part.renameTo(file)) throw new java.io.IOException();
                } else file.delete();
                String metadata = next == null ? null : next.metadata();
                post(() -> {
                    prefs.edit().putLong("last", System.currentTimeMillis())
                            .putString("metadata", metadata).apply();
                    if (next == null) show("current", "已是最新正式版");
                    else {
                        show("ready", "安装包已校验，可更新至 v" + next.version);
                        if (startup) tryAutomatic();
                    }
                });
            } catch (Exception e) {
                post(() -> {
                    retryAfter = android.os.SystemClock.elapsedRealtime() + 15 * 60 * 1000L;
                    show("error", e instanceof GitHubRelease.Invalid ? e.getMessage()
                            : "更新失败，请检查网络、GitHub 连接和存储空间后重试");
                });
            } finally {
                if (part != null) part.delete();
            }
        });
    }

    private void verify(GitHubRelease next, File apk) throws GitHubRelease.Invalid {
        next.verify(current, activity.getPackageManager().getPackageArchiveInfo(apk.getPath(), PackageManager.GET_SIGNATURES));
    }

    private void install(boolean unattended) {
        automaticAttempt = false;
        GitHubRelease next = release;
        if (next == null) return;
        prefs.edit().putString("attempted", next.version).apply();
        show("installing", "正在提交系统安装…");
        worker.execute(() -> {
            PackageInstaller installer = activity.getPackageManager().getPackageInstaller();
            int id = -1;
            try {
                verify(next, file);
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                        PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(current.packageName);
                params.setSize(next.size);
                if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(unattended
                        ? PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED
                        : PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
                id = installer.createSession(params);
                try (PackageInstaller.Session session = installer.openSession(id)) {
                    try (FileInputStream in = new FileInputStream(file);
                         OutputStream out = session.openWrite("base.apk", 0, next.size)) {
                        byte[] buf = new byte[32768];
                        int n;
                        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                        session.fsync(out);
                    }
                    Intent result = new Intent(activity, Result.class).setAction("cn.shijian.shiqian.UPDATE_RESULT");
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                    if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
                    PendingIntent pending = PendingIntent.getBroadcast(activity, id, result, flags);
                    if (Thread.currentThread().isInterrupted()) throw new java.io.IOException();
                    final int committed = id;
                    post(() -> sessionId = committed);
                    session.commit(pending.getIntentSender());
                }
            } catch (Exception e) {
                if (id >= 0) try { installer.abandonSession(id); } catch (RuntimeException ignored) { }
                post(() -> {
                    sessionId = -1;
                    if (e instanceof GitHubRelease.Invalid) {
                        file.delete();
                        show("error", "安装包校验失败，请重新检查更新");
                    } else show("ready", "未能启动安装，请检查安装权限或存储空间后重试");
                });
            }
        });
    }

    public static final class Result extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) {
            AppUpdates self = owner.get();
            int id = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1);
            if (self == null || self.destroyed || id < 0 || id != self.sessionId) return;
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirm != null && self.activity.canUpdate()) {
                    try { self.activity.startActivity(confirm); return; } catch (RuntimeException ignored) { }
                }
                try { context.getPackageManager().getPackageInstaller().abandonSession(id); }
                catch (RuntimeException ignored) { }
            }
            self.sessionId = -1;
            if (status == PackageInstaller.STATUS_SUCCESS) self.show("current", "安装成功，请重新打开拾签");
            else self.show("ready", status == PackageInstaller.STATUS_FAILURE_ABORTED
                    ? "已取消安装，可稍后继续" : "系统未完成安装，请重试");
        }
    }

    private void post(Runnable action) {
        activity.runOnUiThread(() -> { if (!destroyed) action.run(); });
    }

    void destroy() {
        destroyed = true;
        worker.shutdownNow();
        if (owner.get() == this) owner.clear();
    }
}
