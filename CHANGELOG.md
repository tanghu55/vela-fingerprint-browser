# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 的书写规范，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [1.1.0] - 2026-12-26

### Added

- 环境管理与工作台新增「全部关闭」：确认后并行关闭所有运行中的隔离浏览窗口，保留各环境的 Cookie 与登录状态，并在活动日志记录汇总条目。
- 新增本地响应速度基准 `tests/perf.mjs`（`npm run test:perf`），覆盖启动、切页、打开编辑器、启动环境与重资源页面加载。

### Changed

- 主窗口页面切换过渡由 0.2 秒等待式退出缩短为快速交叉过渡，环境卡片入场动画减短，减少点击后的迟滞感。
- 浏览窗口标题栏空白区域恢复 Chromium 原生拖拽，窗口移动更跟手；双击空白遵循 macOS 窗口缩放，新建标签请使用 `+` 或 `⌘T`。
- 移除顶栏、统计卡、编辑器遮罩与预览、新标签页中的高开销实时模糊/backdrop-filter，改用更柔和的径向渐变与略高不透明度表面，保持视觉风格并降低 GPU 负载。
- 恢复页面标签与浏览窗口外壳的 Chromium 默认后台节流；后台或非活动窗口不再持续以满帧运行动画与计时器。
- 环境启动时并行加载浏览窗口外壳与首个标签页；多启动网址仍按顺序注册为标签。
- 请求头改写钩子按会话缓存配置，仅在环境保存后失效；权限检查改用只读引用，避免子资源请求重复克隆环境配置。
- Canvas 与 WebGL 指纹噪声对超过 12 万像素的表面采用限幅步长采样，降低大型画布的脚本开销。

### Fixed

- 改进同时运行多个环境时的资源争用与界面卡顿，批量启动、切换和关闭环境更加稳定顺滑。
- 工作台「当前运行」统计下方补充「全部关闭」入口，运行中的环境可一次收尾。

### Performance

- 本机 Apple Silicon 基准（`npm run test:perf`，同为开发构建、隔离数据目录）：冷启动到工作台约 485 ms → 380–429 ms；主窗口切页约 311–353 ms → 99–147 ms；启动环境窗口约 242–291 ms → 149–195 ms。实际数值随机器与后台负载变化。

## [1.0.2] - 2026-12-26

### Added

- 新增打包态自更新端到端验收脚本 `tests/update-e2e.mjs` 与 `npm run test:update` 命令，覆盖检查、下载、SHA-256 校验、助手替换、签名验证、重启与数据目录延续。

### Changed

- 刷新 README 与 docs/screenshots 中的界面截图至 v1.0.2，并补充打包态更新自检说明。
- 在 README 脚本表中补充 `npm run test:update` 的用法。

## [1.0.1] - 2026-12-26

### Changed

- 改进应用内更新的打包态自检流程：在隔离数据目录中可通过 `VELA_UPDATE_AUTOTEST=1` 自动完成「检查 → 下载 → SHA-256 校验 → 替换重启」全链路验证。
- 代理凭据存储改为直接尝试 Electron `safeStorage`，不可用时回退到本机随机密钥 AES-256-GCM，消除已弃用 API 的启动告警。
- 同步界面截图、架构文档与最新实现说明。

### Fixed

- 修复在缺少系统安全存储的环境中初始化凭据模块时的多余探测与告警输出。
- 自更新助手在测试数据目录启动时保留 `--vela-data-dir` 参数，确保重启后的应用继续使用同一数据目录。

### Security

- 代理凭据回退路径由 Base64 编码升级为使用数据目录内 `0600` 权限随机密钥的 AES-256-GCM 认证加密。

## [1.0.0] - 2026-12-26

Vela · 星帆指纹浏览器首个公开版本：一个从零研发、面向 macOS 的原创桌面指纹浏览器。

### Added

- **多环境隔离**：每个环境使用独立的持久会话分区 `persist:vela-<id>`，Cookie、站点存储与缓存彼此隔离；支持分组、备注、头像配色、克隆环境、批量启动、批量删除与清除数据。
- **指纹矩阵**：可配置 User-Agent 与 Client Hints、`navigator.platform`、CPU 核心数、设备内存、屏幕分辨率、设备像素比、Canvas / WebGL / Audio 噪声、WebGL 显卡厂商与渲染器、时区、语言、地理位置、WebRTC 策略与 Do Not Track；内置 macOS / Windows 11 / Ubuntu Linux 预设与 9 款显卡伪装档位。
- **环境自检**：内置自检页与环境健康评分，帮助发现 UA 与系统不一致、时区与语言跨区、WebRTC 泄漏风险等问题。
- **代理池**：支持 HTTP / HTTPS / SOCKS5 代理与账号密码认证、连通性测速、出口 IP 与国家 / 地区 / 城市识别；可为每个环境单独绑定代理。
- **隐私拦截**：按环境开关的常见追踪器与广告域名拦截（Google Analytics、DoubleClick、Facebook、Hotjar 等），并在浏览窗口中实时计数。
- **多标签浏览窗口**：自研浏览窗口，支持多标签页、地址栏、前进 / 后退 / 刷新、新标签页、环境自检页，以及下载文件自动保存至「下载」目录。
- **加密备份**：支持导出与导入环境配置备份；加密备份使用 scrypt（N=32768，r=8，p=1）派生密钥、AES-256-GCM 认证加密（随机 salt 与 IV），普通备份不包含代理密码。
- **应用内更新中心**：基于 GitHub Releases API 检查更新，按架构选择 `Vela-<version>-<arch>.zip`，下载后校验 SHA-256，再由后台助手脚本解压、替换并重启；替换失败时自动回滚，更新过程写入 `update.log`。
- **界面与外观**：简体中文界面，支持深色、浅色与跟随系统主题；提供工作台、活动日志与精致的桌面端视觉。
- **原创品牌资产**：原创应用图标（深墨蓝圆角方形、青柠 → 青绿 → 鸢尾紫流动的 V 形星帆光带与星轨启明星），附带程序化图标生成脚本 `assets/icon-source/generate_icon.py`。
- **开源与自动化**：MIT 许可证；GitHub Actions 持续集成（类型检查、单元测试、构建）与标签触发的 macOS 双架构（arm64 / x64）打包发布流水线。

### Security

- 应用界面窗口启用 `contextIsolation`、`sandbox` 并关闭 `nodeIntegration`，只能通过 `contextBridge` 暴露的白名单 API 与主进程通信；外部页面容器使用沙箱与按环境生成的纯指纹预加载脚本，不暴露 Node、Electron 特权或 `window.vela`。
- 代理密码优先使用 Electron `safeStorage` 加密后落盘；系统安全存储不可用时改用本机随机密钥的 AES-256-GCM，不以明文写入本地数据文件。
- 应用更新包在安装前强制校验 SHA-256，校验信息缺失或哈希不匹配时中止更新。
- 页面指纹脚本由主进程按环境生成，作为沙箱页面容器的预加载在文档脚本之前执行；脚本自包含且不暴露任何特权 API。

[Unreleased]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/tanghu55/vela-fingerprint-browser/releases/tag/v1.0.0
