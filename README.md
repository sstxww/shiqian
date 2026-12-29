# 拾签 Android 1.4.6

[本仓库的安卓发布页](https://github.com/sstxww/shiqian/releases) · [上游项目](https://github.com/DALAODAN123/shiqian)

这是当前源码版本。手机自动更新只跟随本仓库的正式发布，推送代码不会触发升级。

## 1.4.6 升级与共存

- 手机里显示「拾签·Any」的用户请用 `Shiqian-Any-1.4.6.apk`，本仓库普通版「拾签」请用 `Shiqian-1.4.6.apk`。两种应用独立保留账号、设置和记录。升级时直接覆盖原来的同签名应用，请勿先卸载。
- 两种应用从 1.4.6 起分别匹配自己的更新附件。正式发布页缺少对应文件时会提示，不会下载另一种安装包。旧版「拾签·Any」需要先手动升级一次。

## 1.4.5 使用变化

- 签到接口和网页按钮都先在本机保存待确认记录。页面跳转、跨签到周期或按钮变化时，不再执行上次准备的点击。核对失败、站点暂停、显示满额或撤销手动记录时，原有待确认状态继续保留。
- 查额时遇到多行金额、隐藏的旧值或加载占位符，保留原读数和时间，首页标注「上次」。登录过期仍清除旧金额。
- AgentRouter 账号列表读取失败时保留本地档案和独立窗口。进入「多账号」点「重新读取」即可重新核对。
- AI 批量测试可暂停和继续发送。支持按请求或返回的模型名、提示词名称、HTTP 状态搜索结果，筛选失败或名称不一致的记录。

### JarvisAI 浮动签到奖励

在「添加站点」或「编辑站点」中填写 [JarvisAI 福利页](https://jarvisai.to/custom/perks)，点「匹配当天奖励金额」再保存。这样按钮文字为 `签到领取`，可匹配 `签到领取 $300`、`签到领取 $320` 等当天金额。仅在此站点的福利页生效。存在多个候选按钮时不自动点击。已填的完整金额仍按原文字精确匹配，不会自动改写。

### AnyRouter

第八个预设站点 [AnyRouter](https://anyrouter.top/profile) 支持单站签到、一键签到、每日首开签到和查询余额。

1. 首次点「AnyRouter」在拾签里登录。若登录后停在控制台，点「回签到页」。
2. 点底部「检查并签到」。拾签只操作个人资料内「每日签到」卡片的「立即签到」，根据当天按钮的「已签到」状态记录结果。遇到人机验证请在页面内完成。
3. 开启「每日首开签到」后，次日起每天首次打开或返回拾签时自动处理。完全关闭应用时不会在后台运行。登录过期需重新登录。
4. 「查看额度」读取个人资料页当前余额，不会提交签到。原有同域名站点会保留。如使用了其他路径，请编辑站点改为上面的个人资料地址并清空自定义按钮文字。

**升级提示**　普通版的应用标识为 `cn.shijian.shiqian`，独立版为 `cn.shijian.shiqian.any`，版本号 13，最低 Android 7.0。上游同包名使用不同签名，无法直接覆盖。若要保留上游应用，请选独立版。

## iPhone 测试版

[拾签 iOS 1.4.1 Beta 1](https://github.com/DALAODAN123/shiqian/releases/tag/ios-v1.4.1-beta.1) · [离线交互预览](https://github.com/DALAODAN123/shiqian/releases/download/ios-v1.4.1-beta.1/Shiqian-iOS-preview.html) · [构建与测试说明](ios/README.md)

适配 iOS 16 及以上版本。以上链接为已发布的七站 Beta 1，本分支的 iOS 工程与本地演示已经加入 AnyRouter。iOS 版只检查测试版更新，需手动签名安装。**IPA 未签名，暂未在真实 iPhone 上验证**。电脑上可以打开 HTML 预览，用模拟数据试用。

## 贡献者

<a href="https://github.com/sstxww"><img src="https://avatars.githubusercontent.com/u/131292011?v=4" alt="sstxww" width="48" height="48"></a>

感谢 [@sstxww](https://github.com/sstxww) 通过 [PR #2](https://github.com/DALAODAN123/shiqian/pull/2) 贡献应用内更新、AgentRouter 多账号管理和 AI 批量连通测试。

欢迎提交 [Issue](https://github.com/DALAODAN123/shiqian/issues) 和 [Pull Request](https://github.com/DALAODAN123/shiqian/pulls)。反馈时请注明版本、系统、站点和复现步骤，遮住账号、令牌和 API Key。请勿提交签名文件或个人登录数据。

## 安卓版本更新

在首页向下滑，点「每日首开签到」下方的「版本更新」。

- 默认开启「自动检查并下载新版」。打开或返回拾签时检查 [GitHub 最新正式版](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)，成功后间隔 6 小时再查。可使用移动数据。关闭后仍可点「检查更新」。应用完全关闭时不会定时唤醒。
- 下载完成后首页顶部会出现更新提示。点击后可查看发布说明并安装。首次安装可能需要在系统设置中允许拾签安装应用。更新会关闭拾签。
- Android 12 及以上可选择开启「允许自动安装」，默认关闭。授权后，自动检查下载完成或下次回到首页时，若首页位于顶部、没有弹层、签到和 AI 测试均空闲，拾签会尝试自动安装。[Android 仍可能要求确认](https://developer.android.com/reference/android/content/pm/PackageInstaller.SessionParams#setRequireUserAction(int))。取消后可在更新页手动重试。旧系统需要手动确认。
- 检查更新只访问公开的 GitHub 版本信息和安装包，不需要 GitHub 账号。下载时校验大小和 SHA-256。放入应用私有缓存前和交给系统安装前，都会核对包名、签名、版本名称和递增的版本号。

### 发布后续版本

1. 在 `app/src/main/AndroidManifest.xml` 递增 `versionCode` 和 `versionName`，版本名称使用三段数字。保留本机 `.local/signing`，执行 `.\build.ps1` 构建同签名 APK，并对照上一版检查证书。
2. 如需同时提供独立版，使用同一签名执行 `.\build.ps1 -SideBySide`。两次构建的输出文件名不同，不会互相覆盖。
3. 将对应源码推送到 `main`。在 `sstxww/shiqian` 创建指向该提交的正式 Release，标签为 `vX.Y.Z`，普通版附件为 `Shiqian-X.Y.Z.apk`，独立版附件为 `Shiqian-Any-X.Y.Z.apk`，标记为 Latest。请勿上传签名文件或离线测试包。
4. 检查 [公开版本信息](https://api.github.com/repos/sstxww/shiqian/releases/latest) 中附件的文件名及 SHA-256。仅推送代码、草稿和预发布版都不会触发升级。

## AgentRouter 多账号

- 首页点 AgentRouter 下方的「自动重登设置」，查看每个账号的脱敏名称、密码保存状态、开关、上次成功重登时间和今日结果。进入该账号的「重登设置」可查看完整用户名，密码始终不回填。留空会保留原密码。关闭「参与自动重登」后点「保存设置」，登录资料仍保留。
- 点「添加自动重登账号」逐个绑定本人有权使用的邮箱或用户名。已经在「多账号」里建过邮箱档案的，直接点该档案的「绑定重登」。已有 1.4.1 绑定会沿用原来的资料和档案关联。GitHub、LinuxDO 等第三方登录仍需手动操作。
- 点首页「一键签到」，或在重登设置里点「一键重登」。本轮按顺序处理已开启且今天尚可尝试的账号，跳过已完成、已关闭和暂停的账号。遇到个人验证会先处理下一个，在结果页集中列出。站点明确限流时，当天暂停后续自动重登。
- 已保存表示本机存在登录资料。登录成功但未确认奖励时显示「已重登 · 奖励待确认」，只有明确收到签到确认才显示「已签到」。首页按站点计数，账号结果分别记录。

- 点账号的「去重登」，在官网核对身份。如需切换，请在站点内退出旧账号，使用对应方式完成登录。回到原域名后点「我已重新登录」并确认。应用会记录该账号最近重登时间和今日状态。奖励以站点实际发放为准，首页仍按站点计数。
### 账号独立查额

1. 升级到安卓 1.4.3 后，点「AgentRouter → 多账号」，分别点 A、B 的「查额度」。首次在各自的窗口登录对应账号，点「刷新额度」，核对账号后点「确认保存到此账号」。旧版的共享网页登录和旧额度不会被复制到各个账号，原有自动重登设置、档案和签到记录保留。
2. 此后可用「一键查额度」或「查看额度 → 刷新全部额度」一起查询已核对的窗口。每个账号单独显示金额和时间。未核对的账号会提示登录，登录过期后需单独重新核对。查额度不会触发密码重登。
3. 「去重登」和「查额度」使用同一账号的专属窗口。手动重登后需重新核对余额归属。若在 B 的窗口登录了 A，点 B 的「重置窗口」，再登录 B。重置只清除该窗口和对应的余额，不删除自动重登设置。
4. 使用 [AndroidX WebKit 的多配置功能](https://developer.android.com/reference/androidx/webkit/WebViewCompat)。若系统 WebView 不支持，应用会提示更新，不会把其他窗口的数据填入当前账号。删除账号或移除站点时原窗口会停用，已加载的窗口数据在下次冷启动时清理。

## AI 连通测试

1. 从首页「AI 连通测试」或站点菜单进入，点「新建测试配置」。每份配置可选关联一个账号，独立保存接口、模型和提示词。填 HTTPS Base URL，例如 `https://example.com/v1`，可包含网关路径，末尾缺少 `/v1` 时会自动补上。超时默认为 60 秒，可设 1–600 秒。并发默认为 2，可设 1–5。
2. 保存后点「设置 API Key」，核对原生弹窗中的地址并填写密钥。密钥由 Android Keystore 和 AES-GCM 加密，绑定配置和地址。更换地址会清除原密钥、模型缓存与选择。请求不会跟随重定向。只使用自己有权限的接口和模型。
3. 点「拉取模型」读取 `/v1/models`，或在「选择模型」中手动添加模型 ID。全选、反选和清空作用于搜索结果。模型列表、拉取时间和勾选状态会保留。
4. 默认勾选 `hello` 和糖果题，可新增、编辑、删除或恢复默认提示词。「单测」对一个模型发送勾选的提示词。「一键测试」会按模型数乘提示词数显示请求量，点击后开始发送。测试可能消耗额度，签到不会自动触发测试。停止后，已发出的请求仍可能计费。
5. 支持非流式 Chat Completions（`/v1/chat/completions`）和 Responses（`/v1/responses`）。展开结果查看原始回复、请求和返回的模型名、耗时、HTTP 状态与可用的 Token 用量。返回名缺失时显示「未提供」，名称差异只做提示，不能证明后端模型身份。应用不自动评分。单次响应上限为 2 MB。
6. 点「暂停发送」后，进行中的请求会继续接收结果。关闭弹层后，点首页「AI 连通测试」可返回并继续发送。点「停止」会结束本轮，不自动重发。暂停只在应用进程存活时有效。
7. 可重试单条记录，或先搜索和筛选，再点「重试失败」。按钮显示将发送的请求数，仅包括当前筛选结果中地址和协议仍匹配的失败记录。每份配置独立保留最近 100 条测试记录，可在「测试记录」中清空。提示词和回复按普通应用数据保存，请勿在其中填写密钥或敏感信息。

## freegg 余额

在「查看额度」里点 freegg 右侧的刷新图标即可重新读取余额。若提示需要登录，点站名在拾签里登录，然后点「刷新额度」。1.3.2 兼容仪表盘中「剩余额度」旁边显示账户状态的布局，读取下一行金额。金额仍在加载或多个读数不一致时，保留上次读数和时间，不使用旁边的消耗金额。

## AgentRouter 地址、查额与重登

1.3.0 只识别完整的默认登录网址，手动填写首页或备用地址会导致额度列表缺项。1.3.1 按 HTTPS 域名识别 agentrouter.org 和 ps.air-outer.com。已添加的首页、控制台地址和旧按钮文字均可继续保留。

- 首页的 AgentRouter 站点下方有「自动重登设置」和「一键查额度」。尚未添加账号档案时，按钮为「查本站额度」。
- 「查本站额度」打开当前域名的网页账户。首次需要在拾签里完成网页登录，再点「刷新额度」。单独查额不会使用自动重登的密码。
- 要切换域名，点站点右侧「⋯」→「选择 AgentRouter 地址」。若已删除站点，可从「查看额度」→「添加 AgentRouter」恢复。
- 两个入口各自读取网页余额。自动重登账号分别绑定到指定域名，切换地址不会迁移密码或余额。请先确认信任设置窗口中显示的域名，再输入对应账号。页面外观相同不代表能验证两个地址由同一方运营。

## ChatflowsAI 与剩余额度

- 原来手动添加的 [ChatflowsAI 每日签到](https://ai.chatflowsai.com/custom/daily-checkin) 会沿用已有站名和记录。首次升级会修正末尾的中文句号，并将常见的手填签到文字切换为自动识别。没有添加过该域名时会补上预设，以后主动移除不会再自动添加。若之前填了其他自定义路径，可编辑为上面的链接，清空按钮文字。
- ChatflowsAI 每轮从北京时间 12:00 开始，次日中午前依然属于同一轮。开启「每日首开签到」后，中午重置后第一次打开或返回应用时只补跑需要检查的站点。
- 首页点「查看额度」→「刷新全部额度」可更新八个内置站点的网页账户余额，点行末图标可以单独刷新，点站名打开网页。成功后首页显示金额与上次读取时间，点「隐藏金额」可在首页和额度列表同时隐藏。各站额度独立显示。OpenMinds 在站点提供分项时显示每日和永久两部分。
- 刷新额度不会主动提交签到、自动重登或改动签到进度。访问 freegg 仪表盘可能触发站点自己的访问奖励。AgentRouter 显示的是拾签内网页登录的账号，可能与自动重登账号不同。若提示需登录，点站名完成登录后再点「刷新额度」。
- 余额和时间保存在手机上。网络异常时仍可在额度页查看上次数据，登录过期后清除该站的旧金额。签到成功后会尝试读取最新余额，余额查询失败不影响已确认的签到。

1.3.0 版界面示例（模拟数据）　[额度页](https://github.com/DALAODAN123/shiqian/releases/download/v1.3.0/shiqian-1.3.0-balance.png) · [首页](https://github.com/DALAODAN123/shiqian/releases/download/v1.3.0/shiqian-1.3.0-home.png) · [签到结果](https://github.com/DALAODAN123/shiqian/releases/download/v1.3.0/shiqian-1.3.0-result.png)

## 第一次使用

1. 若要启用 AgentRouter 的邮箱或用户名重登，点该站下方「自动重登设置」→「添加自动重登账号」，只在手机的原生设置窗口中输入自己的账号和密码，点「保存账号」。不启用时仍可在站点内手动重登。
2. 点「一键签到」并保持拾签在前台。最多同时检查三个站点。首次使用时，其他七站需要在拾签内登录。未登录、需验证或超时的站点会留在「签到结果」里，其余站点继续处理。可以单点一个站，或选「依次处理登录与验证」。关掉清单后可以从首页「查看结果」重新进入。
3. 在站点原页完成登录或验证，返回签到页后拾签会继续。若站点跳到其他页面，点「回签到页」。「跳过」进入下一站，「停止」结束本轮处理。提交后才出现验证时，拾签会提示核对结果，当天再次批量运行会跳过尚待确认的提交。
4. 打开「每日首开签到」后，从次日开始，每天第一次打开或切回应用时检查已登录的站点和已启用自动重登的 AgentRouter。跨日按北京时间计算。应用关闭时不会启动后台任务。

## 八站规则

| 站点 | 入口与动作 | 进度记录 |
| --- | --- | --- |
| AnyRouter | [个人资料](https://anyrouter.top/profile)中使用站点自己的签到按钮 | 仅核对当天状态，忽略日历中的往日记录 |
| 星驰公益 | 从[仪表盘](https://xingchiapi.com/dashboard)调用站点客户端的每日签到接口 | 核对当天领取状态，兼容原签到卡片 |
| casa（大肥鱼） | 从[兑换页](https://apikey.casa/redeem)查询今日奖励，符合条件时提交签到 | 核对当天签到状态，奖励未开放就停止 |
| OmniAI | 调用[每日签到](https://sub.omniai.cc/custom/daily-checkin)日历面板的状态和签到接口 | 核对领取金额或当天已签状态 |
| OpenMinds | 从[每日领取](https://openminds.one/custom/claim)面板查询每日额度，只领当天的可补余额 | 提交前显示满额可在使用额度后再试。已有待确认提交时只核对，保留邀请奖励 |
| ChatflowsAI | 从[每日签到](https://ai.chatflowsai.com/custom/daily-checkin)读取内嵌面板状态，符合条件时提交 | 按北京时间中午 12 点分轮，已签或重复提示时核对本轮状态 |
| freegg | [仪表盘](https://freegg.app/dashboard/)加载后检查登录后的用量标题 | 标为「已访问」，补贴到账需在站内确认 |
| AgentRouter | 可选[邮箱或用户名登录](https://agentrouter.org/login)，支持一键签到、每日首开及点「一键重登」单独运行 | 登录响应明确确认签到时显示「自动重登 · 已签到」。仅登录成功则显示「已重登 · 奖励待确认」 |

首页数字统计今天已处理的站点。点「签到记录」可以查看每次状态变化。站点菜单支持编辑、移除和手动记录，手动记录可当日撤销。AgentRouter 按域名和账号档案分别保存网页登录。同一部手机上的系统浏览器与本应用分别维护登录状态。

## 自动重登与本机数据

自动重登只对内置的 AgentRouter 登录页开放，默认关闭。仅在你自己控制的手机上开启。该功能使用 [Android Keystore](https://developer.android.com/privacy-and-security/keystore) 的密钥和 AES-GCM 分别加密保存每个账号的登录资料。开启后，使用这台已解锁手机的人可以在拾签里触发登录，无需每次确认。密码不会进入首页、网页脚本或签到历史。

每次登录前先检查站点是否要求验证。同一邮箱或用户名每天最多自动提交一次，按北京时间计算。关闭、删除后重绑或切换域名都会保留当天的尝试限制。站点拒绝登录时暂停，直到你更新设置。验证码、二次验证和第三方登录需要本人处理。自动重登独立于站点浏览窗口，不会替换浏览窗口当前登录的账号。

点已开启的 AgentRouter 站点下方「自动重登设置」→对应账号「重登设置」→「删除登录资料」只会清除该账号的登录资料，档案和历史记录保留。移除整个站点或切换域名会清除原域名下所有账号的登录资料。其他七站由站点自己维护登录状态，过期后在结果清单中处理。

## 参考应用和本版实现

参考用的 base.apk 是「镜站」3.9.31（未包含在仓库中）。静态检查发现主界面位于 assets/design-final.html。第 11311 行的 checkinAll 会按站点建组，最多同时跑六组，同站账号依次处理。第 10808 行的 autoCheckin 会按站点选择签到接口、网页操作或重登流程。需要本人处理的原因随各站结果返回。前台定时器每 20 秒检查一次，页面隐藏后暂停。

拾签独立实现了首页、站点窗口和任务队列。星驰、casa、OmniAI、OpenMinds 和 ChatflowsAI 先在应用内载入站点网页，使用站点自己的客户端查询并提交，仍依赖可用的登录状态和站点前端。首页不会读取站点的 Cookie 或令牌。站点改版导致提交前找不到兼容接口时，会尝试识别网页按钮。指定自定义按钮文字后使用网页模式。

接口提交或网页点击前先在本机记录待确认状态，收到明确回复后更新。提交后超时只核对状态，当天不会自动改走网页再次领取。登录、验证和限流会暂停对应站点。首页保存站点配置及最近 500 条状态变化。站点接口或网页发生变化时，需按实际结果核对适配情况。

- [主界面和应用桥接](app/src/main/java/cn/shijian/shiqian/MainActivity.java)
- [网页窗口与点击流程](app/src/main/java/cn/shijian/shiqian/SitePanel.java)
- [五站接口签到](app/src/main/assets/direct.js)
- [站点余额查询](app/src/main/assets/balance.js)
- [AgentRouter 登录与回执判定](app/src/main/java/cn/shijian/shiqian/AgentLogin.java)
- [本机加密设置](app/src/main/java/cn/shijian/shiqian/AgentAccount.java)
- [签到识别规则](app/src/main/assets/checkin.js)
- [站点列表、批量管理和历史](app/src/main/assets/dashboard.js)
- [多账号与 AI 测试界面](app/src/main/assets/studio.js)
- [版本检查与下载](app/src/main/java/cn/shijian/shiqian/GitHubRelease.java) · [Android 更新安装](app/src/main/java/cn/shijian/shiqian/AppUpdates.java)
- [原生 AI 请求](app/src/main/java/cn/shijian/shiqian/AiClient.java) · [协议解析](app/src/main/java/cn/shijian/shiqian/AiProtocol.java) · [密钥存储](app/src/main/java/cn/shijian/shiqian/AiVault.java)

## 构建与验证

Windows 下使用 JDK 17 或 21、Android SDK Platform 36 和 Build Tools 36.0.0。设置 `JAVA_HOME`，SDK 默认优先使用 `.local/sdk`，其次使用 `%LOCALAPPDATA%/Android/Sdk`。在项目目录执行以下 PowerShell 命令。

~~~powershell
.\build.ps1
.\build.ps1 -SideBySide
python ios/Tools/preview.py
node --test tests/checkin.spec.cjs tests/dashboard.spec.cjs tests/direct.spec.cjs tests/balance.spec.cjs ios/Tests/ios.spec.cjs
node ios/Tests/run-webkit.cjs
~~~

第一次构建会从 Google Maven 下载并校验 AndroidX WebKit 1.12.1 与编译用的注解库，缓存到 `.local/dependencies`。以上测试依赖 Python 3、Node.js、Playwright、Chrome 和 Playwright WebKit。升级时请保留本机 `.local/signing` 文件夹。独立工作区可用 `-SigningRoot` 指向原签名目录。仅将 dist 中的 APK 传到手机。

1.4.6 在 Chrome、WebKit 各通过 100 组离线用例。Android 16 模拟器使用硬件渲染，连续三轮全新安装各通过 138 项检查，包括两种安装包的附件选择和缓存恢复。使用模拟发布数据，没有下载或安装线上更新。普通版 1.4.1、独立版 1.4.4 分别直接覆盖升级后保留各自的手动记录。经 1.4.5 连续升级时也保留了虚拟账号、关联的 AI 配置和自定义站点。未使用真实账号或调用付费 API。

1.4.5 的共享页面和 iOS 交互用例在 Chrome、WebKit 上各通过 100 组，Android 16 模拟器通过 128 项离线检查。软件渲染环境下曾出现首页脚本回调超时。从本仓库 1.4.1 覆盖安装后，预设站点由七个增至八个，手动记录、历史、虚拟账号档案和关联的 AI 配置均保留。未使用真实账号签到或调用付费 AI 服务。

安卓 1.4.4 通过 75 组浏览器离线测试，新增 AnyRouter 卡片、余额与次日首开回归。

安卓 1.4.3 通过 72 组浏览器离线测试和 114 项 Android 16 离线检查。验证了同源两个窗口的模拟余额互不覆盖、重开后保留、按账号刷新和独立重置。尚未用真实账号确认网站授权与余额。

安卓 1.4.2 通过 69 组 Chrome 离线测试和 101 项 Android 14 离线检查。模拟器从 1.4.1 覆盖安装后保留旧账号，可添加第二个虚拟账号并单独暂停。未使用真实账号验证登录和奖励到账。

本仓库的 1.4.1 通过 64 组 Chrome 离线测试和 87 项 Android 14 离线检查。从 1.3.2 覆盖升级后，手动签到进度保留。贡献者在 PR #2 中还报告，在 Android 14 模拟器使用独立签名的测试应用和模拟发布数据，验证安装授权、取消重试、手动确认更新及开启自动安装后重启应用自行更新。

1.4.0 通过 62 组 Chrome 离线测试和 64 项 Android 14 离线检查。测试覆盖账号与额度归属、模型选择与模板保存、并发和取消、重试、100 条历史上限、Keystore、模拟 HTTPS 请求、密钥回显保护和重定向拦截。模拟器由 1.3.2 覆盖安装 1.4.0 后保留了手动记录和首页进度。未使用真实 OAuth 账号或付费 API 验证。

在 Android 14 隔离模拟器中，将 1.3.0 的 AgentRouter 地址改为 `https://ps.air-outer.com` 后，复现了额度列表和重登设置缺失。直接覆盖安装 1.3.1 后，原地址保留，额度列表恢复为七站，首页显示「自动重登设置」和「查本站额度」。此前也验证过从 1.2.0 升级到 1.3.0 时手动添加的 ChatflowsAI 保留原名且没有重复添加。

1.3.2 通过 57 组浏览器离线测试，新增 freegg 状态标签、零余额、小数、加载中和读数冲突等场景。1.3.1 通过 38 项 Android 离线检查，覆盖两种 AgentRouter 地址、登录资料按地址隔离、每日尝试次数、模拟签到和余额读取等。未用真实账号登录或领取，实际发放、网页余额和手机兼容性仍待确认。

开发时可执行下列命令生成独立测试包，在支持多配置 WebView 的 Android 16 模拟器上验证。此包的签名、包名与正式安装包分开，每轮生成新的测试签名。

~~~powershell
.\tests\android\Build-Offline.ps1
# 将独立测试构建输出目录下的 dist/Shiqian-1.4.6.apk 安装到临时模拟器后执行
adb -e shell am instrument -w cn.shijian.shiqian.offline/cn.shijian.shiqian.OfflineChecks
~~~
