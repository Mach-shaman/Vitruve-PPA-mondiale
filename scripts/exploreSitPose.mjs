// Pose « jambes croisées » — recherche déterministe amorcée sur une solution propre.
import * as THREE from 'three';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const j = JSON.parse(readFileSync(path.join(__dir, '..', 'blender', 'assets', 'femme-ethereal.json'), 'utf8'));
const bonesMeta = j.bones;

const bones = [];
const byName = new Map();
for (let i = 0; i < bonesMeta.length; i++) {
  const m = bonesMeta[i];
  const b = new THREE.Bone();
  b.name = m.name;
  if (m.parent === -1) b.position.set(m.pos[0], m.pos[1], m.pos[2]);
  else {
    const pp = bonesMeta[m.parent].pos;
    b.position.set(m.pos[0] - pp[0], m.pos[1] - pp[1], m.pos[2] - pp[2]);
    bones[m.parent].add(b);
  }
  bones.push(b);
  byName.set(m.name, b);
}
bones[0].updateMatrixWorld(true);

const V = (name) => { const b = byName.get(name); b.updateWorldMatrix(true, false); return new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); };
const setRot = (name, rx, ry, rz) => { const b = byName.get(name); if (b) b.rotation.set(rx, ry, rz); };
const resetAll = () => { for (const b of bones) b.rotation.set(0, 0, 0); bones[0].updateMatrixWorld(true); };
const fmt = (v) => `(${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)})`;
const meshPoint = (boneName, restOffset) => {
  const b = byName.get(boneName); b.updateWorldMatrix(true, false);
  const q = new THREE.Quaternion().setFromRotationMatrix(b.matrixWorld);
  return new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).add(restOffset.clone().applyQuaternion(q));
};

// PRNG déterministe (mulberry32)
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const FY = -1.02;
const GROUND_FIG = -1.24 - FY; // -0.22

const TARGET = {
  kneeL: new THREE.Vector3(0.315, -0.176, 0.412),
  ankleL: new THREE.Vector3(-0.06, -0.15, 0.26),
  hipL: new THREE.Vector3(0.112, -0.095, 0.02),
};

const TORSO = { hipsRx: 0.0, spineRx: 0.28, chestRx: 0.22, neckRx: -0.14, headRx: -0.16 };

function applyPose(p, arm) {
  resetAll();
  setRot('Hips', TORSO.hipsRx, 0, 0);
  setRot('Spine', TORSO.spineRx, 0, 0);
  setRot('Chest', TORSO.chestRx, 0, 0);
  setRot('Neck', TORSO.neckRx, 0, 0);
  setRot('Head', TORSO.headRx, 0, 0);
  setRot('ThighL', p.thighRx, p.thighRy, p.thighRz);
  setRot('ShinL', p.shinRx, p.shinRy, p.shinRz);
  setRot('FootL', p.footRx || 0, p.footRy || 0, p.footRz || 0);
  setRot('ThighR', p.thighRx, -p.thighRy, -p.thighRz);
  setRot('ShinR', p.shinRx, -p.shinRy, -p.shinRz);
  setRot('FootR', p.footRx || 0, -(p.footRy || 0), -(p.footRz || 0));
  if (arm) {
    setRot('ShoulderL', arm.shRx, arm.shRy, arm.shRz);
    setRot('ShoulderR', arm.shRx, -arm.shRy, -arm.shRz);
    setRot('UpperArmL', arm.upRx, arm.upRy, arm.upRz);
    setRot('UpperArmR', arm.upRx, -arm.upRy, -arm.upRz);
    setRot('ForearmL', arm.foRx, arm.foRy, arm.foRz);
    setRot('ForearmR', arm.foRx, -arm.foRy, -arm.foRz);
    setRot('HandL', arm.haRx || 0, arm.haRy || 0, arm.haRz || 0);
    setRot('HandR', arm.haRx || 0, -(arm.haRy || 0), -(arm.haRz || 0));
  }
  bones[0].updateMatrixWorld(true);
}

// Erreur jambes + régularisation « roll » : on pénalise une torsion thighRy/shinRz excessive
// pour rester dans une solution propre (flexion + abduction dominantes).
function legError(p) {
  applyPose(p, null);
  const kl = V('ShinL'), al = V('FootL'), hl = V('ThighL');
  let e = kl.distanceToSquared(TARGET.kneeL) + al.distanceToSquared(TARGET.ankleL) + hl.distanceToSquared(TARGET.hipL) * 4;
  e += Math.abs(p.thighRy) * 0.02 + Math.abs(p.shinRz) * 0.015; // préfère peu de torsion
  return e;
}

function searchLeg(seed, rng, iters, stepScale) {
  let p = { ...seed }, cur = legError(p), best = cur, bestP = { ...p };
  const steps = { thighRx: 0.20 * stepScale, thighRy: 0.14 * stepScale, thighRz: 0.14 * stepScale, shinRx: 0.20 * stepScale, shinRy: 0.18 * stepScale, shinRz: 0.14 * stepScale, footRx: 0.12 * stepScale };
  for (let it = 0; it < iters; it++) {
    const temp = Math.max(0.05, 1 - it / iters);
    const q = { ...p };
    const keys = Object.keys(steps);
    const k = keys[Math.floor(rng() * keys.length)];
    q[k] = (q[k] || 0) + (rng() * 2 - 1) * steps[k] * temp;
    const e = legError(q);
    if (e < cur) { p = q; cur = e; if (e < best) { best = e; bestP = { ...p }; } }
  }
  return { p: bestP, best };
}

const rng = mulberry32(12345);
// Amorce propre : flexion avant + abduction, peu de torsion
const legSeed = { thighRx: -1.33, thighRy: 0.10, thighRz: 0.48, shinRx: 2.60, shinRy: -0.30, shinRz: -0.40, footRx: 0.60 };
const legRes = searchLeg(legSeed, rng, 3000, 1.0);
const legP = legRes.p;
console.log('=== JAMBES === erreur', legRes.best.toFixed(5));
console.log(JSON.stringify(legP, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v, 1));

applyPose(legP, null);
const kl = V('ShinL'), al = V('FootL'), hl = V('ThighL');
const thighVec = kl.clone().sub(hl).normalize();
const shinVec = al.clone().sub(kl).normalize();
const kneeFlex = Math.acos(THREE.MathUtils.clamp(thighVec.dot(shinVec), -1, 1)) * 180 / Math.PI;
const ballRest = new THREE.Vector3(0.004, -0.073, 0.093);
const ballL = meshPoint('FootL', ballRest);
console.log('flexion genou =', kneeFlex.toFixed(1), '°');
console.log('genou', fmt(kl), 'cheville', fmt(al), 'orteil', fmt(ballL));
console.log('sol(fig)', GROUND_FIG.toFixed(3), '| genou+', (kl.y - GROUND_FIG).toFixed(3), 'cheville+', (al.y - GROUND_FIG).toFixed(3), 'orteil+', (ballL.y - GROUND_FIG).toFixed(3));

// === BRAS ===
const WRIST_TARGET = new THREE.Vector3(0.25, -0.07, 0.30);
function armError(a) {
  applyPose(legP, a);
  const wl = V('HandL'), elbow = V('ForearmL'), sh = V('UpperArmL');
  let e = wl.distanceToSquared(WRIST_TARGET);
  if (elbow.x < 0.13) e += (0.13 - elbow.x) * 3;
  if (elbow.z > sh.z + 0.10) e += (elbow.z - sh.z - 0.10) * 3;
  if (elbow.y > sh.y - 0.05) e += (elbow.y - (sh.y - 0.05)) * 2;
  return e;
}
function searchArm(seed, rng, iters) {
  let a = { ...seed }, cur = armError(a), best = cur, bestA = { ...a };
  const steps = { shRx: 0.12, shRy: 0.12, shRz: 0.12, upRx: 0.20, upRy: 0.20, upRz: 0.20, foRx: 0.20, foRy: 0.20, foRz: 0.16, haRy: 0.12 };
  for (let it = 0; it < iters; it++) {
    const temp = Math.max(0.05, 1 - it / iters);
    const q = { ...a };
    const keys = Object.keys(steps);
    const k = keys[Math.floor(rng() * keys.length)];
    q[k] = (q[k] || 0) + (rng() * 2 - 1) * steps[k] * temp;
    const e = armError(q);
    if (e < cur) { a = q; cur = e; if (e < best) { best = e; bestA = { ...a }; } }
  }
  return { a: bestA, best };
}
const armSeed = { shRx: 0.1, shRy: 0, shRz: -0.2, upRx: -0.4, upRy: 0.1, upRz: -0.3, foRx: 0.4, foRy: 0.5, foRz: 0.1, haRy: 0.2 };
const armRes = searchArm(armSeed, rng, 2600);
console.log('=== BRAS === erreur', armRes.best.toFixed(5));
console.log(JSON.stringify(armRes.a, (k, v) => typeof v === 'number' ? +v.toFixed(3) : v, 1));
applyPose(legP, armRes.a);
console.log('poignet', fmt(V('HandL')), 'coude', fmt(V('ForearmL')), 'épaule', fmt(V('UpperArmL')), 'tête', fmt(V('Head')));
console.log('tête au-dessus du sol:', (V('Head').y - GROUND_FIG).toFixed(3));