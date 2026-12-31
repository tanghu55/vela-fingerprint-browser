# Vela Atlas 实现记录（v1.4.0 正式版）

> 版本：`1.4.0` · 2026-12-31  
> 范围：Atlas 设计系统已覆盖全部主窗口页面与浏览窗口：Orbit Sidebar、工作台 Observatory、空间图集 / Passport / 画廊、Space Studio（单个 + 批量）、Atlas 浏览窗口、Launchpad、网络 / 动态 / 设置；术语统一为「空间」。

## 如何打开预览版 / 正式版

- 正式版：`/Applications/Vela.app`（通过应用内更新从 v1.3.1 升级到 v1.4.0，保留原有数据）。
- 数据目录：`~/Library/Application Support/Vela`（正式版数据目录不变）。
- 预览应用 `~/Applications/Vela Atlas Preview.app` 使用独立数据目录，可继续保留用于对比。
- 安装包：`release/Vela-1.4.0-arm64.dmg`、`release/Vela-1.4.0-x64.dmg` 及对应 zip；GitHub Release：https://github.com/tanghu55/vela-fingerprint-browser/releases/tag/v1.4.0

## 已落地

### 第一阶段 · 设计系统 + 工作台 + 空间图集
- 深墨 / 纸白双主题 token、Space Grotesk + PingFang SC 字体、青柠 + 青绿 + 鸢尾紫配色。
- 保留左侧栏并重绘为 224px Orbit Sidebar：品牌区、工作台 / 空间 / 网络 / 动态 / 设置、空间分组彩点、版本动态卡。
- 顶部 Command Bar：⌘K 搜索、Live Sessions 弹层（切换窗口 / 全部关闭）、主题、通知、GitHub。
- 工作台 Observatory：遥测条（Number Ticker）、空间星图（真实节点、光核、粒子、节点弹簧悬停）、正在运行、配置信号、最近空间、最近动态。
- 空间图集 / Passport：空间索引 + 指纹签名图（SignatureGraph）、出口地球（ZoneGlobe）、健康环、概览 / 配置检查 / 活动记录、备注、空间自检。
- 新增 SpaceSigil、SignatureGraph、NumberTicker、ParticleField；用户可见术语统一为「空间」。

### 第二阶段 · Space Studio + 浏览窗口 + Launchpad
- Space Studio 全屏三栏编辑器：章节轨（基础信息 / 设备指纹 / 网络与隐私 / 启动与搜索 + 系统预设 + Seed）、中间表单、右侧 Live Passport（Sigil、健康环、检查列表、配置 Snapshot）。
- Atlas 浏览窗口：空间 Sigil 切换药丸、地址栏「安全空间」盾牌、身份色 2px 底线、Atlas 标签与工具栏。
- Launchpad 新标签页：动态问候、渐变强调词、搜索框（搜索引擎菜单）、8 个常用站点卡、空间信息条（系统 / Chrome / 城市时间 / 出口 / WebRTC / Seed）。

### 第三阶段 · 空间画廊 + 网络 / 动态 / 设置
- 空间画廊第三视图：TiltCard 3D 倾斜 + 跟随聚光、签名缩略、运行状态、摘要与快速操作。
- 网络 / Route Atlas、动态 / Signal Log、设置 / Console 统一 Atlas 视觉与文案。

### 第四阶段 · 批量 Studio + 进阶动效
- **批量创建整合进 Space Studio**：环境页「批量新建」打开全屏批量 Studio（步骤轨、表单、右侧批量预览叠卡、数量 / 前缀 / 分组 / 系统 / 代理轮换 / 地区匹配 / 硬件错开），复用原有 `profiles.createBatch` IPC；原居中弹窗移除。
- **液态光核**：工作台 Vela 核心叠加旋转的虹彩 conic 液态层（小面积，不铺满背景）。
- **Launchpad 粒子与 3D 卡片**：Canvas 2D 低密度粒子层（约 38 个、随指针互动、隐藏 / 减少动态时暂停）；8 个站点卡支持 3D 倾斜 + 跟随聚光。
- **Sigil 共享元素飞行**：空间图集切换空间时，列表行的 SpaceSigil 以 360ms 曲线飞到 Passport 头部；减少动态时跳过。
- **保存光束**：Space Studio 保存期间扫过一道青柠 / 白色光束。
- 新增通用 TiltCard 组件；E2E 加固错误代理密码断言的重试逻辑（最多 3 次，仍要求拒绝）。

## 本机性能实测（Apple Silicon，开发构建，临时数据目录，1440×900）

| 指标 | 结果 |
| --- | --- |
| 工作台 3 秒 rAF（星图 + 粒子 + 液态光核 + 光核环运行中） | 120 fps（平均帧间隔 8.33 ms，p95 8.9–9.3 ms，max 9.3–9.4 ms） |
| 工作台 ↔ 空间图集切换（10 次） | 27–90 ms（多数 32–46 ms） |
| 工作台空闲 CPU（3 秒平均） | GPU 约 2.4%，Renderer 约 1.6%，Browser 约 0.01% |
| 工作台内存 | Renderer working set 约 145 MB，JS heap 约 9.5 MB |
| Studio 打开（3 次） | 64 / 50 / 47 ms |
| Studio 章节切换（4 次） | 115 / 38 / 42 / 36 ms |
| Launchpad 2 秒 rAF（含粒子层） | 120 fps，平均 8.33 ms，p95 9.1–9.2 ms，max 9.4 ms |
| 控制台错误 | 0 |

说明：数值随机器、窗口尺寸、打开窗口数量与数据量变化；120 Hz 屏幕下 rAF 以 8.33 ms 为基准。

## 验证

- TypeScript 检查通过；单元测试 16/16；E2E 26/26（含画廊视图、Sigil 飞行、Space Studio 章节 / Passport、批量 Studio 预览、Launchpad 渲染）。
- 打包态应用冒烟测试通过；正式版数据目录不受影响。

## 文件与截图

- 设计稿与设计说明：`design/redesign-v2/`
- 实际运行截图：`docs/screenshots/atlas-preview/`
  - `dashboard.png` / `dashboard-liquid.png`：工作台与液态光核
  - `dashboard-sessions.png`：Live Sessions 弹层
  - `dashboard-light.png` / `spaces-light.png` / `gallery-light.png` / `launchpad-light.png` / `browser-chrome-light.png`：浅色纸面主题
  - `spaces.png` / `spaces-running.png`：空间图集 / Passport
  - `gallery.png`：空间画廊（3D 倾斜 + 聚光）
  - `studio-basic.png` / `studio-network.png` / `studio-light.png`：Space Studio
  - `batch-studio.png`：批量创建 Studio
  - `browser-chrome.png`：Atlas 浏览窗口 chrome
  - `launchpad.png`：Launchpad（含粒子与 3D 卡片）
  - `network.png` / `activity.png` / `settings.png`：网络 / 动态 / 设置页
