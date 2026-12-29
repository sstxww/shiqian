package cn.shijian.shiqian;

import android.content.pm.PackageInfo;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;

import javax.net.ssl.HttpsURLConnection;

/** Only public, stable releases from our own repository. No account data is involved. */
final class GitHubRelease {
    static final String REPO = "sstxww/shiqian";
    static final String API = "https://api.github.com/repos/" + REPO + "/releases/latest";
    static final String SITE = "https://github.com/" + REPO + "/releases/download/";
    static final int MAX_SIZE = 64 * 1024 * 1024;
    final String version, url, notes, digest;
    private final String fileName;
    final long size;

    String metadata() throws JSONException {
        JSONObject asset = new JSONObject().put("name", fileName)
                .put("size", size).put("digest", digest).put("browser_download_url", url).put("state", "uploaded");
        return new JSONObject().put("tag_name", "v" + version).put("body", notes)
                .put("draft", false).put("prerelease", false).put("assets", new JSONArray().put(asset)).toString();
    }

    static final class Invalid extends IOException {
        Invalid(String message) { super(message); }
    }

    private GitHubRelease(String version, String notes, JSONObject asset) throws JSONException, Invalid {
        this.version = version;
        this.notes = notes.substring(0, Math.min(notes.length(), 1200));
        fileName = asset.getString("name");
        url = SITE + "v" + version + "/" + fileName;
        size = asset.getLong("size");
        digest = asset.optString("digest");
        if (!url.equals(asset.optString("browser_download_url")) || !"uploaded".equals(asset.optString("state"))
                || size < 1 || size > MAX_SIZE || !digest.matches("sha256:[0-9a-f]{64}")) {
            throw new Invalid("发布附件信息不完整，请稍后重试");
        }
    }

    static boolean newer(String candidate, String installed) throws Invalid {
        String format = "(0|[1-9][0-9]{0,7})(\\.(0|[1-9][0-9]{0,7})){2}";
        if (!candidate.matches(format) || !installed.matches(format)) throw new Invalid("无法识别版本号");
        String[] a = candidate.split("\\."), b = installed.split("\\.");
        for (int i = 0; i < 3; i++) {
            int diff = Integer.parseInt(a[i]) - Integer.parseInt(b[i]);
            if (diff != 0) return diff > 0;
        }
        return false;
    }

    static GitHubRelease parse(JSONObject json, PackageInfo installed) throws JSONException, Invalid {
        String tag = json.getString("tag_name");
        if (json.getBoolean("draft") || json.getBoolean("prerelease") || !tag.startsWith("v"))
            throw new Invalid("未找到正式版本");
        String version = tag.substring(1);
        if (!newer(version, installed.versionName)) return null;
        // Choose the installed variant before downloading, including when restoring cached metadata.
        boolean parallel = "cn.shijian.shiqian.any".equals(installed.packageName);
        if (!parallel && !"cn.shijian.shiqian".equals(installed.packageName))
            throw new Invalid("此应用不支持正式版更新");
        String expected = (parallel ? "Shiqian-Any-" : "Shiqian-") + version + ".apk";
        JSONArray assets = json.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.getJSONObject(i);
            if (expected.equals(asset.optString("name")))
                return new GitHubRelease(version, json.isNull("body") ? "" : json.optString("body").trim(), asset);
        }
        throw new Invalid(parallel ? "新版尚未提供拾签·Any 安装包" : "新版尚未附上安装包，请稍后重试");
    }

    static boolean allowed(URL url) {
        String host = url.getHost();
        return "https".equals(url.getProtocol()) && url.getUserInfo() == null && url.getPort() == -1
                && ("release-assets.githubusercontent.com".equals(host)
                || "objects.githubusercontent.com".equals(host) || url.toString().startsWith(SITE));
    }

    private static HttpsURLConnection open(String address) throws IOException {
        URL url = new URL(address);
        boolean api = API.equals(address);
        for (int i = 0; i < 4; i++) {
            if (!api && !allowed(url)) throw new Invalid("下载地址不属于 GitHub");
            HttpsURLConnection c = (HttpsURLConnection) url.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(12000);
            c.setReadTimeout(25000);
            c.setUseCaches(false);
            c.setRequestProperty("Accept", api ? "application/vnd.github+json" : "application/octet-stream");
            c.setRequestProperty("User-Agent", "Shiqian-Android");
            c.setRequestProperty("Accept-Encoding", "identity");
            try {
                int code = c.getResponseCode();
                if (code == 200) return c;
                if (api && code == 404) throw new Invalid("GitHub 暂无公开的正式版");
                if (code == 429 || code == 403) throw new Invalid("GitHub 暂时限制访问，请稍后重试");
                String location = c.getHeaderField("Location");
                if (api || location == null || !(code == 301 || code == 302 || code == 303 || code == 307 || code == 308))
                    throw new Invalid("GitHub 请求失败（HTTP " + code + "）");
                url = new URL(url, location);
            } catch (IOException e) {
                c.disconnect();
                throw e;
            }
            c.disconnect();
        }
        throw new Invalid("GitHub 重定向次数过多");
    }

    static GitHubRelease latest(PackageInfo installed) throws IOException, JSONException {
        HttpsURLConnection c = open(API);
        try (InputStream in = c.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                if (out.size() + n > 1024 * 1024) throw new Invalid("版本信息过大");
                out.write(buf, 0, n);
            }
            return parse(new JSONObject(out.toString("UTF-8")), installed);
        } finally { c.disconnect(); }
    }

    interface Progress { void percent(int value); }

    void download(File target, Progress progress) throws Exception {
        HttpsURLConnection c = open(url);
        try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(target)) {
            copy(in, out, progress);
        } finally { c.disconnect(); }
    }

    void copy(InputStream in, java.io.OutputStream out, Progress progress) throws Exception {
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        byte[] buf = new byte[32768];
        long total = 0;
        int n, last = -1;
        while ((n = in.read(buf)) != -1) {
            if (Thread.currentThread().isInterrupted()) throw new IOException();
            total += n;
            if (total > size) throw new Invalid("安装包大小不一致");
            hash.update(buf, 0, n);
            out.write(buf, 0, n);
            int percent = (int)(100 * total / size);
            if (percent != last) progress.percent(last = percent);
        }
        StringBuilder value = new StringBuilder("sha256:");
        for (byte b : hash.digest()) value.append(Integer.toHexString((b & 255) + 256).substring(1));
        if (total != size || !digest.contentEquals(value)) throw new Invalid("下载校验失败，请重试");
    }

    private static long code(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    void verify(PackageInfo current, PackageInfo apk) throws Invalid {
        if (apk == null || !current.packageName.equals(apk.packageName) || !version.equals(apk.versionName)
                || code(apk) <= code(current) || !newer(version, current.versionName)
                || current.signatures == null || current.signatures.length != 1
                || !Arrays.equals(current.signatures, apk.signatures))
            throw new Invalid("包名、版本或签名不匹配，已停止更新");
    }
}
