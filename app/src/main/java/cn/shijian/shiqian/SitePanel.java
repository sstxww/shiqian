package cn.shijian.shiqian;

import android.app.AlertDialog;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.SystemClock;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONObject;

/** A single site's browser. No native bridge or account data is exposed to web pages. */
final class SitePanel extends LinearLayout {
    final int requestId;
    private static final int GREEN = Color.rgb(20, 96, 83);
    private static final int INK = Color.rgb(27, 45, 40);
    private static final int MUTED = Color.rgb(87, 103, 98);
    private final MainActivity activity;
    private final WebView web;
    private final androidx.webkit.Profile profile;
    private final TextView address, hint, action;
    private final ProgressBar progress;
    private final String target, inspect;
    private final Uri origin;
    private final String displayName;
    private final boolean batch, silent, relogin, balanceOnly;
    private String confirmed;
    private JSONObject balance;
    private boolean resumeAfterLogin;
    private boolean reserving, issue, api, webClick;
    private boolean visible, active, disposed, attempting, clicked, loading = true, evaluating;
    private long deadline;
    private String status = "skip";
    private final Runnable poll = this::inspectPage;
    private final Runnable timeout = () -> showResult(clicked ? "unconfirmed" : "unknown");

    SitePanel(MainActivity owner, int requestId, String script, String url, String label, String name,
              String mode) {
        this(owner, requestId, script, url, label, name, mode, null);
    }

    SitePanel(MainActivity owner, int requestId, String script, String url, String label, String name,
              String mode, String window) {
        super(owner);
        activity = owner;
        this.requestId = requestId;
        target = url;
        displayName = name;
        origin = Uri.parse(target);
        balanceOnly = "balance".equals(mode) || "balanceView".equals(mode);
        relogin = !balanceOnly && AgentAccount.isPage(target);
        silent = "batch".equals(mode) || "auto".equals(mode) || "balance".equals(mode);
        visible = !silent;
        batch = silent || "assist".equals(mode);
        resumeAfterLogin = "assist".equals(mode) && !relogin;
        web = new WebView(owner);
        try {
            profile = window == null ? null : owner.agentWindows.attach(web, window);
        } catch (RuntimeException | LinkageError unavailable) {
            web.destroy();
            throw unavailable;
        }
        hint = text(relogin ? "请在站点内退出原账号，再重新登录" :
                "首次使用请在站点登录，完成后点下方按钮", 12, MUTED);
        inspect = script + "(" + JSONObject.quote(url) + "," + JSONObject.quote(label) + ",";
        setOrientation(VERTICAL);
        setBackgroundColor(Color.WHITE);
        setImportantForAccessibility(visible ? IMPORTANT_FOR_ACCESSIBILITY_AUTO : IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);

        LinearLayout top = row();
        top.addView(button(batch ? "停止" : "关闭", v -> {
            if (batch) activity.finishSite(this, "cancel");
            else close();
        }), dp(64), dp(44));
        LinearLayout title = new LinearLayout(owner);
        title.setOrientation(VERTICAL);
        title.setGravity(Gravity.CENTER);
        TextView heading = text(name, 15, INK);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        title.addView(heading);
        address = text(Uri.parse(target).getHost(), 12, MUTED);
        address.setEllipsize(TextUtils.TruncateAt.START);
        title.addView(address);
        top.addView(title, weight());
        top.addView(button(batch ? "跳过" : "刷新", v -> {
            if (batch) close();
            else navigate(web.getUrl());
        }), dp(64), dp(44));
        addView(top, LayoutParams.MATCH_PARENT, dp(54));
        progress = new ProgressBar(owner, null, android.R.attr.progressBarStyleHorizontal);
        addView(progress, LayoutParams.MATCH_PARENT, dp(3));

        MainActivity.configure(web);
        web.setWebViewClient(new SiteClient());
        web.setWebChromeClient(new BrowserChrome());
        web.setDownloadListener((urlValue, agent, disposition, mime, size) ->
                hint.setText("请在系统浏览器中下载文件"));
        addView(web, new LayoutParams(LayoutParams.MATCH_PARENT, 0, 1));
        addView(hint, LayoutParams.MATCH_PARENT, dp(32));

        LinearLayout bottom = row();
        bottom.setPadding(dp(12), 0, dp(16), dp(12));
        bottom.addView(button(balanceOnly ? "回额度页" : relogin ? "去登录页" : "回签到页", v -> navigate(target)), dp(105), dp(46));
        action = button(relogin ? "我已重新登录" : "检查并签到", v -> checkNow());
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(GREEN);
        shape.setCornerRadius(dp(15));
        action.setBackground(shape);
        action.setTextColor(Color.WHITE);
        action.setTextSize(16);
        bottom.addView(action, weight());
        addView(bottom, LayoutParams.MATCH_PARENT, dp(58));
    }

    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    private LinearLayout row() {
        LinearLayout layout = new LinearLayout(activity);
        layout.setGravity(Gravity.CENTER_VERTICAL);
        return layout;
    }

    private LayoutParams weight() {
        return new LayoutParams(0, LayoutParams.MATCH_PARENT, 1);
    }

    private TextView text(String value, int size, int color) {
        TextView view = new TextView(activity);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER);
        view.setSingleLine();
        view.setEllipsize(TextUtils.TruncateAt.END);
        return view;
    }

    private TextView button(String label, OnClickListener handler) {
        TextView view = text(label, 15, GREEN);
        view.setOnClickListener(handler);
        view.setFocusable(true);
        return view;
    }

    boolean isShownToUser() { return visible; }

    String via() { return api ? "api" : webClick ? "web" : ""; }
    JSONObject snapshot() { return balance; }

    void begin(boolean foreground, boolean checkOnly) {
        active = foreground;
        clicked = !balanceOnly && checkOnly;
        if (checkOnly) resumeAfterLogin = false;
        attempting = silent || balanceOnly;
        if (resumeAfterLogin) hint.setText("登录或验证后将自动继续签到");
        if (clicked) hint.setText("今天已提交过，正在核对结果");
        if (balanceOnly) hint.setText(profile == null ? "仅读取网页账户的剩余额度" : "独立窗口 · 请核对上方账号，首次需网页登录");
        updateButton();
        deadline = SystemClock.elapsedRealtime() + (balanceOnly ? 12500 : 20000);
        web.loadUrl(target);
        schedule();
    }

    void reveal() {
        if (visible || disposed || balanceOnly) return;
        visible = true;
        bringToFront();
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        web.requestFocus();
        hint.setText("正在检查，完成后自动返回");
        updateButton();
        schedule();
    }

    private void navigate(String url) {
        if (attempting) return;
        status = "skip";
        hint.setText("正在打开站点…");
        updateButton();
        web.loadUrl(url != null && MainActivity.isSite(Uri.parse(url)) ? url : target);
    }

    private void checkNow() {
        if (terminal(status)) {
            close();
            return;
        }
        if (attempting) return;
        if (balanceOnly) {
            status = "skip";
            attempting = true;
            deadline = SystemClock.elapsedRealtime() + 12500;
            hint.setText("正在读取网页账户的额度…");
            updateButton();
            web.loadUrl(target);
            schedule();
            return;
        }
        if ("network".equals(status)) {
            navigate(target);
            return;
        }
        if (relogin) {
            Uri current = Uri.parse(web.getUrl() == null ? "" : web.getUrl());
            if (loading || !MainActivity.isSite(current) || !origin.getHost().equalsIgnoreCase(current.getHost())
                    || effectivePort(current) != effectivePort(origin)) {
                hint.setText("请完成授权并回到 " + origin.getHost() + " 再确认");
                return;
            }
            new AlertDialog.Builder(activity)
                    .setTitle("确认已重新登录 AgentRouter？")
                    .setMessage(displayName + "\n请核对 " + origin.getHost() + " 的当前账号。只记录本次重登，奖励以站点为准。")
                    .setNegativeButton("返回站点", null)
                    .setPositiveButton("确认已重登", (dialog, which) -> activity.finishSite(this, "relogin"))
                    .show();
            return;
        }
        attempting = true;
        deadline = SystemClock.elapsedRealtime() + 12000;
        hint.setText(clicked ? "正在核对上次提交的结果…" : "正在检查当前页面…");
        updateButton();
        schedule();
    }

    private void updateButton() {
        action.setEnabled(!attempting);
        action.setAlpha(attempting ? 0.6f : 1f);
        if (balanceOnly) action.setText(attempting ? "读取中…" : "刷新额度");
        else if (attempting) action.setText(clicked ? "正在确认…" : "检查中…");
        else if (terminal(status)) action.setText("返回站点列表");
        else if ("network".equals(status)) action.setText("重新打开");
        else if (relogin) action.setText("我已重新登录");
        else action.setText(clicked ? "核对签到结果" : "检查并签到");
    }

    private void schedule() {
        removeCallbacks(poll);
        removeCallbacks(timeout);
        if (!active || disposed) return;
        if (balanceOnly && !attempting) return;
        if (attempting) postDelayed(timeout, Math.max(0, deadline - SystemClock.elapsedRealtime()));
        if (!evaluating && !reserving && !loading && !relogin && !"network".equals(status)
                && !"limited".equals(status) && !terminal(status)) {
            postDelayed(poll, confirmed != null ? 180 : balanceOnly ? 350 : 600);
        }
    }

    // Only commit the operation if the dashboard could durably mark it pending.
    void reserved(boolean saved) {
        if (!reserving || disposed) return;
        reserving = false;
        if (!saved || !active || loading || !attempting || SystemClock.elapsedRealtime() >= deadline) {
            showResult("unconfirmed");
            return;
        }
        issue = true;
        hint.setText(api ? "正在通过接口签到…" : "正在核对签到按钮…");
        inspectPage();
    }

    private void inspectPage() {
        if (disposed || !active || loading || evaluating) return;
        String current = web.getUrl();
        if (current == null) {
            schedule();
            return;
        }
        Uri page = Uri.parse(current);
        if (!MainActivity.isSite(page) || !origin.getHost().equalsIgnoreCase(page.getHost())
                || effectivePort(page) != effectivePort(origin)) {
            showResult("login");
            return;
        }
        if (balanceOnly || confirmed != null) {
            readBalance();
            return;
        }
        // Recheck the live origin, route and any interactive challenge at every step.
        boolean allow = (attempting || resumeAfterLogin) && !clicked;
        String phase = issue ? (webClick ? "click" : "issue") : allow ? "run" :
                (clicked && !webClick && (attempting || batch)) ? "check" : "watch";
        issue = false;
        evaluating = true;
        web.evaluateJavascript(inspect + (allow || "click".equals(phase)) + "," + JSONObject.quote(phase) + ")", answer -> {
            evaluating = false;
            if (disposed) return;
            if (allow && active && !loading && (attempting || resumeAfterLogin) &&
                    ("\"web:reserve\"".equals(answer) || "\"api:reserve\"".equals(answer))) {
                reserving = true;
                api = "\"api:reserve\"".equals(answer);
                webClick = !api;
                clicked = true;
                attempting = true;
                resumeAfterLogin = false;
                status = "unconfirmed";
                deadline = SystemClock.elapsedRealtime() + 10000;
                hint.setText("正在保存待确认记录…");
                updateButton();
                activity.submitted(this, api);
            } else if ("\"clicked\"".equals(answer)) {
                hint.setText("已点击签到，等待站点确认…");
            } else if (!loading && answer != null && answer.startsWith("\"") && answer.endsWith("\"")) {
                String result = answer.substring(1, answer.length() - 1);
                if (result.startsWith("api:")) {
                    api = true;
                    result = result.substring(4);
                }
                switch (result) {
                    case "done": case "visited": case "full": case "disabled": case "failed": case "login": case "verify":
                    case "limited": case "unconfirmed":
                        showResult(result);
                        break;
                    case "ready":
                        if (!attempting && !clicked) showResult("ready");
                        if (!attempting && clicked) hint.setText("上次提交尚未确认，请在页面内核对");
                        break;
                }
            }
            schedule();
        });
    }

    // Only numbers and an allowlisted unit may leave the site's WebView.
    static JSONObject numericBalance(String value) {
        if (value == null || value.length() > 192 || !value.startsWith("{")) return null;
        try {
            JSONObject raw = new JSONObject(value);
            if (!(raw.opt("total") instanceof Number)) return null;
            double total = raw.getDouble("total");
            String unit = raw.optString("unit", "");
            if (!Double.isFinite(total) || Math.abs(total) >= 1e12 ||
                    !("$".equals(unit) || "¥".equals(unit) || "￥".equals(unit) || "额度".equals(unit))) return null;
            JSONObject safe = new JSONObject().put("total", total).put("unit", unit);
            if (raw.opt("permanent") instanceof Number) {
                double permanent = raw.getDouble("permanent");
                if (permanent >= 0 && permanent <= total) safe.put("permanent", permanent);
            }
            return safe;
        } catch (org.json.JSONException invalid) {
            return null;
        }
    }

    private void readBalance() {
        evaluating = true;
        web.evaluateJavascript(activity.balanceFunction + "(" + JSONObject.quote(target) + "," +
                (api && clicked) + ")", answer -> {
            evaluating = false;
            if (disposed) return;
            if (loading || !attempting) { schedule(); return; }
            JSONObject value = numericBalance(answer);
            if (value != null) {
                balance = value;
                activity.finishSite(this, confirmed != null ? confirmed : "balance");
                return;
            }
            if ("\"login\"".equals(answer)) showResult("login");
            else if ("\"verify\"".equals(answer)) showResult("verify");
            else if ("\"limited\"".equals(answer)) showResult("limited");
            else schedule();
        });
    }

    private static int effectivePort(Uri url) {
        return url.getPort() < 0 ? 443 : url.getPort();
    }

    private boolean terminal(String value) {
        return "done".equals(value) || "visited".equals(value) || "full".equals(value);
    }

    private void showResult(String result) {
        if (disposed) return;
        if (confirmed != null) {
            // A failed balance lookup must never roll back a confirmed check-in.
            activity.finishSite(this, confirmed);
            return;
        }
        if (balanceOnly) {
            if (silent) { activity.finishSite(this, result); return; }
            attempting = false;
            status = result;
            hint.setText("login".equals(result) ? "请先登录，再点下方「刷新额度」" :
                    "verify".equals(result) ? "请完成验证后再刷新额度" :
                    "limited".equals(result) ? "站点暂时限制请求，请稍后再查看" : "没有读到余额，可在网页查看");
            updateButton();
            schedule();
            return;
        }
        if (terminal(result) && MainActivity.supportsBalance(target) &&
                (silent || attempting || batch)) {
            confirmed = result;
            activity.confirmed(this, result);
            attempting = true;
            deadline = SystemClock.elapsedRealtime() + 3500;
            hint.setText("已确认，正在更新剩余额度…");
            updateButton();
            schedule();
            return;
        }
        if (silent || (terminal(result) && (attempting || batch))) {
            activity.finishSite(this, result);
            return;
        }
        attempting = false;
        if (!"login".equals(result) && !"verify".equals(result)) resumeAfterLogin = false;
        status = result;
        switch (result) {
            case "login": hint.setText(resumeAfterLogin ? "请登录，返回签到页后会自动继续" : "请在站点完成登录，再检查签到"); break;
            case "verify": hint.setText(resumeAfterLogin ? "请完成验证，随后会自动继续" : "请先在页面内完成验证"); break;
            case "done": hint.setText("站点已确认今日签到"); break;
            case "visited": hint.setText("已访问登录后的仪表盘，补贴到账待确认"); break;
            case "full": hint.setText("每日额度已满，可在使用后重新检查"); break;
            case "ready": hint.setText("找到签到按钮，可以签到"); break;
            case "disabled": hint.setText("站点暂未开放签到"); break;
            case "failed": hint.setText("站点提示签到失败，请查看网页"); break;
            case "network": hint.setText("页面加载失败，请检查网络"); break;
            case "unconfirmed": hint.setText("尚未收到确认，请在网页核对结果"); break;
            case "limited": hint.setText("站点暂时限制请求，请稍后再查看"); break;
            default: hint.setText("未识别到签到按钮，可在网页操作或回签到页");
        }
        updateButton();
        schedule();
    }

    private void close() {
        activity.finishSite(this, confirmed != null ? confirmed : status);
    }

    void back() {
        if (!visible) activity.finishSite(this, "cancel");
        else if (!batch && web.canGoBack() && !attempting && !clicked && !terminal(status)) web.goBack();
        else close();
    }

    void pauseSite() {
        active = false;
        reserving = issue = false;
        schedule();
        web.onPause();
    }

    void resumeSite() {
        active = true;
        web.onResume();
        schedule();
    }

    void dispose() {
        disposed = true;
        schedule();
        web.stopLoading();
        if (profile != null) profile.getCookieManager().flush();
        removeView(web);
        web.destroy();
    }

    private final class SiteClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !MainActivity.isSite(request.getUrl());
        }

        @Override public void onPageStarted(WebView view, String url, Bitmap icon) {
            if (disposed) return;
            reserving = issue = false;
            loading = true;
            address.setText(Uri.parse(url).getHost());
            schedule();
        }

        @Override public void onPageFinished(WebView view, String url) {
            if (disposed) return;
            loading = false;
            address.setText(Uri.parse(url).getHost());
            schedule();
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) showResult(clicked ? "unconfirmed" : "network");
        }
    }

    private final class BrowserChrome extends WebChromeClient {
        @Override public void onProgressChanged(WebView view, int percent) {
            progress.setProgress(percent);
            progress.setVisibility(percent == 100 ? View.INVISIBLE : View.VISIBLE);
        }
        @Override public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            if (!silent) return false;
            result.cancel();
            showResult("verify");
            return true;
        }
        @Override public boolean onJsPrompt(WebView view, String url, String message, String initial, JsPromptResult result) {
            if (!silent) return false;
            result.cancel();
            showResult("verify");
            return true;
        }
        @Override public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
            if (!silent) return false;
            result.cancel();
            showResult("unknown");
            return true;
        }
    }
}
