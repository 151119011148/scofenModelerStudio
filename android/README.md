# Scofen Modeler Studio 安卓客户端

包名为 `com.scofen.modeler`，最低 Android 8.0（API 26），需要支持现代 JavaScript 和 CSS 的新版 Android System WebView。应用内置网页版发布资源，使用现有 Modeler 账号和在线项目。它没有在手机上运行 Java 后端，也没有内置账号口令。

目前服务器入口使用未加密的 HTTP 和 WS。请在可信网络使用。切换到 HTTPS 时，同时更新 MainActivity 的 ORIGIN、CSP 中的 WebSocket 协议和 network_security_config.xml 中的明文例外。

## 构建

在仓库根目录使用 Windows PowerShell 7、JDK 17、Android SDK Platform 36 和 Build Tools 36.0.0。脚本默认使用 ANDROID_HOME 或 ANDROID_SDK_ROOT。如果平台与工具分别解压，可以传入 -PlatformJar 和 -BuildTools 两个路径。

```powershell
# 使用已有的子路径发布资源。前端源码有变动时先在 frontend 执行 npm run build:subpath。
./android/build-apk.ps1
```

安装包在 android/target/ 下。首次创建全新应用签名时才使用 -InitializeSigningKey。升级包必须沿用原证书并递增 AndroidManifest.xml 的 versionCode。签名文件保存在当前用户的 %LOCALAPPDATA%\ScofenModelerStudio\Signing，口令由 Windows DPAPI 保护。请在更换账号或机器之前妥善备份签名材料和可恢复的口令，不要提交到仓库。

## 前端冒烟测试

需要已有的 scofen-web/target/scofen-server.jar、Node.js 22+ 和 Chrome。测试将解包 APK，在临时本地内存项目上模拟触屏操作，并模拟系统保存窗口的消息通道。此测试不验证真机安装、WebView 原生回调或生产账号。

```powershell
$env:SCOFEN_SHOTS = Join-Path (Resolve-Path android/target) ([guid]::NewGuid().ToString())
$env:SCOFEN_TEST_STATIC = Join-Path $env:SCOFEN_SHOTS 'assets/web'
$version = ([xml](Get-Content -Raw android/src/main/AndroidManifest.xml)).manifest.versionName
$apk = (Get-Item "android/target/ScofenModelerStudio-$version.apk").FullName
[System.IO.Compression.ZipFile]::ExtractToDirectory($apk, $env:SCOFEN_SHOTS)
node tools/verify/run-engineering-suite.cjs android/smoke.mjs
```
