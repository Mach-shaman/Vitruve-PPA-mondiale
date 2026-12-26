# Assemble la planche IA « être de lumière » (blender/assets/sheet_ia/{genre}-ia-{front,side,back}.png)
# sur la silhouette EXACTE du maillage (masque alpha du rendu PBR de référence aligné) :
#   1. redimensionne l'image IA à la taille du rendu (657x1024)
#   2. aligne le corps IA sur le masque alpha du maillage par optimisation IoU
#      (échelle uniforme + translation, robuste à l'aura lumineuse autour du corps)
#   3. applique l'alpha du maillage -> texture de projection alignée au pixel
# Usage : python scripts/compose_ia_textures.py [homme|femme ...]   (défaut : homme femme)
import os
import sys
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_IA = os.path.join(ROOT, 'blender', 'assets', 'sheet_ia')
SRC_REF = os.path.join(ROOT, 'blender', 'assets', 'femme_render_pbr')  # surchargé par genre
TEX = os.path.join(ROOT, 'public', 'textures')

W, H = 657, 1024
CX, CY = W / 2.0, H / 2.0


def _affine(s, tx, ty):
    # output(x,y) <- input((x-cx)/s + cx + tx, (y-cy)/s + cy + ty)
    return (1.0 / s, 0.0, CX - CX / s + tx, 0.0, 1.0 / s, CY - CY / s + ty)


def _iou(mask_img, ref_mask, s, tx, ty):
    m = mask_img.transform((W, H), Image.AFFINE, _affine(s, tx, ty), resample=Image.BILINEAR)
    tm = np.asarray(m) > 127
    return float((tm & ref_mask).sum()) / max(1, int((tm | ref_mask).sum()))


def align_view(gender, view):
    ref_dir = os.path.join(ROOT, 'blender', 'assets', f'{gender}_render_pbr')
    ia_path = os.path.join(SRC_IA, f'{gender}-ia-{view}.png')
    ref_path = os.path.join(ref_dir, f'{gender}-{view}.png')
    ia = Image.open(ia_path).convert('RGB').resize((W, H), Image.LANCZOS)
    ref = Image.open(ref_path).convert('RGBA')

    a = np.asarray(ia).astype(np.float32) / 255.0
    lum = a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114
    mask_img = Image.fromarray(((lum > 0.5) * 255).astype(np.uint8))
    ref_alpha = np.asarray(ref)[..., 3]
    ref_mask = ref_alpha > 128

    base_iou = _iou(mask_img, ref_mask, 1.0, 0.0, 0.0)
    best = (base_iou, 1.0, 0.0, 0.0)
    for s in np.arange(0.945, 1.001, 0.005):
        for tx in range(-8, 11, 2):
            for ty in range(-4, 22, 2):
                v = _iou(mask_img, ref_mask, s, tx, ty)
                if v > best[0]:
                    best = (v, float(s), float(tx), float(ty))
    _, s0, tx0, ty0 = best
    for s in np.arange(s0 - 0.004, s0 + 0.0041, 0.002):
        for tx in np.arange(tx0 - 2, tx0 + 2.1, 1):
            for ty in np.arange(ty0 - 2, ty0 + 2.1, 1):
                v = _iou(mask_img, ref_mask, s, tx, ty)
                if v > best[0]:
                    best = (v, float(s), float(tx), float(ty))
    iou, s, tx, ty = best

    aligned = ia.transform((W, H), Image.AFFINE, _affine(s, tx, ty), resample=Image.BICUBIC, fillcolor=(0, 0, 0))
    out = np.asarray(aligned.convert('RGBA')).copy()
    out[..., 3] = ref_alpha
    Image.fromarray(out, 'RGBA').save(os.path.join(TEX, f'{gender}-{view}.png'))
    print(f'{gender}-{view}: IoU sans xform={base_iou:.3f} -> {iou:.3f} | scale={s:.3f} tx={tx:.0f} ty={ty:.0f}')


if __name__ == '__main__':
    genders = sys.argv[1:] or ['homme', 'femme']
    for g in genders:
        for v in ('front', 'side', 'back'):
            try:
                align_view(g, v)
            except FileNotFoundError as e:
                print(f'{g}-{v}: image manquante ({e.filename})')
