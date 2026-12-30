# 拾签 iOS 1.4.1 Beta 1

**这是 iPhone 测试版，最低目标为 iOS 16。** [测试版发布页](https://github.com/DALAODAN123/shiqian/releases/tag/ios-v1.4.1-beta.1) 提供 Xcode 工程、未签名 IPA 和浏览器演示。真机安装需要有效的 [Apple 代码签名](https://support.apple.com/guide/security-pdf/app-code-signing-process-sec7c917bf14/web) 和相应配置。未签名 IPA 不能直接安装。本项目未通过 TestFlight 或 App Store 发布。

## 不用 iPhone 也能试

本分支在原有七站之外加入了 AnyRouter 个人资料页签到与查额。运行下方的预览生成命令，打开 `dist/Shiqian-iOS-preview.html` 即可查看八站版本，演示进度从 2/8 变为 6/8，完成两项手动操作后为 8/8。在本地生成的八站预览中，还可以直接试两种操作。

- 点「查看额度」→「可重试」，页面只显示星驰公益。切换金额显示时筛选保留。点「只重试失败」后返回全部八站，其他站点保留原读数。
- 点「AI 连通测试」→「离线示例 · 三个模型」→「一键测试」，试用按耗时排序、筛选返回名称差异和重试单条失败。示例只在预览页内模拟，不会连接服务。刷新页面可从头体验。

以下下载链接和真机说明对应已发布的七站 Beta 1。

下载 [离线交互预览](https://github.com/DALAODAN123/shiqian/releases/download/ios-v1.4.1-beta.1/Shiqian-iOS-preview.html)，保存后用 Chrome 或 Edge 打开。无需启动本地服务，也不用输入账号或 API Key。演示使用虚拟数据，不会请求真实站点。

1. 点「一键签到」，进度从 2/7 变为 5/7。在结果里依次模拟验证和重登，完成后可以看到 7/7。
2. 点「查看额度」刷新七站余额，或用「签到记录」查看当日结果。
3. 点「AI 连通测试」新建配置，设置模拟密钥，拉取并选择模型，点「一键测试」查看模拟回复和本轮历史。点「重新演示」恢复起点。

## 真机版功能

- **一键签到**　包括星驰公益、casa、OmniAI、OpenMinds、freegg、AgentRouter 和 ChatflowsAI。首次使用需在应用内登录。点「一键签到」并保持前台，最多同时检查三站，登录和验证留在结果页处理。每日首开签到仅在打开或切回应用时运行。
- **额度和记录**　读取当前网页账号的余额。freegg 的访问奖励需在站内确认，ChatflowsAI 每轮按北京时间中午 12 点重置。签到资料与安卓端各自保存在本机。
- **AgentRouter 多账号**　按域名记录昵称、登录方式和重登时间。同域名共用网页会话，换号需自己在站内退出再登录。查余额后请先核对账号再保存。自动重登默认关闭，需在原生窗口单独开启。两个固定域名不会互相转交密码，自动重登仍限一个账号，每天最多一次。
- **AI 批量测试**　支持 Chat Completions 和 Responses、模型列表、自定义提示词、并发 1 至 5、停止、失败重试和每项配置最近 100 条本地记录。API Key 仅在原生窗口输入，保存在本机钥匙串，绑定配置和 HTTPS 服务地址。运行前请核对地址和请求数量，已发出的请求可能计费。请勿在提示词中填写敏感信息。
- **版本更新**　点首页「版本更新」检查本仓库的 iOS Beta，点顶部提示打开 GitHub 发布页。iOS 版不会下载安卓安装包或自动替换手机上的应用。

## 在 Mac 上构建

完整解压工程包，保留 `ios` 和 `app` 两个同级目录。用 Xcode 打开 `ios/Shiqian.xcodeproj`，选择 Shiqian 方案和 iPhone 模拟器，点 Run。连接个人 iPhone 时，在 Signing & Capabilities 中选择自己的 Team，需要时更换唯一的 Bundle Identifier。详见 [Apple 运行指引](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)。

工程直接复用 `app/src/main/assets`。在项目根目录运行以下命令可以检查模拟器构建和生成未签名设备包。

```sh
xcodebuild -project ios/Shiqian.xcodeproj -scheme Shiqian -configuration Debug -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
bash ios/Tools/build-device.sh
```

生成演示和运行离线测试需要 Python 3.10+、Node.js 22 和 Playwright WebKit。

```sh
python3 ios/Tools/preview.py
node ios/Tests/run-webkit.cjs
```

## 参与测试

本仓库的[八站版本 3ccb994](https://github.com/sstxww/shiqian/commit/3ccb994f658a3c07140b2bae01502bd03a146278) 通过了 [Xcode 26.6 设备构建和 iPhone 模拟器启动检查](https://github.com/sstxww/shiqian/actions/runs/52657302544)。模拟器进入首页，显示 8 个站点。已核对未签名 IPA 的 SHA-256 和 10 个网页资源。共享页面和 iOS 交互的 133 组离线用例在 Chrome、WebKit 上分别通过。

以下结果对应上游已发布的七站 Beta 1。

[Xcode 16.4 构建与模拟器检查](https://github.com/DALAODAN123/shiqian/actions/runs/49109977972) 已通过。模拟器验证了应用启动、七个预设站点、多账号管理、AI 测试入口和额度列表。另有 72 组 WebKit 离线用例通过。[查看 iPhone 模拟器截图](https://github.com/DALAODAN123/shiqian/releases/download/ios-v1.4.1-beta.1/Shiqian-iOS-1.4.1-beta.1-simulator.png)。

真机安装、钥匙串持久化、第三方登录和真实站点发放仍需验证，未用真实密钥运行付费测试。欢迎在 [Issues](https://github.com/DALAODAN123/shiqian/issues) 反馈系统版本、具体站点和复现步骤，也欢迎提交 [PR](https://github.com/DALAODAN123/shiqian/pulls)。请移除截图中的账号信息、密钥和令牌。

感谢 [@sstxww](https://github.com/sstxww) 在 [PR #2](https://github.com/DALAODAN123/shiqian/pull/2) 贡献的安卓更新、多账号及 AI 测试功能，iOS 在此基础上做了平台适配。
