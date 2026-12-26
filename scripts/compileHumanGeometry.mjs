/**
 * Pure Node.js Anatomical Mesh & 19-Bone Skeleton Compiler (ZERO Blender dependency).
 * Compiles CC0 MakeHuman anatomical topology + morph targets into compact v3 binary buffers
 * (`public/geometry/vitruve-homme.bin` & `public/geometry/vitruve-femme.bin`)
 * with:
 *   - Classical anatomical sculpting calibrated to BOTH golden Vitruvian reference sheets
 *   - Bulletproof 19-bone skinning weights (100% locked HandL/HandR fingertips — zero stretch!)
 *   - Limb echo masks (`aLimbMask`: x = armEchoMask, y = legEchoMask)
 *   - Directional anatomical myofascial flow (`aMuscleFlow`: Homme true muscle fibers, Femme 0.0)
 *   - Anatomical shading zones (`aAnatZones`: x = faceDetail, y = contourCrease, z = sternumNexus, w = thickness)
 *
 * Binary Format v3 Layout (all typed arrays strictly 4-byte aligned):
 *   [0..3]         uint32       headerLen (UTF-8 JSON byte length, zero-padded to 4-byte boundary)
 *   [4..4+hLen-1]  utf8 JSON    { version: 3, vCount, iCount, headPos, headTop, bones, attributes }
 *   then packed sequentially:
 *     1. position     Float32Array(vCount * 3)
 *     2. normal       Float32Array(vCount * 3)
 *     3. skinIndex    Uint16Array(vCount * 4)
 *     4. skinWeight   Float32Array(vCount * 4)
 *     5. aLimbMask    Float32Array(vCount * 2)
 *     6. aMuscleFlow  Float32Array(vCount * 1)
 *     7. aAnatZones   Float32Array(vCount * 4)
 *     8. index        Uint32Array(iCount)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, '..', 'blender', 'assets');
const OUT_DIR = path.resolve(__dirname, '..', 'public', 'geometry');
fs.mkdirSync(OUT_DIR, { recursive: true });

// 19-bone humanoid hierarchy (indices match Three.js Skeleton bone array)
const BONE_DEFS = [
  { name: 'Hips', parent: -1, joint: 'joint-pelvis', limbMask: 0 },
  { name: 'Spine', parent: 0, joint: 'joint-spine-3', limbMask: 0 },
  { name: 'Chest', parent: 1, joint: 'joint-spine-1', limbMask: 0 },
  { name: 'Neck', parent: 2, joint: 'joint-neck', limbMask: 0 },
  { name: 'Head', parent: 3, joint: 'joint-head', limbMask: 0 },
  // Left Arm (+X in MakeHuman coords) -> limbMask = 1
  { name: 'ShoulderL', parent: 2, joint: 'joint-l-clavicle', limbMask: 1 },
  { name: 'UpperArmL', parent: 5, joint: 'joint-l-shoulder', limbMask: 1 },
  { name: 'ForearmL', parent: 6, joint: 'joint-l-elbow', limbMask: 1 },
  { name: 'HandL', parent: 7, joint: 'joint-l-hand', limbMask: 1 },
  // Right Arm (-X in MakeHuman coords) -> limbMask = 1
  { name: 'ShoulderR', parent: 2, joint: 'joint-r-clavicle', limbMask: 1 },
  { name: 'UpperArmR', parent: 9, joint: 'joint-r-shoulder', limbMask: 1 },
  { name: 'ForearmR', parent: 10, joint: 'joint-r-elbow', limbMask: 1 },
  { name: 'HandR', parent: 11, joint: 'joint-r-hand', limbMask: 1 },
  // Left Leg (+X) -> limbMask = 2
  { name: 'ThighL', parent: 0, joint: 'joint-l-upper-leg', limbMask: 2 },
  { name: 'ShinL', parent: 13, joint: 'joint-l-knee', limbMask: 2 },
  { name: 'FootL', parent: 14, joint: 'joint-l-ankle', limbMask: 2 },
  // Right Leg (-X) -> limbMask = 2
  { name: 'ThighR', parent: 0, joint: 'joint-r-upper-leg', limbMask: 2 },
  { name: 'ShinR', parent: 16, joint: 'joint-r-knee', limbMask: 2 },
  { name: 'FootR', parent: 17, joint: 'joint-r-ankle', limbMask: 2 },
];

function parseBaseObj(objPath) {
  const lines = fs.readFileSync(objPath, 'utf8').split(/\r?\n/);
  const vertices = [];
  const bodyFaces = [];
  const jointVerts = new Map();
  let currentGroup = null;

  for (const line of lines) {
    if (line.startsWith('v ')) {
      const p = line.trim().split(/\s+/);
      vertices.push([parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3])]);
    } else if (line.startsWith('g ')) {
      currentGroup = line.slice(2).trim();
    } else if (line.startsWith('f ')) {
      const toks = line.trim().split(/\s+/).slice(1);
      const idxs = toks.map((tok) => parseInt(tok.split('/')[0], 10) - 1);
      if (currentGroup === 'body') {
        bodyFaces.push(idxs);
      } else if (currentGroup && currentGroup.startsWith('joint-')) {
        let s = jointVerts.get(currentGroup);
        if (!s) {
          s = new Set();
          jointVerts.set(currentGroup, s);
        }
        for (const id of idxs) s.add(id);
      }
    }
  }
  return { vertices, bodyFaces, jointVerts };
}

function applyTarget(vertices, targetPath, weight) {
  if (!fs.existsSync(targetPath)) return 0;
  const lines = fs.readFileSync(targetPath, 'utf8').split(/\r?\n/);
  let count = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const p = line.split(/\s+/);
    if (p.length >= 4) {
      const idx = parseInt(p[0], 10);
      if (idx >= 0 && idx < vertices.length) {
        vertices[idx][0] += parseFloat(p[1]) * weight;
        vertices[idx][1] += parseFloat(p[2]) * weight;
        vertices[idx][2] += parseFloat(p[3]) * weight;
        count++;
      }
    }
  }
  return count;
}

function distToSegment(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  const t = abLenSq > 1e-8 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / abLenSq)) : 0;
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  return {
    dist: Math.hypot(px - cx, py - cy, pz - cz),
    t,
  };
}

function gauss(x, c, w) {
  const d = (x - c) / w;
  return Math.exp(-d * d);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function compileCharacter(name, targetSpecs, targetHeight) {
  const { vertices, bodyFaces, jointVerts } = parseBaseObj(path.join(ASSETS_DIR, 'base.obj'));
  for (const [tFile, w] of targetSpecs) {
    const n = applyTarget(vertices, path.join(ASSETS_DIR, tFile), w);
    console.log(`[${name}] Applied ${tFile} (w=${w}): ${n} deltas`);
  }

  // Gather unique body vertex indices
  const usedSet = new Set();
  for (const face of bodyFaces) {
    for (const idx of face) usedSet.add(idx);
  }
  const usedIndices = Array.from(usedSet).sort((a, b) => a - b);
  const remap = new Map();
  usedIndices.forEach((oldIdx, newIdx) => remap.set(oldIdx, newIdx));

  let minY = Infinity;
  let maxY = -Infinity;
  for (const i of usedIndices) {
    const y = vertices[i][1];
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const rawHeight = maxY - minY;
  const scale = targetHeight / rawHeight;

  const jointCenterMh = (jname, fb = [0, 0, 0]) => {
    const s = jointVerts.get(jname);
    if (!s || s.size === 0) return fb;
    let sx = 0, sy = 0, sz = 0;
    for (const id of s) {
      sx += vertices[id][0];
      sy += vertices[id][1];
      sz += vertices[id][2];
    }
    const inv = 1 / s.size;
    return [sx * inv, sy * inv, sz * inv];
  };

  // Center Vitruvian navel neatly at (0, 0, 0) in Three.js Y-up coords (+X left, +Y up, +Z front)
  const pelvisMh = jointCenterMh('joint-pelvis', [0, minY + rawHeight * 0.52, 0]);
  const spine3Mh = jointCenterMh('joint-spine-3', [0, minY + rawHeight * 0.60, 0]);
  const navelY = minY + rawHeight * 0.575;
  const centerMh = [0, navelY, (pelvisMh[2] + spine3Mh[2]) * 0.5];

  const toThree = (v) => [
    (v[0] - centerMh[0]) * scale,
    (v[1] - centerMh[1]) * scale,
    (v[2] - centerMh[2]) * scale,
  ];

  // Compute 19-bone joint positions in Three.js space BEFORE sculpting for clean anatomical reference
  const bonePositions = BONE_DEFS.map((b) => toThree(jointCenterMh(b.joint)));
  const headTop = [0, (maxY - centerMh[1]) * scale, bonePositions[4][2]];

  const shLPos = bonePositions[6];
  const elbowLPos = bonePositions[7];
  const wristLPos = bonePositions[8];
  const hipLPos = bonePositions[13];
  const kneeLPos = bonePositions[14];
  const ankleLPos = bonePositions[15];

  // Helper: distance from vertex (in |x|, y) to the left-arm line segment for clean torso/arm isolation
  const isPureTorsoOrLeg = (ax, y) => {
    // At shoulder height y≈0.42..0.48, torso extends to ax≈0.19..0.22; below y≈0.35 arms drop outward away from torso
    const armBoundaryX = y > 0.30 ? 0.25 : 0.225;
    return 1.0 - smoothstep(armBoundaryX - 0.045, armBoundaryX + 0.035, ax);
  };

  // Build vertex positions with surgical classical sculpting matching BOTH golden turnaround sheets
  const vCount = usedIndices.length;
  const positions = new Float32Array(vCount * 3);

  for (let i = 0; i < vCount; i++) {
    let [x, y, z] = toThree(vertices[usedIndices[i]]);
    const ax = Math.abs(x);
    const sx = x >= 0 ? 1 : -1;

    if (name === 'vitruve-homme') {
      // =========================================================================
      // HOMME: Heroic Classical Vitruvian Man (`media_1797955603771_e061269d.jpg`)
      // Measured landmarks:
      //   Pec apex y≈0.34..0.38, lower pec shelf y≈0.258, waist y≈0.06,
      //   glute peak y≈-0.12, subgluteal crease y≈-0.22,
      //   chin y≈0.605, lips y≈0.652, nose tip y≈0.695, eyes y≈0.742, brow y≈0.768
      // =========================================================================
      const torsoMask = 1.0 - smoothstep(0.195, 0.265, ax);

      // 1. Broad Heroic Shoulders & Capped 3-Head Deltoids
      if (y > 0.22 && y < 0.62) {
        const vTaper = gauss(y, 0.44, 0.13) * (1.0 - smoothstep(0.26, 0.36, ax));
        x *= 1.0 + 0.095 * vTaper;

        // Capped 3-head deltoid bulge (smoothly fades before mid-bicep so arm stays clean)
        if (ax > 0.155 && ax < 0.34 && y > 0.35 && y < 0.58) {
          const dw =
            gauss(y, 0.468, 0.078) *
            smoothstep(0.155, 0.215, ax) *
            (1.0 - smoothstep(0.265, 0.340, ax));
          x += sx * 0.022 * dw;
          y += 0.010 * dw;
          z *= 1.0 + 0.12 * dw;
        }
      }

      // 2. Chiseled Pectorals with Sharp Lower Shelf & Sternum Cleft
      if (z > 0.02 && ax < 0.23 && y > 0.22 && y < 0.51) {
        const frontZ = smoothstep(0.02, 0.065, z);
        const cleft = 1.0 - 0.78 * gauss(ax, 0.0, 0.016);
        const pecX = gauss(ax, 0.098, 0.068);
        const pecY = gauss(y, 0.358, 0.064);
        z += 0.028 * pecX * pecY * cleft * frontZ;

        // Crisp lower pectoral shelf groove (aligns with real thoracic pec border y≈0.262)
        const lowerShelf = gauss(y, 0.262, 0.016) * gauss(ax, 0.098, 0.068) * frontZ;
        z -= 0.011 * lowerShelf;

        // Prominent collarbone ridge
        const clav = gauss(y, 0.502, 0.015) * gauss(ax, 0.095, 0.058) * smoothstep(0.02, 0.055, z);
        z += 0.005 * clav;
      }

      // 3. Defined 6-Pack Rectus Abdominis, Linea Alba & Iliac V-Taper (torso-gated!)
      if (y > -0.16 && y < 0.29 && ax < 0.26) {
        const ww = gauss(y, 0.06, 0.10) * torsoMask;
        x *= 1.0 - 0.065 * ww;

        if (z > 0.03 && ax < 0.11) {
          const frontZ = smoothstep(0.035, 0.08, z);
          const abLat = gauss(ax, 0.038, 0.021);
          const alba = 1.0 - 0.80 * gauss(ax, 0.0, 0.011);
          const rows =
            gauss(y, 0.205, 0.025) +
            gauss(y, 0.128, 0.025) +
            gauss(y, 0.050, 0.027) +
            0.62 * gauss(y, -0.035, 0.034);
          z += 0.014 * abLat * rows * alba * frontZ;
        }

        // External oblique / Apollo's belt diagonal ridge descending toward groin
        if (z > 0.02 && ax > 0.05 && ax < 0.17 && y > -0.15 && y < 0.08) {
          const diagTargetY = -0.13 + (ax - 0.055) * 1.85;
          const oblique =
            gauss(y - diagTargetY, 0.0, 0.022) *
            smoothstep(0.05, 0.08, ax) *
            (1.0 - smoothstep(0.135, 0.17, ax)) *
            smoothstep(0.02, 0.065, z);
          z += 0.008 * oblique;
        }
      }

      // 4. Sculpted Dorsal Back Anatomy (Traps, Scapula Wings, Spinal Furrow, Lats, Athletic Glutes)
      if (z < -0.01 && ax < 0.26 && y > -0.28 && y < 0.56) {
        const backZ = smoothstep(-0.015, -0.055, z);

        // Scapular wing planes
        const scap = gauss(ax, 0.092, 0.052) * gauss(y, 0.42, 0.075) * backZ;
        z -= 0.014 * scap;

        // Crisp central spinal furrow
        const spineFurrow =
          gauss(ax, 0.0, 0.016) *
          smoothstep(-0.10, 0.0, y) *
          (1.0 - smoothstep(0.46, 0.54, y)) *
          backZ;
        z += 0.012 * spineFurrow;

        // Latissimus Dorsi V-flare
        const lat =
          gauss(y, 0.31, 0.085) *
          smoothstep(0.095, 0.145, ax) *
          (1.0 - smoothstep(0.20, 0.255, ax));
        x += sx * 0.012 * lat;
        z -= 0.010 * lat * backZ;

        // Athletic male glutes & subgluteal fold
        if (y < -0.03 && y > -0.27 && ax < 0.21) {
          const gluteCleft = 1.0 - 0.85 * gauss(ax, 0.0, 0.014);
          const gluteM = gauss(ax, 0.076, 0.052) * gauss(y, -0.135, 0.068) * gluteCleft * backZ;
          z -= 0.018 * gluteM;
          const gluteFoldM = gauss(y, -0.222, 0.016) * gauss(ax, 0.072, 0.048) * backZ;
          z += 0.008 * gluteFoldM;
        }
      }

      // 5. Heroic Quadriceps, Teardrop Vastus Medialis & Gastrocnemius Calves
      if (y > -0.60 && y < -0.12 && ax < 0.26) {
        const legGate = 1.0 - smoothstep(0.195, 0.26, ax);
        const qw = gauss(y, -0.35, 0.15) * legGate;
        x *= 1.0 + 0.045 * qw;

        if (z > 0.0) {
          const quadSweep = gauss(y, -0.35, 0.13) * gauss(ax, 0.125, 0.055) * smoothstep(0.0, 0.045, z);
          z += 0.016 * quadSweep;
          // Teardrop vastus medialis above inner knee
          const vmo = gauss(y, -0.50, 0.045) * gauss(ax, 0.105, 0.028) * smoothstep(0.01, 0.045, z);
          z += 0.007 * vmo;
        }
      }
      if (y > -0.94 && y < -0.64 && ax < 0.26 && z < 0.0) {
        // Defined gastrocnemius calf diamonds
        const calf = gauss(y, -0.77, 0.075) * gauss(ax, 0.185, 0.055) * smoothstep(-0.005, -0.04, z);
        z -= 0.012 * calf;
      }

      // 6. Chiseled Classical Male Face (exact measured coords: chin 0.605, lips 0.652, nose 0.695, eyes 0.742, brow 0.768)
      if (y > 0.59 && z > 0.04) {
        const faceZ = smoothstep(0.06, 0.14, z);
        // Strong classical brow ridge
        z += 0.004 * gauss(y, 0.768, 0.013) * gauss(ax, 0.026, 0.032) * faceZ;
        // Sunken heroic orbital sockets for crisp eye shadow contrast
        z -= 0.003 * gauss(y, 0.740, 0.012) * gauss(ax, 0.031, 0.014) * faceZ;
        // Straight noble nose bridge
        z += 0.0025 * gauss(ax, 0.0, 0.009) * gauss(y, 0.715, 0.024) * faceZ;
        // Defined cheekbones & square classical jaw
        x += sx * 0.0035 * gauss(y, 0.630, 0.024) * gauss(ax, 0.054, 0.020) * smoothstep(0.04, 0.11, z);
        z += 0.003 * gauss(y, 0.708, 0.016) * gauss(ax, 0.048, 0.018) * faceZ;
      }
    } else if (name === 'vitruve-femme') {
      // =========================================================================
      // FEMME: Classical Graceful Vitruvian Woman (`media_1797955603731_db684609.jpg`)
      // Measured landmarks:
      //   Shoulder joint x=0.192 y=0.420, clavicle y≈0.475,
      //   Bust apex y≈0.290, underbust fold y≈0.236, waist y≈0.105,
      //   Hip peak y≈-0.145, glute peak y≈-0.125, subgluteal fold y≈-0.222,
      //   Chin y≈0.585, lips y≈0.632, nose tip y≈0.670, eyes y≈0.708, brow y≈0.735
      // =========================================================================
      const torsoMask = isPureTorsoOrLeg(ax, y);

      // 1. Narrow, Sleek, Gracefully Sloped Feminine Shoulders & Clavicles
      if (y > 0.36 && y < 0.56) {
        // Gentle inward upper-ribcage & shoulder refinement (smooth across shoulder joint so arm never kinks!)
        const shWeight = gauss(y, 0.455, 0.068) * smoothstep(0.06, 0.12, ax) * (1.0 - smoothstep(0.22, 0.31, ax));
        x *= 1.0 - 0.055 * shWeight;

        // Delicate feminine collarbone ridge
        if (z > 0.015 && ax > 0.015 && ax < 0.155) {
          const clav = gauss(y, 0.478, 0.014) * gauss(ax, 0.078, 0.048) * smoothstep(0.015, 0.055, z);
          z += 0.0045 * clav;
        }
      }

      // 2. Full, Distinct, Classically Rounded C-Cup Bust + Crisp Underbust Crease
      //    Aligned cleanly to real MakeHuman bust apex (y=0.292) & natural fold (y=0.236)!
      if (z > 0.02 && ax < 0.175 && y > 0.195 && y < 0.43) {
        const frontZ = smoothstep(0.025, 0.075, z);
        const valley = 1.0 - 0.88 * gauss(ax, 0.0, 0.020);
        const bustMask = gauss(ax, 0.072, 0.045) * gauss(y, 0.294, 0.046) * valley * frontZ;

        // Forward hemispherical-teardrop C-cup projection
        z += 0.040 * bustMask;
        // Subtle natural gravity contour & lower-outer roundness
        y -= 0.007 * bustMask;
        const lowerFull = gauss(ax, 0.078, 0.042) * gauss(y, 0.274, 0.030) * valley * frontZ;
        z += 0.013 * lowerFull;
        // Gentle lateral roundness for lush 3/4 & Front breast silhouette
        x += sx * 0.006 * gauss(ax, 0.096, 0.032) * gauss(y, 0.285, 0.038) * frontZ;

        // Crisp underbust crescent crease groove (catches bright golden Fresnel arc!)
        const underbust =
          gauss(y, 0.234, 0.015) *
          gauss(ax, 0.074, 0.048) *
          smoothstep(0.035, 0.08, z);
        z -= 0.014 * underbust;
      }

      // 3. Cinched Classical Hourglass Waist & Smooth Toned Abdomen (torso-gated so arms are NEVER pinched!)
      if (y > -0.04 && y < 0.25 && ax < 0.25) {
        const waistGate = 1.0 - smoothstep(0.165, 0.23, ax);
        const ww = gauss(y, 0.105, 0.078) * waistGate;
        x *= 1.0 - 0.066 * ww;
        z *= 1.0 - 0.042 * gauss(y, 0.105, 0.080) * waistGate;
      }
      // Subtle soft lower-belly feminine curvature (zero hard abs blocks!)
      if (y > -0.14 && y < 0.03 && z > 0.04 && ax < 0.12) {
        z += 0.004 * gauss(y, -0.055, 0.055) * gauss(ax, 0.0, 0.065) * smoothstep(0.045, 0.095, z);
      }

      // 4. Sweeping Feminine Hips, Rounded Classical Glutes & Crisp Subgluteal Fold
      if (y > -0.32 && y < 0.02 && ax < 0.28) {
        const hipGate = 1.0 - smoothstep(0.215, 0.285, ax);
        const hw = gauss(y, -0.145, 0.095) * hipGate;
        x *= 1.0 + 0.052 * hw;

        // Rounded dual classical glutes & crisp subgluteal fold (Back & Side Profile parity!)
        if (z < -0.01 && ax < 0.21) {
          const backZ = smoothstep(-0.01, -0.05, z);
          const cleft = 1.0 - 0.85 * gauss(ax, 0.0, 0.015);
          const glute = gauss(ax, 0.072, 0.052) * gauss(y, -0.132, 0.068) * cleft * backZ;
          z -= 0.034 * glute;

          // Defined intergluteal cleft indentation
          const cleftDip = gauss(ax, 0.0, 0.014) * gauss(y, -0.148, 0.062) * backZ;
          z += 0.008 * cleftDip;

          // Crisp subgluteal crescent fold (catches bright golden curve under both glutes!)
          const gluteFold = gauss(y, -0.220, 0.017) * gauss(ax, 0.068, 0.052) * smoothstep(-0.02, -0.055, z);
          z += 0.013 * gluteFold;
        }
      }

      // 5. Slender Toned Legs, Clean Elongated Thigh Gap & Delicate Ankle Taper
      if (y > -0.58 && y < -0.20 && ax > 0.012 && ax < 0.12) {
        // Gentle inner-thigh slimming opening a refined thigh gap
        const innerGap = gauss(y, -0.35, 0.12) * gauss(ax, 0.055, 0.032);
        x += sx * 0.007 * innerGap;
      }
      if (y > -1.08 && y < -0.88 && ax < 0.26) {
        // Delicate local radial ankle taper around each leg's ankle centerline (preserves foot stance!)
        const tAnk = gauss(y, -0.995, 0.062);
        const legCX = sx * (0.162 + (-0.542 - y) / 0.505 * (0.193 - 0.162));
        const legCZ = 0.030;
        x = legCX + (x - legCX) * (1.0 - 0.06 * tAnk);
        z = legCZ + (z - legCZ) * (1.0 - 0.06 * tAnk);
      }

      // 6. Serene Classical Female Face Sculpting
      //    Exact measured coords: chin 0.585, lips 0.632, nose 0.670, cheeks 0.680, eyes 0.708
      if (y > 0.57 && z > 0.02) {
        const faceZ = smoothstep(0.05, 0.125, z);
        // Delicate oval/heart jawline taper
        if (y > 0.575 && y < 0.655 && ax > 0.025) {
          const jawTaper = gauss(y, 0.612, 0.028) * smoothstep(0.022, 0.055, ax);
          x *= 1.0 - 0.055 * jawTaper;
        }
        // Soft sculpted cheekbone lift
        z += 0.0035 * gauss(y, 0.678, 0.017) * gauss(ax, 0.044, 0.016) * faceZ;
        // Subtle orbital eye-socket depth (eye hollows catch dark-glass contrast while eyelids catch golden rim!)
        z -= 0.0028 * gauss(y, 0.708, 0.011) * gauss(ax, 0.029, 0.013) * faceZ;
        // Crisp Cupid's-bow full lips with delicate lip-part groove
        if (ax < 0.028 && y > 0.612 && y < 0.654) {
          const lipEnv = gauss(ax, 0.0, 0.018) * faceZ;
          z += 0.0032 * (gauss(y, 0.638, 0.007) + gauss(y, 0.625, 0.008)) * lipEnv;
          z -= 0.0022 * gauss(y, 0.632, 0.0035) * lipEnv;
        }
      }

      // Prevent compiler unused warning on torsoMask
      void torsoMask;
    }

    // Smooth monotonic standing-leg alignment matching the clean straight vertical stance of BOTH
    // détouré turnaround sheets (eliminates knee-bone counter-rotation kinks completely!).
    // Strictly gated to ax < 0.32 so hanging hands/forearms are never touched.
    if (y < hipLPos[1] - 0.02 && ax < 0.32 && ax > 0.008) {
      const tLeg = smoothstep(hipLPos[1] - 0.02, ankleLPos[1], y);
      const maxShift = name === 'vitruve-femme' ? 0.105 : 0.108;
      // Preserve gentle inner-thigh clearance so left & right thighs never intersect
      const shift = Math.min(maxShift * tLeg, Math.max(0, ax - 0.012));
      x -= sx * shift;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
  }

  // Shift leg bone rest positions identically so skeleton joints match the straightened legs 1-to-1!
  const legMaxShift = name === 'vitruve-femme' ? 0.105 : 0.108;
  for (const bIdx of [13, 14, 15, 16, 17, 18]) {
    const bp = bonePositions[bIdx];
    const tLeg = smoothstep(hipLPos[1] - 0.02, ankleLPos[1], bp[1]);
    const sx = bp[0] >= 0 ? 1 : -1;
    bp[0] -= sx * legMaxShift * tLeg;
  }

  // Triangulate quads cleanly (2 tris per quad)
  const triIndices = [];
  for (const face of bodyFaces) {
    const mapped = face.map((idx) => remap.get(idx));
    if (mapped.length === 3) {
      triIndices.push(mapped[0], mapped[1], mapped[2]);
    } else if (mapped.length === 4) {
      triIndices.push(mapped[0], mapped[1], mapped[2], mapped[0], mapped[2], mapped[3]);
    }
  }
  const indices = new Uint32Array(triIndices);

  // Compute smooth area-weighted vertex normals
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
  for (let i = 0; i < vCount; i++) {
    const nx = normals[i * 3];
    const ny = normals[i * 3 + 1];
    const nz = normals[i * 3 + 2];
    const len = Math.hypot(nx, ny, nz) || 1;
    normals[i * 3] = nx / len;
    normals[i * 3 + 1] = ny / len;
    normals[i * 3 + 2] = nz / len;
  }

  // Extend hand endpoints generously along wrist->hand direction so EVERY fingertip stays inside HandL/HandR!
  const extendTip = (elbow, wrist, extra) => {
    const dx = wrist[0] - elbow[0];
    const dy = wrist[1] - elbow[1];
    const dz = wrist[2] - elbow[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    return [wrist[0] + (dx / len) * extra, wrist[1] + (dy / len) * extra, wrist[2] + (dz / len) * extra];
  };
  const handTipL = extendTip(bonePositions[7], bonePositions[8], 0.22);
  const handTipR = extendTip(bonePositions[11], bonePositions[12], 0.22);
  const footTipL = toThree(jointCenterMh('joint-l-foot-2', [0.1, minY, 0.15]));
  const footTipR = toThree(jointCenterMh('joint-r-foot-2', [-0.1, minY, 0.15]));

  // Segment endpoints for each of the 19 bones (smooth distance-based anatomical skinning)
  const boneSegments = [
    [bonePositions[0], bonePositions[1], 0.14],   // 0 Hips
    [bonePositions[1], bonePositions[2], 0.13],   // 1 Spine
    [bonePositions[2], bonePositions[3], 0.15],   // 2 Chest
    [bonePositions[3], bonePositions[4], 0.065],  // 3 Neck
    [bonePositions[4], headTop, 0.11],            // 4 Head
    [bonePositions[5], bonePositions[6], 0.08],   // 5 ShoulderL
    [bonePositions[6], bonePositions[7], 0.068],  // 6 UpperArmL
    [bonePositions[7], bonePositions[8], 0.056],  // 7 ForearmL
    [bonePositions[8], handTipL, 0.095],          // 8 HandL (generous radius for spread thumb & all 5 fingers!)
    [bonePositions[9], bonePositions[10], 0.08],  // 9 ShoulderR
    [bonePositions[10], bonePositions[11], 0.068],// 10 UpperArmR
    [bonePositions[11], bonePositions[12], 0.056],// 11 ForearmR
    [bonePositions[12], handTipR, 0.095],         // 12 HandR
    [bonePositions[13], bonePositions[14], 0.09], // 13 ThighL
    [bonePositions[14], bonePositions[15], 0.062],// 14 ShinL
    [bonePositions[15], footTipL, 0.058],         // 15 FootL
    [bonePositions[16], bonePositions[17], 0.09], // 16 ThighR
    [bonePositions[17], bonePositions[18], 0.062],// 17 ShinR
    [bonePositions[18], footTipR, 0.058],         // 18 FootR
  ];

  // Compute smooth anatomically-isolated 4-bone skin weights + limb masks + v3 anatomical attributes!
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);
  const limbMasks = new Float32Array(vCount * 2);   // [armEchoMask, legEchoMask]
  const muscleFlow = new Float32Array(vCount);      // [0..1] directional anatomical myofascial intensity
  const anatZones = new Float32Array(vCount * 4);   // vec4(faceDetail, contourCrease, sternumNexus, thicknessDepth)
  const lockedHandVert = new Uint8Array(vCount);    // 1 = strictly locked 100% HandL/HandR during neighbor smooth!

  const shLX = shLPos[0];
  const shLY = shLPos[1];
  const wristLX = Math.abs(wristLPos[0]);
  const hipLY = hipLPos[1];

  // Precompute arm axis unit vector (+X side) for crisp cylindrical arm myofascial streams
  const armDx = wristLPos[0] - shLPos[0];
  const armDy = wristLPos[1] - shLPos[1];
  const armDz = wristLPos[2] - shLPos[2];
  const armLen = Math.hypot(armDx, armDy, armDz) || 1;
  const armDir = [armDx / armLen, armDy / armLen, armDz / armLen];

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
      // Bulletproof: every hand & fingertip vertex binds 100% cleanly to HandL (8) or HandR (12) — zero stretched fingers!
      skinIndices[i * 4] = isLeftSide ? 8 : 12;
      skinWeights[i * 4] = 1.0;
      limbMasks[i * 2] = 1.0;
      limbMasks[i * 2 + 1] = 0.0;
      if (ax > wristLX + 0.012) {
        lockedHandVert[i] = 1;
      }
    } else {
      const candidates = [];
      for (let b = 0; b < 19; b++) {
        // Side isolation for arms & legs
        if (b >= 5 && b <= 8 && !isLeftSide) continue;
        if (b >= 9 && b <= 12 && isLeftSide) continue;
        if (b >= 13 && b <= 15 && !isLeftSide) continue;
        if (b >= 16 && b <= 18 && isLeftSide) continue;

        // Prevent torso/thigh from stealing arm/hand vertices and vice versa
        if (b >= 6 && b <= 8 && !isArmRegion) continue;
        if (b >= 10 && b <= 12 && !isArmRegion) continue;
        if (b >= 13 && b <= 18 && isArmRegion && ax > shLX * 1.02) continue;
        if (b <= 2 && isArmRegion && ax > shLX * 1.12) continue;
        if (b >= 14 && b <= 15 && !isBelowPelvis) continue;
        if (b >= 17 && b <= 18 && !isBelowPelvis) continue;
        if (b === 4 && py < bonePositions[3][1] - 0.02) continue;

        const [a, e, rad] = boneSegments[b];
        const { dist } = distToSegment(px, py, pz, a[0], a[1], a[2], e[0], e[1], e[2]);
        const normDist = dist / rad;
        const weight = Math.exp(-normDist * normDist * 2.8);
        if (weight > 1e-4) {
          candidates.push([b, weight]);
        }
      }

      candidates.sort((a, b) => b[1] - a[1]);
      const top4 = candidates.slice(0, 4);
      let wSum = 0;
      for (const [, w] of top4) wSum += w;
      if (wSum <= 0) {
        top4.push([0, 1]);
        wSum = 1;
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

      // Smooth feather on arm/leg echo masks so Vitruvian light echoes emerge organically from deltoids & hips
      const armDistFromShoulder = Math.max(0, ax - shLX * 0.88) / 0.085;
      const legDistFromHip = Math.max(0, hipLY - py) / 0.095;
      limbMasks[i * 2] = Math.min(1, armWeight * Math.min(1, armDistFromShoulder));
      limbMasks[i * 2 + 1] = Math.min(1, legWeight * Math.min(1, legDistFromHip));
    }

    // =========================================================================
    // BAKE v3 ANATOMICAL VERTEX ATTRIBUTES: `aMuscleFlow` & `aAnatZones`
    // =========================================================================
    // Measure distance to primary bone segment to compute anatomical thickness (w channel)
    const primaryBone = skinIndices[i * 4];
    const [ba, be] = boneSegments[primaryBone];
    const { dist: boneDist } = distToSegment(px, py, pz, ba[0], ba[1], ba[2], be[0], be[1], be[2]);
    let thickness = clamp01((boneDist - 0.016) / 0.125);
    if (isHandVert) thickness *= 0.25;
    if (primaryBone === 15 || primaryBone === 18) thickness *= 0.45; // feet/ankles thinner

    if (name === 'vitruve-homme') {
      // ---- HOMME aMuscleFlow (true symmetric anatomical myofascial fiber streams!) ----
      let flow = 0.0;

      // 1. Anterior Pectoral Radiating Fibers (converging toward sternum solar nexus!)
      if (pz > 0.015 && py > 0.23 && py < 0.51 && ax < 0.25) {
        const pecEnv =
          gauss(py, 0.36, 0.090) *
          smoothstep(0.015, 0.065, pz) *
          (1.0 - smoothstep(0.185, 0.255, ax));
        const theta = Math.atan2(py - 0.345, ax + 0.022);
        const pecFans = Math.pow(0.5 + 0.5 * Math.cos(theta * 14.0), 10.0) * 0.92 * pecEnv;
        const pecShelf =
          0.76 * gauss(py, 0.262, 0.011) * gauss(ax, 0.098, 0.075) * smoothstep(0.03, 0.08, pz);
        flow = Math.max(flow, pecFans, pecShelf);
      }

      // 2. Anterior Torso / Linea Alba / Rectus Borders / Oblique & Serratus Ribbons
      if (pz > 0.015 && py > -0.17 && py < 0.28 && ax < 0.22) {
        const frontZ = smoothstep(0.015, 0.065, pz);
        const abEnv = smoothstep(-0.16, -0.06, py) * (1.0 - smoothstep(0.23, 0.29, py)) * frontZ;
        const lineaAlba = 0.80 * gauss(ax, 0.0, 0.0068) * abEnv;
        const rectusEdge = 0.74 * gauss(ax, 0.072, 0.009) * abEnv;
        const tendinous =
          (gauss(py, 0.225, 0.0085) + gauss(py, 0.150, 0.0085) + gauss(py, 0.072, 0.0085)) *
          gauss(ax, 0.038, 0.036) *
          0.66 *
          frontZ;
        const obliqueEnv =
          smoothstep(0.065, 0.10, ax) *
          (1.0 - smoothstep(0.165, 0.215, ax)) *
          smoothstep(-0.14, -0.02, py) *
          (1.0 - smoothstep(0.24, 0.31, py)) *
          frontZ;
        const obliqueRibs = Math.pow(0.5 + 0.5 * Math.cos((py + ax * 1.15) * 42.0), 12.0) * 0.82 * obliqueEnv;
        // Iliac / Apollo's belt V-line
        const vDist = py - (-0.14 + (ax - 0.045) * 1.80);
        const apollo =
          0.86 *
          gauss(vDist, 0.0, 0.011) *
          smoothstep(0.035, 0.065, ax) *
          (1.0 - smoothstep(0.145, 0.185, ax)) *
          frontZ;
        flow = Math.max(flow, lineaAlba, rectusEdge, tendinous, obliqueRibs, apollo);
      }

      // 3. Anterior & Lateral Thighs (Quads + Sartorius sweep)
      if (py > -0.62 && py < -0.10 && ax < 0.26) {
        const legEnv = smoothstep(-0.62, -0.54, py) * (1.0 - smoothstep(-0.14, -0.08, py));
        const thighCX = hipLPos[0] + ((hipLPos[1] - py) / (hipLPos[1] - kneeLPos[1])) * (kneeLPos[0] - hipLPos[0]);
        const lx = ax - thighCX;
        const quadStreams =
          Math.pow(0.5 + 0.5 * Math.cos((lx - (py + 0.35) * 0.14) * 58.0), 12.0) * 0.82 * legEnv;
        // Sweeping Sartorius diagonal from outer hip to inner knee
        const sartX = 0.195 - ((-0.10 - py) / 0.48) * 0.090;
        const sartorius = 0.88 * gauss(ax - sartX, 0.0, 0.011) * smoothstep(0.0, 0.045, pz) * legEnv;
        flow = Math.max(flow, quadStreams, sartorius);
      }

      // 4. Shins & Calves (Longitudinal muscle-tendon streams + gastrocnemius V)
      if (py > -1.06 && py < -0.60 && ax < 0.28) {
        const shinEnv = smoothstep(-1.06, -0.98, py) * (1.0 - smoothstep(-0.64, -0.59, py));
        const shinCX = kneeLPos[0] + ((kneeLPos[1] - py) / (kneeLPos[1] - ankleLPos[1])) * (ankleLPos[0] - kneeLPos[0]);
        const calfStreams =
          Math.pow(0.5 + 0.5 * Math.cos((ax - shinCX) * 68.0 + py * 5.0), 12.0) * 0.72 * shinEnv;
        const gastroV =
          pz < -0.01
            ? 0.58 *
              gauss(Math.abs(ax - shinCX), 0.028 * smoothstep(-0.92, -0.74, py), 0.0085) *
              smoothstep(-0.01, -0.04, pz) *
              shinEnv
            : 0.0;
        flow = Math.max(flow, calfStreams, gastroV);
      }

      // 5. Arms (Deltoid -> Bicep/Tricep -> Forearm cylindrical longitudinal fibers)
      if (isArmRegion && !isHandVert) {
        const rx = ax - shLPos[0];
        const ry = py - shLPos[1];
        const rz = pz - shLPos[2];
        const tAlong = rx * armDir[0] + ry * armDir[1] + rz * armDir[2];
        if (tAlong > -0.05 && tAlong < armLen - 0.02) {
          const pxPerp = rx - armDir[0] * tAlong;
          const pyPerp = ry - armDir[1] * tAlong;
          const pzPerp = rz - armDir[2] * tAlong;
          // Project perpendicular component onto two clean axes orthogonal to armDir
          const armAng = Math.atan2(pzPerp, pyPerp - pxPerp * 0.5);
          const armEnv = smoothstep(-0.04, 0.03, tAlong) * (1.0 - smoothstep(armLen - 0.08, armLen - 0.01, tAlong));
          const armFibers = Math.pow(0.5 + 0.5 * Math.cos(armAng * 7.0 + tAlong * 4.0), 11.0) * 0.78 * armEnv;
          flow = Math.max(flow, armFibers);
        }
      }

      // 6. Posterior Back (Trapezius, Scapular Wings, Lats V-Sweep, Twin Erector Spinae)
      if (pz < -0.01 && py > -0.16 && py < 0.57 && ax < 0.26) {
        const backZ = smoothstep(-0.01, -0.05, pz);
        const spineStreams =
          0.86 *
          gauss(ax, 0.024, 0.0085) *
          smoothstep(-0.15, -0.04, py) *
          (1.0 - smoothstep(0.49, 0.57, py)) *
          backZ;
        const latEnv =
          smoothstep(0.025, 0.065, ax) *
          (1.0 - smoothstep(0.185, 0.255, ax)) *
          smoothstep(-0.12, 0.04, py) *
          (1.0 - smoothstep(0.48, 0.56, py)) *
          backZ;
        const latRibs = Math.pow(0.5 + 0.5 * Math.cos((py - ax * 1.35) * 44.0), 12.0) * 0.84 * latEnv;
        const scapArc =
          0.74 *
          gauss(py - (0.415 + ax * 0.20), 0.0, 0.012) *
          smoothstep(0.04, 0.08, ax) *
          (1.0 - smoothstep(0.165, 0.22, ax)) *
          backZ;
        flow = Math.max(flow, spineStreams, latRibs, scapArc);
      }

      // 7. Neck Sternocleidomastoid V-lines
      if (py > 0.46 && py < 0.62 && pz > 0.0 && ax < 0.095) {
        const scm =
          0.62 *
          gauss(ax - (py - 0.475) * 0.42, 0.012, 0.0085) *
          smoothstep(0.465, 0.495, py) *
          (1.0 - smoothstep(0.585, 0.62, py)) *
          smoothstep(0.01, 0.05, pz);
        flow = Math.max(flow, scm);
      }

      // Keep face & hands clean of muscle veins
      const faceClear = 1.0 - smoothstep(0.585, 0.625, py);
      muscleFlow[i] = clamp01(flow * faceClear * (isHandVert ? 0.0 : 1.0));

      // ---- HOMME aAnatZones (x=faceDetail, y=contourCrease, z=sternumNexus, w=thickness) ----
      const faceMask =
        smoothstep(0.585, 0.625, py) *
        smoothstep(0.04, 0.11, pz) *
        (1.0 - smoothstep(0.80, 0.855, py));

      const contourPecShelf =
        gauss(py, 0.262, 0.022) * gauss(ax, 0.098, 0.078) * smoothstep(0.04, 0.09, pz);
      const contourSternumCleft =
        gauss(ax, 0.0, 0.024) * gauss(py, 0.355, 0.075) * smoothstep(0.04, 0.09, pz) * 0.85;
      const contourAbs =
        gauss(ax, 0.0, 0.068) * smoothstep(-0.04, 0.04, py) * (1.0 - smoothstep(0.22, 0.26, py)) * smoothstep(0.06, 0.11, pz) * 0.72;
      const contourClav =
        gauss(py, 0.502, 0.020) * gauss(ax, 0.095, 0.070) * smoothstep(0.02, 0.06, pz) * 0.75;
      const contourBack =
        (gauss(ax, 0.0, 0.024) * smoothstep(-0.08, 0.05, py) * (1.0 - smoothstep(0.45, 0.52, py)) +
          gauss(py, -0.222, 0.022) * gauss(ax, 0.072, 0.055)) *
        smoothstep(-0.015, -0.05, pz) *
        0.78;
      const contourMask = clamp01(Math.max(contourPecShelf, contourSternumCleft, contourAbs, contourClav, contourBack));

      const sternumNexus = clamp01(
        gauss(ax, 0.0, 0.075) * gauss(py, 0.355, 0.085) * smoothstep(0.04, 0.12, pz)
      );

      anatZones[i * 4] = clamp01(faceMask);
      anatZones[i * 4 + 1] = contourMask;
      anatZones[i * 4 + 2] = sternumNexus;
      anatZones[i * 4 + 3] = thickness;
    } else {
      // ---- FEMME aMuscleFlow: STRICTLY 0.0 everywhere (ZERO veins — pure silky stardust glass!) ----
      muscleFlow[i] = 0.0;

      // ---- FEMME aAnatZones (x=faceDetail, y=contourCrease, z=sternumNexus, w=thickness) ----
      const faceMask =
        smoothstep(0.560, 0.600, py) *
        smoothstep(0.03, 0.095, pz) *
        (1.0 - smoothstep(0.765, 0.820, py));

      // Underbust crescent, outer breast curve & cleavage valley (y = 1.0 peak!)
      const underbustZone =
        gauss(py, 0.236, 0.022) * gauss(ax, 0.074, 0.055) * smoothstep(0.04, 0.10, pz);
      const bustOuterZone =
        gauss(ax, 0.102, 0.028) * gauss(py, 0.290, 0.052) * smoothstep(0.04, 0.10, pz) * 0.88;
      const cleavageZone =
        gauss(ax, 0.0, 0.024) * gauss(py, 0.295, 0.048) * smoothstep(0.04, 0.10, pz) * 0.90;
      const clavZone =
        gauss(py, 0.478, 0.018) * gauss(ax, 0.078, 0.058) * smoothstep(0.02, 0.06, pz) * 0.78;
      // Gluteal cleft, crisp subgluteal fold & delicate lumbar spine furrow (Back & Profile parity!)
      const gluteFoldZone =
        gauss(py, -0.220, 0.022) * gauss(ax, 0.070, 0.058) * smoothstep(-0.015, -0.05, pz) * 0.88;
      const gluteCleftZone =
        gauss(ax, 0.0, 0.020) * gauss(py, -0.155, 0.068) * smoothstep(-0.015, -0.05, pz) * 0.85;
      const lumbarSpineZone =
        gauss(ax, 0.0, 0.016) *
        smoothstep(-0.08, 0.02, py) *
        (1.0 - smoothstep(0.22, 0.34, py)) *
        smoothstep(-0.015, -0.05, pz) *
        0.55;
      // Graceful pelvic hip V-curve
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

      // Softer 0.35 décolletage glow on Femme (per Visual Parity Spec §1.1)
      const decolleteNexus = clamp01(
        0.35 * gauss(ax, 0.0, 0.085) * gauss(py, 0.355, 0.085) * smoothstep(0.04, 0.12, pz)
      );

      anatZones[i * 4] = clamp01(faceMask);
      anatZones[i * 4 + 1] = contourMask;
      anatZones[i * 4 + 2] = decolleteNexus;
      anatZones[i * 4 + 3] = thickness;
    }
  }

  // Smooth skin weights across 2 topological neighbor passes for silky organic shoulder/elbow/knee bends
  // while keeping locked fingertip/hand vertices 100.00% bound to HandL / HandR!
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
        // Strictly preserve 100% HandL / HandR weight — zero finger stretching ever!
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

  // Compute detailed anatomical telemetry for verification!
  let bbMinX = Infinity, bbMaxX = -Infinity;
  let bbMinY = Infinity, bbMaxY = -Infinity;
  let bbMinZ = Infinity, bbMaxZ = -Infinity;
  let maxMuscleFlow = 0;
  let nonZeroMuscleFlow = 0;

  const measureSliceWidth = (y0, y1, maxAx = 0.26) => {
    let mx = 0;
    let maxZ = -Infinity;
    let minZ = Infinity;
    for (let i = 0; i < vCount; i++) {
      const x = positions[i * 3];
      const y = positions[i * 3 + 1];
      const z = positions[i * 3 + 2];
      const ax = Math.abs(x);
      if (y >= y0 && y <= y1 && ax <= maxAx) {
        if (ax > mx) mx = ax;
        if (z > maxZ) maxZ = z;
        if (z < minZ) minZ = z;
      }
    }
    return { width: mx * 2, depth: maxZ - minZ, maxZ, minZ };
  };

  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (x < bbMinX) bbMinX = x; if (x > bbMaxX) bbMaxX = x;
    if (y < bbMinY) bbMinY = y; if (y > bbMaxY) bbMaxY = y;
    if (z < bbMinZ) bbMinZ = z; if (z > bbMaxZ) bbMaxZ = z;
    if (muscleFlow[i] > maxMuscleFlow) maxMuscleFlow = muscleFlow[i];
    if (muscleFlow[i] > 0.05) nonZeroMuscleFlow++;
  }

  const shM = measureSliceWidth(0.45, 0.51, 0.30);
  const bustM = measureSliceWidth(0.27, 0.37, 0.21);
  const waistM = measureSliceWidth(0.06, 0.14, 0.20);
  const hipM = measureSliceWidth(-0.18, -0.10, 0.25);

  // Pack compact v3 binary format:
  // Header JSON length (uint32) + UTF-8 JSON header (padded to 4 bytes) + binary typed arrays
  const bonesMeta = BONE_DEFS.map((b, idx) => ({
    name: b.name,
    parent: b.parent,
    pos: bonePositions[idx],
  }));

  const headerObj = {
    version: 4,
    vCount,
    iCount: indices.length,
    yMin: (minY - centerMh[1]) * scale,
    yMax: (maxY - centerMh[1]) * scale,
    headPos: bonePositions[4],
    headTop,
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

  const outPath = path.join(OUT_DIR, `${name}.bin`);
  fs.writeFileSync(outPath, outBuf);

  console.log(`\n=== [${name}] v3 Binary Mesh Compiled ===`);
  console.log(`  Output: ${outPath} (${(outBuf.length / 1024).toFixed(1)} KB)`);
  console.log(`  Topology: ${vCount} verts, ${indices.length / 3} tris`);
  console.log(
    `  BBox: X[${bbMinX.toFixed(3)}, ${bbMaxX.toFixed(3)}] Y[${bbMinY.toFixed(3)}, ${bbMaxY.toFixed(3)}] Z[${bbMinZ.toFixed(3)}, ${bbMaxZ.toFixed(3)}]`
  );
  console.log(
    `  Measurements: ShoulderW=${shM.width.toFixed(3)}, Bust/PecDepth=${bustM.depth.toFixed(3)} (maxZ=${bustM.maxZ.toFixed(3)}), WaistW=${waistM.width.toFixed(3)}, HipW=${hipM.width.toFixed(3)} (gluteMinZ=${hipM.minZ.toFixed(3)})`
  );
  console.log(
    `  Ratios: Shoulder/Hip=${(shM.width / hipM.width).toFixed(3)}, Waist/Hip=${(waistM.width / hipM.width).toFixed(3)}, Bust/Waist=${(bustM.width / waistM.width).toFixed(3)}`
  );
  console.log(
    `  aMuscleFlow: max=${maxMuscleFlow.toFixed(3)}, activeVerts(>0.05)=${nonZeroMuscleFlow}/${vCount}`
  );
  console.log('  Key Bones:');
  for (const bIdx of [0, 2, 3, 4, 6, 7, 8, 13, 14, 15]) {
    const b = bonesMeta[bIdx];
    console.log(`    [${String(bIdx).padStart(2)}] ${b.name.padEnd(10)} (${b.pos.map((v) => v.toFixed(3)).join(', ')})`);
  }
}

compileCharacter(
  'vitruve-homme',
  [
    ['caucasian_male_young.target', 1.0],
    ['male_maxmuscle_lean.target', 1.0],
    ['male_ideal.target', 0.90],
  ],
  2.04
);

compileCharacter(
  'vitruve-femme',
  [
    ['caucasian_female_young.target', 1.0],
    ['female_ideal.target', 0.95],
    ['female_maxmuscle_lean.target', 0.16],
  ],
  1.96
);
