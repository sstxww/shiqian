package cn.shijian.shiqian;

import android.app.AlertDialog;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.util.SparseArray;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;

import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.URL;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/** Only included in the separately signed offline test application. */
public final class OfflineChecks extends Instrumentation {
    private int count;
    private MainActivity activity;
    private WebView home;
    private FrameLayout root;
    private void check(boolean pass, String name) {
        if (!pass) throw new AssertionError(name);
        count++;
    }
    @Override public void onCreate(Bundle args) { super.onCreate(args); start(); }
    @Override public void onStart() {
        Bundle out = new Bundle();
        try {
            Context ctx = getTargetContext();
            check("cn.shijian.shiqian.offline".equals(ctx.getPackageName()), "isolated package");
            check(ctx.checkSelfPermission("android.permission.INTERNET") == PackageManager.PERMISSION_DENIED, "offline");
            ctx.getSharedPreferences("agent_account", Context.MODE_PRIVATE).edit().clear().commit();
            activity = (MainActivity) startActivitySync(new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            runOnMainSync(() -> {
                root = (FrameLayout) ((ViewGroup)activity.findViewById(android.R.id.content)).getChildAt(0);
                home = (WebView) root.getChildAt(0);
            });
            await("typeof window.siteSubmitted === 'function' && window.Shiqian.agentState()==='off'", "dashboard");
            testAgentWindows();
            testAccount(ctx);
            testResults();
            testUpdates(ctx);
            testAi(ctx);
            testApi();
            testFlow(true);
            testFlow(false);
            testAnyRouter("balance", false);
            testAnyRouter("batch", true);
            testAnyRouter("batch", false);
            testDashboardRecovery();
            out.putString("summary", "PASS " + count + " offline Android assertions");
            finish(-1, out);
        } catch (Throwable e) {
            out.putString("summary", "FAIL after " + count + " assertions: " + e.getClass().getSimpleName()
                    + (e instanceof AssertionError ? " " + e.getMessage() : ""));
            finish(0, out);
        }
    }
    private static void edits(View view, List<EditText> fields) {
        if (view instanceof EditText) fields.add((EditText)view);
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup)view;
            for (int i=0; i<group.getChildCount(); i++) edits(group.getChildAt(i), fields);
        }
    }
    private void testAgentWindows() throws Exception {
        String a = UUID.randomUUID().toString().replace("-", "");
        String b = UUID.randomUUID().toString().replace("-", "");
        String first = AgentWindows.name(AgentAccount.PAGE,a);
        String second = AgentWindows.name(AgentAccount.PAGE,b);
        String other = AgentWindows.name(AgentAccount.ALT_PAGE,a);
        check(!first.equals(second) && !first.equals(other), "web window keys differ");
        for (String invalid : new String[]{"", "Default", "../shared", "legacy"}) {
            try { AgentWindows.name(AgentAccount.PAGE,invalid); throw new AssertionError("invalid name accepted"); }
            catch (IllegalArgumentException expected) { count++; }
        }
        check(activity.agentWindows.supported, "WebView MULTI_PROFILE required for isolation fixture");
        check("true".equals(js("profileWindows && webSupported && typeof Shiqian.retireAgentWeb==='function'")),
                "WebView supports the real dashboard profile bridge");
        // Same offline HTTPS origin, fresh WebView for each step. Use only a synthetic
        // balance marker, with no real site content, login credentials or network.
        check("none".equals(marker(first,"11.25")), "first account fresh");
        check("none".equals(marker(second,"22.50")), "B never inherits A");
        String recoveredA=marker(first,"");
        check("11.25".equals(recoveredA), "A persists after B: " + recoveredA);
        check("22.50".equals(marker(second,"")), "B persists after A");
        check("none".equals(marker(other,"")), "same slot other origin is isolated");
        check("none".equals(marker(null,"")), "default window never receives A/B");
        runOnMainSync(() -> {
            activity.agentWindows.retire(AgentAccount.PAGE,a);
            activity.agentWindows.retire(AgentAccount.PAGE,b);
            activity.agentWindows.retire(AgentAccount.ALT_PAGE,a);
        });
    }
    private String marker(String key,String value) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> answer = new AtomicReference<>("error");
        AtomicReference<SitePanel> holder = new AtomicReference<>();
        String function=(String)field("checkFunction");
        runOnMainSync(() -> {
            try {
                SitePanel panel = new SitePanel(activity,77,function,"https://agentrouter.org/console/topup",
                        "","Fixture","balanceView",key);
                holder.set(panel);
                root.addView(panel,0);
                WebView web=(WebView)panel.getChildAt(2);
                String doc="<!doctype html><body><b></b><script>const prev=localStorage.getItem('sample')||'none';"+
                    "document.querySelector('b').textContent=prev;"+
                    (value.isEmpty()?"":"localStorage.setItem('sample',"+JSONObject.quote(value)+");")+"</script>";
                web.setWebViewClient(new WebViewClient() {
                    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                        return new WebResourceResponse("text/html","UTF-8",new ByteArrayInputStream(doc.getBytes(StandardCharsets.UTF_8)));
                    }
                    @Override public void onPageFinished(WebView v,String url) {
                        v.evaluateJavascript("document.querySelector('b').textContent + '|' + localStorage.getItem('sample')", result -> {
                            answer.set(result == null || result.length() < 2 ? "error" : result.substring(1,result.length()-1)); latch.countDown();
                        });
                    }
                });
                web.loadUrl("https://offline.example.invalid/");
            } catch (RuntimeException | LinkageError e) {
                answer.set(e.getClass().getSimpleName()); latch.countDown();
            }
        });
        boolean loaded=latch.await(12,TimeUnit.SECONDS);
        runOnMainSync(() -> {
            SitePanel p=holder.get();
            if (p!=null) { root.removeView(p); p.dispose(); }
        });
        if(!loaded) throw new AssertionError("profile marker timeout");
        String[] markers = answer.get().split("[|]");
        if (markers.length!=2 || (!value.isEmpty() && !value.equals(markers[1])))
            throw new AssertionError("profile marker did not write " + answer.get());
        return markers[0];
    }
    private void testAccount(Context ctx) throws Exception {
        AgentAccount account = new AgentAccount(ctx);
        String generated = UUID.randomUUID().toString();
        String user = "offline@example.invalid";
        runOnMainSync(() -> {
            AlertDialog dialog = account.settings(activity, AgentAccount.PAGE, () -> home.evaluateJavascript("window.accountChanged()", null));
            List<EditText> fields = new ArrayList<>();
            edits(dialog.getWindow().getDecorView(), fields);
            fields.get(0).setText(user);
            fields.get(1).setText(generated);
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        });
        check("ready".equals(account.state()), "native save");
        await("window.Shiqian.agentState()==='ready' && canRelogin(data.sites[5])", "agent bridge");
        String saved = ctx.getSharedPreferences("agent_account", Context.MODE_PRIVATE).getAll().toString();
        check(!saved.contains(user) && !saved.contains(generated), "ciphertext only");
        // A pre-1.3.1 encrypted account had no stored page. Only the original can use it.
        ctx.getSharedPreferences("agent_account", Context.MODE_PRIVATE).edit().remove("bound_page").commit();
        JSONObject test = new JSONObject(new String(new AgentAccount(ctx).loginBody(AgentAccount.PAGE), StandardCharsets.UTF_8));
        check(user.equals(test.getString("username")) && generated.equals(test.getString("password")), "Keystore round trip");
        check(!account.eligible(AgentAccount.ALT_PAGE) && !account.reserve(AgentAccount.ALT_PAGE), "no mirror reuse");
        check(!account.forget(AgentAccount.ALT_PAGE), "removing alternate preserves original");
        check(!AgentAccount.isPage("https://ps.air-outer.com.example.org/login"), "reject lookalike");
        check(!AgentAccount.isPage("https://ps.air-outer.com:7443/login"), "reject nonstandard port");
        // Simulate the exact unindexed 1.4.1 payload, including the original GCM binding.
        ctx.getSharedPreferences("agent_account",Context.MODE_PRIVATE).edit().remove("identity").remove("hint").commit();
        String summaries=account.summaries();
        check(!summaries.contains(user) && !summaries.contains(generated) && summaries.contains("of***ne@"), "masked legacy identity");
        AtomicReference<String> visible = new AtomicReference<>();
        runOnMainSync(() -> {
            AlertDialog dialog = account.settings(activity, AgentAccount.PAGE, () -> {});
            List<EditText> fields = new ArrayList<>();
            edits(dialog.getWindow().getDecorView(), fields);
            visible.set(fields.get(0).getText().toString() + "/" + fields.get(1).length());
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        });
        check((user+"/0").equals(visible.get()), "native name visible and password never populated");
        check(new JSONObject(new String(account.loginBody(AgentAccount.PAGE), StandardCharsets.UTF_8))
                .getString("password").equals(generated), "blank password retains original");
        String slot = UUID.randomUUID().toString().replace("-","");
        AgentAccount second = account.select(slot);
        second.save(AgentAccount.PAGE,"two@example.invalid",UUID.randomUUID().toString(),true);
        check(account.accounts().size()==2 && second.eligible(AgentAccount.PAGE), "second opt-in");
        check(!second.eligible(AgentAccount.ALT_PAGE), "profile cannot use alternate domain");
        check(second.enable(AgentAccount.PAGE,false) && !second.eligible(AgentAccount.PAGE), "paused");
        check(second.enable(AgentAccount.PAGE,true) && second.eligible(AgentAccount.PAGE), "resume");
        try {
            account.select("00000000000000000000000000000000").save(AgentAccount.ALT_PAGE,user.toUpperCase(java.util.Locale.ROOT),generated,true);
            throw new AssertionError("duplicate login");
        } catch (IllegalArgumentException expected) { count++; }
        check(account.reserve(AgentAccount.PAGE) && !new AgentAccount(ctx).reserve(AgentAccount.PAGE), "daily limit");
        check(second.reserve(AgentAccount.PAGE) && !second.reserve(AgentAccount.PAGE), "independent daily attempts");
        second.result("loggedIn",true);
        check(account.summaries().contains("loggedIn"), "login receipt preserved");
        check(second.forget(AgentAccount.PAGE) && account.accounts().size()==1, "forget one only");
        AgentAccount again=account.select("11111111111111111111111111111111");
        again.save(AgentAccount.PAGE,"two@example.invalid",generated,true);
        check(!again.reserve(AgentAccount.PAGE), "deleting and re-adding keeps the daily limit");
        check(again.forget(AgentAccount.PAGE), "delete rebound test profile");
        account.block();
        check("blocked".equals(account.state()), "failed login locked");
        check(account.forget(AgentAccount.PAGE), "delete legacy");
        js("window.accountChanged(); closeSheet()");
        await("window.Shiqian.agentState()==='off' && !canRelogin(data.sites[5])", "remove settings");
        check(!ctx.getSharedPreferences("agent_account", Context.MODE_PRIVATE).contains("payload"), "removed payload");
        java.security.KeyStore store = java.security.KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        check(!store.containsAlias("cn.shijian.shiqian.agent.login.v1"), "removed key");
        runOnMainSync(() -> {
            AlertDialog dialog = account.settings(activity, AgentAccount.ALT_PAGE, () -> {});
            List<EditText> fields = new ArrayList<>();
            edits(dialog.getWindow().getDecorView(), fields);
            fields.get(0).setText("alternate@example.invalid");
            fields.get(1).setText(UUID.randomUUID().toString());
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        });
        check(AgentAccount.ALT_PAGE.equals(account.boundPage()), "alternate domain opt in");
        check("used".equals(account.state()) && !account.reserve(AgentAccount.ALT_PAGE), "daily limit after change");
        check(MainActivity.supportsBalance(AgentAccount.ALT_PAGE), "alternate quota path");
        check(account.forget(AgentAccount.ALT_PAGE), "forget alternate");
        js("window.accountChanged(); closeSheet()");
    }
    private void rejectRelease(JSONObject json, android.content.pm.PackageInfo app, String reason) throws Exception {
        try {
            GitHubRelease.parse(json, app);
            throw new AssertionError(reason);
        } catch (GitHubRelease.Invalid expected) { count++; }
    }
    private void testUpdates(Context ctx) throws Exception {
        await("!$('updates').hidden && typeof window.updateStatus === 'function'", "update bridge");
        js("$('updates').click()");
        await("!!$('installedVersion')", "update panel");
        js("closeSheet()");
        check(GitHubRelease.API.equals("https://api.github.com/repos/sstxww/shiqian/releases/latest"),
                "check the fork release channel");
        check(!GitHubRelease.allowed(new URL("https://github.com/DALAODAN123/shiqian/releases/download/v1.4.1/Shiqian-1.4.1.apk")),
                "reject upstream packages signed with a different key");
        check(GitHubRelease.newer("1.10.0", "1.9.9"), "numeric version ordering");
        check(!GitHubRelease.newer("1.4.0", "1.4.1"), "older version");
        String name = "Shiqian-1.10.0.apk";
        JSONObject asset = new JSONObject().put("name", name).put("state", "uploaded").put("size", 3)
                .put("digest", "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
                .put("browser_download_url", GitHubRelease.SITE + "v1.10.0/" + name);
        JSONObject json = new JSONObject().put("tag_name", "v1.10.0").put("draft", false)
                .put("prerelease", false).put("assets", new org.json.JSONArray().put(asset));
        android.content.pm.PackageInfo standard = new android.content.pm.PackageInfo();
        standard.packageName = "cn.shijian.shiqian";
        standard.versionName = "1.10.0";
        check(GitHubRelease.parse(json, standard) == null, "current release");
        standard.versionName = "1.4.1";
        GitHubRelease release = GitHubRelease.parse(json, standard);
        check(GitHubRelease.parse(new JSONObject(release.metadata()), standard).url.equals(release.url), "cached update");
        String anyName = "Shiqian-Any-1.10.0.apk";
        JSONObject anyAsset = new JSONObject(asset.toString()).put("name", anyName)
                .put("browser_download_url", GitHubRelease.SITE + "v1.10.0/" + anyName);
        JSONObject both = new JSONObject(json.toString()).put("assets", new org.json.JSONArray().put(anyAsset).put(asset));
        android.content.pm.PackageInfo anyApp = new android.content.pm.PackageInfo();
        anyApp.packageName = "cn.shijian.shiqian.any";
        anyApp.versionName = "1.4.4";
        GitHubRelease anyNext = GitHubRelease.parse(both, anyApp);
        check(anyNext.url.endsWith("/" + anyName), "parallel app selected wrong APK: " + anyNext.url);
        check(GitHubRelease.parse(both, standard).url.equals(release.url), "standard skips parallel attachment");
        both.put("assets", new org.json.JSONArray().put(asset).put(anyAsset));
        check(GitHubRelease.parse(both, anyApp).url.equals(anyNext.url), "parallel skips standard attachment");
        JSONObject cachedAny = new JSONObject(anyNext.metadata());
        check(GitHubRelease.parse(cachedAny, anyApp).url.equals(anyNext.url), "cached parallel update");
        rejectRelease(json, anyApp, "parallel accepted standard-only release");
        rejectRelease(cachedAny, standard, "standard accepted parallel cache");
        rejectRelease(new JSONObject(release.metadata()), anyApp, "parallel accepted standard cache");
        rejectRelease(both, ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0), "unknown app received update");
        anyAsset.put("browser_download_url", release.url);
        rejectRelease(both, anyApp, "parallel attachment with standard URL");
        check(GitHubRelease.parse(both, standard).url.equals(release.url), "other variant does not block standard");
        check(GitHubRelease.allowed(new URL("https://release-assets.githubusercontent.com/github-production-release-asset/1")),
                "GitHub asset host");
        check(!GitHubRelease.allowed(new URL("https://example.org/file.apk")), "unexpected download host");
        check(!GitHubRelease.allowed(new URL("http://release-assets.githubusercontent.com/file.apk")), "HTTPS only");
        for (String key : new String[]{"draft", "prerelease"}) {
            rejectRelease(json.put(key, true), standard, key);
            json.put(key, false);
        }
        rejectRelease(json.put("tag_name", "v1.10.0-beta"), standard, "nonstandard tag");
        json.put("tag_name", "v1.10.0");
        asset.put("browser_download_url", "https://github.com/other/repo/releases/download/v1.10.0/" + name);
        rejectRelease(json, standard, "different repository");
        java.io.File tmp = java.io.File.createTempFile("update-check", ".apk", ctx.getCacheDir());
        for (String input : new String[]{"abc", "abd", "ab", "abcd"}) {
            boolean passed = false;
            try (java.io.FileOutputStream out = new java.io.FileOutputStream(tmp)) {
                release.copy(new ByteArrayInputStream(input.getBytes(StandardCharsets.UTF_8)), out, n -> {});
                passed = true;
            } catch (GitHubRelease.Invalid expected) { }
            check(passed == "abc".equals(input), "asset length and SHA-256 " + input);
        }
        tmp.delete();
        android.content.pm.PackageInfo current = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), PackageManager.GET_SIGNATURES);
        android.content.pm.PackageInfo newer = ctx.getPackageManager().getPackageArchiveInfo(
                ctx.getApplicationInfo().sourceDir, PackageManager.GET_SIGNATURES);
        newer.versionName = "1.10.0";
        current.versionName = "1.4.1";
        try {
            release.verify(current, newer);
            throw new AssertionError("non-increasing version code");
        } catch (GitHubRelease.Invalid expected) { count++; }
        newer.versionCode++;
        release.verify(current, newer);
        count++;
        newer.packageName += ".other";
        try {
            release.verify(current, newer);
            throw new AssertionError("different app");
        } catch (GitHubRelease.Invalid expected) { count++; }
        newer.packageName = current.packageName;
        newer.signatures = new android.content.pm.Signature[]{new android.content.pm.Signature(new byte[]{1})};
        try {
            release.verify(current, newer);
            throw new AssertionError("wrong signing certificate");
        } catch (GitHubRelease.Invalid expected) { count++; }
    }
    private void testAi(Context ctx) throws Exception {
        await("typeof Studio === 'object' && typeof Shiqian.aiRequest === 'function'", "AI bridge and asset");
        String base = "https://example.invalid/gateway/v1";
        String id = UUID.randomUUID().toString().replace("-", "");
        String token = UUID.randomUUID().toString();
        AiClient ai = (AiClient)field("ai");
        runOnMainSync(() -> {
            AlertDialog dialog = ai.editKey(id, base);
            List<EditText> fields = new ArrayList<>();
            edits(dialog.getWindow().getDecorView(), fields);
            fields.get(0).setText(token);
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        });
        AiVault vault = new AiVault(ctx);
        check(vault.has(id, base) && token.equals(vault.read(id, base)), "AI native key round trip");
        check(!ctx.getSharedPreferences("ai_keys", Context.MODE_PRIVATE).getAll().toString().contains(token), "AI encrypted only");
        check(!vault.has(id, "https://example.invalid/v1") && !vault.has(id, "https://different.invalid/v1"), "AI endpoint binding");
        check(!js("JSON.stringify(localStorage)").contains(token), "AI no key in dashboard storage");
        testAiTransport(id, base, token);
        check(vault.remove(id) && !vault.has(id, base), "AI key deletion");
        check(!AiProtocol.validBase("http://example.invalid/v1") && !AiProtocol.validBase("https://me@example.invalid/v1")
              && !AiProtocol.validBase(base + "?x=1") && !AiProtocol.validBase(base + "#x"), "AI rejects unsafe base");
        check("hello".equals(AiProtocol.body("chat", "m", "hello").getJSONArray("messages").getJSONObject(0).getString("content")), "chat body");
        check("hello".equals(AiProtocol.body("responses", "m", "hello").getString("input")), "responses body");
        JSONObject chat = AiProtocol.parse("chat", new JSONObject("{choices:[{message:{content:'hi'}}],model:'alias',usage:{total_tokens:8}}"));
        check("hi".equals(chat.getString("answer")) && "alias".equals(chat.getString("returned"))
              && chat.getJSONObject("usage").getInt("total_tokens") == 8, "chat and usage");
        JSONObject response = AiProtocol.parse("responses", new JSONObject("{output:[{type:'reasoning'},{type:'message',content:[{type:'output_text',text:'23'}]}]}"));
        check("23".equals(response.getString("answer")) && response.optString("returned").isEmpty(), "responses text without model");
        check(AiProtocol.parse("models", new JSONObject("{data:[{id:'alpha'},{id:'alpha'},{id:'beta'}]}" )).getJSONArray("models").length()==2, "model deduplication");
        check(AiProtocol.parse("chat", new JSONObject("{choices:[]}")).has("error"), "missing text");
        check(!AiProtocol.parse("chat", new JSONObject().put("error", token)).toString().contains(token), "no server error echo");
    }
    private static final class FixtureConnection extends HttpsURLConnection {
        final ByteArrayOutputStream sent = new ByteArrayOutputStream();
        String response;
        int status = 200;
        FixtureConnection(URL url) { super(url); }
        public void connect() { }
        public void disconnect() { }
        public boolean usingProxy() { return false; }
        public String getCipherSuite() { return null; }
        public Certificate[] getLocalCertificates() { return null; }
        public Certificate[] getServerCertificates() { return null; }
        public int getResponseCode() { return status; }
        public ByteArrayOutputStream getOutputStream() { return sent; }
        public ByteArrayInputStream getInputStream() {
            return new ByteArrayInputStream(response.getBytes(StandardCharsets.UTF_8));
        }
    }
    private void testAiTransport(String id, String base, String token) throws Exception {
        AtomicReference<FixtureConnection> latest = new AtomicReference<>();
        AiClient client = new AiClient(activity, home, url -> {
            FixtureConnection conn = new FixtureConnection(url);
            if (url.getPath().endsWith("/models")) conn.response = "{data:[{id:'offline'}]}";
            else if (url.getPath().endsWith("/responses")) conn.response = "{output_text:'" + token + "'}";
            else if (latest.get() != null && latest.get().getURL().getPath().endsWith("/responses")) conn.status = 302;
            else conn.response = "{choices:[{message:{content:'hi'}}]}";
            latest.set(conn);
            return conn;
        });
        js("window.originalReceive=Studio.receive;window.replies={};Studio.receive=(i,r)=>replies[i]=r");
        try {
            String[] types = {"models", "chat", "responses", "chat"};
            for (int i = 0; i < types.length; i++) {
                String payload = new JSONObject().put("seq", i).put("id", id).put("base", base).put("type", types[i])
                        .put("timeout", 10).put("model", "offline").put("prompt", "hello").toString();
                runOnMainSync(() -> client.submit(payload));
                await("Boolean(replies[" + i + "])", "AI transport " + i);
                FixtureConnection conn = latest.get();
                check(!conn.getInstanceFollowRedirects() && ("Bearer " + token).equals(conn.getRequestProperty("Authorization")), "AI request headers");
                if (i == 0) check("GET".equals(conn.getRequestMethod()) && conn.sent.size() == 0 &&
                    "true".equals(js("replies[0].models[0]==='offline'")), "GET models");
                if (i == 1) check("POST".equals(conn.getRequestMethod()) && conn.getURL().toString().equals(base + "/chat/completions")
                    && "true".equals(js("replies[1].answer==='hi' && replies[1].http===200")), "chat reply through bridge");
                if (i == 2) check(new JSONObject(conn.sent.toString("UTF-8")).getString("input").equals("hello")
                    && "true".equals(js("!!replies[2].error && !replies[2].answer")) && !js("replies[2]").contains(token), "hide echoed key");
                if (i == 3) check("true".equals(js("replies[3].http===302 && !!replies[3].error")), "reject redirect");
            }
        } finally {
            runOnMainSync(client::destroy);
            js("Studio.receive=originalReceive;delete window.replies;delete window.originalReceive");
        }
    }
    private void testResults() throws Exception {
        JSONObject info = new JSONObject().put("success", true);
        JSONObject data = new JSONObject();
        info.put("data", data);
        check("verify".equals(AgentLogin.preflight(info)), "unknown challenge");
        data.put("turnstile_check", true);
        check("verify".equals(AgentLogin.preflight(info)), "verification");
        data.put("turnstile_check", false);
        check(AgentLogin.preflight(info) == null, "password allowed");
        data.put("password_login", false);
        check("needsRelogin".equals(AgentLogin.preflight(info)), "password unavailable");
        check("loginUnknown".equals(AgentLogin.outcome(info)), "insufficient evidence");
        data.put("id", 1).put("username", "offline").put("checked_in", false);
        check("loggedIn".equals(AgentLogin.outcome(info)), "login only");
        data.put("checked_in", true);
        check("done".equals(AgentLogin.outcome(info)), "credited");
        data.put("require_2fa", true);
        check("verify".equals(AgentLogin.outcome(info)), "MFA");
        check("accountError".equals(AgentLogin.outcome(new JSONObject().put("success", false))), "rejection");
    }
    private void testDashboardRecovery() throws Exception {
        // Simulate leaving immediately after the reservation, before a history entry is written.
        js("closeSheet();window.originalSite=data.sites.find(s=>s.url===anyPreset.url);"
                + "originalSite.signed=originalSite.last=originalSite.submittedDay='';"
                + "data.history=data.history.filter(e=>e.url!==originalSite.url);"
                + "job={mode:'single',queue:[],total:1,active:new Map([[61,originalSite]]),limit:1}");
        check("true".equals(js("siteSubmitted(61,'web')")), "save pending site before removing");
        js("job=null;manage(originalSite);$('body').querySelector('.option.danger').click();"
                + "$('body').querySelector('.primary.danger').click()");
        check("true".equals(js("!data.sites.includes(originalSite) && !data.history.some(e=>e.url===anyPreset.url)")),
                "pending removal without history");
        runOnMainSync(home::reload);
        await("typeof window.siteSubmitted==='function' && !window.originalSite && !data.sites.some(s=>s.url===anyPreset.url)",
                "dashboard restarted after removal");
        js("addSheet();Array.from($('body').querySelectorAll('.template')).find(b=>b.textContent.includes('AnyRouter')).click();"
                + "window.restoredSite=data.sites.find(s=>s.url===anyPreset.url)");
        check("true".equals(js("awaitingReceipt(restoredSite) && statusFor(restoredSite)==='unconfirmed'")),
                "pending receipt restored on WebView restart");
        check("true".equals(js("job={mode:'single',active:new Map([[62,restoredSite]])};!siteSubmitted(62,'web')")),
                "restored site refuses duplicate submission");
        check("true".equals(js("job=null;record(restoredSite,'done','web');!awaitingReceipt(restoredSite) && complete(restoredSite)")),
                "receipt clears restored marker");
        js("data.sites=[0,1,2,3].map(i=>newSite(presets[i]));"
                + "saveBalance(data.sites[0],{total:0,unit:'$'});saveBalance(data.sites[1],null,'network');"
                + "saveBalance(data.sites[2],null,'limited');data.hideBalances=true;balanceSheet()");
        check("true".equals(js("Array.from(document.querySelectorAll('.balance-filter'),e=>e.textContent).join('|')"
                + "==='全部 4|已读 1|可重试 1|待处理 1|未查 1'")),
                "separate retriable and blocked balances");
        check("true".equals(js("document.querySelector('.balance-dock .mini').textContent==='只重试失败 · 1'"
                + " && !$('body').textContent.includes('$0.00')")), "retry button respects amount hiding");
        check("true".equals(js("Array.from(document.querySelectorAll('.balance-open'),e=>e.getAttribute('aria-label'))"
                + ".every(s=>!s.includes('$0.00')) && document.querySelector('.balance-open').getAttribute('aria-label').includes('金额已隐藏')")),
                "amount hiding includes accessible names");
        check("true".equals(js("document.querySelectorAll('.balance-filter')[2].click();"
                + "document.querySelectorAll('.balance-item:not([hidden])').length===1"
                + " && document.querySelector('.balance-item:not([hidden]) .balance-open').getAttribute('aria-label').includes('连接失败')"
                + " && job===null")), "filter selects the failed station without starting a request");
        check("true".equals(js("document.querySelector('.balance-info button').click();"
                + "document.querySelector('.balance-open').getAttribute('aria-label').includes('$0.00')"
                + " && document.querySelector('.balance-filter[aria-pressed=true]').textContent==='可重试 1'")),
                "revealing amounts preserves filter and zero balance");
        check("true".equals(js("closeSheet();render();const beforeAuto=data.auto;const originalWrite=Storage.prototype.setItem;"
                + "try{Storage.prototype.setItem=()=>{throw Error('full')};$('auto').click()}"
                + "finally{Storage.prototype.setItem=originalWrite};"
                + "data.auto===beforeAuto && $('auto').checked===beforeAuto && $('toast').textContent.includes('未保存')")),
                "a failed write does not enable automatic check-in");
    }
    private String js(String code) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        runOnMainSync(() -> home.evaluateJavascript(code, s -> { result.set(s); latch.countDown(); }));
        if (!latch.await(5, TimeUnit.SECONDS)) throw new AssertionError("JS timeout");
        return result.get();
    }
    private void await(String code, String name) throws Exception {
        for (int i=0; i<80; i++) {
            if ("true".equals(js(code))) { count++; return; }
            Thread.sleep(125);
        }
        throw new AssertionError(name);
    }
    private Object field(String name) throws Exception {
        Field f = MainActivity.class.getDeclaredField(name);
        f.setAccessible(true);
        return f.get(activity);
    }
    @SuppressWarnings("unchecked") private void testApi() throws Exception {
        // Exercise the real WebView polling, native callback, persisted reservation and result UI.
        final String function = (String) field("checkFunction");
        final SparseArray<SitePanel> panels = (SparseArray<SitePanel>)field("sites");
        js("job={mode:'batch',queue:[],total:1,waiting:new Map(),people:new Map(),active:new Map([[37,data.sites[1]]]),limit:3};"
                + "data.sites[1].signed=data.sites[1].submittedDay='';render()");
        runOnMainSync(() -> {
            SitePanel panel = new SitePanel(activity, 37, function, "https://apikey.casa/redeem", "", "casa", "batch");
            WebView web = (WebView) panel.getChildAt(2);
            WebViewClient events = web.getWebViewClient();
            web.setWebViewClient(new WebViewClient() {
                @Override public void onPageFinished(WebView v, String url) { events.onPageFinished(v, url); }
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                    boolean script = r.getUrl().getPath().equals("/assets/index-mock.js");
                    String fixture = script ?
                        "let posts=0;export const f={defaults:{baseURL:'/api/v1'},interceptors:{}," +
                        "get:async p=>({data:p==='/auth/me'?{balance:71.25}:{checked_in:false,reward:4}})," +
                        "post:async p=>({data:{checked_in:p==='/redeem/checkin'&&++posts===1}})}" :
                        "<!doctype html><body><script type='module' src='/assets/index-mock.js'></script></body>";
                    return new WebResourceResponse(script ? "application/javascript" : "text/html", "UTF-8",
                            new ByteArrayInputStream(fixture.getBytes(StandardCharsets.UTF_8)));
                }
            });
            panels.put(37, panel);
            root.addView(panel, 0);
            panel.begin(true, false);
        });
        await("job===null && data.sites[1].outcomeVia==='api' && data.sites[1].outcome==='done' && complete(data.sites[1])",
                "WebView module, API and receipt");
        check("true".equals(js("JSON.parse(localStorage.getItem(storeKey)).sites[1].submittedDay===''")), "pending cleared");
        check("true".equals(js("data.sites[1].balance.total===71.25")), "balance after check-in");
        check(SitePanel.numericBalance("{\"total\":\"100\",\"unit\":\"$\"}") == null, "reject nonnumeric");
        check(SitePanel.numericBalance("{\"total\":9,\"unit\":\"$\",\"ignored\":\"test\"}").length() == 2, "only amount and unit");
    }

    @SuppressWarnings("unchecked") private void testAnyRouter(String mode, boolean rejectSave) throws Exception {
        final String url = "https://anyrouter.top/profile";
        final boolean only = "balance".equals(mode);
        final String function = (String) field("checkFunction");
        final SparseArray<SitePanel> panels = (SparseArray<SitePanel>) field("sites");
        final AtomicInteger clicks = new AtomicInteger();
        check(MainActivity.supportsBalance(url), "AnyRouter quota route");
        js("closeSheet();window.sampleSite=data.sites.find(s=>s.url===anyPreset.url);"
                + "sampleSite.signed=sampleSite.submittedDay=sampleSite.last='';delete sampleSite.balance;"
                + "job={mode:'" + mode + "',queue:[],total:1,waiting:new Map(),people:new Map(),"
                + "periods:new Map([[39,{key:periodKey(sampleSite),until:0}]]),active:new Map([[39,sampleSite]]),limit:3};render()");
        if (rejectSave) js("window.originalSet=Storage.prototype.setItem;"
                + "Storage.prototype.setItem=()=>{throw new Error('offline storage full')}");
        try {
            runOnMainSync(() -> {
                SitePanel panel = new SitePanel(activity,39,function,url,"","AnyRouter",mode);
                WebView web = (WebView) panel.getChildAt(2);
                WebViewClient events = web.getWebViewClient();
                web.setWebChromeClient(new WebChromeClient() {
                    @Override public boolean onConsoleMessage(ConsoleMessage message) {
                        if ("fixture-click".equals(message.message())) clicks.incrementAndGet();
                        return true;
                    }
                });
                web.setWebViewClient(new WebViewClient() {
                    @Override public void onPageFinished(WebView v, String u) { events.onPageFinished(v,u); }
                    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                        String html = "<!doctype html><body><div data-slot='card'><div>"
                                + "<button><h3>每日签到</h3></button>"
                                + "<button onclick=\"console.log('fixture-click');this.textContent='已签到';"
                                + "document.getElementById('value').textContent='$77'\">立即签到</button>"
                                + "</div><div>昨日已签到</div></div><div>当前余额</div><div id='value'>$75</div>";
                        return new WebResourceResponse("text/html","UTF-8",
                                new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
                    }
                });
                panels.put(39,panel);
                root.addView(panel,0);
                panel.begin(true,only);
            });
            await("job===null", "AnyRouter WebView result");
            check(clicks.get() == (only || rejectSave ? 0 : 1), "AnyRouter click count");
            if (rejectSave) {
                check("true".equals(js("!complete(sampleSite) && awaitingReceipt(sampleSite)")), "blocked on storage error");
            } else {
                check("true".equals(js("sampleSite.balance?.total===" + (only ? "75" : "77"))), "AnyRouter current balance");
                check("true".equals(js(only ? "!complete(sampleSite)" :
                        "complete(sampleSite) && sampleSite.outcomeVia==='web' && !awaitingReceipt(sampleSite)")),
                        "AnyRouter receipt and independent balance query");
            }
        } finally {
            if (rejectSave) js("Storage.prototype.setItem=originalSet;delete window.originalSet");
        }
    }

    @SuppressWarnings("unchecked") private void testFlow(boolean only) throws Exception {
        final String function = (String) field("checkFunction");
        final SparseArray<SitePanel> panels = (SparseArray<SitePanel>)field("sites");
        final String mode = only ? "balance" : "batch";
        js("closeSheet();job={mode:'" + mode + "',queue:[],total:1,waiting:new Map(),people:new Map(),active:new Map([[38,data.sites[6]]]),limit:3};"
                + "data.sites[6].signed=data.sites[6].submittedDay='';delete data.sites[6].balance;render()");
        runOnMainSync(() -> {
            SitePanel panel = new SitePanel(activity, 38, function, "https://ai.chatflowsai.com/custom/daily-checkin", "", "ChatflowsAI", mode);
            WebView web = (WebView) panel.getChildAt(2);
            WebViewClient events = web.getWebViewClient();
            web.setWebViewClient(new WebViewClient() {
                @Override public void onPageFinished(WebView v, String url) { events.onPageFinished(v, url); }
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                    String fixture = r.getUrl().getPath().equals("/checkin/") ?
                        "<!doctype html><body><span id='statusBadge'>OK</span><script>let posts=0;" +
                        "async function api(path,opts={}){if(opts.method==='POST')posts++;" +
                        "return {res:{status:200},data:{code:0,data:path==='/api/checkin'?{amount:50}:" +
                        "{period_key:new Date(Date.now()-14400000).toISOString().slice(0,10),can_checkin:!posts,balance:25+50*posts}}}}" +
                        "</script>" :
                        "<!doctype html><body><iframe class='custom-embed-frame' src='/checkin/'></iframe></body>";
                    return new WebResourceResponse("text/html", "UTF-8", new ByteArrayInputStream(fixture.getBytes(StandardCharsets.UTF_8)));
                }
            });
            panels.put(38, panel);
            root.addView(panel, 0);
            panel.begin(true, only);
        });
        await("job===null && data.sites[6].balance && data.sites[6].balance.total===" + (only ? "25" : "75"),
                only ? "balance only, no POST" : "flow check-in with fresh balance");
        check((only ? "false" : "true").equals(js("complete(data.sites[6])")), "independent check-in status");
    }
}
