package cn.shijian.shiqian;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SparseArray;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final String LOCAL = "appassets.androidplatform.net";
    private FrameLayout root;
    private WebView home;
    private final SparseArray<SitePanel> sites = new SparseArray<>();
    private AgentAccount account;
    AgentWindows agentWindows;
    private AiClient ai;
    private AppUpdates updates;
    private AgentLogin login;
    private final Runnable loginTimeout = () -> {
        if (login == null) return;
        login.cancel();
        finishLogin(login, login.submitted() ? "loginUnknown" : "network");
    };
    private String checkFunction;
    String balanceFunction;
    private boolean active;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(247, 248, 245));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                int types = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime();
                Insets insets = windowInsets.getInsets(types);
                view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return WindowInsets.CONSUMED;
            });
        } else if (Build.VERSION.SDK_INT < 26) {
            getWindow().setNavigationBarColor(Color.rgb(32, 52, 46));
        }
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::onBackPressed);
        }
        try {
            checkFunction = "(function(url,label,allow,phase){return " + readScript("checkin.js") +
                    "(url,label,allow," + readScript("direct.js") + ",phase);})";
            balanceFunction = readScript("balance.js");
        } catch (IOException error) {
            Toast.makeText(this, "签到组件读取失败，请重新安装", Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        CookieManager.getInstance().setAcceptCookie(true);
        account = new AgentAccount(this);
        agentWindows = new AgentWindows(this);
        home = new WebView(this);
        updates = new AppUpdates(this, home);
        ai = new AiClient(this, home);
        root.addView(home);
        configure(home);
        home.setBackgroundColor(Color.rgb(247, 248, 245));
        home.setWebViewClient(new LocalClient());
        home.setWebChromeClient(new WebChromeClient());
        home.addJavascriptInterface(new Controls(), "Shiqian");
        home.loadUrl("https://" + LOCAL + "/index.html");
    }

    static void configure(WebView browser) {
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(browser, false);
    }

    static boolean isSite(Uri address) {
        return "https".equalsIgnoreCase(address.getScheme()) && address.getHost() != null
                && address.getUserInfo() == null && !LOCAL.equalsIgnoreCase(address.getHost());
    }

    private String readScript(String name) throws IOException {
        try (InputStream input = getAssets().open(name);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    // This WebView serves only the bundled dashboard. Site pages never receive its JS interface.
    private final class LocalClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String path = url.getPath();
            if (LOCAL.equals(url.getAuthority()) && "https".equals(url.getScheme()) &&
                    ("/index.html".equals(path) || "/style.css".equals(path)
                            || "/studio.js".equals(path) || "/dashboard.js".equals(path) || "/art.js".equals(path))) {
                String type = path.endsWith(".js") ? "application/javascript"
                        : path.endsWith(".css") ? "text/css" : "text/html";
                try {
                    return new WebResourceResponse(type, "UTF-8", getAssets().open(path.substring(1)));
                } catch (IOException ignored) { }
            }
            return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
        }
    }

    public final class Controls {
        @JavascriptInterface public void updateApp(String action) {
            runOnUiThread(() -> {
                if (!isFinishing() && !isDestroyed()) updates.action(action);
            });
        }
        @JavascriptInterface public boolean hasAiKey(String id, String base) {
            return ai.vault.has(id, base);
        }
        @JavascriptInterface public void setAiKey(String id, String base) {
            runOnUiThread(() -> {
                if (active && !isFinishing() && !isDestroyed() && sites.size() == 0) ai.editKey(id, base);
            });
        }
        @JavascriptInterface public boolean forgetAiKey(String id) {
            return ai.vault.remove(id);
        }
        @JavascriptInterface public void aiRequest(String payload) {
            runOnUiThread(() -> ai.submit(payload));
        }
        @JavascriptInterface public void stopAi() {
            runOnUiThread(ai::cancel);
        }
        @JavascriptInterface public String agentState() {
            return account.state();
        }
        @JavascriptInterface public String agentPage() {
            return account.boundPage();
        }
        @JavascriptInterface public String agentAccounts() {
            return account.summaries();
        }
        @JavascriptInterface public boolean isolatedAgentWeb() {
            return agentWindows.supported;
        }
        @JavascriptInterface public void retireAgentWeb(String page, String id) {
            if (!AgentAccount.isPage(page) || id == null || !id.matches("[0-9a-f]{32}")) return;
            runOnUiThread(() -> agentWindows.retire(page, id));
        }
        @JavascriptInterface public void configureProfile(String page, String slot) {
            if (!AgentAccount.isPage(page) || !AgentAccount.valid(slot)) return;
            runOnUiThread(() -> {
                if (!canUpdate()) return;
                AgentAccount entry = account.select(slot);
                if (!entry.boundPage().isEmpty() && !entry.boundPage().equals(page)) return;
                if (AgentAccount.LEGACY.equals(slot) && entry.boundPage().isEmpty()) return;
                entry.settings(MainActivity.this,page,() -> home.evaluateJavascript(
                        "window.accountChanged(" + JSONObject.quote(page) + "," + JSONObject.quote(slot) + ")",null));
            });
        }
        @JavascriptInterface public boolean forgetAgent(String page) {
            return account.forgetPage(page);
        }
        @JavascriptInterface public void start(String payload) {
            runOnUiThread(() -> open(payload));
        }
        @JavascriptInterface public void reveal(int id) {
            runOnUiThread(() -> {
                SitePanel panel = sites.get(id);
                if (panel != null && visibleSite() == null) panel.reveal();
            });
        }
        @JavascriptInterface public void cancel() {
            runOnUiThread(MainActivity.this::closeAllSites);
        }
    }

    private SitePanel visibleSite() {
        for (int i = 0; i < sites.size(); i++) {
            SitePanel panel = sites.valueAt(i);
            if (panel.isShownToUser()) return panel;
        }
        return null;
    }

    private void open(String payload) {
        if (isFinishing() || isDestroyed()) return;
        int id = 0;
        try {
            JSONObject data = new JSONObject(payload);
            id = data.getInt("id");
            if (sites.get(id) != null || (login != null && login.id == id)) return;
            String url = data.getString("url");
            String label = data.optString("label");
            String mode = data.getString("mode");
            boolean balance = "balance".equals(mode) || "balanceView".equals(mode);
            if (balance && !supportsBalance(url)) {
                report(id, "unknown");
                return;
            }
            if (sites.size() + (login == null ? 0 : 1) >= 3 || !isSite(Uri.parse(url))
                    || url.length() > 1500 || label.length() > 48) {
                report(id, "failed");
                return;
            }
            if (data.optBoolean("autoLogin")) {
                String slot = data.optString("profileSlot","");
                AgentAccount entry = AgentAccount.valid(slot) ? account.select(slot) : null;
                if (!active || login != null || entry == null || !entry.eligible(url) || !label.isEmpty() ||
                        data.optBoolean("checkOnly") || !("batch".equals(mode) || "auto".equals(mode))) {
                    report(id, "needsRelogin");
                    return;
                }
                login = new AgentLogin(id, this, entry, url);
                home.postDelayed(loginTimeout, 21000);
                new Thread(login, "agent-daily-login").start();
                return;
            }
            String window = null;
            if (data.has("webProfile")) {
                if (!agentWindows.supported || !AgentAccount.isPage(url) ||
                        !data.optString("webProfile","").matches("[0-9a-f]{32}")) {
                    report(id, "isolation"); return;
                }
                window = AgentWindows.name(url, data.getString("webProfile"));
            }
            if (balance && AgentAccount.isPage(url)) url = AgentAccount.originFor(url) + "/console/topup";
            SitePanel panel;
            try {
                panel = new SitePanel(this, id, checkFunction, url, label, data.optString("name"), mode, window);
            } catch (RuntimeException | LinkageError unavailable) {
                report(id, window == null ? "failed" : "isolation"); return;
            }
            sites.put(id, panel);
            root.addView(panel, panel.isShownToUser() ? root.getChildCount() : 0);
            panel.begin(active, data.optBoolean("checkOnly"));
        } catch (JSONException | RuntimeException error) {
            SitePanel panel = sites.get(id);
            if (panel != null) removeSite(panel);
            report(id, "failed");
        }
    }

    static boolean supportsBalance(String url) {
        switch (url) {
            case "https://xingchiapi.com/dashboard":
            case "https://apikey.casa/redeem":
            case "https://sub.omniai.cc/custom/daily-checkin":
            case "https://openminds.one/custom/claim":
            case "https://ai.chatflowsai.com/custom/daily-checkin":
            case "https://anyrouter.top/profile":
            case "https://freegg.app/dashboard/":
            case AgentAccount.PAGE:
            case AgentAccount.ALT_PAGE:
                return true;
            default:
                return false;
        }
    }

    void finishLogin(AgentLogin sender, String result) {
        if (login != sender) return;
        home.removeCallbacks(loginTimeout);
        login = null;
        sender.record(result);
        report(sender.id, result, "agent");
    }

    void submitted(SitePanel sender, boolean api) {
        if (sites.get(sender.requestId) != sender) return;
        home.evaluateJavascript("window.siteSubmitted(" + sender.requestId + "," +
                (api ? "'api'" : "'web'") + ")", saved -> {
            if (api && sites.get(sender.requestId) == sender) sender.reserved("true".equals(saved));
        });
    }

    void confirmed(SitePanel sender, String status) {
        if (sites.get(sender.requestId) != sender) return;
        home.evaluateJavascript("window.siteConfirmed(" + sender.requestId + "," +
                JSONObject.quote(status) + "," + JSONObject.quote(sender.via()) + ")", null);
    }

    void finishSite(SitePanel sender, String status) {
        if (sites.get(sender.requestId) != sender) return;
        removeSite(sender);
        if (sites.size() == 0) CookieManager.getInstance().flush();
        report(sender.requestId, status, sender.via(), sender.snapshot());
    }

    private void removeSite(SitePanel panel) {
        sites.remove(panel.requestId);
        root.removeView(panel);
        panel.dispose();
    }

    private void closeAllSites() {
        if (login != null) {
            home.removeCallbacks(loginTimeout);
            login.cancel();
            login = null;
        }
        while (sites.size() > 0) removeSite(sites.valueAt(0));
        CookieManager.getInstance().flush();
    }

    private void report(int id, String status) {
        report(id, status, "");
    }

    private void report(int id, String status, String via) {
        report(id, status, via, null);
    }

    private void report(int id, String status, String via, JSONObject snapshot) {
        home.evaluateJavascript("window.siteResult(" + id + "," + JSONObject.quote(status) + "," +
                JSONObject.quote(via) + "," + (snapshot == null ? "null" : snapshot.toString()) + ")", null);
    }

    boolean canUpdate() {
        return active && !isFinishing() && !isDestroyed() && login == null && sites.size() == 0;
    }

    @Override protected void onPause() {
        active = false;
        if (login != null) login.pause();
        for (int i = 0; i < sites.size(); i++) sites.valueAt(i).pauseSite();
        if (home != null) home.onPause();
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        active = true;
        if (home == null) return;
        home.onResume();
        home.evaluateJavascript("window.onForeground && window.onForeground()", null);
        updates.resume();
        for (int i = 0; i < sites.size(); i++) sites.valueAt(i).resumeSite();
    }

    @Override public void onBackPressed() {
        if (sites.size() > 0 || login != null) {
            SitePanel panel = visibleSite();
            if (panel != null) panel.back();
            else home.evaluateJavascript("window.stopRun()", null);
            return;
        }
        home.evaluateJavascript("window.closeSheet && window.closeSheet()", result -> {
            if (!"true".equals(result) && sites.size() == 0 && !isFinishing()) moveTaskToBack(true);
        });
    }

    @Override protected void onDestroy() {
        if (updates != null) updates.destroy();
        if (ai != null) ai.destroy();
        closeAllSites();
        if (home != null) {
            root.removeView(home);
            home.destroy();
        }
        super.onDestroy();
    }
}
