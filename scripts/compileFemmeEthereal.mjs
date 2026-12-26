/**
 * Compilateur du nouveau modèle 3D « Femme Éthérée » (être de lumière doré)
 * vers le format binaire v4 de l'application Vitruve PPA :
 *   `public/geometry/vitruve-femme.bin`
 *
 * Source géométrique : `blender/assets/femme-ethereal.json`
 *   (corps MPFB 2.0 raffiné de `blender/vitruve-femme-mpfb.blend`, exporté par
 *    `blender/export_femme_ethereal.py` dans l'espace Three.js :
 *    +X gauche, +Y haut, +Z devant, nombril à y=0, hauteur 1,96 m).
 * Squelette : 19 os (mêmes noms / hiérarchie que `compileHumanGeometry.mjs`),
 * mappés sur le rig MPFB `game_engine` (pelvis, spine_02, spine_03, neck_01,
 * head, clavicle/upperarm/lowerarm/hand, thigh/calf/foot).
 *
 * Le script calcule :
 *   - normales lissées (pondérées par l'aire)
 *   - poids de skinning 4 os par sommet (distance aux segments osseux + lissage
 *     topologique 2 passes, mains verrouillées 100 % sur HandL / HandR)
 *   - `aLimbMask` (masque bras / jambes pour les échos vitruviens)
 *   - `aMuscleFlow` = 0 (Femme : aucune veine musculaire, pure lumière)
 *   - `aAnatZones` (faceDetail, contourCrease, sternumNexus, thickness)
 *   - index triangulés (quads -> 2 triangles)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'blender', 'assets', 'femme-ethereal.json');
const OUT_DIR = path.join(ROOT, 'public', 'geometry');
const OUT_PATH = path.join(OUT_DIR, 'vitruve-femme.bin');

const data = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const vCount = data.verts.length;
const rawFaces = data.faces;

// ---------------------------------------------------------------------------
// 1. Positions, indices triangulés
// ---------------------------------------------------------------------------
const positions = new Float32Array(vCount * 3);
let minY = Infinity;
let maxY = -Infinity;
for (let i = 0; i < vCount; i++) {
  const [x, y, z] = data.verts[i];
  positions[i * 3] = x;
  positions[i * 3 + 1] = y;
  positions[i * 3 + 2] = z;
  if (y < minY) minY = y;
  if (y > maxY) maxY = y;
}

const tri = [];
for (const f of rawFaces) {
  if (f.length === 3) {
    tri.push(f[0], f[1], f[2]);
  } else if (f.length === 4) {
    tri.push(f[0], f[1], f[2], f[0], f[2], f[3]);
  } else {
    for (let k = 1; k < f.length - 1; k++) tri.push(f[0], f[k], f[k + 1]);
  }
}
const indices = new Uint32Array(tri);

// ---------------------------------------------------------------------------
// 2. Normales lissées (aire-pondérées) — vérifie aussi l'orientation globale
// ---------------------------------------------------------------------------
const normals = new Float32Array(vCount * 3);
for (let i = 0; i < indices.length; i += 3) {
  const a = indices[i] * 3;
  const b = indices[i + 1] * 3;
  const c = indices[i + 2] * 3;
  const ux = positions[b] - positions[a];
  const uy = positions[b + 1] - positions[a + 1];
  const uz = positions[b + 2] - positions[a + 2];
  const vx = positions[c] - positions[a];
  const vy = positions[c + 1] - positions[a + 1];
  const vz = positions[c + 2] - positions[a + 2];
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz;
  normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz;
  normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz;
}
let outwardScore = 0;
for (let i = 0; i < vCount; i++) {
  const nx = normals[i * 3];
  const ny = normals[i * 3 + 1];
  const nz = normals[i * 3 + 2];
  const len = Math.hypot(nx, ny, nz) || 1;
  normals[i * 3] = nx / len;
  normals[i * 3 + 1] = ny / len;
  normals[i * 3 + 2] = nz / len;
  // Score d'orientation : normale sortante = éloignée de l'axe vertical central
  outwardScore += nx * positions[i * 3] + nz * positions[i * 3 + 2];
}
const windingFlipped = outwardScore < 0;
if (windingFlipped) {
  for (let i = 0; i < indices.length; i += 3) {
    const t = indices[i + 1];
    indices[i + 1] = indices[i + 2];
    indices[i + 2] = t;
  }
  for (let i = 0; i < normals.length; i++) normals[i] = -normals[i];
}
console.log(`[femme-ethereal] outwardScore=${outwardScore.toFixed(2)} windingFlipped=${windingFlipped}`);

// ---------------------------------------------------------------------------
// 3. Squelette 19 os
// ---------------------------------------------------------------------------
const BONE_DEFS = data.bones.map((b) => ({ name: b.name, parent: b.parent }));
const bonePositions = data.bones.map((b) => b.pos);
const boneIdx = (name) => {
  const k = BONE_DEFS.findIndex((b) => b.name === name);
  if (k < 0) throw new Error(`Os manquant: ${name}`);
  return k;
};
const headPos = bonePositions[boneIdx('Head')];
const headTop = data.headTop ?? [0, maxY, headPos[2]];
const shLPos = bonePositions[boneIdx('UpperArmL')];
const elbowLPos = bonePositions[boneIdx('ForearmL')];
const wristLPos = bonePositions[boneIdx('HandL')];
const hipLPos = bonePositions[boneIdx('ThighL')];

const extendTip = (elbow, wrist, extra) => {
  const dx = wrist[0] - elbow[0];
  const dy = wrist[1] - elbow[1];
  const dz = wrist[2] - elbow[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  return [wrist[0] + (dx / len) * extra, wrist[1] + (dy / len) * extra, wrist[2] + (dz / len) * extra];
};
const handTipL = extendTip(elbowLPos, wristLPos, 0.22);
const handTipR = extendTip(bonePositions[boneIdx('ForearmR')], bonePositions[boneIdx('HandR')], 0.22);
const footTipL = data.extras?.ball_l ?? [0.21, minY, 0.15];
const footTipR = data.extras?.ball_r ?? [-0.21, minY, 0.15];

// Segments osseux [A, B, rayon d'influence] (mêmes rayons que compileHumanGeometry.mjs)
const boneSegments = [
  [bonePositions[0], bonePositions[1], 0.14],   // 0 Hips
  [bonePositions[1], bonePositions[2], 0.13],   // 1 Spine
  [bonePositions[2], bonePositions[3], 0.15],   // 2 Chest
  [bonePositions[3], bonePositions[4], 0.065],  // 3 Neck
  [bonePositions[4], headTop, 0.11],            // 4 Head
  [bonePositions[5], bonePositions[6], 0.08],   // 5 ShoulderL
  [bonePositions[6], bonePositions[7], 0.068],  // 6 UpperArmL
  [bonePositions[7], bonePositions[8], 0.056],  // 7 ForearmL
  [bonePositions[8], handTipL, 0.095],          // 8 HandL
  [bonePositions[9], bonePositions[10], 0.08],  // 9 ShoulderR
  [bonePositions[10], bonePositions[11], 0.068],// 10 UpperArmR
  [bonePositions[11], bonePositions[12], 0.056],// 11 ForearmR
  [bonePositions[12], handTipR, 0.095],         // 12 HandR
  [bonePositions[13], bonePositions[14], 0.09], // 13 ThighL
  [bonePositions[14], bonePositions[15], 0.07], // 14 ShinL
  [bonePositions[15], footTipL, 0.085],         // 15 FootL (rayon élargi : voûte + orteils)
  [bonePositions[16], bonePositions[17], 0.09], // 16 ThighR
  [bonePositions[17], bonePositions[18], 0.07], // 17 ShinR
  [bonePositions[18], footTipR, 0.085],         // 18 FootR
];

function distToSegment(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  const t = abLenSq > 1e-8 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / abLenSq)) : 0;
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t), pz - (az + abz * t));
}
const gauss = (x, c, w) => { const d = (x - c) / w; return Math.exp(-d * d); };
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------------------
// 4. Skin weights + limb masks + attributs anatomiques Femme
// ---------------------------------------------------------------------------
const skinIndices = new Uint16Array(vCount * 4);
const skinWeights = new Float32Array(vCount * 4);
const limbMasks = new Float32Array(vCount * 2);
const muscleFlow = new Float32Array(vCount);
const anatZones = new Float32Array(vCount * 4);
const lockedHandVert = new Uint8Array(vCount);
let fallbackVerts = 0;

const shLX = shLPos[0];
const shLY = shLPos[1];
const wristLX = Math.abs(wristLPos[0]);
const hipLY = hipLPos[1];

for (let i = 0; i < vCount; i++) {
  const px = positions[i * 3];
  const py = positions[i * 3 + 1];
  const pz = positions[i * 3 + 2];

  const isLeftSide = px >= 0;
  const ax = Math.abs(px);
  const isArmRegion = ax > shLX * 0.72 && py < shLY + 0.14 && py > hipLY - 0.50;
  const isHandVert = isArmRegion && ax > wristLX - 0.015;
  const isBelowPelvis = py < hipLY + 0.04;

  if (isHandVert) {
    skinIndices[i * 4] = isLeftSide ? 8 : 12;
    skinWeights[i * 4] = 1.0;
    limbMasks[i * 2] = 1.0;
    limbMasks[i * 2 + 1] = 0.0;
    if (ax > wristLX + 0.012) lockedHandVert[i] = 1;
  } else {
    const candidates = [];
    let bestBone = 0;
    let bestNormDist = Infinity;
    for (let b = 0; b < 19; b++) {
      if (b >= 5 && b <= 8 && !isLeftSide) continue;
      if (b >= 9 && b <= 12 && isLeftSide) continue;
      if (b >= 13 && b <= 15 && !isLeftSide) continue;
      if (b >= 16 && b <= 18 && isLeftSide) continue;

      if (b >= 6 && b <= 8 && !isArmRegion) continue;
      if (b >= 10 && b <= 12 && !isArmRegion) continue;
      if (b >= 13 && b <= 18 && isArmRegion && ax > shLX * 1.02) continue;
      if (b <= 2 && isArmRegion && ax > shLX * 1.12) continue;
      if (b >= 14 && b <= 15 && !isBelowPelvis) continue;
      if (b >= 17 && b <= 18 && !isBelowPelvis) continue;
      if (b === 4 && py < bonePositions[3][1] - 0.02) continue;

      const [a, e, rad] = boneSegments[b];
      const dist = distToSegment(px, py, pz, a[0], a[1], a[2], e[0], e[1], e[2]);
      const normDist = dist / rad;
      if (normDist < bestNormDist) {
        bestNormDist = normDist;
        bestBone = b;
      }
      const w = Math.exp(-normDist * normDist * 2.8);
      if (w > 1e-4) candidates.push([b, w]);
    }

    candidates.sort((a, b) => b[1] - a[1]);
    const top4 = candidates.slice(0, 4);
    let wSum = 0;
    for (const [, w] of top4) wSum += w;
    if (wSum <= 0) {
      // Repli robuste : os autorisé le plus proche (évite toute chute sur Hips)
      top4.push([bestBone, 1]);
      wSum = 1;
      fallbackVerts++;
    }

    let armWeight = 0;
    let legWeight = 0;
    for (let k = 0; k < 4; k++) {
      if (k < top4.length) {
        const bIdx = top4[k][0];
        const w = top4[k][1] / wSum;
        skinIndices[i * 4 + k] = bIdx;
        skinWeights[i * 4 + k] = w;
        if (bIdx >= 6 && bIdx <= 12 && bIdx !== 9) armWeight += w;
        if (bIdx >= 13 && bIdx <= 18) legWeight += w;
      }
    }

    const armDistFromShoulder = Math.max(0, ax - shLX * 0.88) / 0.085;
    const legDistFromHip = Math.max(0, hipLY - py) / 0.095;
    limbMasks[i * 2] = Math.min(1, armWeight * Math.min(1, armDistFromShoulder));
    limbMasks[i * 2 + 1] = Math.min(1, legWeight * Math.min(1, legDistFromHip));
  }

  // ---- aMuscleFlow : strictement 0.0 (Femme = pure lumière, aucune veine) ----
  muscleFlow[i] = 0.0;

  // ---- aAnatZones (x=faceDetail, y=contourCrease, z=sternumNexus, w=thickness) ----
  const primaryBone = skinIndices[i * 4];
  const [ba, be] = boneSegments[primaryBone];
  const boneDist = distToSegment(px, py, pz, ba[0], ba[1], ba[2], be[0], be[1], be[2]);
  let thickness = clamp01((boneDist - 0.016) / 0.125);
  if (isHandVert) thickness *= 0.25;
  if (primaryBone === 15 || primaryBone === 18) thickness *= 0.45;

  const faceMask =
    smoothstep(0.555, 0.600, py) *
    smoothstep(0.03, 0.095, pz) *
    (1.0 - smoothstep(0.765, 0.820, py));

  // Repères mesurés sur le corps MPFB : buste apex y≈0.293, sillon sous-buste y≈0.240,
  // clavicule y≈0.465, pli fessier y≈-0.215, sommet des fesses y≈-0.112
  const underbustZone =
    gauss(py, 0.240, 0.022) * gauss(ax, 0.074, 0.055) * smoothstep(0.04, 0.10, pz);
  const bustOuterZone =
    gauss(ax, 0.102, 0.028) * gauss(py, 0.295, 0.052) * smoothstep(0.04, 0.10, pz) * 0.88;
  const cleavageZone =
    gauss(ax, 0.0, 0.024) * gauss(py, 0.298, 0.050) * smoothstep(0.04, 0.10, pz) * 0.90;
  const clavZone =
    gauss(py, 0.468, 0.018) * gauss(ax, 0.078, 0.058) * smoothstep(0.02, 0.06, pz) * 0.78;
  const gluteFoldZone =
    gauss(py, -0.215, 0.022) * gauss(ax, 0.070, 0.058) * smoothstep(-0.015, -0.05, pz) * 0.88;
  const gluteCleftZone =
    gauss(ax, 0.0, 0.020) * gauss(py, -0.150, 0.068) * smoothstep(-0.015, -0.05, pz) * 0.85;
  const lumbarSpineZone =
    gauss(ax, 0.0, 0.016) *
    smoothstep(-0.08, 0.02, py) *
    (1.0 - smoothstep(0.22, 0.34, py)) *
    smoothstep(-0.015, -0.05, pz) *
    0.55;
  const hipCurveZone =
    gauss(py - (-0.18 + (ax - 0.04) * 1.45), 0.0, 0.018) *
    smoothstep(0.03, 0.07, ax) *
    (1.0 - smoothstep(0.14, 0.18, ax)) *
    smoothstep(0.04, 0.09, pz) *
    0.55;

  const contourMask = clamp01(
    Math.max(
      underbustZone,
      bustOuterZone,
      cleavageZone,
      clavZone,
      gluteFoldZone,
      gluteCleftZone,
      lumbarSpineZone,
      hipCurveZone
    )
  );
  const decolleteNexus = clamp01(
    0.35 * gauss(ax, 0.0, 0.085) * gauss(py, 0.355, 0.085) * smoothstep(0.04, 0.12, pz)
  );

  anatZones[i * 4] = clamp01(faceMask);
  anatZones[i * 4 + 1] = contourMask;
  anatZones[i * 4 + 2] = decolleteNexus;
  anatZones[i * 4 + 3] = thickness;
}

// ---------------------------------------------------------------------------
// 5. Lissage topologique des poids (2 passes) — mains verrouillées 100 %
// ---------------------------------------------------------------------------
const neighbors = Array.from({ length: vCount }, () => new Set());
for (let i = 0; i < indices.length; i += 3) {
  const a = indices[i], b = indices[i + 1], c = indices[i + 2];
  neighbors[a].add(b); neighbors[a].add(c);
  neighbors[b].add(a); neighbors[b].add(c);
  neighbors[c].add(a); neighbors[c].add(b);
}
for (let pass = 0; pass < 2; pass++) {
  const nextIdx = new Uint16Array(vCount * 4);
  const nextW = new Float32Array(vCount * 4);
  for (let i = 0; i < vCount; i++) {
    if (lockedHandVert[i]) {
      nextIdx[i * 4] = skinIndices[i * 4];
      nextW[i * 4] = 1.0;
      continue;
    }
    const accum = new Map();
    const addV = (vi, factor) => {
      for (let k = 0; k < 4; k++) {
        const w = skinWeights[vi * 4 + k];
        if (w > 0) {
          const b = skinIndices[vi * 4 + k];
          accum.set(b, (accum.get(b) || 0) + w * factor);
        }
      }
    };
    addV(i, 0.55);
    const nb = neighbors[i];
    const nbFactor = nb.size > 0 ? 0.45 / nb.size : 0;
    for (const n of nb) addV(n, nbFactor);

    const sorted = Array.from(accum.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
    let s = 0;
    for (const [, w] of sorted) s += w;
    for (let k = 0; k < sorted.length; k++) {
      nextIdx[i * 4 + k] = sorted[k][0];
      nextW[i * 4 + k] = sorted[k][1] / s;
    }
  }
  skinIndices.set(nextIdx);
  skinWeights.set(nextW);
}

// ---------------------------------------------------------------------------
// 6. Écriture du binaire v4
// ---------------------------------------------------------------------------
const bonesMeta = BONE_DEFS.map((b, idx) => ({
  name: b.name,
  parent: b.parent,
  pos: bonePositions[idx].map((v) => Number(v.toFixed(6))),
}));

const headerObj = {
  version: 4,
  vCount,
  iCount: indices.length,
  yMin: Number(minY.toFixed(6)),
  yMax: Number(maxY.toFixed(6)),
  headPos: headPos.map((v) => Number(v.toFixed(6))),
  headTop: headTop.map((v) => Number(v.toFixed(6))),
  bones: bonesMeta,
  attributes: ['position', 'normal', 'skinIndex', 'skinWeight', 'aLimbMask', 'aMuscleFlow', 'aAnatZones'],
};
const headerRaw = Buffer.from(JSON.stringify(headerObj), 'utf8');
const headerPad = (4 - (headerRaw.length % 4)) % 4;
const headerLenBuf = Buffer.alloc(4);
headerLenBuf.writeUInt32LE(headerRaw.length + headerPad, 0);

const outBuf = Buffer.concat([
  headerLenBuf,
  headerRaw,
  Buffer.alloc(headerPad),
  Buffer.from(positions.buffer),
  Buffer.from(normals.buffer),
  Buffer.from(skinIndices.buffer),
  Buffer.from(skinWeights.buffer),
  Buffer.from(limbMasks.buffer),
  Buffer.from(muscleFlow.buffer),
  Buffer.from(anatZones.buffer),
  Buffer.from(indices.buffer),
]);
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT_PATH, outBuf);

// ---------------------------------------------------------------------------
// 7. Télémétrie de vérification
// ---------------------------------------------------------------------------
let bbMinX = Infinity, bbMaxX = -Infinity, bbMinZ = Infinity, bbMaxZ = -Infinity;
for (let i = 0; i < vCount; i++) {
  const x = positions[i * 3], z = positions[i * 3 + 2];
  if (x < bbMinX) bbMinX = x; if (x > bbMaxX) bbMaxX = x;
  if (z < bbMinZ) bbMinZ = z; if (z > bbMaxZ) bbMaxZ = z;
}
const measureSliceWidth = (y0, y1, maxAx = 0.26) => {
  let mx = 0, maxZ = -Infinity, minZ = Infinity;
  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    if (y >= y0 && y <= y1 && Math.abs(x) <= maxAx) {
      if (Math.abs(x) > mx) mx = Math.abs(x);
      if (z > maxZ) maxZ = z;
      if (z < minZ) minZ = z;
    }
  }
  return { width: mx * 2, depth: maxZ - minZ, maxZ, minZ };
};
const shM = measureSliceWidth(0.45, 0.51, 0.30);
const bustM = measureSliceWidth(0.27, 0.37, 0.21);
const waistM = measureSliceWidth(0.11, 0.17, 0.20);
const hipM = measureSliceWidth(-0.22, -0.14, 0.25);

// Vérification des poids : somme = 1 et répartition par os
const boneUse = new Float64Array(19);
let badWeightSum = 0;
for (let i = 0; i < vCount; i++) {
  let s = 0;
  for (let k = 0; k < 4; k++) {
    s += skinWeights[i * 4 + k];
    boneUse[skinIndices[i * 4 + k]] += skinWeights[i * 4 + k];
  }
  if (Math.abs(s - 1) > 1e-3) badWeightSum++;
}

console.log(`\n=== [femme-ethereal] Binary v4 compilé ===`);
console.log(`  Source : ${SRC}`);
console.log(`  Sortie : ${OUT_PATH} (${(outBuf.length / 1024).toFixed(1)} KB)`);
console.log(`  Topologie : ${vCount} sommets, ${indices.length / 3} triangles`);
console.log(`  BBox : X[${bbMinX.toFixed(3)}, ${bbMaxX.toFixed(3)}] Y[${minY.toFixed(3)}, ${maxY.toFixed(3)}] Z[${bbMinZ.toFixed(3)}, ${bbMaxZ.toFixed(3)}]`);
console.log(`  Mensurations : épaules=${shM.width.toFixed(3)} buste prof=${bustM.depth.toFixed(3)} (maxZ=${bustM.maxZ.toFixed(3)}) taille L=${waistM.width.toFixed(3)} hanches L=${hipM.width.toFixed(3)} (fesses minZ=${hipM.minZ.toFixed(3)})`);
console.log(`  Ratios : Épaules/Hanches=${(shM.width / hipM.width).toFixed(3)} Taille/Hanches=${(waistM.width / hipM.width).toFixed(3)} Buste/Taille=${(bustM.width / waistM.width).toFixed(3)}`);
console.log(`  Poids : sommes invalides=${badWeightSum}, replis os le plus proche=${fallbackVerts}`);
console.log(`  Empreinte par os :`);
for (let b = 0; b < 19; b++) {
  console.log(`    [${String(b).padStart(2)}] ${BONE_DEFS[b].name.padEnd(10)} ${(boneUse[b] / vCount * 100).toFixed(1).padStart(5)} %`);
}
