#import "SQApp.h"

static NSString *Text(NSString *dir, NSString *file) {
    NSString *path = [[NSBundle mainBundle] pathForResource:file ofType:nil inDirectory:dir];
    return path ? [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:NULL] : nil;
}
static NSString *JSON(id object) {
    NSData *bytes = [NSJSONSerialization dataWithJSONObject:object options:0 error:NULL];
    return [[NSString alloc] initWithData:bytes encoding:NSUTF8StringEncoding];
}
static BOOL Site(NSURL *u) {
    return [u.scheme.lowercaseString isEqualToString:@"https"] && u.host.length && !u.user && !u.password;
}
static BOOL SameSite(NSURL *u, NSURL *target) {
    return Site(u) && [u.host.lowercaseString isEqualToString:target.host.lowercaseString] &&
           (u.port ?: @443).integerValue == (target.port ?: @443).integerValue;
}
static BOOL HasBalance(NSString *url) {
    return SQAgent(url) || [@[@"https://xingchiapi.com/dashboard",@"https://apikey.casa/redeem",
        @"https://freegg.app/dashboard/",@"https://openminds.one/custom/claim",@"https://anyrouter.top/profile",
        @"https://sub.omniai.cc/custom/daily-checkin",@"https://ai.chatflowsai.com/custom/daily-checkin"] containsObject:url];
}
static id Snapshot(id v) {
    if (![v isKindOfClass:[NSDictionary class]]) return @"wait";
    NSNumber *n = v[@"total"], *p = v[@"permanent"];
    if (![n isKindOfClass:[NSNumber class]] || !(n.doubleValue > -1e12 && n.doubleValue < 1e12) ||
        ![@[@"$",@"¥",@"￥",@"额度"] containsObject:v[@"unit"] ?: @""]) return @"wait";
    if ([p isKindOfClass:[NSNumber class]] && p.doubleValue >= 0 && p.doubleValue <= n.doubleValue)
        return @{@"total":n,@"unit":v[@"unit"],@"permanent":p};
    return @{@"total":n,@"unit":v[@"unit"]};
}
static UIColor *Green(void) {
    return [UIColor colorWithRed:0.078 green:0.376 blue:0.322 alpha:1];
}
static UILabel *Label(CGFloat size) {
    UILabel *v = [UILabel new];
    v.textColor = [UIColor darkGrayColor];
    v.textAlignment = NSTextAlignmentCenter;
    v.font = [UIFont systemFontOfSize:size weight:0.18];
    v.adjustsFontSizeToFitWidth = YES;
    v.minimumScaleFactor = 0.78;
    return v;
}
static UIButton *Button(NSString *title, id owner, SEL selector) {
    UIButton *v = [UIButton buttonWithType:UIButtonTypeSystem];
    [v setTitle:title forState:UIControlStateNormal];
    [v setTitleColor:Green() forState:UIControlStateNormal];
    [v addTarget:owner action:selector forControlEvents:UIControlEventTouchUpInside];
    return v;
}

@interface SQPanel : UIView <WKNavigationDelegate, WKUIDelegate>
@property(nonatomic,strong) WKWebView *web;
@property(nonatomic,strong) NSNumber *number;
@property(nonatomic,strong) NSURL *target;
@property(nonatomic,copy) NSString *label, *mode;
@property(nonatomic,strong) UIButton *back, *right, *reset, *action;
@property(nonatomic,strong) UILabel *heading, *host, *hint;
@property(nonatomic,weak) UIViewController *owner;
@property(nonatomic,copy) void (^notify)(NSDictionary *);
@property(nonatomic) BOOL quota, agent, front, assisted, closed, supportsBalance;
- (void)open:(NSDictionary *)data;
- (void)read:(NSDictionary *)request check:(NSString *)check balance:(NSString *)balance;
@end

@implementation SQPanel
- (void)event:(NSString *)name {
    if (!_closed) self.notify(@{@"op":name,@"id":_number});
}
- (void)open:(NSDictionary *)d {
    _number = d[@"id"];
    _mode = d[@"mode"];
    _label = d[@"label"] ?: @"";
    NSString *url = d[@"url"];
    _quota = [_mode isEqualToString:@"balance"] || [_mode isEqualToString:@"balanceView"];
    _agent = SQAgent(url) && !_quota;
    _supportsBalance = HasBalance(url);
    if (SQAgent(url) && _quota) url = [SQOrigin(url) stringByAppendingString:@"/console/topup"];
    _target = [NSURL URLWithString:url];
    _front = ![@[@"batch",@"auto",@"balance"] containsObject:_mode];
    _assisted = [_mode isEqualToString:@"assist"];
    self.backgroundColor = [UIColor whiteColor];
    // Every remote WKWebView has its own fresh content controller, without the app bridge.
    _web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:[WKWebViewConfiguration new]];
    _web.navigationDelegate = self;
    _web.UIDelegate = self;
    _web.allowsBackForwardNavigationGestures = YES;
    _web.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    _heading = Label(15); _heading.text = d[@"name"];
    _host = Label(12); _host.text = _target.host;
    _host.lineBreakMode = NSLineBreakByTruncatingHead;
    _hint = Label(13);
    _back = Button(_assisted ? @"停止" : @"关闭",self,@selector(goBack));
    _right = Button(_assisted ? @"跳过" : @"刷新",self,@selector(refresh));
    _reset = Button(_quota ? @"回额度页" : _agent ? @"去登录页" : @"回签到页",self,@selector(reloadTarget));
    _action = Button(@"检查并签到",self,@selector(checkNow));
    _action.backgroundColor = Green();
    [_action setTitleColor:[UIColor whiteColor] forState:UIControlStateNormal];
    _action.layer.cornerRadius = 15;
    [self addSubview:_web]; [self addSubview:_heading]; [self addSubview:_host]; [self addSubview:_hint];
    [self addSubview:_back]; [self addSubview:_right]; [self addSubview:_action]; [self addSubview:_reset];
}
- (void)layoutSubviews {
    [super layoutSubviews];
    CGFloat w = self.bounds.size.width, h = self.bounds.size.height;
    _back.frame = CGRectMake(0,3,62,46); _right.frame = CGRectMake(w-62,3,62,46);
    _heading.frame = CGRectMake(62,4,w-124,23); _host.frame = CGRectMake(60,26,w-120,21);
    _web.frame = CGRectMake(0,52,w,h>150?h-144:0);
    _hint.frame = CGRectMake(10,h-90,w-20,30);
    _reset.frame = CGRectMake(5,h-54,98,46); _action.frame = CGRectMake(106,h-54,w-120,46);
}
- (void)goBack { [self event:_assisted ? @"stop" : @"skip"]; }
- (void)refresh { if (_assisted) [self event:@"skip"]; else [_web reload]; }
- (void)reloadTarget { [_web loadRequest:[NSURLRequest requestWithURL:_target]]; }
- (void)checkNow {
    if (!_agent) { [self event:@"check"]; return; }
    if (_web.loading || !SameSite(_web.URL,_target)) {
        _hint.text = [@"请回到原站再确认　" stringByAppendingString:_target.host]; return;
    }
    UIAlertController *v = [UIAlertController alertControllerWithTitle:@"确认已重新登录？"
        message:[NSString stringWithFormat:@"%@\n请核对 %@ 当前账号。这里只记录重登，奖励以站点为准。",_heading.text,_target.host] preferredStyle:UIAlertControllerStyleAlert];
    [v addAction:[UIAlertAction actionWithTitle:@"返回" style:UIAlertActionStyleCancel handler:nil]];
    [v addAction:[UIAlertAction actionWithTitle:@"已重登" style:UIAlertActionStyleDefault handler:^(UIAlertAction *a){
        if (!self.web.loading && SameSite(self.web.URL,self.target)) [self event:@"manual"];
    }]];
    [_owner presentViewController:v animated:YES completion:nil];
}
- (void)read:(NSDictionary *)d check:(NSString *)check balance:(NSString *)balance {
    NSNumber *ticket = d[@"ticket"];
    BOOL quota = [d[@"balance"] boolValue];
    void (^reply)(id) = ^(id value) {
        if (!self.closed) self.notify(@{@"op":@"reply",@"id":self.number,@"ticket":ticket,@"value":value});
    };
    if (_web.loading) { reply(@"wait"); return; }
    if (!SameSite(_web.URL,_target)) { reply(@"login"); return; }
    NSString *phase = d[@"phase"];
    if ((_quota && !quota) || (quota && !_supportsBalance) || _agent ||
        ![@[@"issue",@"run",@"click",@"check",@"watch"] containsObject:phase]) { reply(@"wait"); return; }
    // "run" prepares the action. A saved reservation permits one "click" or API "issue".
    BOOL allow = [phase isEqualToString:@"run"] || [phase isEqualToString:@"click"];
    NSArray *args = quota ? @[_target.absoluteString, d[@"fresh"]] : @[_target.absoluteString,_label,@(allow),phase];
    NSString *script = [NSString stringWithFormat:@"%@(...%@)",quota ? balance : check,JSON(args)];
    [_web evaluateJavaScript:script completionHandler:^(id result, NSError *error) {
        if (error || !SameSite(self.web.URL,self.target)) { reply(@"wait"); return; }
        if ([result isKindOfClass:[NSString class]] && [result length] < 32) reply(result);
        else reply(quota ? Snapshot(result) : @"wait");
    }];
}
- (void)webView:(WKWebView *)view decidePolicyForNavigationAction:(WKNavigationAction *)a
        decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    NSURL *url = a.request.URL;
    BOOL valid = Site(url);
    if (a.targetFrame && !a.targetFrame.isMainFrame && [url.absoluteString isEqualToString:@"about:blank"]) valid = YES;
    if (!a.targetFrame && valid && _front && a.navigationType == WKNavigationTypeLinkActivated) [view loadRequest:a.request];
    decide(valid && a.targetFrame ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)v didStartProvisionalNavigation:(WKNavigation *)nav {
    _host.text = v.URL.host ?: _target.host;
    [self event:@"load"];
}
- (void)webView:(WKWebView *)v didCommitNavigation:(WKNavigation *)nav { _host.text = v.URL.host; }
- (void)webView:(WKWebView *)v didFinishNavigation:(WKNavigation *)nav {
    _host.text = v.URL.host;
    if (!_closed) self.notify(@{@"op":@"loaded",@"id":_number,@"balanceURL":@(_supportsBalance)});
}
- (void)webView:(WKWebView *)v didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)err {
    if (err.code != NSURLErrorCancelled) [self event:@"network"];
}
- (void)webView:(WKWebView *)v didFailNavigation:(WKNavigation *)nav withError:(NSError *)err {
    if (err.code != NSURLErrorCancelled) [self event:@"network"];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)v { [self event:@"network"]; }
@end

@interface SQController : UIViewController <WKNavigationDelegate, WKScriptMessageHandler>
@property(nonatomic,strong) WKWebView *home;
@property(nonatomic,strong) NSMutableDictionary *panels;
@property(nonatomic,strong) SQAccount *account;
@property(nonatomic,strong) SQStudio *studio;
@property(nonatomic,copy) NSString *checker, *reader;
@property(nonatomic) BOOL active, ready;
- (void)send:(NSDictionary *)event;
@end

@implementation SQController
- (void)viewDidLoad {
    [super viewDidLoad];
    self.overrideUserInterfaceStyle = UIUserInterfaceStyleLight;
    self.view.backgroundColor = [UIColor colorWithRed:0.969 green:0.973 blue:0.961 alpha:1];
    _panels = [NSMutableDictionary dictionary];
    _account = [SQAccount new];
    __weak SQController *owner = self;
    _account.notify = ^(NSDictionary *event) { [owner send:event]; };
    _studio = [SQStudio new];
    _studio.notify = _account.notify;
    _checker = [NSString stringWithFormat:@"(function(u,l,a,p){return %@(u,l,a,%@,p);})",
                Text(@"assets",@"checkin.js"),Text(@"assets",@"direct.js")];
    _reader = Text(@"assets",@"balance.js");
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    [config.userContentController addScriptMessageHandler:self name:@"shiqian"];
    _home = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
    _home.navigationDelegate = self;
    _home.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    _home.scrollView.bounces = NO;
    [self.view addSubview:_home];
    [self loadDashboard];
}
- (void)loadDashboard {
    _ready = NO;
    NSString *html = Text(@"assets",@"index.html");
    NSString *style = [NSString stringWithFormat:@"<style>%@\n%@</style>", Text(@"assets",@"style.css"),Text(@"Web",@"ios.css")];
    html = [html stringByReplacingOccurrencesOfString:@"<link rel=\"stylesheet\" href=\"style.css\">" withString:style];
    html = [html stringByReplacingOccurrencesOfString:@"<script defer src=\"art.js\"></script>" withString:@""];
    html = [html stringByReplacingOccurrencesOfString:@"<script defer src=\"dashboard.js\"></script>" withString:@""];
    html = [html stringByReplacingOccurrencesOfString:@"<script defer src=\"studio.js\"></script>" withString:@""];
    [_home loadHTMLString:html baseURL:nil];
}
- (void)viewDidLayoutSubviews {
    [super viewDidLayoutSubviews];
    UIEdgeInsets i = self.view.safeAreaInsets;
    CGSize s = self.view.bounds.size;
    CGRect frame = CGRectMake(i.left,i.top,s.width-i.left-i.right,s.height-i.top-i.bottom);
    _home.frame = frame;
    for (SQPanel *p in _panels.allValues) p.frame = frame;
}
- (void)webView:(WKWebView *)view decidePolicyForNavigationAction:(WKNavigationAction *)a
        decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    decide(!_ready && (!a.request.URL || [a.request.URL.absoluteString isEqualToString:@"about:blank"]) && a.targetFrame.isMainFrame ?
           WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)v didFinishNavigation:(WKNavigation *)nav {
    NSDictionary *seed = @{@"active":@(_active),@"saved":[[NSUserDefaults standardUserDefaults] stringForKey:@"dashboard"] ?: @"",
                           @"studio":[[NSUserDefaults standardUserDefaults] stringForKey:@"studio"] ?: @"",
                           @"aiKeys":[_studio keyBases],@"account":[_account state]};
    NSString *source = [NSString stringWithFormat:@"%@(%@,function(localStorage){\n%@\n%@\n%@\n});",
                        Text(@"Web",@"ios.js"),JSON(seed),Text(@"assets",@"art.js"),Text(@"assets",@"dashboard.js"),
                        Text(@"assets",@"studio.js")];
    [_home evaluateJavaScript:source completionHandler:^(id result,NSError *error) {
        if (error) {
            UILabel *v = Label(15); v.text = @"拾签首页未载入，请重新打开应用"; v.frame = self.home.frame;
            [self.view addSubview:v];
        } else {
            self.ready = YES;
            [self send:@{@"op":@"foreground",@"active":@(self.active),@"account":[self.account state]}];
#if TARGET_OS_SIMULATOR && defined(SQ_SMOKE)
            // Only the offline Simulator build produces the CI readiness marker.
            [self.home evaluateJavaScript:
                @"(()=>{const q=s=>document.querySelector(s);"
                 "if(document.querySelectorAll('#rows .item').length!==8||!window.Studio||q('#updates').hidden)return false;"
                 "q('.agent-profiles').click();if(q('#sheetTitle').textContent!=='多账号管理')return false;"
                 "window.closeSheet();q('#aiCenter').click();if(q('#sheetTitle').textContent!=='AI 连通测试')return false;"
                 "window.closeSheet();q('#balances').click();const n=document.querySelectorAll('.balance-item').length;"
                 "window.closeSheet();return n===8;})()"
              completionHandler:^(id ok,NSError *problem) {
                if (!problem && [ok boolValue]) {
                    NSString *marker=[NSHomeDirectory() stringByAppendingPathComponent:@"Documents/ready.txt"];
                    [@"ready" writeToFile:marker atomically:YES encoding:NSUTF8StringEncoding error:NULL];
                }
            }];
#endif
        }
    }];
}
- (void)send:(NSDictionary *)event {
    [_home evaluateJavaScript:[NSString stringWithFormat:@"window.iosEvent(%@)",JSON(event)] completionHandler:nil];
}
- (void)close:(NSNumber *)key {
    SQPanel *p = _panels[key];
    if (!p) return;
    p.closed = YES; p.web.navigationDelegate = nil; p.web.UIDelegate = nil;
    [p.web stopLoading]; [p removeFromSuperview]; [_panels removeObjectForKey:key];
}
- (void)clear {
    [_account cancel:nil];
    for (NSNumber *key in _panels.allKeys) [self close:key];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)v {
    [_studio reset]; [self clear]; [self loadDashboard];
}
- (void)userContentController:(WKUserContentController *)c didReceiveScriptMessage:(WKScriptMessage *)m {
    if (m.webView != _home || !m.frameInfo.isMainFrame || ![m.body isKindOfClass:[NSDictionary class]]) return;
    NSDictionary *d = m.body;
    NSString *op = d[@"op"];
    NSNumber *key = d[@"id"];
    if ([op hasPrefix:@"ai"] || [op hasPrefix:@"ios"]) {
        [_studio handle:d owner:self];
        return;
    }
    if ([op isEqualToString:@"save"]) {
        NSString *value = d[@"value"];
        BOOL valid = [value isKindOfClass:[NSString class]] && value.length <= 4000000;
        if (valid) [[NSUserDefaults standardUserDefaults] setObject:value forKey:
                    [d[@"key"] isEqual:@"shiqian.studio.v1"] ? @"studio" : @"dashboard"];
        [self send:@{@"op":@"saved",@"serial":d[@"serial"],@"ok":@(valid)}];
        return;
    }
    if ([op isEqualToString:@"cancel"]) { [self clear]; return; }
    if ([op isEqualToString:@"configure"]) {
        if (_active && !_panels.count && SQAgent(d[@"page"])) [_account configure:d[@"page"] owner:self];
        return;
    }
    if ([op isEqualToString:@"forget"]) { [_account forget:d[@"page"]]; return; }
    if (![key isKindOfClass:[NSNumber class]]) return;
    SQPanel *p = _panels[key];
    if ([op isEqualToString:@"login"]) {
        if (_active && [d[@"url"] isEqualToString:[_account state][@"page"]]) [_account login:d[@"url"] number:key];
        else [self send:@{@"op":@"agentResult",@"id":key,@"status":@"needsRelogin"}];
    } else if ([op isEqualToString:@"open"]) {
        NSString *mode = d[@"mode"], *u = d[@"url"];
        if (p || _panels.count >= 3 || !Site([NSURL URLWithString:u]) || u.length>1500 ||
            ([mode hasPrefix:@"balance"] && !HasBalance(u)) ||
            ![@[@"auto",@"batch",@"single",@"balance",@"balanceView",@"review",@"assist"] containsObject:mode]) {
            [self send:@{@"op":@"failed",@"id":key}]; return;
        }
        p = [SQPanel new]; _panels[key] = p; p.owner = self;
        __weak SQController *owner = self;
        p.notify = ^(NSDictionary *event){ [owner send:event]; };
        [p open:d]; p.frame = _home.frame;
        p.accessibilityElementsHidden = !p.front;
        if (p.front) [self.view addSubview:p]; else [self.view insertSubview:p belowSubview:_home];
        [p reloadTarget];
    } else if ([op isEqualToString:@"close"]) {
        [_account cancel:key]; [self close:key];
    } else if ([op isEqualToString:@"read"]) {
        if (_active) [p read:d check:_checker balance:_reader];
        else [self send:@{@"op":@"reply",@"id":key,@"ticket":d[@"ticket"],@"value":@"wait"}];
    } else if ([op isEqualToString:@"reveal"] && p) {
        p.front = YES; p.accessibilityElementsHidden = NO; [self.view bringSubviewToFront:p];
    } else if ([op isEqualToString:@"controls"] && p) {
        p.hint.text = d[@"hint"];
        p.action.enabled = [d[@"enabled"] boolValue];
        [p.action setTitle:d[@"action"] forState:UIControlStateNormal];
    } else if ([op isEqualToString:@"reload"]) [p reloadTarget];
}
@end

@interface SQScene : UIResponder <UIWindowSceneDelegate>
@property(nonatomic,strong) UIWindow *window;
@property(nonatomic,strong) SQController *root;
@property(nonatomic,strong) UIView *cover;
@end
@implementation SQScene
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
    _window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    _root = [SQController new]; _window.rootViewController = _root;
    [_window makeKeyAndVisible];
}
- (void)sceneDidBecomeActive:(UIScene *)scene {
    [_cover removeFromSuperview]; _cover = nil;
    _root.active = YES;
    if (_root.ready) [_root send:@{@"op":@"foreground",@"active":@YES,@"account":[_root.account state]}];
}
- (void)sceneWillResignActive:(UIScene *)scene {
    _root.active = NO;
    if (_root.ready) [_root send:@{@"op":@"foreground",@"active":@NO}];
    if (!_cover) {
        _cover = [[UIView alloc] initWithFrame:_window.bounds];
        _cover.backgroundColor = Green(); [_window addSubview:_cover];
    }
}
- (void)sceneDidDisconnect:(UIScene *)scene {
    [_root.studio reset];
    [_root clear];
    [_root.home.configuration.userContentController removeScriptMessageHandlerForName:@"shiqian"];
}
@end

@interface SQApp : UIResponder <UIApplicationDelegate>
@end
@implementation SQApp
@end
int main(int argc, char **argv) {
    @autoreleasepool { return UIApplicationMain(argc,argv,nil,NSStringFromClass([SQApp class])); }
}
