<p align="center">
  <img src="assets/icon-256.png" width="136" alt="Vela 应用图标" />
</p>

<h1 align="center">Vela · 星帆指纹浏览器</h1>

<p align="center">
  <strong>为多账号隔离与隐私保护而生的原创 macOS 桌面指纹浏览器。</strong><br />
  在一个优雅的桌面应用里，管理彼此隔离、各自独立的浏览身份。
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-44d7c4?style=flat-square" alt="License: MIT" /></a>
  <img src="https://img.shields.io/badge/Platform-macOS%2012%2B%20%C2%B7%20arm64%20%7C%20x64-8b7cf6?style=flat-square" alt="Platform: macOS 12+ · arm64 | x64" />
  <img src="https://img.shields.io/badge/Electron-45.6.2-5fa8ff?style=flat-square&logo=electron&logoColor=white" alt="Electron 45.6.2" />
  <img src="https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <a href="https://github.com/tanghu55/vela-fingerprint-browser/releases/latest"><img src="https://img.shields.io/github/v/release/tanghu55/vela-fingerprint-browser?style=flat-square&label=Release&color=b9f36b&logo=github&logoColor=white" alt="Latest Release" /></a>
  <a href="https://github.com/tanghu55/vela-fingerprint-browser/actions/workflows/ci.yml"><img src="https://github.com/tanghu55/vela-fingerprint-browser/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
</p>

<p align="center">
  <a href="#简介">简介</a> ·
  <a href="#核心功能">核心功能</a> ·
  <a href="#界面预览">界面预览</a> ·
  <a href="#下载安装">下载安装</a> ·
  <a href="#应用内更新">应用内更新</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#架构">架构</a> ·
  <a href="#指纹能力与已知边界">已知边界</a> ·
  <a href="#路线图">路线图</a>
</p>

---

## 简介

**Vela**（船帆座，拉丁语意为「帆」）是一款从零研发的原创 macOS 桌面指纹浏览器。它把「环境」作为一等公民：每个环境都拥有独立的持久会话分区与一套可自由编排的浏览器指纹，并可绑定独立的出口代理。配合常见追踪器拦截、多标签浏览窗口、加密备份与应用内更新，你可以在一个精致、安静的桌面应用里，有条理地运营多个互不干扰的浏览身份。

- **原创自研**：主进程、指纹引擎、多标签浏览窗口与更新器均为自研代码，基于 Electron 45（Chromium 156）、React 19、TypeScript 与 Vite 构建，以 electron-builder 26 打包为 macOS 应用。
- **本地优先**：环境配置、代理池、活动日志与浏览数据全部保存在你的 Mac 上；没有账号系统，没有遥测，也没有任何第三方统计 SDK。
- **开源可信**：以 MIT 许可证开放全部源代码；安装包由 GitHub Actions 在公开的 `macos-14` 运行器上构建，并同时发布 `SHA256SUMS.txt` 供独立校验。
- **克制诚实**：Vela 提供的是**可控、可复现的环境隔离与常见指纹面伪装**，不承诺「绝对匿名」，也不保证绕过所有高级风控。请阅读[指纹能力与已知边界](#指纹能力与已知边界)。

| | 亮点 | 一句话说明 |
| :---: | --- | --- |
| 🗂 | **多环境隔离** | 每个环境独享 `persist:vela-<id>` 持久会话分区，Cookie、站点存储与缓存互不可见 |
| 🧬 | **指纹矩阵** | 从 UA、Client Hints 到 Canvas / WebGL / Audio、时区、语言、地理位置与 WebRTC，共 12 类可调指纹面，另有每环境独立的追踪器拦截开关 |
| 🌐 | **代理池** | HTTP / HTTPS / SOCKS5 账密代理，一键测速并识别出口 IP 与地区 |
| 🛡 | **隐私拦截** | 按环境开关的常见追踪器拦截，浏览时实时累计拦截次数 |
| 💾 | **加密备份** | scrypt + AES-256-GCM 认证加密的配置导出与导入 |
| ⬆️ | **应用内更新** | 自研更新器：GitHub Releases 检查 → 下载 → SHA-256 校验 → 后台替换并重启 |

## Atlas 设计（v1.4.0 正式版）

正式版 **v1.4.0** 已把 Atlas 设计系统覆盖到全部主窗口页面与浏览窗口：Orbit Sidebar、工作台 Observatory（空间星图 + 液态光核）、「空间索引 + Passport」、**空间画廊视图**、**Space Studio（单个 + 批量）**、**Atlas 浏览窗口**、**Launchpad（粒子 + 3D 卡片）**，以及 **网络 / 动态 / 设置页**；术语统一为「空间」。

| 工作台 · 空间星图 | 空间图集 · Passport |
| :---: | :---: |
| ![Atlas 工作台](docs/screenshots/atlas-preview/dashboard.png) | ![Atlas 空间图集](docs/screenshots/atlas-preview/spaces.png) |

| Space Studio · 网络与隐私 | Launchpad |
| :---: | :---: |
| ![Space Studio](docs/screenshots/atlas-preview/studio-network.png) | ![Launchpad](docs/screenshots/atlas-preview/launchpad.png) |

| 空间画廊（3D 倾斜 + 聚光） | 网络 / Route Atlas |
| :---: | :---: |
| ![空间画廊](docs/screenshots/atlas-preview/gallery.png) | ![网络](docs/screenshots/atlas-preview/network.png) |

| 批量创建 Studio | Launchpad（粒子 + 3D 卡片） |
| :---: | :---: |
| ![批量创建 Studio](docs/screenshots/atlas-preview/batch-studio.png) | ![Launchpad](docs/screenshots/atlas-preview/launchpad.png) |

实现记录、本机性能实测与下一阶段清单见 [IMPLEMENTATION.md](design/redesign-v2/IMPLEMENTATION.md)；设计稿与完整设计说明见 [design/redesign-v2](design/redesign-v2)。

## 核心功能

### 多环境隔离

- **一人一舱**：每个环境对应一个独立的 Chromium 持久分区 `persist:vela-<id>`，Cookie、localStorage、IndexedDB、缓存与登录状态按环境隔离，互不串味。
- **井井有条**：支持自定义分组（如电商运营、社媒矩阵、广告投放……）、备注与 8 套配色头像；环境列表可按分组整理，一眼识别。
- **高效操作**：支持**克隆环境**（生成新 ID、全新指纹种子与独立存储）、**批量启动**、**批量删除**、**全部关闭**（一次关闭所有运行中的浏览窗口）、**清除浏览数据**（清空 Cookie、本地存储、缓存与登录状态）。
- **批量新建**：按名称前缀一次创建 1–30 个独立环境（如「新环境 01」…），可指定分组与系统预设，自动错开 GPU、分辨率、CPU、内存与 DPR；支持轮流绑定已检测成功的代理，并按出口地区自动匹配时区、语言与坐标。
- **工作台与活动日志**：工作台汇总环境数量、运行状态与最近动态；启动、关闭、创建、克隆、删除、修改、代理变更、导入导出、清除数据与版本更新都会写入活动日志。
- **流畅与省资源**：页面切换过渡更短、浏览窗口使用原生拖拽；后台标签与窗口恢复 Chromium 默认节流，批量开启多个环境时不再持续抢占资源；请求头按会话缓存，超大 Canvas/WebGL 指纹噪声限幅采样。

### 指纹矩阵

每个环境都可以独立调节下列指纹面，并保存为可复用的配置：

| 指纹面 | 可配置内容 | 说明 |
| --- | --- | --- |
| User-Agent 与 Client Hints | 随系统预设自动生成，或自定义 UA | 同时作用于网络请求头与页面 `navigator.userAgent`，并生成匹配的 `Sec-CH-UA`、`Sec-CH-UA-Mobile`、`Sec-CH-UA-Platform` 与 UA 元数据 |
| 平台标识 | `MacIntel` / `Win32` / `Linux x86_64` | 与所选操作系统预设对齐，页面脚本覆写 `navigator.platform` |
| 硬件参数 | CPU 核心数 2–16、设备内存 2–16 GB | 覆写 `navigator.hardwareConcurrency` 与 `navigator.deviceMemory` |
| 屏幕与像素比 | 5 档分辨率（1440×900 至 2560×1440）、4 档 DPR（1 / 1.25 / 1.5 / 2） | 覆写 `screen` 尺寸与 `window.devicePixelRatio` 等显示信息 |
| Canvas 噪声 | 开 / 关 | 对 `getImageData`、`toDataURL`、`toBlob` 的像素输出叠加由环境种子派生的微小扰动 |
| WebGL 显卡伪装 | 9 款显卡档位：Apple M3 / M2 / M1、RTX 3060 / 4060、Intel Iris Xe、AMD Radeon 680M、Mesa Intel UHD 630、Mesa AMD RADV | 伪装 WebGL 厂商与渲染器标识，并可叠加 WebGL 噪声 |
| Audio 噪声 | 开 / 关 | 对 `AnalyserNode` 与 `AudioBuffer.getChannelData` 等音频指纹输出施加扰动 |
| 时区 | 23 个常用时区（从 `Asia/Shanghai` 到 `Pacific/Auckland`） | 通过 Chromium Emulation 覆盖时区，并在脚本层兜底 |
| 语言 | 11 种语言环境（zh-CN、zh-TW、en-US、en-GB、ja-JP、ko-KR、de-DE、fr-FR、es-ES、pt-BR、ru-RU） | 同步 `navigator.languages`、`Accept-Language` 与页面 Locale |
| 地理位置 | 开 / 关，自定义经纬度 | 仅在开启时授予页面定位权限，并注入对应坐标 |
| WebRTC 策略 | 跟随代理 / 禁用 / 真实 | 非「真实」模式统一限制为非代理 UDP 禁用，降低真实 IP 经 UDP 泄漏的风险 |
| Do Not Track | 开 / 关 | 同步 `navigator.doNotTrack` 与 `DNT` 请求头 |
| 追踪器拦截 | 每个环境独立开关 | 请求发出前按域名清单拦截常见分析与广告追踪器 |

内置一键切换的 **macOS / Windows 11 / Ubuntu Linux** 三套系统预设；**环境健康评分**会检查 UA 与系统是否一致、平台标识是否匹配、时区与语言地区是否协调、Canvas / WebGL / Audio 噪声与 WebRTC 防泄漏是否开启，并在**环境自检页**中展示当前环境的实际检测结果。

### 代理池

- 支持 **HTTP、HTTPS、SOCKS5** 三种协议，可填写主机、端口与账号密码；支持主机名、IPv4 与 IPv6（自动加方括号）。
- **一键测速**：通过一个临时隔离会话经代理访问出口探测服务，返回往返延迟、出口 IP、国家 / 地区 / 城市与国旗标识；失败时给出可读的错误原因。
- **按环境绑定**：每个环境可指定一个代理端点；修改或删除代理时，正在使用它的运行中环境会自动刷新网络配置。
- **出口地区智能匹配**：测速时记录出口国家代码与州/省；绑定代理后，环境编辑器可按出口一键匹配语言、时区与地理位置坐标（如美国加州 → `en-US` · `America/Los_Angeles` · 洛杉矶坐标），并启用坐标模拟。覆盖美国、加拿大、英国、德国、法国、西班牙、意大利、荷兰、日本、韩国、新加坡、澳大利亚、巴西、印度、俄罗斯、泰国、越南、印度尼西亚等常见地区，多时区国家会按州/省细分。
- **代理与指纹一致性检查**：已知出口地区时，健康评分新增「代理地区与指纹一致」检查；时区或语言与出口地区不一致会明确提示，并给出建议值。
- 代理密码不以明文落盘（见[数据与隐私](#数据与隐私)）。

### 隐私拦截

- 内置常见追踪器与广告域名清单，覆盖 Google Analytics、Google Tag Manager、DoubleClick、Facebook、Hotjar、Mixpanel、Segment、Amplitude、Microsoft Clarity、Criteo、TikTok Analytics 等。
- 拦截在分区会话的请求层完成（`onBeforeRequest`），匹配域名及其全部子域；浏览窗口实时累计并显示被拦截次数，每个环境可单独关闭。
- 这是一层轻量的域名级拦截，**不是**完整的广告过滤规则引擎；详见[已知边界](#指纹能力与已知边界)。

### 多标签浏览窗口

- 点击窗口右上角的空间名，切回已打开的窗口或启动其他环境。点击工具栏「空间自检」查看当前环境信息。
- 新标签页右上角可以切换流光和纯色背景。偏好保存在当前空间的本地存储中，清除浏览数据后恢复默认。

- 每个运行中的环境拥有独立的浏览窗口：多标签页、地址栏（自动补全协议、支持直接输入搜索词）、前进 / 后退 / 刷新 / 停止 / 主页，以及常用键盘快捷键。
- 内置**新标签页**（展示环境名称、主题、搜索入口与常用站点）与**环境自检页**（逐项展示当前环境暴露的 UA、平台、屏幕、时区、语言、WebGL、Canvas、WebRTC 等检测值）。
- 支持 4 种搜索引擎（Bing、Google、DuckDuckGo、百度）、启动时自动打开的网址列表、加载失败时的可读错误页；下载文件自动保存到系统「下载」目录并避免重名覆盖。

### 加密备份

- 在设置中一键**导出备份**：可选择设置密码生成加密备份（`.vela`），也可导出不含代理密码的普通 JSON 备份（`.vela.json`）。
- **导入备份**：自动识别明文或加密信封；加密备份会提示输入密码，密码错误或文件被篡改时给出明确提示，不会破坏现有数据。
- 加密备份使用 **scrypt（N=32768，r=8，p=1）** 派生 256 位密钥，配合随机 salt 与随机 IV 的 **AES-256-GCM** 认证加密。

### 外观与体验

- 简体中文界面，支持**深色、浅色、跟随系统**三种主题，主窗口与浏览窗口同步切换。
- 自绘标题栏、分组侧边栏、环境卡片与细节动效（framer-motion），图标统一使用 lucide-react；品牌图标沿用 Vela 的极光色系（青柠 `#b9f36b` → 青绿 `#44d7c4` → 鸢尾紫 `#8b7cf6`），与界面的「极光」主题一脉相承。

## 界面预览

| 工作台 | 环境管理 |
| :---: | :---: |
| ![工作台](docs/screenshots/dashboard.png) | ![环境管理](docs/screenshots/environments.png) |
| 工作台：运行概览、快捷入口与最近动态 | 环境管理：分组、健康评分与批量操作 |

| 出口地区智能匹配 | 批量新建环境 |
| :---: | :---: |
| ![出口地区智能匹配](docs/screenshots/editor-network.png) | ![批量新建环境](docs/screenshots/batch-create.png) |
| 选择代理后一键对齐时区、语言与坐标 | 一次创建编号环境，自动错开硬件并轮换代理 |

<p align="center">
  <img src="docs/screenshots/browser.png" alt="多标签浏览窗口" />
</p>
<p align="center"><sub>多标签浏览窗口：独立会话分区、代理出口与实时拦截计数</sub></p>

> 截图可随版本更新而略有差异，请以实际应用为准。

## 下载安装

前往 **[GitHub Releases](https://github.com/tanghu55/vela-fingerprint-browser/releases/latest)** 下载最新版本。

### 选择正确的安装包

| 你的 Mac 芯片 | 架构 | 推荐下载 | 说明 |
| --- | --- | --- | --- |
| Apple 芯片（M1 / M2 / M3 / M4 及后续） | `arm64` | `Vela-<版本>-arm64.dmg` | 原生运行，推荐 |
| Intel 芯片 | `x64` | `Vela-<版本>-x64.dmg` | 原生运行 |

- 不确定芯片类型？点击屏幕左上角的苹果菜单 →「关于本机」，或运行 `uname -m`：输出 `arm64` 选 arm64 版，输出 `x86_64` 选 x64 版。
- 同一版本还提供 `Vela-<版本>-arm64.zip` 与 `Vela-<版本>-x64.zip`：它们与应用内自动更新使用的是同一份安装包，如需手动安装，解压后同样得到 `Vela.app`。
- **系统要求**：macOS 12 Monterey 或更新版本；应用为独立构建，无需安装 Node.js 或任何运行时。

### 安装步骤

1. 下载对应架构的 `.dmg` 文件，以及可选的 `SHA256SUMS.txt`。
2. 双击打开 `.dmg`，将 **Vela** 拖入「应用程序」文件夹。
3. 推出磁盘映像，在「启动台」或「应用程序」中打开 Vela。

### 首次打开被 Gatekeeper 拦截怎么办

当前版本的安装包为 **ad-hoc 签名**（由打包钩子 `codesign --sign -` 完成），**未经过 Apple Developer ID 签名与公证**。因此首次打开时 macOS 可能提示「无法打开，因为无法验证开发者」或「已损坏，无法打开」。可按以下任一方式放行：

**方式一（推荐）**：移除下载隔离属性后重新打开：

```bash
xattr -dr com.apple.quarantine /Applications/Vela.app
```

该命令只移除 Vela 自身的隔离标记，不会关闭系统的 Gatekeeper；若你把 Vela 安装在其他路径，请替换为实际的 `Vela.app` 路径。

**方式二**：打开「系统设置 → 隐私与安全性」，在安全区域找到被阻止的 Vela 提示，点击「仍要打开」，再确认一次即可。

> 请只从本仓库的 [Releases](https://github.com/tanghu55/vela-fingerprint-browser/releases) 页面下载安装包，并核对校验值。

### 校验安装包

```bash
# 将 SHA256SUMS.txt 与安装包放在同一目录后执行
shasum -a 256 -c SHA256SUMS.txt
```

每个文件输出 `OK` 即表示与发布时一致；也可以单独运行 `shasum -a 256 Vela-1.0.0-arm64.dmg` 与校验文件中的哈希比对。

## 应用内更新

Vela 使用自研更新器（`src/main/updater.ts`），不依赖 `electron-updater` 或 Squirrel。打开应用左下角的更新卡片即可进入**更新中心**，也可从菜单栏「检查更新」手动触发。

1. **检查更新**：请求 `https://api.github.com/repos/tanghu55/vela-fingerprint-browser/releases/latest`，将 `tag_name` 与当前版本做语义化比较。开启自动检查时，启动约 3.5 秒后检查一次，此后每 6 小时检查一次（可在设置中关闭）。
2. **匹配安装包**：按当前应用架构（`process.arch`）选择 `Vela-<版本>-arm64.zip` 或 `Vela-<版本>-x64.zip`。
3. **获取校验值**：优先读取 GitHub Release 资产自带的 `digest: sha256:…`；没有时下载同一 Release 的 `SHA256SUMS.txt` 解析同名文件哈希。**两者都缺失时中止更新**。
4. **临时文件下载**：先写入 `.part` 临时文件（位于系统临时目录 `vela-updates/`），实时回报下载进度；完成后流式计算 SHA-256，不匹配立即删除并报错，通过后再重命名为正式文件。
5. **校验通过后安装**：确认后，主进程生成权限为 `0700` 的后台助手脚本并退出应用。助手脚本等待旧进程退出 → 用 `ditto` 解压到暂存目录并确认 `Vela.app` 存在 → 备份旧应用并替换为新版本（失败自动回滚）→ 清理暂存文件 → 移除新应用的隔离属性 → 以 `--updated-to=<版本>` 重新启动 Vela。

- **更新日志入口**：更新中心展示新版本号、发布时间、安装包大小、更新说明（来自 Release Notes），并可跳转到 GitHub Release 页面查看完整内容；仓库内的 [CHANGELOG.md](CHANGELOG.md) 记录每个版本的全部变更。发布新版本时，工作流会自动从 CHANGELOG 对应版本小节生成 Release 说明。
- **更新过程日志**：写入数据目录下的 `update.log`，便于排查下载、校验与替换问题。
- **注意事项**：自动更新仅支持 **macOS 打包后的应用**（开发模式会提示不支持）；应用需放在当前用户有写入权限的位置；更新依赖 GitHub Releases 可访问；更新替换完成后由助手自动移除隔离属性并重启，通常无需再次手动放行。安装期间请勿强制退出应用。

## 快速开始

**环境要求**：macOS 12 或更新版本、[Node.js](https://nodejs.org/) 22 或更新版本（自带 npm）以及 Git。项目为纯 JavaScript / TypeScript 依赖，无需原生编译工具链。

```bash
git clone https://github.com/tanghu55/vela-fingerprint-browser.git
cd vela-fingerprint-browser
npm install        # 或 npm ci（严格按 package-lock.json 安装）
npm run dev        # 构建主进程、预加载脚本与渲染进程，并启动 Electron
```

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 构建并启动 Electron（开发调试） |
| `npm run build` | 仅构建：esbuild 打包主进程与预加载脚本，Vite 构建渲染进程到 `dist/` |
| `npm run typecheck` | 使用 `tsc --noEmit` 做严格类型检查 |
| `npm test` | 构建测试夹具并运行 `node --test` 单元测试（`tests/unit/*.test.mjs`） |
| `npm run test:e2e` | 运行端到端浏览器测试脚本（Playwright，按需执行） |
| `node tests/spaces.mjs` | 构建后运行离线空间切换和起始页测试，使用临时数据目录 |
| `npm run test:perf` | 运行本地响应速度基准（启动、切页、打开编辑器、启动环境、重资源页面加载） |
| `npm run test:update -- /path/to/旧版/Vela.app 1.0.2` | 打包态自更新验收：用已安装旧版应用真实完成检查、下载、SHA-256 校验、替换与重启（需最新 Release 已发布且应用目录可写） |
| `npm run dist` | 构建并打包当前默认目标（arm64）的 dmg 与 zip 到 `release/` |
| `npm run dist -- --arm64 --x64` | 同时打包 Apple 芯片与 Intel 两个架构 |
| `npm run release` | 本地发布：使用 `GITHUB_TOKEN` 将 `release/` 中的产物发布到 GitHub Release（CI 会在推送 `v*` 标签时自动完成，通常无需手动运行） |

- 打包由 `electron-builder.yml` 驱动：输出目录 `release/`，产物名为 `Vela-<版本>-<架构>.dmg` 与 `.zip`。由于没有 Apple 开发者证书，`npm run dist` 会设置 `CSC_IDENTITY_AUTO_DISCOVERY=false`，并由 `scripts/afterPack.cjs` 对每个架构的 `Vela.app` 执行 ad-hoc 签名与校验。
- 调试用环境变量：`VELA_DATA_DIR=/path/to/dir` 可重定向应用数据目录（便于隔离测试数据）；`VELA_DISABLE_UPDATE=1` 可关闭自动检查更新。
- 更详细的进程模型、IPC 白名单、备份格式与更新器状态机见 [docs/architecture.md](docs/architecture.md)。

## 架构

```mermaid
flowchart TB
  subgraph R["渲染进程 · React 19 + Vite（sandbox）"]
    UI["主窗口 UI<br/>工作台 · 环境管理 · 代理池 · 活动日志 · 设置 · 更新中心"]
    BW["多标签浏览窗口<br/>标签栏 · 地址栏 · 新标签页 · 环境自检页"]
  end
  subgraph P["预加载脚本"]
    PB["preload-chrome.cjs<br/>白名单 window.vela"]
    NP["preloads/profile-id.cjs<br/>每环境生成 · 纯指纹脚本"]
  end
  subgraph M["主进程 · Electron 45.6.2 / Node.js"]
    IPC["index.ts<br/>窗口 · IPC 注册 · 状态广播"]
    STORE["store.ts<br/>vela-data.json · safeStorage / 本机密钥"]
    BROWSER["browser.ts<br/>会话分区 · 标签 · 拦截 · 注入"]
    FP["fingerprints.ts<br/>指纹脚本 · Client Hints"]
    PROXY["proxy.ts<br/>代理出口探测"]
    UPD["updater.ts<br/>检查 · 下载 · 校验 · 安装"]
    BAK["backup.ts<br/>scrypt + AES-256-GCM"]
  end
  GH["GitHub Releases API"]
  NET["目标网站 · 代理服务器"]
  UI -->|window.vela：invoke / on 白名单通道| PB
  BW --> PB
  PB --> IPC
  IPC --> STORE
  IPC --> BROWSER
  IPC --> UPD
  IPC --> BAK
  IPC --> PROXY
  BROWSER --> FP
  BROWSER -->|persist:vela-id 独立分区| NET
  PROXY -->|经代理访问 ipwho.is| NET
  UPD <-->|HTTPS| GH
  BROWSER -.->|创建标签前按环境生成| NP
```

### 主进程模块

| 模块 | 职责 |
| --- | --- |
| `src/main/index.ts` | 应用生命周期、单实例锁、主窗口创建、IPC 白名单注册、状态广播、备份导出 / 导入编排、代理测试入口 |
| `src/main/store.ts` | 环境档案、代理端点、设置与活动日志的本地持久化（`vela-data.json`，原子写入）；批量新建环境（错开硬件、轮换代理、应用出口地区预设）；代理密码优先经 `safeStorage` 加密，不可用时使用本机随机密钥的 AES-256-GCM |
| `src/main/browser.ts` | 浏览上下文与多标签（`WebContentsView`）管理；按环境创建 `persist:vela-<id>` 会话与指纹预加载脚本；追踪器拦截、请求头改写、权限与下载策略；应用代理与 WebRTC 策略 |
| `src/main/fingerprints.ts` | 根据环境配置生成注入页面的指纹脚本，构造 Client Hints 请求头与 UA 元数据 |
| `src/main/proxy.ts` | 通过临时会话经代理访问出口探测服务，返回延迟、出口 IP 与地区信息 |
| `src/main/backup.ts` | 备份加密信封：scrypt 密钥派生 + AES-256-GCM 认证加解密 |
| `src/main/updater.ts` | 应用内更新：检查、资产匹配、下载、SHA-256 校验与后台替换助手脚本 |
| `src/shared/*` | 主进程与渲染进程共享的类型、预设（系统 / 显卡 / 时区 / 语言 / 分辨率 / 代理出口地区等）与 `VelaBridge` 接口 |
| `src/preload/chrome.ts` | 通过 `contextBridge` 暴露白名单 `window.vela`；页面视图的指纹预加载脚本由主进程按环境生成到数据目录 `preloads/` |

### IPC 与进程安全边界

- **应用界面零特权**：主窗口与浏览窗口外壳启用 `contextIsolation: true`、`sandbox: true`，关闭 `nodeIntegration`，只能通过 `window.vela` 白名单桥访问主进程。
- **白名单桥接**：渲染进程只能调用 `window.vela` 暴露的接口；所有 `ipcMain.handle` 通道集中注册在 `src/main/index.ts`，浏览相关通道通过 `BrowserWindow.fromWebContents(event.sender)` 识别调用方上下文，不信任渲染层传入的身份。
- **导航受控**：主窗口拒绝 `window.open` 且仅允许 `file://` 原地导航，外部链接经主进程校验协议后交给系统浏览器打开。
- **外网页面容器**：每个页面标签使用独立沙箱 `WebContentsView`（`sandbox: true`、`nodeIntegration: false`、`webSecurity: true`），只加载该环境专属会话。为在页面脚本之前改写浏览器 API，它使用 `contextIsolation: false` 并加载主进程生成的纯指纹预加载脚本；脚本是自包含 IIFE，不调用 Node / Electron 特权 API、不向页面暴露 `require` 或 `process`，也不具备 `window.vela` 桥。
- **页面隔离与权限**：页面内容无法触达主进程能力；页面权限默认拒绝，仅放行全屏、剪贴板写入、指针锁定以及环境显式开启时的地理位置。
- **指纹注入**：指纹脚本由主进程写入数据目录并作为页面预加载脚本在文档脚本之前执行，覆盖 Navigator / Screen / Intl 时区 / Canvas / WebGL / Audio / 地理位置 / WebRTC 面；请求层由 `webRequest` 改写 UA、Accept-Language 与 Client Hints，`setWebRTCIPHandlingPolicy` 限制非代理 UDP，不修改 Electron 运行时文件。
- **凭据最小化**：代理密码只保存在主进程，加解密与备份导入导出都在主进程完成，渲染进程始终拿不到已保存的明文密码。

### 一次环境启动的数据流

1. 渲染进程调用 `window.vela.profiles.launch(id)`，主进程读取环境与绑定代理。
2. 取得 `persist:vela-<id>` 专属会话并安装会话钩子：请求拦截（追踪器）、请求头改写（UA / Accept-Language / Client Hints / DNT）、权限策略与下载保存；随后按代理配置调用 `session.setProxy`。
3. 为该环境生成指纹预加载脚本（`preloads/profile-<id>.cjs`），打开独立浏览窗口，再创建 `WebContentsView` 标签（同一会话 + 该预加载脚本）。
4. 标签以 WebRTC 策略开始加载；页面脚本执行前预加载已完成指纹覆写，导航过程中持续更新标签状态与拦截计数。保存正在运行的环境配置时，主进程会重写预加载并刷新标签页。
5. 关闭窗口结束运行状态，分区数据保留；执行「清除数据」会清空该分区的存储、缓存与登录状态。

### 持续集成与发布

| 工作流 | 触发条件 | 主要步骤 |
| --- | --- | --- |
| [`ci.yml`](.github/workflows/ci.yml) | 推送到 `main`、任意 Pull Request | `npm ci` → `npm run typecheck` → `npm test` → `npm run build`（`macos-latest`，不上传也不发布任何产物） |
| [`release.yml`](.github/workflows/release.yml) | 推送 `v*` 标签，或在 Actions 页面手动触发并填写版本号 | 校验标签与 `package.json` 版本一致 → `npm ci` → `typecheck` → `test` → `build` → `electron-builder --mac --arm64 --x64 --publish never` → 生成 `SHA256SUMS.txt` → `gh release create/edit` 创建或复用 Release 并上传 dmg、zip、可选 `latest-mac.yml` 与校验文件（`macos-14`，`contents: write`） |

- 发布说明自动取自 `CHANGELOG.md` 中对应版本的小节，并附上校验与应用内更新提示。
- 若 electron-builder 在打包时生成了 `latest-mac.yml`，工作流会一并上传；未生成时自动跳过，不影响应用内更新器（它直接读取 Release 资产与 SHA-256）。

## 目录结构

```text
vela-fingerprint-browser/
├── .github/workflows/      # CI（类型检查 / 测试 / 构建）与 Release（双架构打包发布）
├── assets/                 # 多尺寸品牌图标与 icon-source/ 程序化图标生成脚本
├── build/                  # 打包资源：icon.icns、icon.png、icon.iconset/
├── docs/                   # 架构说明 architecture.md 与界面截图 screenshots/
├── scripts/                # 构建、测试夹具、打包、ad-hoc 签名与本地发布脚本
├── src/
│   ├── main/               # 主进程：index / store / browser / fingerprints / proxy / backup / updater
│   ├── preload/            # chrome.ts：通过 contextBridge 暴露白名单 window.vela
│   ├── renderer/           # React 19 界面：工作台、环境管理、代理池、活动日志、设置、更新中心、多标签浏览窗口
│   └── shared/             # 共享类型、指纹预设与 VelaBridge 接口
├── tests/                  # node:test 单元测试与辅助工具
├── electron-builder.yml    # macOS 打包配置（dmg / zip，arm64 + x64，afterPack ad-hoc 签名）
├── package.json
├── tsconfig.json
├── vite.config.ts
├── CHANGELOG.md
├── LICENSE
└── README.md
```

## 指纹能力与已知边界

Vela 的目标是让每个环境的浏览器指纹**可控、一致、可复现**，并尽量贴近所模拟系统的真实特征。以下是我们认为需要提前说明的边界：

- **不保证绕过所有高级风控**。目标网站的风控通常综合评估 IP 信誉、指纹一致性、浏览器版本、账号历史与行为模式；Vela 只能改善环境隔离与常见指纹面的可控性，无法决定账号在第三方平台上的最终结果。
- **不提供验证码破解**。Vela 不内置打码、验证码识别、自动注册、撞库、批量登录或任何对抗平台规则的自动化脚本。
- **不隐藏你的真实 IP**。只有为环境绑定可用的代理后，该环境的流量才会经由代理出口；未绑定代理时直接使用本机网络。WebRTC 的「跟随代理 / 禁用」策略会限制非代理 UDP，但选择「真实」模式时页面可能看到你的真实网络地址。
- **代理质量取决于服务商**。测速结果通过经代理访问 `ipwho.is` 得到，仅反映当时的连通性、延迟与出口信息；IP 纯净度、地区准确性与稳定性需自行评估，第三方探测服务的可达性也会影响测速。
- **指纹注入基于官方 Electron 运行时与公开的 Chromium 接口 / 脚本覆写**，不修改内核源码。网站可能升级检测手段，少数依赖设备证明、调试器检测或 Widevine DRM 的站点可能表现异常；WebGL 显卡伪装只是向页面呈现的标识与参数，并不改变真实硬件。
- **指纹字段需要自洽**。例如语言地区与时区跨区、UA 声明的系统与平台标识不符，都会降低画像可信度；健康评分与环境自检页只是辅助提示，不代表任何风控通过率。
- **代理出口自动匹配是地区级预设**。它依据测速返回的国家代码与州/省名称，把语言、时区与坐标设为该地区的主要城市配置（多时区国家按州/省细分）；不在预设内的地区会提示手动设置。坐标并非代理服务器的精确位置，匹配前请确认代理出口稳定，且不要频繁变更已投入使用环境的地区配置。
- **噪声的稳定性**。Canvas / WebGL / Audio 噪声由环境种子派生，同一环境在相同配置下保持稳定，便于维持一致的浏览画像；克隆环境或重建种子会得到新的扰动。
- **追踪器拦截是域名级黑名单**，覆盖常见分析与广告域名，不是完整的 EasyList 类规则引擎；不会拦截第一方统计、CDN 同域脚本或 CNAME 伪装。
- **平台范围**。当前仅提供 macOS（arm64 / x64）构建；应用内自动更新仅支持 macOS 打包版，且依赖 GitHub Releases 可访问。
- **签名状态**。安装包为 ad-hoc 签名、未经 Apple 公证，首次手动安装需按[下载安装](#下载安装)中的说明放行；应用内更新替换完成后会自动移除新包的隔离属性。
- **合规使用**。请在遵守所在地区法律法规与目标网站服务条款的前提下使用 Vela，仅用于合法的多账号运营、跨境业务、广告投放测试、开发调试与个人隐私保护。

## 数据与隐私

### 数据存放在哪里

| 内容 | 位置 | 说明 |
| --- | --- | --- |
| 应用数据目录 | `~/Library/Application Support/Vela/` | Electron `userData`；可用环境变量 `VELA_DATA_DIR` 重定向 |
| 环境、代理、设置、活动日志 | `~/Library/Application Support/Vela/vela-data.json` | 权限 `0600`，先写临时文件再原子替换 |
| 各环境浏览数据 | 应用数据目录下 Chromium 管理的 `persist:vela-<id>` 分区 | Cookie、缓存、站点存储按环境隔离，互不共享 |
| 更新日志 | `~/Library/Application Support/Vela/update.log` | 记录更新助手脚本的执行过程 |
| 下载文件 | `~/Downloads/` | 由浏览器窗口保存，自动避让同名文件 |
| 更新临时文件 | 系统临时目录下的 `vela-updates/`、`vela-update-stage-*` | 安装完成后由更新助手清理 |
| 备份文件 | 导出时你选择的位置 | 默认文件名为 `Vela-备份-<日期>.vela`（加密）或 `.vela.json`（普通） |

### 加密与凭据

- **全部本地存储**：没有云端账号，环境配置与浏览数据不会离开你的 Mac。
- **代理密码**：保存时优先使用 Electron `safeStorage` 加密（在 macOS 上由系统钥匙串保护的密钥完成），密文以 `s:` 前缀的 Base64 写入数据文件，不以明文落盘。若运行环境不支持安全存储，则自动改用数据目录内随机生成、权限 `0600` 的本机密钥执行 AES-256-GCM（`l:` 前缀）；这弱于系统钥匙串，但仍为认证加密，不会以明文或仅编码形式保存。
- **加密备份**：使用 scrypt（`N=32768, r=8, p=1`，16 字节随机 salt）派生 256 位密钥，AES-256-GCM 加密（12 字节随机 IV + 认证标签），可发现密码错误或密文被篡改。**备份密码不会保存在任何地方，遗忘后无法恢复。** 普通备份不包含代理密码，导入后需要重新填写。
- **更新完整性**：下载的更新包在安装前必须通过 SHA-256 校验；缺少校验信息或哈希不匹配时会中止更新。

### 网络行为

- **无遥测**：Vela 不包含任何统计、埋点或崩溃上报 SDK，不收集也不上传你的环境配置、代理信息或浏览记录。
- 应用自身发起的网络请求仅限两类：检查与下载应用更新（`api.github.com`、GitHub Release 资产域名）；在你点击代理测速时，经所配置的代理访问 `https://ipwho.is/` 获取出口信息。其余网络流量均来自你在浏览窗口中访问的网站。
- 渲染页面使用随应用打包的本地字体资源（`@fontsource-variable/manrope`），不依赖外部 CDN。

### 清除与删除

- **清除数据**（环境卡片或浏览窗口菜单）：清空该环境的 Cookie、本地存储、缓存与登录状态，并重置拦截计数。
- **删除环境**：从配置中移除该环境并关闭其窗口。注意：磁盘上由 Chromium 管理的分区目录不会自动删除；如需彻底清除，请先对运行过的环境执行「清除数据」，或手动删除 `~/Library/Application Support/Vela/` 中对应的分区数据。
- **彻底卸载**：将 `Vela.app` 移到废纸篓后，手动删除 `~/Library/Application Support/Vela/` 即可清除所有本地数据。

## 路线图

> 以下为规划方向，不代表交付承诺或时间表；欢迎在 [Issues](https://github.com/tanghu55/vela-fingerprint-browser/issues) 中讨论与投票。

- [ ] 更多可调指纹面（如字体、媒体设备等）的可行性评估与更细的出口城市级校验
- [ ] 代理批量导入、批量测速与分组管理
- [ ] 界面多语言（English 等）
- [ ] 在具备条件时引入 Apple Developer ID 签名与公证，进一步降低首次安装门槛
- [ ] 扩充端到端测试与指纹回归基准
- [ ] 评估 Windows / Linux 版本的可行性

## 贡献

欢迎提交 Issue 与 Pull Request！

- **反馈问题**：请附上 macOS 版本、芯片类型（arm64 / x64）、Vela 版本、复现步骤与相关日志（如 `update.log`）。涉及安全漏洞时请勿在公开 Issue 中披露利用细节，先通过仓库主页所示方式私下联系维护者。
- **开发流程**：Fork → 新建分支 → `npm ci` → 修改代码 → 确保 `npm run typecheck`、`npm test`、`npm run build` 全部通过 → 提交 Pull Request。涉及打包或签名逻辑的改动，请同时验证 `npm run dist -- --arm64 --x64`。
- **约定**：TypeScript 严格模式；界面文案统一使用简体中文；不引入遥测、统计或外部字体 CDN；新增功能时同步更新 [CHANGELOG.md](CHANGELOG.md) 的 `[Unreleased]` 小节。
- **生成物**：`node_modules/`、`dist/`、`release/` 等已在 `.gitignore` 中忽略，请勿提交；`build/` 下的图标资源需要随仓库提交。

## 品牌资产

Vela 的应用图标为原创设计，由脚本程序化生成，不包含文字与任何第三方品牌图形：深墨蓝连续圆角方形（squircle）上，一道由**青柠 `#b9f36b` → 青绿 `#44d7c4` → 鸢尾紫 `#8b7cf6`** 流动的 V 形星帆光带被倾斜的星轨环绕，轨道右端悬着一颗四芒启明星；背景以左下青绿、右侧鸢尾紫的极光与一圈弥散极光弧烘托，光带带有白热灯芯与玻璃高光。16 / 32 / 64 px 小尺寸使用加粗轨道与星芒的专用光学校正版本，保证在 Dock 与访达中依然清晰可辨。

| 文件 | 用途 |
| --- | --- |
| [build/icon.icns](build/icon.icns) | macOS 应用图标，由 `electron-builder.yml` 写入 `Vela.app` |
| [build/icon.png](build/icon.png) | 1024 × 1024 母版（RGBA，含柔和投影） |
| `build/icon.iconset/` | iconset 源文件：16、32、64、128、256、512、1024 及对应 @2x 共 10 项 |
| [assets/icon-1024.png](assets/icon-1024.png) · [icon-512.png](assets/icon-512.png) · [icon-256.png](assets/icon-256.png) · [icon-128.png](assets/icon-128.png) · [icon-64.png](assets/icon-64.png) · [icon-32.png](assets/icon-32.png) · [icon-16.png](assets/icon-16.png) | README 与外部展示用多尺寸 PNG |
| [assets/icon-source/generate_icon.py](assets/icon-source/generate_icon.py) | 图标生成脚本（numpy + Pillow，macOS 上调用 `iconutil`） |
| [assets/icon-source/preview/contact-sheet.png](assets/icon-source/preview/contact-sheet.png) | 深色 / 浅色 / 蓝灰三种桌面底色下的多尺寸预览 |
| [assets/social-preview.png](assets/social-preview.png) | 1280 × 640 社交分享封面（可上传为仓库的 Social preview）；源文件为 `assets/icon-source/social-preview.html` |

重新生成全部图标资产（需要 Python 3.9+、Pillow、numpy；macOS 自带 `iconutil`）：

```bash
python3 -m pip install pillow numpy   # 如环境中尚未安装
python3 assets/icon-source/generate_icon.py
```

脚本支持 `--preview <目录>` 仅输出预览，以及 `--set key=value` 临时调整设计参数。

## 许可证

[MIT License](LICENSE) © 2026 tanghu55

你可以自由使用、修改、分发与再许可本软件，包括商业用途，但需保留版权声明与许可声明；软件按「原样」提供，不附带任何明示或暗示的担保。完整变更记录见 [CHANGELOG.md](CHANGELOG.md)，技术细节见 [docs/architecture.md](docs/architecture.md)。

---

<p align="center"><sub>Vela · 星帆指纹浏览器 —— 愿每一面帆，都驶向自己的星海。</sub></p>
