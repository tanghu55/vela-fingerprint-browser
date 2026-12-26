# Vela 架构说明

> 本文对应 Vela 当前代码结构，帮助贡献者理解主进程、预加载脚本与渲染进程之间的分工与信任边界。功能层面的介绍请回到 [README](../README.md)。

## 1. 总览

Vela 是一个 Electron 多进程应用：

- **应用界面渲染进程**使用 React 19 + TypeScript + Vite 编写，负责主窗口（工作台、环境管理、代理池、活动日志、设置与更新中心）以及每个环境独立的多标签浏览窗口外壳。它们启用上下文隔离与沙箱，不具备 Node.js 或 Electron API 的直接访问能力。
- **白名单桥**是 preload-chrome.cjs：通过 contextBridge 向主窗口和浏览窗口外壳暴露 window.vela。
- **外网页面容器**是每个标签独立的 WebContentsView。它使用沙箱、关闭 Node 集成，并加载主进程按环境生成的纯指纹预加载脚本（数据目录 preloads/profile-id.cjs），在页面脚本之前改写浏览器 API。
- **主进程**使用 Electron 45.6.2（Chromium 156）与 Node.js 内置模块实现全部能力：本地数据存储、会话与标签管理、请求拦截、指纹生成与预加载、代理测速、备份加解密与应用内更新。
- **共享层** src/shared/ 只包含纯 TypeScript 类型、预设与桥接口定义，同时被主进程、预加载与渲染进程引用。

```text
┌──────────────────── 应用界面（contextIsolation + sandbox） ───────────────────┐
│  主窗口 UI（工作台 / 环境 / 代理池 / 活动 / 设置 / 更新中心）                  │
│  浏览窗口外壳（标签栏、地址栏；98px chrome + 下方 WebContentsView）             │
└───────────────────────────────┬───────────────────────────────────────────────┘
                                │ window.vela（preload-chrome.cjs）
                                │ ipcRenderer.invoke / on（白名单通道）
┌───────────────────────────────▼───────────────────────────────────────────────┐
│                              主进程（main）                                   │
│  index.ts ── IPC 注册 · 窗口 · 状态广播 · 备份编排                             │
│  store.ts ── vela-data.json · safeStorage / 本机密钥                          │
│  browser.ts ── persist:vela-<id> 分区 · WebContentsView 标签 · 拦截 · 预加载  │
│  fingerprints.ts ── 指纹脚本与请求头 · proxy.ts ── 出口探测                    │
│  backup.ts ── scrypt + AES-256-GCM · updater.ts ── 自研更新器                  │
└───────────────────────────────┬───────────────────────────────────────────────┘
                                │ Chromium 网络栈 / 系统能力
                     目标网站 · 代理服务器 · GitHub Releases API
```

## 2. 进程模型与安全边界

| 页面 | 预加载脚本 | 关键 webPreferences | 说明 |
| --- | --- | --- | --- |
| 主窗口（dist/renderer/index.html） | preload-chrome.cjs | contextIsolation: true、sandbox: true、nodeIntegration: false | 应用管理界面；拒绝 window.open，will-navigate 仅允许 file:// |
| 浏览窗口外壳（dist/renderer/browser.html） | preload-chrome.cjs | 同上 | 每个运行中的环境一个窗口，承载标签栏与地址栏 UI |
| 页面标签（WebContentsView） | preloads/profile-id.cjs（按环境生成） | contextIsolation: false、sandbox: true、nodeIntegration: false、webSecurity: true | 加载外部网站；预加载只包含自包含指纹脚本，不暴露桥、require 或 process |
| 新标签页 / 环境自检页 | 同环境的生成预加载 | 同上（沙箱） | 作为普通标签加载在页面视图中，只读取 URL query 与浏览器公开 API |

### 2.1 预加载桥与 IPC 白名单

- 仅 preload-chrome.cjs 调用 contextBridge.exposeInMainWorld('vela', bridge)，接口定义集中在 src/shared/bridge.ts 的 VelaBridge。
- 暴露的命名空间：bootstrap、onDataChanged、onUpdateStatus；profiles（save / remove / clone / launch / clearData）；proxies（save / remove / test）；activity.clear；settings.update；dialogs.chooseDirectory；backup（export / import）；data.openDir；updates（check / download / install / getStatus）；app.openExternal；browser（标签、导航、窗口与数据清理等）。
- 所有 ipcMain.handle(...) 集中注册在 src/main/index.ts 的 registerIpc()；browser:* 通道通过 BrowserWindow.fromWebContents(event.sender) 定位调用方所属的浏览上下文，不信任渲染层传入的窗口身份。
- 状态同步是单向广播：主进程通过 app:dataChanged、update:status、browser:state、browser:focusOmnibox 向对应窗口推送最新快照。

### 2.2 页面容器与隔离

- 每个环境的 Cookie、localStorage、IndexedDB 与缓存在独立的持久分区 persist:vela-id 中，由 Chromium 原生存放。
- 页面容器不启用 Node 集成；生成预加载是一个不使用 require / process 的 IIFE，因此页面拿不到主进程能力。
- 页面权限请求默认拒绝，仅放行全屏、剪贴板写入（clipboard-sanitized-write）、指针锁定，以及环境显式开启时的地理位置。
- 主窗口拒绝 window.open；外部 http(s) 链接由主进程校验协议后交给系统浏览器。页面中的 target=_blank 在同一浏览窗口内新开标签。
- 下载由 will-download 接管，保存到系统「下载」目录并自动重名避让。

## 3. 主进程模块

| 模块 | 职责 |
| --- | --- |
| src/main/index.ts | 应用生命周期、单实例锁、数据目录解析、主窗口创建、IPC 注册、状态广播、备份导出 / 导入编排、代理测试入口。启动时设置 app.setName('Vela') 并追加 disable-blink-features=AutomationControlled。 |
| src/main/store.ts | vela-data.json 读写与规范化：环境档案、代理端点、活动日志、设置；`createProfilesBatch` 批量生成独立环境并按检测成功的代理轮换；代理密码优先 safeStorage 加密，否则使用本机密钥 AES-256-GCM。 |
| src/main/browser.ts | 浏览上下文与标签（WebContentsView）管理；按环境创建持久分区并生成指纹预加载；安装会话钩子（追踪器拦截、请求头改写、权限、下载）；代理设置、WebRTC 策略与浏览数据清理。 |
| src/main/fingerprints.ts | buildFingerprintScript(profile) 生成自包含指纹脚本；buildClientHintHeaders 与 buildAcceptLanguageHeader 生成请求头；buildUserAgentMetadata 提供 UA 元数据。 |
| src/main/proxy.ts | 为一次测速创建临时内存会话，按 HTTP / HTTPS / SOCKS5 与账密配置代理，经代理访问 https://ipwho.is/ 获取出口 IP、国家代码 / 国家 / 地区 / 城市、旗帜与往返延迟。 |
| src/main/backup.ts | 备份信封的加密与解密（encryptBackup / decryptBackup / isEncryptedEnvelope）以及 BackupError。 |
| src/main/updater.ts | UpdateManager：自动 / 手动检查、版本比较、资产选择、SHA-256 获取与校验、临时 .part 文件下载、后台更新助手脚本。 |
| src/preload/chrome.ts | window.vela 桥实现，纯转发 ipcRenderer.invoke 与事件订阅。 |

## 4. 本地数据

- **数据目录**：默认 app.getPath('userData')，即 ~/Library/Application Support/Vela。测试或多实例场景可用环境变量 VELA_DATA_DIR 或启动参数 --vela-data-dir=<path> 重定向；自更新助手在由 VELA_DATA_DIR 启动时会自动把该参数传给重启后的应用。
- **主数据文件** vela-data.json：profiles（指纹、seed、分组、备注、启动页、扩展目录等）、proxies（密码字段为 passwordEnc 密文）、activities、settings。写入采用 vela-data.json.tmp + rename 原子替换，文件权限 0600。
- **代理密码**：优先 safeStorage.encryptString，密文以 s: 前缀的 Base64 落盘；safeStorage 不可用时使用数据目录内 local.key（32 字节随机、0600）进行 AES-256-GCM，前缀 l:；仅兼容历史 p: 编码。
- **生成预加载**：preloads/profile-id.cjs，每次启动环境、创建标签或保存运行中环境配置时重写；删除环境时清理。
- **会话分区**：每个环境 persist:vela-id，由 Chromium 持久化到数据目录下的分区目录。
- **下载与更新**：下载文件保存到 ~/Downloads；更新包位于系统临时目录 vela-updates/，解压暂存目录为 vela-update-stage-*，更新日志为数据目录下的 update.log。

## 5. 启动一个环境时发生了什么

1. 渲染进程调用 window.vela.profiles.launch(id)；BrowserManager.launch 读取环境与代理配置。
2. 通过 session.fromPartition('persist:vela-' + id) 取得专属会话，并在首次创建时安装会话钩子（onBeforeRequest 拦截追踪器域名并累计次数；onBeforeSendHeaders 改写 User-Agent、Accept-Language、Sec-CH-UA*、DNT；权限与下载策略）。
3. 依据环境绑定的代理调用 session.setProxy(...)（未绑定则 direct），并调用 session.setUserAgent(...) 设置会话默认 UA 与语言。
4. 生成该环境的指纹预加载脚本，打开浏览窗口（BrowserWindow + 外壳 UI），创建 WebContentsView 标签并将其加入窗口视图树（非活动标签隐藏），再导航到新标签页或配置的启动网址。
5. 预加载脚本在新文档的任何页面脚本之前执行：覆写 Navigator / Screen / Intl / Date / Canvas / WebGL / Audio / Geolocation / WebRTC 面；每个标签同时应用 WebRTC IP 策略。请求头改写发生在网络层。
6. 标签创建、激活、关闭或加载时，BrowserManager 向浏览窗口推送 browser:state（标签列表、加载状态、拦截计数、前进 / 后退可用性），标题、favicon 与错误页也由主进程汇总。
7. 关闭窗口即结束运行状态，但 persist: 分区内容保留在磁盘，直到用户执行「清除数据」。

## 6. 指纹实现的分层

| 层面 | 机制 | 覆盖内容 |
| --- | --- | --- |
| 请求头层 | session.webRequest.onBeforeSendHeaders | User-Agent、Accept-Language、Sec-CH-UA、Sec-CH-UA-Mobile、Sec-CH-UA-Platform，按配置保留或移除 DNT |
| 页面脚本层 | 每环境生成的预加载脚本（文档脚本之前执行） | navigator.userAgent / appVersion / platform / languages / hardwareConcurrency / deviceMemory / webdriver / vendor、userAgentData（含 getHighEntropyValues）、screen.* 与 devicePixelRatio、Intl / Date 时区兜底、地理位置、Canvas / WebGL / Audio 噪声、WebGL 厂商与渲染器、WebRTC 禁用模式 |
| 浏览器策略层 | webContents.setWebRTCIPHandlingPolicy、session.setUserAgent | 禁用非代理 UDP（proxy / disabled 策略）、会话级 UA 与 Accept-Language |

- 噪声扰动由 fnv1a(profile.seed + '|' + profile.id) 派生，同一环境在同一配置下保持稳定；不同环境使用不同 seed。
- 时区优先通过 JS 兜底覆写 Intl.DateTimeFormat 与 Date.prototype.getTimezoneOffset；Chromium 156 的 WebContentsView 上 CDP debugger 命令不可用，因此实现不依赖调试协议。
- 预加载脚本尽量把被覆写的函数伪装为原生实现（Function.prototype.toString 与属性描述符），但这不构成对反检测的保证，详见 README 的「指纹能力与已知边界」。

## 7. 备份格式

未加密备份（vela-backup v1，扩展名 .vela.json）：

```json
{
  "format": "vela-backup",
  "version": 1,
  "exportedAt": "2026-12-26T08:00:00.000Z",
  "appVersion": "1.0.0",
  "profiles": [],
  "proxies": []
}
```

加密备份（vela-encrypted v1，扩展名 .vela）：

```json
{
  "format": "vela-encrypted",
  "version": 1,
  "algorithm": "aes-256-gcm",
  "kdf": "scrypt",
  "salt": "<Base64，16 字节随机>",
  "iv": "<Base64，12 字节随机>",
  "tag": "<Base64，GCM 认证标签>",
  "data": "<Base64，密文>"
}
```

- 密钥派生：crypto.scryptSync(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 MiB })。
- 加密：AES-256-GCM；解密失败（密码错误或文件被篡改）统一返回 INVALID_PASSWORD。
- 加密导出时备份载荷包含代理凭据；普通导出不包含代理密码，导入后需重新填写。导入会为环境与代理分配新内部 ID，不覆盖现有数据。备份写入权限为 0600，导入文件大小上限 30 MB。

## 8. 应用内更新器

UpdateManager 的状态机：idle → checking → available / not-available / error；available → downloading → downloaded / error。

1. **检查**：GET https://api.github.com/repos/tanghu55/vela-fingerprint-browser/releases/latest，与当前版本做语义化比较；自动检查在启动约 3.5 秒后执行一次、此后每 6 小时一次（受设置项 autoCheckUpdates 控制；VELA_DISABLE_UPDATE=1 可关闭）。
2. **选择资产**：按 process.arch（arm64 / x64）优先匹配 Vela-<version>-<arch>.zip，其次同前缀 .zip，最后尝试 universal。
3. **确定校验值**：优先使用 GitHub Release 资产自带的 digest: sha256:…，否则从同一 Release 的 SHA256SUMS.txt 中解析同名文件哈希；两者都没有则报错中止。
4. **下载**：写入临时目录的 .part 文件，按已下载字节回报进度（0–100）；完成后流式计算 SHA-256，与期望值不一致则删除临时文件并报错；一致则重命名为最终 zip。
5. **安装**（仅 macOS 且为打包后的应用、且应用所在目录可写）：生成权限为 0700 的后台 bash 助手脚本并脱离父进程运行，随后应用退出。脚本会：
   - 轮询等待旧进程退出（最多约 40 秒）；
   - 用 /usr/bin/ditto -x -k 解压到新的暂存目录并确认 Vela.app 存在；
   - 将现有 Vela.app 移为 Vela.app.vela-backup，再把新应用移动到原路径；失败时把备份移回（回滚）；
   - 成功后清理备份、暂存目录与更新包，移除新应用的 com.apple.quarantine 扩展属性，并以 open -na Vela.app --args --updated-to=<version> 重新启动；
   - 若启动时使用了 VELA_DATA_DIR，会同时传递 --vela-data-dir=<path>；
   - 全过程追加写入数据目录下的 update.log。

信任根为 GitHub Releases 的 TLS 通道与仓库写权限；SHA-256 用于完整性校验，更新包本身仍为 ad-hoc 签名（未公证）。

### 8.1 打包态更新自检

打包后的应用以 `VELA_UPDATE_AUTOTEST=1` 启动时，会在主窗口就绪约 2.5 秒后自动执行一次手动检查；若存在新版本，则依次下载、校验并调用安装助手。每一步状态追加写入数据目录下的 `update-autotest.log`。该开关只用于发布前验收，不改变正常启动行为；普通更新流程仍由更新中心 UI 驱动。

仓库内的 `tests/update-e2e.mjs`（`npm run test:update -- <旧版 Vela.app> <目标版本>`）封装了这套验收：把旧版应用解压到可写临时目录，以隔离数据目录启动，等待助手完成替换并重启，再核验新版本号、ad-hoc 签名、同一数据目录中的 `installedNotice` 与活动记录。

## 9. 构建、打包与发布

| 阶段 | 工具 | 产物 |
| --- | --- | --- |
| 主进程 / 预加载 | esbuild（scripts/build.mjs） | dist/main.cjs、dist/preload-chrome.cjs；页面预加载在运行时按环境生成到数据目录 |
| 渲染进程 | Vite 8 + React 19 | dist/renderer/（index.html、browser.html、newtab.html、diagnostic.html） |
| 单元测试 | scripts/build-tests.mjs + node --test | 针对共享预设、指纹脚本 VM 行为与备份加密的测试 |
| 端到端测试 | Playwright Electron（tests/e2e.mjs） | 主窗口、环境启动、指纹注入、分区隔离、代理认证与路由、备份合并、主题传播 |
| macOS 打包 | electron-builder 26（electron-builder.yml） | release/Vela-<version>-<arch>.dmg 与 .zip（arm64、x64） |
| ad-hoc 签名 | scripts/afterPack.cjs | 对每个架构的 Vela.app 执行 codesign --force --deep --sign - --timestamp=none 并校验 |
| 持续集成 | .github/workflows/ci.yml | 推送 main 或 PR 时执行 npm ci → typecheck → test → build |
| 发布 | .github/workflows/release.yml 或 scripts/publish-release.mjs | 双架构打包 → SHA256SUMS.txt → 创建 / 复用 GitHub Release 并上传资产 |

- 打包配置位于 electron-builder.yml：appId com.tanghu55.vela、productName Vela、输出目录 release/、asar: true、图标 build/icon.icns、identity: null、minimumSystemVersion: 12.0、产物名 Vela-<version>-<arch>.<ext>。
- 由于没有 Apple 开发者证书，工作流与 npm run dist 均设置 CSC_IDENTITY_AUTO_DISCOVERY=false，签名完全由 afterPack 钩子以 ad-hoc 方式完成；因此安装包未经 Apple 公证，首次手动打开需要用户放行。

## 10. 设计取舍与已知约束

### 10.1 性能优化要点

- **窗口与视图**：页面标签与浏览窗口外壳不再关闭后台节流，非活动标签、被遮挡或最小化的窗口交给 Chromium 默认调度；首次启动时同时加载浏览窗口外壳与首个标签页，减少等待。
- **请求热路径**：每个会话缓存按环境生成的 Client Hints 请求头，随环境保存（`updatedAt` 变化）失效，避免每个子资源请求都克隆环境和重新计算请求头；追踪器拦截与权限检查直接读取主进程内的只读环境引用。
- **指纹脚本**：Canvas 与 WebGL 像素噪声对超过 12 万像素的表面按步长采样，在保持环境间差异的同时避免大型画布逐像素扰动造成的卡顿。
- **界面动效**：主窗口切页过渡缩短到约 0.2 秒内，环境卡片入场动画减短；顶栏、统计卡、编辑器预览与新标签页移除高开销的实时模糊/backdrop-filter，改用径向渐变与略高不透明度的表面。
- **原生拖拽**：浏览窗口标题栏空白区域使用 `-webkit-app-region: drag` 原生拖拽，窗口移动由系统合成器处理；双击空白遵循 macOS 窗口缩放偏好，新建标签页请使用 `+` 按钮或 `⌘T`。
- **批量收尾**：环境页与工作台提供「全部关闭」，在用户确认后并行关闭所有运行中的浏览窗口，活动日志记录汇总条目。

### 10.2 取舍与约束

- **指纹注入使用按环境生成的预加载**，而不是 CDP：在 Electron 45 的 WebContentsView 上实测 debugger.sendCommand 不返回，因此改用 contextIsolation: false + 沙箱的预加载在页面主世界执行纯指纹脚本。代价是页面主世界与预加载共享全局对象，因此脚本必须是自包含、最小权限且无特权桥的；它不会向页面暴露 Node 或 Electron 能力。
- **自研更新器**而非 electron-updater：流程完全可控、无需额外运行时依赖，并能输出中文更新说明与进度；代价是仅支持 macOS、需要应用目录可写，且依赖 GitHub API（未认证请求有频率限制）。
- **追踪器拦截是域名级黑名单**：覆盖常见分析与广告域名，不是完整过滤规则引擎，也不拦截第一方统计。
- **数据删除语义**：清除数据会清空分区的存储、缓存与登录状态；删除环境只移除配置记录并关闭窗口，不自动删除磁盘上的 Chromium 分区目录。
- **不提供绝对匿名保证**：代理出口、指纹一致性、账号行为与目标网站的风控策略共同决定结果，Vela 只让环境隔离与常见指纹面处于用户可控、可复现的状态。

### 10.3 代理出口与指纹协同（v1.2.0）

- **地区预设解析**：`src/shared/presets.ts` 的 `REGION_PRESETS` 将 ISO 国家代码映射到语言、时区与主要城市坐标；美国、加拿大、澳大利亚、巴西、俄罗斯支持按州/省名称选择更精确的时区，解析入口为 `regionPresetForProxyCheck`。
- **测速结果落盘**：`proxy.ts` 把 ipwho.is 的 `country_code` 规范化为 ISO 3166-1 alpha-2 后写入 `ProxyCheckResult.countryCode`，随 `setProxyCheck` 持久化；旧数据缺少国家代码时，`countryCodeFromCountryName` 会按常见英文国家名称（如 United States → US）兼容解析，仍无法识别时才重新测试。
- **一键匹配**：环境编辑器「网络与隐私」在选择代理后展示出口地区卡片；`handleSyncProxyRegion` 在已有有效测速时直接套用预设，否则调用 `window.vela.proxies.test`（复用主进程保存的代理凭据），随后写入语言列表、时区、`geoEnabled`、坐标与表单值。手工修改语言/时区会使卡片回到未匹配状态。
- **一致性评分**：`computeProfileHealth(profile, proxy)` 在代理出口地区已知时追加「代理地区与指纹一致」检查；仪表盘、环境卡片、表格与编辑器预览均传入对应代理。未知地区不会新增检查项，保持旧环境评分不变。
- **批量创建**：`profiles:createBatch` → `Store.createProfilesBatch`，一次生成 1–30 个环境，命名自动编号并避重；按随机起点循环分配 GPU、分辨率、CPU、内存与 DPR（保证同批内尽量不重复）；在已测速成功的代理中轮换，启用地区同步时为每个代理套用对应预设；只写入一次数据文件与一条活动日志，不自动启动窗口。
- **边界**：地区匹配是主要城市级近似，不是代理服务器精确定位；未收录的国家提示手动设置。地理坐标模拟仅在 `geoEnabled` 时对页面生效。
