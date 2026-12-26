"""
Extracts clean, crown-to-soles aligned Front (A-Pose), Side (Profile), and Back
orthographic projection textures from the user's NEW A-Pose Femme reference sheet
(`media_1797974404907_731324a2.jpg`).

Strips:
- Dark Prussian-navy blueprint background & grid lines
- Bottom metric grid pedestals & text labels
- White horizontal callout leader lines (Crown, Eyes, Chin, Shoulders, Chest, Waist, Hips, Knees, Ankles)
- The thin horizontal Vitruvian square line across her hips in Front View

Outputs 512x1024 RGBA PNGs aligned to `starlightShaders.ts`:
- halfWidthRatio = 0.34 (u span = 0.68 * H around cx)
- padTopRatio = 0.04, padBotRatio = 0.02 (v span = 1.06 * H)
"""

import json
import os
import numpy as np
from PIL import Image

BRAIN_DIR = r"C:\Users\Like_\.gemini\antigravity\brain\8de95a40-10de-4474-aa85-27beaee055f0"
SRC_IMG = os.path.join(BRAIN_DIR, ".user_uploaded", "media_1797974404907_731324a2.jpg")
OUT_TEX_DIR = r"C:\Users\Like_\Downloads\session work\Dossier gemini ai\vitruve-ppa\public\textures"
CHECK_PATH = os.path.join(BRAIN_DIR, "scratch", "cutouts", "femme_apose_check.png")
CALIB_OUT = r"C:\Users\Like_\Downloads\session work\Dossier gemini ai\vitruve-ppa\scripts\femme_apose_calibration.json"

os.makedirs(OUT_TEX_DIR, exist_ok=True)
os.makedirs(os.path.dirname(CHECK_PATH), exist_ok=True)


def detoure_panel(arr: np.ndarray, is_side: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """
    Removes dark Prussian-navy blueprint background, thin cool grid lines,
    and faint white-blue callout leader lines while keeping 100% of the warm golden light-being.
    """
    r = arr[:, :, 0].astype(np.float32)
    g = arr[:, :, 1].astype(np.float32)
    b = arr[:, :, 2].astype(np.float32)

    warmth = r - b * 0.90
    luma = 0.299 * r + 0.587 * g + 0.114 * b

    alpha_warm = np.clip((warmth - 5.0) / 26.0, 0.0, 1.0)
    alpha_luma = np.clip((luma - 56.0) / 54.0, 0.0, 1.0)
    alpha = np.maximum(alpha_warm, alpha_luma)

    # Strip cool navy blueprint grid lines
    grid_mask = (b > r + 2.0) & (luma < 78.0)
    alpha[grid_mask] = 0.0

    # Strip thin cool/neutral white callout leader lines (low saturation r - b < 14 and thin height <= 4px)
    if is_side or True:
        neutral_line = (np.abs(r - b) < 16.0) & (luma < 185.0)
        # Only zero out thin horizontal neutral streaks (not bright golden body core)
        alpha[neutral_line & (warmth < 8.0)] = 0.0

    rgba = np.zeros((arr.shape[0], arr.shape[1], 4), dtype=np.uint8)
    rgba[:, :, :3] = arr
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    mask = (alpha > 0.35) & ((warmth > 10.0) | (luma > 88.0))
    return rgba, mask


def strip_thin_horizontal_artifacts(rgba: np.ndarray, y_min: int, y_max: int):
    """
    Zero out isolated thin horizontal white/grey leader lines and dimension ticks outside the
    warm golden figure silhouette (preserves glowing golden pixels completely).
    """
    arr = rgba.astype(np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    warmth = r - b
    # Outside figure or very low warmth neutral lines
    # A genuine figure pixel at any row has warm gold tint OR thick vertical support.
    h, w, _ = rgba.shape
    a_bin = (a > 40).astype(np.uint8)

    # Remove thin vertical/horizontal segments whose vertical run length <= 4px and low warmth
    for y in range(max(4, y_min), min(h - 4, y_max)):
        row_a = a_bin[y, :]
        if not np.any(row_a):
            continue
        # Count vertical neighbors 3..4 px above & below
        v_support = (
            a_bin[y - 4, :].astype(np.int16)
            + a_bin[y - 3, :].astype(np.int16)
            + a_bin[y + 3, :].astype(np.int16)
            + a_bin[y + 4, :].astype(np.int16)
        )
        thin_neutral = (row_a > 0) & (v_support == 0) & (warmth[y, :] < 26.0)
        rgba[y, thin_neutral, 3] = 0


def find_figure_bounds(mask: np.ndarray, y_min_frac=0.14, y_max_frac=0.88):
    """Find exact crown (y_top), soles (y_bot), and horizontal symmetry axis (cx)."""
    h, w = mask.shape
    y0, y1 = int(h * y_min_frac), int(h * y_max_frac)
    sub = mask[y0:y1, :]

    # Initial horizontal centerline from torso band (25%..65%)
    torso_band = sub[int(sub.shape[0] * 0.25):int(sub.shape[0] * 0.65), :]
    xs = np.where(torso_band)[1]
    cx = float(np.median(xs)) if len(xs) > 0 else w * 0.5
    c_int = int(round(cx))

    # Measure soles from bottom upward inside central leg strip (excludes outer pedestals)
    leg_strip = mask[y0:y1, max(0, c_int - 105):min(w, c_int + 105)]
    row_sums = leg_strip.sum(axis=1)
    active = np.where(row_sums >= 14)[0]
    y_bot = y0 + int(active[-1]) if len(active) > 0 else int(h * 0.85)

    # Measure crown from top downward inside narrow head strip (skips thin Vitruvian circle arc above head!)
    head_strip = mask[y0:y1, max(0, c_int - 60):min(w, c_int + 60)]
    h_sums = head_strip.sum(axis=1)
    y_top = y0 + int(active[0])
    for r_idx in range(len(h_sums) - 18):
        if np.all(h_sums[r_idx:r_idx + 18] >= 24):
            y_top = y0 + r_idx
            break

    # Refine cx from exact head + torso core (ignoring hanging arms or floating callout lines)
    head_torso = mask[
        y_top + int((y_bot - y_top) * 0.04):y_top + int((y_bot - y_top) * 0.45),
        max(0, c_int - 90):min(w, c_int + 90),
    ]
    ht_xs = np.where(head_torso)[1]
    if len(ht_xs) > 0:
        cx = max(0, c_int - 90) + float(np.median(ht_xs))

    return y_top, y_bot, cx


def inpaint_horizontal_line(rgba: np.ndarray, y_center: int, half_band: int, x_left: int, x_right: int):
    """Smoothly removes the thin horizontal Vitruvian square line crossing hips/waist."""
    h, w, _ = rgba.shape
    y_a = max(0, y_center - half_band - 2)
    y_b = min(h - 1, y_center + half_band + 2)
    x0 = max(0, x_left)
    x1 = min(w, x_right)
    row_top = rgba[y_a, x0:x1, :].astype(np.float32)
    row_bot = rgba[y_b, x0:x1, :].astype(np.float32)
    for y in range(y_a + 1, y_b):
        t = (y - y_a) / float(y_b - y_a)
        rgba[y, x0:x1, :] = np.clip(row_top * (1.0 - t) + row_bot * t, 0, 255).astype(np.uint8)


def clear_outside_figure_box(rgba: np.ndarray, y_top: int, y_bot: int, cx: float, half_w_ratio: float):
    """Remove stray floating labels/pedestal grid below soles or outside figure margin."""
    h, w, _ = rgba.shape
    h_fig = y_bot - y_top
    # Fade pedestal below soles cleanly
    for y in range(min(h, y_bot + 2), h):
        rgba[y, :, 3] = 0
    # Clear far outer callout text
    x0 = max(0, int(round(cx - h_fig * half_w_ratio)))
    x1 = min(w, int(round(cx + h_fig * half_w_ratio)))
    if x0 > 0:
        rgba[:, :x0, 3] = 0
    if x1 < w:
        rgba[:, x1:, 3] = 0


def extract_normalized_texture(
    rgba: np.ndarray,
    y_top: int,
    y_bot: int,
    cx: float,
    out_w: int = 512,
    out_h: int = 1024,
    half_width_ratio: float = 0.34,
    pad_top_ratio: float = 0.04,
    pad_bot_ratio: float = 0.02,
) -> Image.Image:
    h_fig = float(y_bot - y_top)
    crop_y0 = int(round(y_top - pad_top_ratio * h_fig))
    crop_y1 = int(round(y_bot + pad_bot_ratio * h_fig))
    crop_x0 = int(round(cx - half_width_ratio * h_fig))
    crop_x1 = int(round(cx + half_width_ratio * h_fig))

    src = Image.fromarray(rgba, mode="RGBA")
    cw = crop_x1 - crop_x0
    ch = crop_y1 - crop_y0
    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    paste_x = max(0, -crop_x0)
    paste_y = max(0, -crop_y0)
    src_x0 = max(0, crop_x0)
    src_y0 = max(0, crop_y0)
    src_x1 = min(src.width, crop_x1)
    src_y1 = min(src.height, crop_y1)
    canvas.paste(src.crop((src_x0, src_y0, src_x1, src_y1)), (paste_x, paste_y))
    return canvas.resize((out_w, out_h), Image.Resampling.LANCZOS)


def main():
    im = Image.open(SRC_IMG).convert("RGB")
    arr = np.array(im)
    h, w, _ = arr.shape
    print(f"[femme-apose] Loaded {SRC_IMG}: {w}x{h}")

    # 4 panels left-to-right on the new 3D asset reference sheet:
    # Front (A-Pose) ~0.02..0.32 | 3/4 ~0.32..0.54 | Side (Profile) ~0.53..0.72 | Back ~0.75..0.98
    panels = {
        "front": (0.02, 0.32, 0.25),
        "side": (0.53, 0.72, 0.112),
        "back": (0.75, 0.98, 0.165),
    }

    half_w_ratio = 0.34
    pad_top = 0.04
    pad_bot = 0.02

    out_imgs = {}
    info = {
        "source": SRC_IMG,
        "imageSize": [w, h],
        "halfWidthRatio": half_w_ratio,
        "padTopRatio": pad_top,
        "padBotRatio": pad_bot,
    }

    for view_name, (x0f, x1f, clear_hw) in panels.items():
        crop = arr[:, int(w * x0f):int(w * x1f), :]
        rgba, mask = detoure_panel(crop, is_side=(view_name == "side"))
        y_top, y_bot, cx = find_figure_bounds(mask)
        h_fig = y_bot - y_top
        print(f"[femme-apose:{view_name}] y_top={y_top}, y_bot={y_bot}, H={h_fig}px, cx={cx:.1f}")

        # Strip thin white callout leader lines and outer text/pedestals
        strip_thin_horizontal_artifacts(rgba, int(h * 0.10), int(h * 0.90))
        clear_outside_figure_box(rgba, y_top, y_bot, cx, clear_hw)

        # Inpaint the horizontal bottom edge of the upper-body Vitruvian square crossing her hips (~v=0.505 from soles)
        if view_name == "front":
            # Detect exact bright horizontal line near v=0.49..0.53 from soles
            band_y0 = int(round(y_bot - 0.54 * h_fig))
            band_y1 = int(round(y_bot - 0.46 * h_fig))
            hip_x0 = max(0, int(cx - h_fig * 0.16))
            hip_x1 = min(rgba.shape[1], int(cx + h_fig * 0.16))
            strip_luma = rgba[band_y0:band_y1, hip_x0:hip_x1, 0].mean(axis=1)
            # Peak of the thin horizontal square border line
            y_line = band_y0 + int(np.argmax(strip_luma))
            print(f"[femme-apose:front] Inpainting horizontal Vitruvian hip line at y={y_line} (v={(y_bot - y_line)/h_fig:.3f})")
            inpaint_horizontal_line(rgba, y_line, 6, hip_x0, hip_x1)

        tex_img = extract_normalized_texture(
            rgba, y_top, y_bot, cx,
            out_w=512, out_h=1024,
            half_width_ratio=half_w_ratio,
            pad_top_ratio=pad_top,
            pad_bot_ratio=pad_bot,
        )
        out_path = os.path.join(OUT_TEX_DIR, f"femme-{view_name}.png")
        tex_img.save(out_path, optimize=True)
        out_imgs[view_name] = tex_img
        info[view_name] = {"yTop": y_top, "yBot": y_bot, "heightPx": h_fig, "cx": round(cx, 1)}

    with open(CALIB_OUT, "w", encoding="utf-8") as f:
        json.dump(info, f, indent=2)

    # 3-panel visual check board on midnight-navy blueprint background
    board = Image.new("RGB", (1536, 1024), (11, 30, 51))
    for idx, vname in enumerate(["front", "side", "back"]):
        board.paste(out_imgs[vname], (idx * 512, 0), out_imgs[vname])
    board.save(CHECK_PATH)
    print(f"Saved check board: {CHECK_PATH}")


if __name__ == "__main__":
    main()
