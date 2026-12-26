"""
Extrait les textures de projection orthographique (face / profil / dos) du
nouveau modèle « Homme Éthéré — Être de lumière doré » à partir de la planche
de référence 3D :

    C:\\Users\\Like_\\Downloads\\Gemini_Generated_Image_2cf87e41dbf4fe4b.jpeg
    (2304 x 1728 — planche 4 vues : FRONT Vitruvian / THREE-QUARTER / SIDE / BACK)

Vues utilisées :
  - front  <- panneau THREE-QUARTER (la vue FRONT Vitruvian porte des bras
             superposés qui polluent la projection ; le 3/4 est la vue
             frontale la plus propre, décalage latéral des détails ~5 %
             acceptable pour un être de lumière)
  - side   <- panneau SIDE VIEW (PROFILE) — profil regardant à droite,
             même convention que femme-side.png / ancien homme-side.png
  - back   <- panneau BACK VIEW

Pour chaque vue :
  - détourage de la silhouette dorée sur le fond bleu nuit quadrillé
  - suppression des lignes fines (cercle & carré vitruviens, lignes de rappel
    des labels, graduations) par ouverture morphologique + reconstruction
    géodésique limitée autour du corps
  - recadrage normalisé identique au shader `RADIANT_GOLD_BODY_FRAGMENT` :
      halfWidthRatio = 0.34   (u = 0.5 + (x / H) / 0.68)
      padTopRatio   = 0.04    (uvY = (vH + 0.02) / 1.06)
      padBotRatio   = 0.02
  - sortie 512 x 1024 RGBA dans public/textures/homme-{front,side,back}.png
  - calibration fusionnée dans scripts/projection_calibration.json (section homme)

Usage : python scripts/extract_homme_ethereal_textures.py
"""

import json
import os
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_IMG = r"C:\Users\Like_\Downloads\Gemini_Generated_Image_2cf87e41dbf4fe4b.jpeg"
OUT_TEX_DIR = os.path.join(ROOT, "public", "textures")
CALIB_OUT = os.path.join(ROOT, "scripts", "projection_calibration.json")
CHECK_PATH = r"C:\Users\Like_\AppData\Local\Temp\opencode\homme_ethereal_check.png"

HALF_W_RATIO = 0.34
PAD_TOP = 0.04
PAD_BOT = 0.02

# Panneaux (coordonnées absolues dans la planche 2304 x 1728, mesurées par
# profil alpha en colonnes : gouttières >= 25 px à seuil 30 px chauds/colonne)
PANELS = {
    "front": (865, 1269),   # THREE-QUARTER VIEW
    "side": (1366, 1571),   # SIDE VIEW (PROFILE)
    "back": (1725, 2187),   # BACK VIEW
}


def alpha_map(rgb: np.ndarray) -> np.ndarray:
    """Alpha [0..1] de la lumière dorée (chaud/or) vs fond navy + grille froide."""
    r = rgb[:, :, 0].astype(np.float32)
    g = rgb[:, :, 1].astype(np.float32)
    b = rgb[:, :, 2].astype(np.float32)
    luma = 0.299 * r + 0.587 * g + 0.114 * b
    warm = r - b

    alpha_warm = np.clip((warm - 6.0) / 24.0, 0.0, 1.0)
    alpha_core = np.clip((luma - 96.0) / 62.0, 0.0, 1.0) * np.clip((warm + 14.0) / 20.0, 0.0, 1.0)
    alpha = np.maximum(alpha_warm, alpha_core)
    alpha[(b > r + 4.0) & (luma < 92.0)] = 0.0
    return alpha


def morph(mask: np.ndarray, size: int, mode: str) -> np.ndarray:
    im = Image.fromarray((mask.astype(np.uint8) * 255), mode="L")
    if mode == "dilate":
        out = im.filter(ImageFilter.MaxFilter(size))
    else:
        out = im.filter(ImageFilter.MinFilter(size))
    return np.array(out) > 127


def connected_components(mask: np.ndarray):
    h, w = mask.shape
    labels = np.zeros((h, w), dtype=np.int32)
    sizes = [0]
    cur = 0
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys.tolist(), xs.tolist()):
        if labels[y0, x0] != 0:
            continue
        cur += 1
        labels[y0, x0] = cur
        q = deque([(y0, x0)])
        n = 0
        while q:
            y, x = q.popleft()
            n += 1
            if y > 0 and mask[y - 1, x] and labels[y - 1, x] == 0:
                labels[y - 1, x] = cur
                q.append((y - 1, x))
            if y < h - 1 and mask[y + 1, x] and labels[y + 1, x] == 0:
                labels[y + 1, x] = cur
                q.append((y + 1, x))
            if x > 0 and mask[y, x - 1] and labels[y, x - 1] == 0:
                labels[y, x - 1] = cur
                q.append((y, x - 1))
            if x < w - 1 and mask[y, x + 1] and labels[y, x + 1] == 0:
                labels[y, x + 1] = cur
                q.append((y, x + 1))
        sizes.append(n)
    return labels, sizes


def figure_core(mask: np.ndarray, min_core_area: int = 800) -> np.ndarray:
    """
    Isole le volume du corps en éliminant le fond, la grille blueprint, le cercle /
    carré vitruviens et les lignes de rappel des labels :
      1. ouverture morphologique forte (érosion 15x15) : seules les volumes
         d'épaisseur >= 15 px survivent (corps, doigts) ; les lignes fines disparaissent
      2. composantes connexes >= min_core_area
      3. dilatation 15x15 bornée par le masque alpha d'origine + ouverture 7x7
         qui cisaille les amorces de lignes touchant la silhouette
    """
    core = morph(mask, 15, "erode")
    labels, sizes = connected_components(core)
    keep_ids = [i for i, s in enumerate(sizes) if i > 0 and s >= min_core_area]
    if not keep_ids:
        return mask
    core_keep = np.isin(labels, keep_ids)
    grown = morph(core_keep, 15, "dilate") & mask
    trimmed = morph(morph(grown, 7, "erode"), 7, "dilate")
    return trimmed


def find_bounds(mask: np.ndarray):
    """Sommets (couronne) et semelles + axe de symétrie cx."""
    h, w = mask.shape
    row_sums = mask.sum(axis=1)
    active_rows = np.where(row_sums >= 6)[0]
    y_top = int(active_rows[0])
    y_bot = int(active_rows[-1])
    col_any = np.where(mask[y_top:y_bot + 1].any(axis=0))[0]
    cx0 = float(np.median(col_any))
    band = mask[:, max(0, int(cx0) - 150):min(w, int(cx0) + 150)]
    rs = band.sum(axis=1)
    act = np.where(rs >= 8)[0]
    y_top = int(act[0])
    y_bot = int(act[-1])
    hh = y_bot - y_top
    sub = mask[y_top + int(hh * 0.04):y_top + int(hh * 0.45), max(0, int(cx0) - 110):min(w, int(cx0) + 110)]
    xs = np.where(sub)[1]
    cx = max(0, int(cx0) - 110) + float(np.median(xs)) if len(xs) else cx0
    return y_top, y_bot, cx


def extract_normalized(alpha: np.ndarray, rgb: np.ndarray, y_top: int, y_bot: int, cx: float):
    h_fig = float(y_bot - y_top)
    cy0 = int(round(y_top - PAD_TOP * h_fig))
    cy1 = int(round(y_bot + PAD_BOT * h_fig))
    cx0 = int(round(cx - HALF_W_RATIO * h_fig))
    cx1 = int(round(cx + HALF_W_RATIO * h_fig))
    h, w = alpha.shape

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    src = Image.fromarray(rgba, mode="RGBA")

    cw, ch = cx1 - cx0, cy1 - cy0
    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    sx0, sy0 = max(0, cx0), max(0, cy0)
    sx1, sy1 = min(w, cx1), min(h, cy1)
    canvas.paste(src.crop((sx0, sy0, sx1, sy1)), (max(0, -cx0), max(0, -cy0)))
    return canvas.resize((512, 1024), Image.Resampling.LANCZOS)


def main():
    im = Image.open(SRC_IMG).convert("RGB")
    arr = np.array(im)
    H, W, _ = arr.shape
    print(f"[homme-ethereal] planche {W}x{H} : {SRC_IMG}")

    out_imgs = {}
    homme_calib = {
        "source": SRC_IMG,
        "imageSize": [W, H],
        "halfWidthRatio": HALF_W_RATIO,
        "padTopRatio": PAD_TOP,
        "padBotRatio": PAD_BOT,
    }

    for view, (x0, x1) in PANELS.items():
        crop = arr[:, x0:x1, :]
        a = alpha_map(crop)
        raw_mask = a > 0.35
        fig = figure_core(raw_mask, min_core_area=800)
        halo = morph(fig, 15, "dilate")
        a_clean = a * halo.astype(np.float32)
        a_clean[a_clean < 0.10] = 0.0
        y_top, y_bot, cx = find_bounds(fig)
        h_fig = y_bot - y_top
        print(f"[homme-ethereal:{view}] panneau x[{x0},{x1}] y_top={y_top} y_bot={y_bot} H={h_fig}px cx={cx:.1f} (abs cx={x0 + cx:.1f})")
        tex = extract_normalized(a_clean, crop, y_top, y_bot, cx)
        tex.save(os.path.join(OUT_TEX_DIR, f"homme-{view}.png"), optimize=True)
        out_imgs[view] = tex
        homme_calib[view] = {
            "yTop": y_top,
            "yBot": y_bot,
            "heightPx": int(h_fig),
            "cx": round(cx, 1),
            "panelX": [x0, x1],
        }

    # Fusion dans projection_calibration.json (section homme uniquement)
    if os.path.exists(CALIB_OUT):
        with open(CALIB_OUT, "r", encoding="utf-8") as f:
            full = json.load(f)
    else:
        full = {}
    full["homme"] = homme_calib
    with open(CALIB_OUT, "w", encoding="utf-8") as f:
        json.dump(full, f, indent=2, ensure_ascii=False)
    print(f"[homme-ethereal] calibration fusionnee -> {CALIB_OUT}")

    board = Image.new("RGB", (1536, 1024), (11, 30, 51))
    for i, v in enumerate(["front", "side", "back"]):
        board.paste(out_imgs[v], (i * 512, 0), out_imgs[v])
    os.makedirs(os.path.dirname(CHECK_PATH), exist_ok=True)
    board.save(CHECK_PATH)
    print(f"[homme-ethereal] planche de controle -> {CHECK_PATH}")


if __name__ == "__main__":
    main()