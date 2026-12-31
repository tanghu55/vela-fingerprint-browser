# 更新日志

本项目遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 的书写规范，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [1.4.0] - 2026-12-31

Atlas 正式版：全新视觉系统与空间工作流，保留原有环境标识、持久分区与全部数据。

### Added

- **Atlas 设计系统**：深墨 / 纸白双主题、Space Grotesk 显示字体、青柠（行动）+ 青绿（数据）+ 鸢尾紫（次强调）配色；新增 SpaceSigil 空间符、SignatureGraph 签名图、NumberTicker 数字滚动、ParticleField 粒子层、TiltCard 3D 倾斜卡等通用组件。
- **Orbit Sidebar 与 Command Bar**：保留并重绘左侧栏（工作台 / 空间 / 网络 / 动态 / 设置、空间分组、版本动态卡）；顶部栏新增 Live Sessions 弹层与运行会话胶囊，可切换窗口或全部关闭。
- **工作台 Observatory**：遥测条、空间星图（真实空间节点、光核、粒子、弹簧悬停）、正在运行、配置信号、最近空间与最近动态；Vela 光核带液态虹彩效果。
- **空间图集**：「空间索引 + Passport」双栏布局，含指纹签名图、出口路线地球、健康环、配置检查、活动记录与备注；支持第三种**画廊视图**（3D 倾斜 + 跟随聚光 + 签名缩略 + 快速启动 / 编辑）。切换空间时 Sigil 共享元素飞入 Passport。
- **Space Studio 全屏编辑器**：左侧章节轨（基础信息 / 设备指纹 / 网络与隐私 / 启动与搜索 + 系统预设 + Seed）、中间表单、右侧 Live Passport（Sigil、健康环、检查列表、当前配置 Snapshot）与保存光束；原居中弹窗移除。
- **批量创建整合进 Space Studio**：步骤轨、表单、右侧批量预览叠卡；数量 1–30、前缀、分组、系统预设、代理轮换、按出口自动匹配地区、错开硬件，复用 `profiles.createBatch`。
- **Atlas 浏览窗口**：空间 Sigil 切换药丸、地址栏「安全空间」标识、身份色 2px 底线、Atlas 标签 / 工具栏 / 自检入口。
- **Launchpad 新标签页**：动态问候与渐变强调词、搜索框、8 个常用站点卡（3D 倾斜 + 聚光）、Canvas 粒子层、底部空间信息条（系统 / Chrome / 城市时间 / 出口 / WebRTC / Seed）；保留纯色背景切换。
- **网络 / Route Atlas、动态 / Signal Log、设置 / Console**：按 Atlas 视觉重绘，操作逻辑、代理协议、筛选、清空、备份、更新与主题设置保持不变。

### Changed

- 用户可见术语统一为「空间」；代码内部标识（`profile`、`env-*`、路由 key）与持久分区 ID 保持不变，现有数据目录可直接复用。
- 页面切换过渡、按钮高光、星图节点弹簧、签名描线、健康环与进度条过渡等都遵循 `prefers-reduced-motion`；Canvas 粒子在窗口不可见时暂停。
- E2E「错误代理密码必须被拒绝」断言增加最多 3 次重试的加固。

### Performance

- 本机 Apple Silicon、1440×900 实测：工作台（星图 + 粒子 + 液态光核）3 秒 rAF 约 120 fps；Launchpad 2 秒 rAF 约 120 fps；工作台 ↔ 空间图集切换 27–90 ms；Space Studio 打开 47–64 ms、章节切换 36–115 ms；控制台错误 0。

### Tests

- TypeScript 类型检查通过；单元测试 16/16；E2E 26/26（含画廊、Sigil 飞行、Space Studio 章节 / Passport、批量 Studio 预览、Launchpad、代理路由与备份）。

## [1.3.1] - 2026-12-26

- 重构空间仪表盘、侧边栏和顶栏，新增快速打开空间的入口。

- 浏览窗口右上角可切换已打开的空间，也可以直接启动其他空间。工具栏新增空间自检入口。
- 新标签页改为居中时钟、搜索框和紧凑常用站点，支持按空间保存流光或纯色背景偏好。
- 增加离线浏览窗口测试，覆盖双主题、背景偏好、搜索、切换空间保留草稿及自检入口。

## [1.2.0] - 2026-12-26

### Added

- **代理出口地区智能匹配**：环境编辑器选择代理后显示出口地区卡片，可一键把语言、时区、经纬度与地理位置模拟对齐到出口地区；已有测速结果时直接匹配，没有有效结果时先测试出口再匹配。
- **出口地区预设库**：覆盖美国、加拿大、英国、德国、法国、西班牙、意大利、荷兰、日本、韩国、新加坡、澳大利亚、巴西、印度、俄罗斯、中国台湾、泰国、越南、印度尼西亚等地区；美国、加拿大、澳大利亚、巴西、俄罗斯按州/省细分时区并选择对应城市坐标。
- **批量新建环境**：环境页新增「批量新建」弹窗，一次创建 1–30 个按前缀自动编号的环境，可指定分组与系统预设；自动错开 GPU、分辨率、CPU、内存与 DPR；支持在已检测成功的代理间轮换，并按每个代理的出口地区自动匹配语言、时区与坐标。
- **代理一致性健康检查**：当代理测速结果包含出口地区时，健康评分新增「代理地区与指纹一致」检查；环境编辑器、环境卡片、表格与工作台均会依据代理出口给出 8 项检查与对应评分。
- 代理测速结果新增 ISO 国家代码 `countryCode`；旧测速结果只有国家名称时也会自动映射（如 United States → US），无需重新检测即可使用地区匹配。
- 扩展语言与时区选项：新增 Canadian / Australian / Singapore / India English、意大利语、荷兰语、泰语、越南语、印尼语，以及北美、加拿大、澳大利亚、巴西、俄罗斯与东南亚的细分时区。
- 新增 `tests/unit/presets.test.mjs` 地区解析与代理健康检查用例，以及 E2E 的出口地区一键匹配、批量新建 UI 流程验证。

### Changed

- 代理测速解析 `country_code`，出口地区信息更完整；代理池与编辑器展示保持一致。
- 环境编辑器健康预览会在选择已测速代理后实时反映地区不一致；退出代理或修改时区/语言后卡片自动回到待匹配状态。
- 截图脚本与界面预览新增「出口地区智能匹配」与「批量新建环境」两张演示图。

### Performance

- 批量新建在单次 IPC 中完成全部环境生成并只持久化一次，避免逐条保存带来的重复写入与界面卡顿；生成上限 30 个，不自动启动。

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

[Unreleased]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.4.0...HEAD
[1.4.0]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/tanghu55/vela-fingerprint-browser/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/tanghu55/vela-fingerprint-browser/releases/tag/v1.0.0
