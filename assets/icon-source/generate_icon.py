#!/usr/bin/env python3
"""Vela · 星帆指纹浏览器 — 原创应用图标生成脚本
=====================================================================
本脚本以纯数学方式（numpy 矢量场 + Pillow 重采样）绘制 Vela 的原创图标：
深墨蓝连续圆角方形（squircle）之上，一道由青柠 → 青绿 → 鸢尾紫流动的
「V 形星帆光带」被一条倾斜的星轨环绕，轨道的右端停着一颗四芒启明星。

所有形状、渐变、光晕均由本脚本原创生成，不含任何文字或第三方图形资产。

用法（在仓库根目录执行）：
    python3 assets/icon-source/generate_icon.py              # 生成全部资产
    python3 assets/icon-source/generate_icon.py --preview /tmp/vela-icon   # 仅生成预览

依赖：Python 3.9+、Pillow、numpy；macOS 上生成 .icns 还需系统自带的 iconutil。
"""
from __future__ import annotations

import argparse
import ast
import math
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BUILD = ROOT / "build"
ASSETS = ROOT / "assets"

DESIGN = 1024.0  # 设计坐标系：1024 × 1024，与最终母版像素一一对应


# ---------------------------------------------------------------------------
# 基础工具
# ---------------------------------------------------------------------------
def rgb(hexstr):
    h = hexstr.lstrip("#")
    return np.array([int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def clamp01(x):
    return np.clip(x, 0.0, 1.0)


def smoothstep(e0, e1, x):
    t = clamp01((x - e0) / (e1 - e0))
    return t * t * (3.0 - 2.0 * t)


def ramp(stops, t):
    """多段线性渐变。stops: [(pos, '#hex'), ...]，t 为任意形状数组，返回 (..., 3)。"""
    pos = np.array([s[0] for s in stops], dtype=np.float32)
    cols = np.stack([rgb(s[1]) for s in stops])
    t = np.clip(t, 0.0, 1.0)
    out = np.empty(t.shape + (3,), dtype=np.float32)
    for c in range(3):
        out[..., c] = np.interp(t, pos, cols[:, c]).astype(np.float32)
    return out


def blur(a, sigma):
    """高斯模糊（FFT 实现，支持 float32 的 2D / 3D 数组；边缘 reflect 填充）。"""
    if sigma <= 0:
        return a
    if a.ndim == 3:
        return np.stack([blur(a[..., i], sigma) for i in range(a.shape[-1])], axis=-1)
    pad = int(math.ceil(sigma * 3.6))
    pad = max(0, min(pad, min(a.shape) - 1))
    ap = np.pad(a, pad, mode="reflect") if pad else a
    h, w = ap.shape
    fy = np.fft.fftfreq(h).astype(np.float32)[:, None]
    fx = np.fft.rfftfreq(w).astype(np.float32)[None, :]
    kernel = np.exp(-2.0 * (math.pi ** 2) * (sigma ** 2) * (fx * fx + fy * fy)).astype(np.float32)
    out = np.fft.irfft2(np.fft.rfft2(ap.astype(np.float32)) * kernel, s=(h, w)).astype(np.float32)
    return out[pad : pad + a.shape[0], pad : pad + a.shape[1]] if pad else out


def shift2d(a, dx, dy):
    """整数像素平移，空出的区域填 0。"""
    dx, dy = int(round(dx)), int(round(dy))
    out = np.zeros_like(a)
    h, w = a.shape[:2]
    xs0, xs1 = max(0, dx), min(w, w + dx)
    ys0, ys1 = max(0, dy), min(h, h + dy)
    if xs1 > xs0 and ys1 > ys0:
        out[ys0:ys1, xs0:xs1] = a[ys0 - dy : ys1 - dy, xs0 - dx : xs1 - dx]
    return out


def over(rgb_bg, color, alpha):
    """普通 alpha 合成：rgb_bg (H,W,3)，color 为 (3,) 或 (H,W,3)，alpha 为 (H,W)。"""
    a = clamp01(alpha)[..., None]
    col = np.asarray(color, dtype=np.float32)
    return rgb_bg * (1.0 - a) + col * a


def screen(rgb_bg, color, alpha):
    """滤色叠加发光：rgb_bg (H,W,3)，color 为 (3,) 或 (H,W,3)，alpha 为 (H,W)。"""
    a = clamp01(np.asarray(alpha, dtype=np.float32))[..., None]
    col = np.asarray(color, dtype=np.float32)
    layer = clamp01(col * a)
    return 1.0 - (1.0 - rgb_bg) * (1.0 - layer)


# ---------------------------------------------------------------------------
# 几何：圆角方形、贝塞尔光带、椭圆轨道
# ---------------------------------------------------------------------------
def rounded_rect_sdf(X, Y, cx, cy, half, radius):
    qx = np.abs(X - cx) - (half - radius)
    qy = np.abs(Y - cy) - (half - radius)
    outside = np.sqrt(np.maximum(qx, 0.0) ** 2 + np.maximum(qy, 0.0) ** 2)
    return (outside + np.minimum(np.maximum(qx, qy), 0.0) - radius).astype(np.float32)


def cubic(p0, p1, p2, p3, n):
    t = np.linspace(0.0, 1.0, n, dtype=np.float32)[:, None]
    mt = 1.0 - t
    pts = (mt ** 3) * np.array(p0, np.float32) + 3 * (mt ** 2) * t * np.array(p1, np.float32) \
        + 3 * mt * (t ** 2) * np.array(p2, np.float32) + (t ** 3) * np.array(p3, np.float32)
    return pts.astype(np.float32)


def vela_path(n=72):
    """星帆 V 形：左帆从左上收拢至底部顶点，右帆再向右上扬起，两臂略向外鼓。"""
    left = cubic((322, 304), (358, 418), (446, 592), (512, 706), n)
    right = cubic((512, 706), (578, 592), (666, 418), (702, 304), n)
    return np.vstack([left, right[1:]])


def arc_params(pts):
    seg = np.sqrt(((pts[1:] - pts[:-1]) ** 2).sum(axis=1))
    cum = np.concatenate([[0.0], np.cumsum(seg)]).astype(np.float32)
    return (cum / cum[-1]).astype(np.float32)


def stroke_fields(X, Y, pts, cum, reach, scale):
    """折线描边距离场：返回到中心线的最短距离 d 与最近点的弧长参数 t。
    只在 reach 范围内精确求值（其余区域 d 保持大值），以裁剪窗口加速。"""
    H, W = X.shape
    d = np.full((H, W), np.float32(1e6), np.float32)
    t = np.zeros((H, W), np.float32)
    for i in range(len(pts) - 1):
        ax, ay = float(pts[i][0]), float(pts[i][1])
        bx, by = float(pts[i + 1][0]), float(pts[i + 1][1])
        x0 = max(0, int(math.floor((min(ax, bx) - reach) * scale)))
        x1 = min(W, int(math.ceil((max(ax, bx) + reach) * scale)) + 1)
        y0 = max(0, int(math.floor((min(ay, by) - reach) * scale)))
        y1 = min(H, int(math.ceil((max(ay, by) + reach) * scale)) + 1)
        if x1 <= x0 or y1 <= y0:
            continue
        xs = X[y0:y1, x0:x1]
        ys = Y[y0:y1, x0:x1]
        vx, vy = bx - ax, by - ay
        l2 = vx * vx + vy * vy
        h = np.clip(((xs - ax) * vx + (ys - ay) * vy) / l2, 0.0, 1.0)
        dx = xs - ax - h * vx
        dy = ys - ay - h * vy
        dist = np.sqrt(dx * dx + dy * dy).astype(np.float32)
        sub = d[y0:y1, x0:x1]
        m = dist < sub
        if not m.any():
            continue
        sub[m] = dist[m]
        tt = cum[i] + h * (cum[i + 1] - cum[i])
        tsub = t[y0:y1, x0:x1]
        tsub[m] = tt[m]
    return d, t


def ellipse_fields(X, Y, cx, cy, rx, ry, theta_deg):
    """倾斜椭圆的一阶距离近似与参数角 phi。"""
    th = math.radians(theta_deg)
    ct, st = math.cos(th), math.sin(th)
    dx, dy = X - cx, Y - cy
    u = dx * ct + dy * st
    v = -dx * st + dy * ct
    q = np.sqrt((u / rx) ** 2 + (v / ry) ** 2)
    g = np.sqrt((u / (rx * rx)) ** 2 + (v / (ry * ry)) ** 2) / np.maximum(q, 1e-6)
    dist = ((q - 1.0) / np.maximum(g, 1e-9)).astype(np.float32)
    phi = np.arctan2(v / ry, u / rx).astype(np.float32)
    return dist, phi, u, v


# ---------------------------------------------------------------------------
# 设计参数
# ---------------------------------------------------------------------------
BASE_CFG = dict(
    # —— 容器
    corner_radius=186.0,       # 圆角半径（设计像素）
    corner_soft=15.0,          # 连续圆角平滑度（高斯模糊后再锐化阈值）
    shadow_offset=(0.0, 18.0),
    shadow_sigma=21.0,
    shadow_opacity=0.46,
    # —— 构图
    mark_shift=(-5.0, 1.0),    # 整体标志的视觉居中微调
    # —— V 形星帆光带
    v_width=96.0,
    v_taper=0.20,              # 两端向帆尖收窄的比例
    v_edge_soft=1.0,
    v_core=0.44,               # 中心白热强度
    v_core_reach=0.56,         # 白热核心占半宽的比例
    v_spec=0.56,               # 玻璃高光强度
    v_glow_wide=0.44,          # 宽幅极光光晕强度
    v_glow_wide_sigma=56.0,
    v_glow_mid=0.32,
    v_glow_mid_sigma=19.0,
    # —— 轨道
    ring_center=(512.0, 500.0),
    ring_rx=304.0,
    ring_ry=108.0,
    ring_tilt=-19.0,
    ring_width=21.0,
    ring_back_opacity=0.64,
    ring_front_opacity=0.97,
    ring_glow=0.34,
    ring_glow_sigma=15.0,
    # —— 四芒启明星
    star_at=0.0,               # 在轨道参数角 phi 上的位置（0 = 右端）
    star_rh=42.0,
    star_rv=56.0,
    star_rot=-6.0,
    star_halo=1.0,
    # —— 容器光感
    bg_lift=1.0,
    vignette=0.33,
    aurora_arc=0.15,           # 背景极光弧强度（与星轨呼应的弥散光带）
    aurora_rx=336.0,
    aurora_ry=150.0,
    aurora_width=56.0,
    aurora_sigma=30.0,
    gloss=1.0,
    rim=1.0,
    grain=1.0,
)
SMALL_CFG = dict(v_width=104.0, v_taper=0.12, v_core=0.50, v_core_reach=0.62, ring_width=28.0, ring_ry=112.0,
                 star_rh=52.0, star_rv=64.0, ring_glow=0.26, v_glow_wide=0.32, v_glow_mid=0.22, star_halo=0.75, v_spec=0.36)
TINY_CFG = dict(v_width=114.0, v_taper=0.06, v_core=0.60, v_core_reach=0.72, ring_width=36.0, ring_ry=116.0,
                star_rh=72.0, star_rv=82.0, ring_back_opacity=0.86, ring_front_opacity=1.0, ring_glow=0.12,
                v_glow_wide=0.20, v_glow_mid=0.10, star_halo=0.4, v_spec=0.18, gloss=0.7, rim=1.2, grain=0.0,
                shadow_sigma=19.0, shadow_opacity=0.42, ring_glow_sigma=10.0)


def cfg_for_size(size, base=None):
    cfg = dict(base or BASE_CFG)
    if size <= 32:
        cfg.update(TINY_CFG)
    elif size <= 64:
        cfg.update(SMALL_CFG)
    return cfg


# 调色板
INK_TOP, INK_MID, INK_BOT = "#0c1936", "#08122a", "#050915"
WHITE = np.array([1.0, 1.0, 1.0], dtype=np.float32)

# 星帆光带的流动渐变：青柠 → 青绿 → 鸢尾紫
V_STOPS = [(0.0, "#b9f36b"), (0.22, "#86f28f"), (0.50, "#44d7c4"), (0.76, "#4fb9e0"), (1.0, "#8b7cf6")]
# 轨道沿逆时针方向流动：右端（星）鸢尾紫 → 底部青绿 → 左端青柠 → 顶部天青蓝 → 回到紫
RING_STOPS = [(0.0, "#c0b2ff"), (0.25, "#3fd6c8"), (0.5, "#b9f36b"), (0.75, "#52bdf0"), (1.0, "#c0b2ff")]

# 阴影颜色（近黑的深墨蓝）
SHADOW_RGB = np.array([0.012, 0.020, 0.045], dtype=np.float32)


# ---------------------------------------------------------------------------
# 渲染
# ---------------------------------------------------------------------------
def render_art(R, cfg):
    """在 R×R 内部网格上绘制图标内部画面（不透明）。返回 (rgb, squircle_alpha)。"""
    s = R / DESIGN
    coords = ((np.arange(R, dtype=np.float32) + 0.5) / s).astype(np.float32)
    X, Y = np.meshgrid(coords, coords)

    # ---------- 1. 连续圆角方形遮罩（squircle） ----------
    sd = rounded_rect_sdf(X, Y, 512.0, 512.0, 412.0, cfg["corner_radius"])
    hard = (sd < 0).astype(np.float32)
    b = blur(hard, cfg["corner_soft"] * s)
    sq = smoothstep(0.492, 0.508, b).astype(np.float32)

    # ---------- 2. 深墨蓝底 + 极光氛围 ----------
    ty = clamp01((Y - 90.0) / 844.0)
    art = ramp([(0.0, INK_TOP), (0.46, INK_MID), (1.0, INK_BOT)], ty)

    def aurora(cx, cy, rx_, ry_, hexcol, strength, power=1.0):
        f = np.exp(-1.25 * (((X - cx) / rx_) ** 2 + ((Y - cy) / ry_) ** 2))
        if power != 1.0:
            f = f ** power
        return rgb(hexcol)[None, None, :] * (strength * f)[..., None]

    lift = cfg["bg_lift"]
    layers = [
        aurora(248, 842, 310, 250, "#0c7d8c", 0.66, lift),     # 左下青绿极光
        aurora(780, 545, 270, 320, "#4630c4", 0.56, lift),     # 右侧鸢尾紫极光
        aurora(300, 215, 250, 190, "#1a5f8a", 0.17, lift),     # 左上冷青呼吸光
        aurora(520, 108, 460, 225, "#16357a", 0.34, lift),     # 顶部墨蓝提亮
        aurora(742, 846, 240, 195, "#2438a0", 0.22, lift),     # 右下靛蓝回光
    ]
    for layer in layers:
        art = screen(art, layer, 1.0)
    sheen = np.exp(-1.4 * (((X - 500) / 470.0) ** 2 + ((Y - 70) / 250.0) ** 2))
    art = screen(art, np.array([0.45, 0.62, 1.0], np.float32), 0.060 * cfg["gloss"] * sheen)
    # 暗角：让四周沉入深墨蓝，把视线引向中心的星帆
    rr = np.sqrt(((X - 512.0) / 412.0) ** 2 + ((Y - 512.0) / 412.0) ** 2)
    art = art * (1.0 - cfg["vignette"] * smoothstep(0.55, 1.25, rr))[..., None]

    # 极光弧：背景里一圈极淡的弥散光带，与前景星轨呼应，营造大气层的纵深感
    if cfg.get("aurora_arc", 0.0) > 0:
        asx, asy = cfg["mark_shift"]
        adist, aphi, _, _ = ellipse_fields(X, Y, 512.0 + asx, 500.0 + asy, cfg["aurora_rx"], cfg["aurora_ry"], cfg["ring_tilt"])
        ahalf = cfg["aurora_width"] / 2.0
        acov = (smoothstep(ahalf + 30.0, ahalf - 30.0, np.abs(adist)) * (0.45 + 0.55 * smoothstep(-0.6, 0.5, np.sin(aphi)))).astype(np.float32)
        acol = ramp(RING_STOPS, (aphi % (2.0 * math.pi)) / (2.0 * math.pi))
        veil = blur(acov[..., None] * acol, cfg["aurora_sigma"] * s)
        veil = veil / max(float(veil.max()), 1e-6)
        art = screen(art, veil, cfg["aurora_arc"])

    # ---------- 3. 光带距离场 ----------
    shift_x, shift_y = cfg["mark_shift"]
    Xm, Ym = X - shift_x, Y - shift_y
    pts = vela_path(72)
    cum = arc_params(pts)
    W = cfg["v_width"]
    half = W / 2.0
    off_x, off_y = -0.150 * W, -0.172 * W        # 玻璃高光相对中心线的偏移
    reach = half + 3.0 + max(6.0, math.hypot(off_x, off_y) + 0.34 * W - half)
    d, t = stroke_fields(Xm, Ym, pts, cum, reach, s)
    # 帆形收尖：越靠近两端帆尖，光带略微收窄，摆脱“胶囊”感
    fac = 1.0 - cfg["v_taper"] * smoothstep(0.78, 1.0, np.abs(2.0 * t - 1.0)) ** 1.4
    hw = (half * fac).astype(np.float32)
    cov = clamp01((hw - d) / cfg["v_edge_soft"] + 0.5).astype(np.float32)
    grad = ramp(V_STOPS, np.where(cov > 0, t, 0.0))

    # 光晕的低频着色：在粗网格上求全局最近点参数场并双线性放大
    if cfg["v_glow_wide"] > 0 or cfg["v_glow_mid"] > 0:
        n = 384
        cs = ((np.arange(n, dtype=np.float32) + 0.5) * (DESIGN / n)).astype(np.float32)
        Xc, Yc = np.meshgrid(cs, cs)
        _, tc_small = stroke_fields(Xc - shift_x, Yc - shift_y, pts, cum, 1e6, n / DESIGN)
        tc = np.asarray(Image.fromarray(np.ascontiguousarray(tc_small), mode="F").resize((R, R), Image.Resampling.BILINEAR), dtype=np.float32)
        glow_grad = ramp(V_STOPS, np.clip(tc, 0.0, 1.0))

    # ---------- 4. 轨道后半段（先画在光带之下） ----------
    rcx, rcy = cfg["ring_center"]
    rcx += shift_x
    rcy += shift_y
    rx, ry = cfg["ring_rx"], cfg["ring_ry"]
    rdist, phi, _, _ = ellipse_fields(X, Y, rcx, rcy, rx, ry, cfg["ring_tilt"])
    rhalf = cfg["ring_width"] / 2.0
    rcov = clamp01((rhalf - np.abs(rdist)) / 1.0 + 0.5).astype(np.float32)
    phin = (phi % (2.0 * math.pi)) / (2.0 * math.pi)
    ring_col = ramp(RING_STOPS, phin)
    rcore = clamp01(1.0 - np.abs(rdist) / rhalf)
    ring_rgb = ring_col + (WHITE - ring_col) * (0.34 * (rcore ** 1.6))[..., None]
    sinphi = np.sin(phi)
    front = smoothstep(-0.25, 0.30, sinphi).astype(np.float32)       # 1 = 位于前方（下半弧）
    art = over(art, ring_rgb, rcov * (1.0 - front) * cfg["ring_back_opacity"])

    if cfg["ring_glow"] > 0:
        rg = blur(rcov[..., None] * ring_col, cfg["ring_glow_sigma"] * s)
        gn = rg / max(float(rg.max()), 1e-6)
        art = screen(art, gn, cfg["ring_glow"] * (1.0 - 0.30 * front))

    # ---------- 5. 星帆光带的极光光晕 ----------
    if cfg["v_glow_wide"] > 0 or cfg["v_glow_mid"] > 0:
        colored = cov[..., None] * grad
        if cfg["v_glow_wide"] > 0:
            wide = blur(cov[..., None] * glow_grad, cfg["v_glow_wide_sigma"] * s)
            art = screen(art, wide / max(float(wide.max()), 1e-6), cfg["v_glow_wide"])
        if cfg["v_glow_mid"] > 0:
            mid = blur(colored, cfg["v_glow_mid_sigma"] * s)
            art = screen(art, mid / max(float(mid.max()), 1e-6), cfg["v_glow_mid"])
        # 光带在底面上的柔和落影，让光带“浮”起来
        sh = blur(shift2d(cov, 0.0, 13.0 * s), 15.0 * s)
        art = art * (1.0 - 0.40 * clamp01(sh))[..., None]

    # ---------- 6. 光带本体：流动渐变 + 白热灯芯 + 玻璃高光 ----------
    u = clamp01(d / np.maximum(hw, 1e-3))
    edge_shade = 1.0 - 0.27 * smoothstep(0.42, 1.0, u)
    body = grad * edge_shade[..., None]
    core = (1.0 - smoothstep(0.0, cfg["v_core_reach"], u)) ** 1.7
    hot = grad + (WHITE - grad) * 0.78
    rib = body + (hot - body) * (cfg["v_core"] * core)[..., None]

    if cfg["v_spec"] > 0:
        d2, t2 = stroke_fields(Xm - off_x, Ym - off_y, pts, cum, half + 3.0, s)
        glaze = np.exp(-((d2 / (0.125 * W)) ** 2))                      # 柔和的玻璃反光带
        glint = np.exp(-((d2 / (0.036 * W)) ** 2))                      # 细锐的镜面高光
        ends = 0.62 + 0.38 * (1.0 - smoothstep(0.80, 1.0, np.abs(2.0 * t - 1.0)))
        spec = ((0.58 * glaze + 0.42 * glint) * cov * ends).astype(np.float32)
        rib = rib + (WHITE - rib) * (cfg["v_spec"] * spec)[..., None]

    art = over(art, rib, cov)

    # ---------- 7. 轨道前半段：从光带上方穿过，形成环绕的立体感 ----------
    art = over(art, ring_rgb, rcov * front * cfg["ring_front_opacity"])

    # ---------- 8. 四芒启明星 ----------
    th = math.radians(cfg["ring_tilt"])
    ca, sa = math.cos(cfg["star_at"]), math.sin(cfg["star_at"])
    sx = rcx + rx * math.cos(th) * ca - ry * math.sin(th) * sa
    sy = rcy + rx * math.sin(th) * ca + ry * math.cos(th) * sa
    sdx, sdy = X - sx, Y - sy
    sr = math.radians(cfg["star_rot"])
    su = sdx * math.cos(sr) + sdy * math.sin(sr)
    sv = -sdx * math.sin(sr) + sdy * math.cos(sr)
    sr_dist = np.sqrt(sdx * sdx + sdy * sdy)

    if cfg["star_halo"] > 0:
        halo_col = rgb("#a8f590") * 0.55 + rgb("#7fe6d0") * 0.45
        h1 = 0.62 * np.exp(-((sr_dist / 30.0) ** 2))
        h2 = 0.30 * np.exp(-((sr_dist / 66.0) ** 2))
        h3 = 0.16 * np.exp(-((sr_dist / 150.0) ** 2))
        art = screen(art, halo_col, clamp01((h1 + h2 + h3) * cfg["star_halo"]))

    q = 0.50  # 星芒凹边指数（越小越尖）
    f = np.abs(su / cfg["star_rh"]) ** q + np.abs(sv / cfg["star_rv"]) ** q
    star_cov = smoothstep(1.10, 0.92, f).astype(np.float32)
    star_tint = np.exp(-((sr_dist / (0.62 * cfg["star_rv"])) ** 2))
    star_base = rgb("#f2ffd9")
    star_col = star_base + (WHITE - star_base) * star_tint[..., None]
    art = over(art, star_col, star_cov)

    # ---------- 9. 容器玻璃质感 ----------
    if cfg["rim"] > 0:
        rim_band = np.exp(-(((sd + 2.0) / 1.5) ** 2)).astype(np.float32)
        top_weight = smoothstep(700.0, 140.0, Y)
        art = screen(art, rgb("#cfe0ff"), rim_band * (0.035 + 0.25 * top_weight) * cfg["rim"])
    low_rim = np.exp(-(((sd + 3.0) / 3.0) ** 2)).astype(np.float32) * smoothstep(650.0, 930.0, Y)
    art = screen(art, rgb("#7fe6d0"), low_rim * 0.06 * cfg["rim"])
    if cfg["gloss"] > 0:
        arc = np.exp(-(((Y - 118.0 - 0.00055 * (X - 512.0) ** 2) / 26.0) ** 2))
        arc *= smoothstep(250.0, 430.0, X) * (1.0 - smoothstep(600.0, 780.0, X))
        art = screen(art, rgb("#dbe9ff"), arc * 0.11 * cfg["gloss"])

    return clamp01(art), sq


def render_rgba(size, render=1024, cfg=None):
    """渲染 size×size 的 RGBA 图标（uint8）。render 为内部超采样分辨率。"""
    cfg = cfg or cfg_for_size(size)
    R = render
    s = R / DESIGN
    art, sq = render_art(R, cfg)

    # 柔和投影：圆角方形下移后高斯模糊
    hard = (sq > 0.5).astype(np.float32)
    ox, oy = cfg["shadow_offset"]
    sh = blur(shift2d(hard, ox * s, oy * s), cfg["shadow_sigma"] * s)
    sh_alpha = clamp01(sh * cfg["shadow_opacity"])

    out_a = sq + sh_alpha * (1.0 - sq)
    out_p = art * sq[..., None] + SHADOW_RGB * (sh_alpha * (1.0 - sq))[..., None]

    # 细颗粒抖动，避免深色渐变在 8-bit 下出现色带
    if cfg["grain"] > 0:
        rng = np.random.default_rng(20261226)
        noise = (rng.standard_normal((R, R, 1)).astype(np.float32) * (1.1 / 255.0)) * cfg["grain"]
        out_p = np.clip(out_p + noise * sq[..., None], 0.0, None)

    if R != size:
        chans = [out_p[..., i] for i in range(3)] + [out_a]
        res = []
        for ch in chans:
            im = Image.fromarray(np.ascontiguousarray(ch.astype(np.float32)), mode="F")
            res.append(np.asarray(im.resize((size, size), Image.Resampling.LANCZOS), dtype=np.float32))
        a = np.clip(res[3], 0.0, 1.0)
        rgb_out = np.clip(np.stack(res[:3], axis=-1) / np.maximum(a[..., None], 1e-5), 0.0, 1.0)
        return (np.concatenate([rgb_out, a[..., None]], axis=-1) * 255.0 + 0.5).astype(np.uint8)
    a = np.clip(out_a, 0.0, 1.0)
    rgb_out = np.clip(out_p / np.maximum(a[..., None], 1e-5), 0.0, 1.0)
    return (np.concatenate([rgb_out, a[..., None]], axis=-1) * 255.0 + 0.5).astype(np.uint8)


def save_png(rgba, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgba, mode="RGBA").save(path, format="PNG", optimize=True)


# ---------------------------------------------------------------------------
# 预览拼图（仅供设计审阅）
# ---------------------------------------------------------------------------
def make_contact_sheet(master, out_path):
    """在深、浅、蓝灰三种桌面底色上展示多档尺寸，检查小尺寸可读性与边缘。"""
    W, H = 1500, 900
    sheet = Image.new("RGB", (W, H), (24, 26, 32))
    bands = [(11, 13, 19), (236, 238, 242), (58, 66, 84)]
    band_w = 470
    icon_master = Image.fromarray(master, "RGBA")
    for i, col in enumerate(bands):
        bx = 24 + i * (band_w + 14)
        panel = Image.new("RGB", (band_w, H - 40), col)
        sheet.paste(panel, (bx, 20))
        big = icon_master.resize((256, 256), Image.Resampling.LANCZOS)
        sheet.paste(big, (bx + (band_w - 256) // 2, 56), big)
        x = bx + 24
        for sz in (128, 64, 32, 16):
            ic = icon_master.resize((sz, sz), Image.Resampling.LANCZOS)
            sheet.paste(ic, (x, 392), ic)
            x += sz + 24
        # Dock 实际观感：32–56px 排列
        dock = Image.new("RGBA", (band_w - 40, 100), col + (255,))
        x = 16
        for sz in (56, 44, 36, 32, 32):
            ic = icon_master.resize((sz, sz), Image.Resampling.LANCZOS)
            dock.alpha_composite(ic, (x, (100 - sz) // 2))
            x += sz + 26
        sheet.paste(dock.convert("RGB"), (bx + 20, 600))
    sheet.save(out_path)


def zoom_view(rgba, box, zoom, bg=(24, 26, 32, 255)):
    im = Image.fromarray(rgba, "RGBA").crop(box)
    w, h = im.size
    base = Image.new("RGBA", (w, h), bg)
    base.alpha_composite(im)
    return base.convert("RGB").resize((w * zoom, h * zoom), Image.Resampling.NEAREST)


# ---------------------------------------------------------------------------
# 导出
# ---------------------------------------------------------------------------
def iconset_entries():
    """(iconset 文件名, 像素尺寸)。"""
    return [
        ("icon_16x16.png", 16),
        ("icon_16x16@2x.png", 32),
        ("icon_32x32.png", 32),
        ("icon_32x32@2x.png", 64),
        ("icon_128x128.png", 128),
        ("icon_128x128@2x.png", 256),
        ("icon_256x256.png", 256),
        ("icon_256x256@2x.png", 512),
        ("icon_512x512.png", 512),
        ("icon_512x512@2x.png", 1024),
    ]


def main():
    ap = argparse.ArgumentParser(description="Vela 原创图标生成器")
    ap.add_argument("--preview", type=Path, default=None, help="仅把预览输出到指定目录，不改动仓库资产")
    ap.add_argument("--master-render", type=int, default=2048, help="母版内部超采样分辨率")
    ap.add_argument("--skip-icns", action="store_true", help="跳过 iconutil 生成 .icns")
    ap.add_argument("--zoom", action="store_true", help="额外输出放大细节视图（预览模式）")
    ap.add_argument("--set", action="append", default=[], metavar="KEY=VALUE", help="调试用：临时覆盖 BASE_CFG 参数，可重复")
    args = ap.parse_args()

    base = dict(BASE_CFG)
    for item in args.set:
        key, _, raw = item.partition("=")
        try:
            base[key.strip()] = ast.literal_eval(raw)
        except (ValueError, SyntaxError):
            base[key.strip()] = raw
    cache = {}

    def get_icon(size):
        if size not in cache:
            if size >= 256:
                cache[size] = render_rgba(size, render=args.master_render, cfg=dict(base))
            elif size <= 64:
                cache[size] = render_rgba(size, render=1024, cfg=cfg_for_size(size, base))
            else:
                cache[size] = render_rgba(size, render=1024, cfg=dict(base))
        return cache[size]

    if args.preview:
        out = args.preview
        out.mkdir(parents=True, exist_ok=True)
        master = get_icon(1024)
        save_png(master, out / "icon-1024.png")
        make_contact_sheet(master, out / "contact-sheet.png")
        for sz in (16, 32, 64, 128, 256, 512):
            save_png(get_icon(sz), out / f"icon-{sz}.png")
        if args.zoom:
            zoom_view(master, (150, 180, 662, 692), 3).save(out / "zoom-mark.png")
            zoom_view(master, (560, 180, 940, 560), 4).save(out / "zoom-star.png")
        print("预览已输出到", out)
        return

    BUILD.mkdir(parents=True, exist_ok=True)
    ASSETS.mkdir(parents=True, exist_ok=True)
    master = render_rgba(1024, render=args.master_render, cfg=dict(base))
    save_png(master, BUILD / "icon.png")
    for sz in (512, 256, 128, 64, 32, 16):
        save_png(get_icon(sz), ASSETS / f"icon-{sz}.png")
    save_png(master, ASSETS / "icon-1024.png")

    # iconset：16/32/64 使用加粗轨道与星芒的专用光学校正版本
    iconset_root = Path(tempfile.mkdtemp(prefix="vela-icon-"))
    iconset = iconset_root / "Vela.iconset"
    iconset.mkdir(parents=True, exist_ok=True)
    for name, sz in iconset_entries():
        save_png(get_icon(sz), iconset / name)
    icns_out = BUILD / "icon.icns"
    if not args.skip_icns:
        subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(icns_out)], check=True)
        print("已生成", icns_out.relative_to(ROOT))
    kept = BUILD / "icon.iconset"
    if kept.exists():
        shutil.rmtree(kept)
    shutil.copytree(iconset, kept)
    shutil.rmtree(iconset_root)
    preview_dir = ASSETS / "icon-source" / "preview"
    preview_dir.mkdir(parents=True, exist_ok=True)
    make_contact_sheet(master, preview_dir / "contact-sheet.png")
    print("图标资产生成完成")


if __name__ == "__main__":
    main()
