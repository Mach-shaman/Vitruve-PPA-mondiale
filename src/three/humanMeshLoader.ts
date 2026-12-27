import * as THREE from 'three';
import type { CharacterGender } from '../types/ppa';
import {
  createGoldenHairStrandTexture,
  DEPTH_ONLY_FRAGMENT,
  DISSOLVE_PARTICLE_FRAGMENT,
  DISSOLVE_PARTICLE_VERTEX,
  HAIR_CARD_FRAGMENT,
  HAIR_CARD_VERTEX,
  RADIANT_GOLD_BODY_FRAGMENT,
  SKINNED_ECHO_FRAGMENT,
  SKINNED_STARLIGHT_VERTEX,
} from './starlightShaders';

/**
 * Pure Three.js 19-Bone Anatomical Human Mesh Loader (v3 Binary Format) &
 * Procedural Golden Hair Builders — Femme : longue cascade ondulée ; Homme : coupe courte balayée (ZERO Blender dependency).
 *
 * Binary Format v3 Layout (`/geometry/vitruve-homme.bin?v=3`, `/geometry/vitruve-femme.bin?v=3`):
 *   - uint32 headerLen (4-byte aligned JSON header)
 *   - position     Float32Array(vCount * 3)
 *   - normal       Float32Array(vCount * 3)
 *   - skinIndex    Uint16Array(vCount * 4)
 *   - skinWeight   Float32Array(vCount * 4)
 *   - aLimbMask    Float32Array(vCount * 2)  -> vec2(armEchoMask, legEchoMask)
 *   - aMuscleFlow  Float32Array(vCount * 1)  -> float [0..1] Homme anatomical myofascial flow (Femme = 0)
 *   - aAnatZones   Float32Array(vCount * 4)  -> vec4(faceDetail, contourCrease, sternumNexus, thicknessDepth)
 *   - index        Uint32Array(iCount)
 */

interface BoneMeta {
  name: string;
  parent: number;
  pos: [number, number, number];
}

interface BinaryHeader {
  version?: number;
  vCount: number;
  iCount: number;
  yMin?: number;
  yMax?: number;
  headPos: [number, number, number];
  headTop: [number, number, number];
  bones: BoneMeta[];
  attributes?: string[];
}

export interface ProjectionTextureSet {
  front: THREE.Texture;
  side: THREE.Texture;
  back: THREE.Texture;
  yMin: number;
  yMax: number;
}

export interface LoadedHumanRig {
  group: THREE.Group;
  bones: Map<string, THREE.Bone>;
  headBone: THREE.Bone | null;
  chestBone: THREE.Bone | null;
  hairGroup: THREE.Group | null;
  projTextures: ProjectionTextureSet | null;
  dissolvePoints: THREE.Points | null;
  dispose: () => void;
}

export interface HumanStarlightMaterials {
  depthMat: THREE.ShaderMaterial;
  bodyMat: THREE.ShaderMaterial;
  echoArmMat: THREE.ShaderMaterial;
  echoLegMat: THREE.ShaderMaterial;
  dissolveMat: THREE.ShaderMaterial;
  hairMat: THREE.ShaderMaterial;
  hairTex: THREE.CanvasTexture | null;
  uniforms: {
    body: {
      uTime: { value: number };
      uAccentColor: { value: THREE.Color };
      uMoodIntensity: { value: number };
      uSurvivalFactor: { value: number };
      uIsFemale: { value: number };
      uFrontTex: { value: THREE.Texture | null };
      uSideTex: { value: THREE.Texture | null };
      uBackTex: { value: THREE.Texture | null };
      uBoundsY: { value: THREE.Vector2 };
      uHasProj: { value: number };
      uDissolve: { value: number };
    };
    dissolve: {
      uTime: { value: number };
      uDissolve: { value: number };
    };
    echoArm: {
      uGoldColor: { value: THREE.Color };
      uOpacity: { value: number };
      uMaskMode: { value: number };
      uTime: { value: number };
    };
    echoLeg: {
      uGoldColor: { value: THREE.Color };
      uOpacity: { value: number };
      uMaskMode: { value: number };
      uTime: { value: number };
    };
    hair: {
      uHairMap: { value: THREE.Texture | null };
      uTime: { value: number };
      uMoodIntensity: { value: number };
      uSurvivalFactor: { value: number };
    };
  };
  dispose: () => void;
}

export function createHumanStarlightMaterials(): HumanStarlightMaterials {
  const hairTex = createGoldenHairStrandTexture();

  const bodyUniforms = {
    uTime: { value: 0 },
    uAccentColor: { value: new THREE.Color('#F5C862') },
    uMoodIntensity: { value: 0 },
    uSurvivalFactor: { value: 0 },
    uIsFemale: { value: 0 },
    uFrontTex: { value: null as THREE.Texture | null },
    uSideTex: { value: null as THREE.Texture | null },
    uBackTex: { value: null as THREE.Texture | null },
    uBoundsY: { value: new THREE.Vector2(-1.173, 0.867) },
    uHasProj: { value: 0 },
    uDissolve: { value: 0 },
  };

  const dissolveUniforms = {
    uTime: { value: 0 },
    uDissolve: { value: 0 },
  };

  const echoArmUniforms = {
    uGoldColor: { value: new THREE.Color('#FFD97A') },
    uOpacity: { value: 0.78 },
    uMaskMode: { value: 1.0 },
    uTime: { value: 0 },
  };

  const echoLegUniforms = {
    uGoldColor: { value: new THREE.Color('#FFD97A') },
    uOpacity: { value: 0.72 },
    uMaskMode: { value: 2.0 },
    uTime: { value: 0 },
  };

  const hairUniforms = {
    uHairMap: { value: hairTex },
    uTime: { value: 0 },
    uMoodIntensity: { value: 0 },
    uSurvivalFactor: { value: 0 },
  };

  const depthMat = new THREE.ShaderMaterial({
    vertexShader: SKINNED_STARLIGHT_VERTEX,
    fragmentShader: DEPTH_ONLY_FRAGMENT,
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.FrontSide,
  });

  const bodyMat = new THREE.ShaderMaterial({
    vertexShader: SKINNED_STARLIGHT_VERTEX,
    fragmentShader: RADIANT_GOLD_BODY_FRAGMENT,
    uniforms: bodyUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    depthFunc: THREE.LessEqualDepth,
    side: THREE.FrontSide,
  });

  const dissolveMat = new THREE.ShaderMaterial({
    vertexShader: DISSOLVE_PARTICLE_VERTEX,
    fragmentShader: DISSOLVE_PARTICLE_FRAGMENT,
    uniforms: dissolveUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const echoArmMat = new THREE.ShaderMaterial({
    vertexShader: SKINNED_STARLIGHT_VERTEX,
    fragmentShader: SKINNED_ECHO_FRAGMENT,
    uniforms: echoArmUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const echoLegMat = new THREE.ShaderMaterial({
    vertexShader: SKINNED_STARLIGHT_VERTEX,
    fragmentShader: SKINNED_ECHO_FRAGMENT,
    uniforms: echoLegUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const hairMat = new THREE.ShaderMaterial({
    vertexShader: HAIR_CARD_VERTEX,
    fragmentShader: HAIR_CARD_FRAGMENT,
    uniforms: hairUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  return {
    depthMat,
    bodyMat,
    echoArmMat,
    echoLegMat,
    dissolveMat,
    hairMat,
    hairTex,
    uniforms: {
      body: bodyUniforms,
      dissolve: dissolveUniforms,
      echoArm: echoArmUniforms,
      echoLeg: echoLegUniforms,
      hair: hairUniforms,
    },
    dispose: () => {
      depthMat.dispose();
      bodyMat.dispose();
      echoArmMat.dispose();
      echoLegMat.dispose();
      dissolveMat.dispose();
      hairMat.dispose();
      hairTex?.dispose();
    },
  };
}

function buildSkeletonFromMeta(bonesMeta: BoneMeta[]): {
  rootBone: THREE.Bone;
  skeleton: THREE.Skeleton;
  boneMap: Map<string, THREE.Bone>;
} {
  const bones: THREE.Bone[] = [];
  const boneMap = new Map<string, THREE.Bone>();

  for (let i = 0; i < bonesMeta.length; i++) {
    const meta = bonesMeta[i];
    const b = new THREE.Bone();
    b.name = meta.name;
    if (meta.parent === -1) {
      b.position.set(meta.pos[0], meta.pos[1], meta.pos[2]);
    } else {
      const pPos = bonesMeta[meta.parent].pos;
      b.position.set(
        meta.pos[0] - pPos[0],
        meta.pos[1] - pPos[1],
        meta.pos[2] - pPos[2]
      );
      bones[meta.parent].add(b);
    }
    bones.push(b);
    boneMap.set(meta.name, b);
  }

  bones[0].updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();
  return { rootBone: bones[0], skeleton, boneMap };
}

/**
 * Builds a twist-free, cylindrically arched S-waved silky hair card ribbon along a 3D CatmullRomCurve3.
 * Uses continuous horizontal-cylindrical radial alignment blended smoothly at the crown so cards NEVER
 * flip or pinch from crown root down to mid-back tips.
 */
function createHairCardGeometry(
  points: THREE.Vector3[],
  width: number,
  archDepth = 0.018,
  lengthSegs = 26,
  skullCenter: THREE.Vector3 = new THREE.Vector3(0, 0.03, 0.01)
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const crossSegs = 5;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let prevSide: THREE.Vector3 | null = null;

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const center = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();

    // Radial outward from the skull centre (head-local): horizontal on hanging locks,
    // tilted up over the crown dome so cards NEVER flip or pinch from root to tips.
    const relC = center.clone().sub(skullCenter);
    const radial = new THREE.Vector3(relC.x, relC.y < 0 ? Math.max(relC.y * 0.08, -0.05) : relC.y, relC.z);
    if (radial.lengthSq() < 1e-6) radial.set(0, 0.3, -1);
    radial.normalize();

    const side = new THREE.Vector3().crossVectors(tangent, radial);
    if (side.lengthSq() < 1e-5) {
      side.set(1, 0, 0).cross(tangent);
    }
    side.normalize();

    // Enforce frame continuity along the entire strand (eliminates ribbon twists!)
    if (prevSide && side.dot(prevSide) < 0) {
      side.negate();
    }
    prevSide = side.clone();

    const normal = new THREE.Vector3().crossVectors(side, tangent).normalize();
    // Ensure normal faces outward from cranium/torso axis
    if (normal.dot(radial) < 0) {
      normal.negate();
      side.negate();
      prevSide.copy(side);
    }

    // Lush natural lock taper: fuller through cheeks/shoulders/mid-back, tapered gracefully at roots & wispy tips
    const widthScale = 0.68 + 0.50 * Math.sin(t * Math.PI * 0.86) + 0.06 * (1 - t);
    const halfW = width * 0.5 * widthScale;
    const localArch = archDepth * (0.7 + 0.5 * Math.sin(t * Math.PI));

    for (let j = 0; j <= crossSegs; j++) {
      const s = j / crossSegs;
      const k = (s - 0.5) * 2;
      const arch = Math.cos(k * Math.PI * 0.5) * localArch;
      const p = center.clone().addScaledVector(side, k * halfW).addScaledVector(normal, arch);
      positions.push(p.x, p.y, p.z);
      uvs.push(s, t);
    }
  }

  const stride = crossSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < crossSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Shared S-wave hair draper: samples a CatmullRom anchor path and weaves lateral
 * and depth waves that start at zero on the root and swell along the length
 * (zero root pinch, natural wavy locks down to the tips).
 */
function drapeHairPath(
  anchors: THREE.Vector3[],
  ampX: number,
  ampZ: number,
  phase: number,
  freq = 15.0,
  samples = 12
): THREE.Vector3[] {
  const curve = new THREE.CatmullRomCurve3(anchors, false, 'centripetal');
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    const p = curve.getPoint(t);
    const env = Math.min(1, t * 4.5) * (0.50 + 0.50 * Math.sin(Math.min(1, t * 1.05) * Math.PI));
    out.push(
      new THREE.Vector3(
        p.x + ampX * Math.sin(t * freq + phase) * env,
        p.y,
        p.z + ampZ * Math.cos(t * freq * 0.9 + phase * 1.3) * env
      )
    );
  }
  return out;
}

/**
 * Generic sculpted crown-volume hair cap for a head-local skull:
 * upper dome of an ellipsoid with a soft center-part valley, twin crown volume
 * swells, a raised natural hairline arch in front and an occipital skirt behind.
 */
interface HairCrownCapSpec {
  rx: number;
  ry: number;
  rz: number;
  cy: number;
  cz: number;
  phiLength: number;
  frontZ: number;
  frontBand: number;
  hairlineY: number;
  hairlineArch: number;
  hairlineArchWidth: number;
  napeDrop: number;
  partDepth: number;
  partWidth: number;
  moundLift: number;
  uvVMin: number;
  uvVMax: number;
}

function createHairCrownCapGeometry(spec: HairCrownCapSpec): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, Math.PI * spec.phiLength);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const x = nx * spec.rx;
    let y = ny * spec.ry + spec.cy;
    const z = nz * spec.rz + spec.cz;
    const ax = Math.abs(x);

    // Natural hairline arching above the brows (higher at center, dropping at the temples)
    if (z > spec.frontZ) {
      const frontFactor = Math.max(0, Math.min(1, (z - spec.frontZ) / spec.frontBand));
      const centerArch = Math.exp(-Math.pow(ax / spec.hairlineArchWidth, 2));
      const targetY = spec.hairlineY + spec.hairlineArch * centerArch;
      if (y < targetY) {
        y += (targetY - y) * frontFactor;
      }
    }

    // Sculpted center-part valley + twin crown volume swells
    if (y > spec.cy + spec.ry * 0.15 && z > spec.cz - 0.06) {
      const partFalloff =
        Math.exp(-Math.pow(ax / spec.partWidth, 2)) *
        Math.max(0, Math.min(1, (z - (spec.cz - 0.06)) / 0.10));
      y -= spec.partDepth * partFalloff;
      const mound =
        Math.exp(-Math.pow((ax - spec.rx * 0.45) / (spec.rx * 0.30), 2)) *
        Math.max(0, Math.min(1, (y - (spec.cy + spec.ry * 0.30)) / (spec.ry * 0.45)));
      y += spec.moundLift * mound;
    }

    // Let the occipital skirt drop toward the nape behind the skull
    if (z < spec.cz - 0.02) {
      const backT = Math.max(0, Math.min(1, (spec.cz - 0.02 - z) / (spec.rz * 0.55)));
      const lowerT = Math.max(0, (spec.cy - y) / (spec.ry * 0.25));
      y -= spec.napeDrop * backT * Math.min(1, lowerT);
    }

    pos.setXYZ(i, x, y, z);

    // Map strictly inside the FULL-OPACITY dense strand region of the 512x512 hair texture
    const angleFrac = (Math.atan2(x, z) / (Math.PI * 2) + 0.5) % 1.0;
    const uVal = 0.24 + 0.52 * Math.abs(((angleFrac * 4.0) % 2.0) - 1.0);
    const vRaw = spec.uvVMin + (spec.cy + spec.ry * 0.92 - y) * 2.0;
    const vVal = Math.max(spec.uvVMin, Math.min(spec.uvVMax, vRaw));
    uv.setXY(i, uVal, vVal);
  }

  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// PHYSIQUE « SPRING BONES » — chevelure dorée (100 % locale, CPU, zéro dépendance)
// Chaque mèche est un pendule amorti pivotant autour de sa racine : inertie du crâne
// (accélérations linéaire + angulaire), brise d'ambiance et vent apparent quand
// l'utilisateur fait tourner la caméra à la souris.
// ============================================================================

export interface HairWindForces {
  /** Vent apparent monde (m/s²), ex. lié à la rotation orbitale de la caméra */
  windX: number;
  windZ: number;
  /** Intensité de la brise d'ambiance (0 = aucune) */
  breeze: number;
}

interface HairSpringCard {
  mesh: THREE.Mesh;
  restDir: THREE.Vector3;
  length: number;
  omega: number;
  zeta: number;
  windGain: number;
  sway: number;
  maxDisp: number;
  phase: number;
  disp: THREE.Vector3;
  vel: THREE.Vector3;
}

export interface HairPhysicsHandle {
  cards: HairSpringCard[];
  update: (dt: number, time: number, forces: HairWindForces) => void;
}

function createHairPhysicsHandle(group: THREE.Group): HairPhysicsHandle {
  const cards: HairSpringCard[] = [];
  const worldPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  const scaleV = new THREE.Vector3();
  const prevPos = new THREE.Vector3();
  const prevQuat = new THREE.Quaternion();
  const linVel = new THREE.Vector3();
  const linAcc = new THREE.Vector3();
  const angVel = new THREE.Vector3();
  const angAcc = new THREE.Vector3();
  const prevLinVel = new THREE.Vector3();
  const prevAngVel = new THREE.Vector3();
  const dq = new THREE.Quaternion();
  const invQuat = new THREE.Quaternion();
  const rW = new THREE.Vector3();
  const wrW = new THREE.Vector3();
  const aEffW = new THREE.Vector3();
  const forceW = new THREE.Vector3();
  const forceL = new THREE.Vector3();
  const tipDir = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let initialized = false;

  const update = (dtRaw: number, time: number, forces: HairWindForces): void => {
    const dt = Math.min(Math.max(dtRaw, 0.001), 0.04);
    // La chevelure est parentée à l'os Head : sa matrice monde EST celle de la tête.
    group.updateWorldMatrix(true, false);
    group.matrixWorld.decompose(worldPos, worldQuat, scaleV);

    if (!initialized) {
      initialized = true;
      prevPos.copy(worldPos);
      prevQuat.copy(worldQuat);
      return;
    }

    // --- Inertie du crâne : vitesses / accélérations linéaires et angulaires (lissées) ---
    const alpha = 1 - Math.exp(-dt * 12);
    tmp.copy(worldPos).sub(prevPos).divideScalar(dt);
    linVel.lerp(tmp, alpha);
    tmp.copy(linVel).sub(prevLinVel).divideScalar(dt);
    linAcc.lerp(tmp, alpha);
    prevLinVel.copy(linVel);
    prevPos.copy(worldPos);

    dq.copy(prevQuat).invert().premultiply(worldQuat); // worldQuat * prevQuat^-1
    if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
    const sinHalf = Math.sqrt(Math.max(0, 1 - dq.w * dq.w));
    if (sinHalf > 1e-5) {
      const angle = 2 * Math.acos(THREE.MathUtils.clamp(dq.w, -1, 1));
      tmp.set(dq.x, dq.y, dq.z).multiplyScalar(angle / sinHalf / dt);
    } else {
      tmp.set(0, 0, 0);
    }
    angVel.lerp(tmp, alpha);
    tmp.copy(angVel).sub(prevAngVel).divideScalar(dt);
    angAcc.lerp(tmp, alpha);
    prevAngVel.copy(angVel);
    prevQuat.copy(worldQuat);

    invQuat.copy(worldQuat).invert();
    const WIND_W = forces.windX;
    const WIND_Z = forces.windZ;
    const breeze = forces.breeze;

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];

      // Bras de levier racine -> origine de l'os Head (repère local tête = repère de hairGroup)
      rW.copy(card.mesh.position).applyQuaternion(worldQuat);

      // Accélération subie par le point d'ancrage : a = a_head + α×r + ω×(ω×r)
      aEffW.copy(linAcc);
      aEffW.add(tmp.crossVectors(angAcc, rW));
      wrW.crossVectors(angVel, rW);
      aEffW.add(tmp.crossVectors(angVel, wrW));

      // Pseudo-force d'inertie (opposée à l'accélération), en repère monde
      forceW.copy(aEffW).multiplyScalar(-1.0);

      // Vent apparent (orbite caméra) + brise d'ambiance organique (rafales par mèche)
      const gust =
        0.55 * Math.sin(time * (0.85 + (card.phase % 0.35)) + card.phase) +
        0.33 * Math.sin(time * (1.9 + card.phase * 0.13) + card.phase * 1.7) +
        0.12 * Math.sin(time * (4.1 + (card.phase % 0.7)) + card.phase * 2.9);
      forceW.x += WIND_W * card.windGain * 1.7 + breeze * card.sway * gust;
      forceW.z +=
        WIND_Z * card.windGain * 1.7 +
        breeze * card.sway * 0.75 * Math.sin(time * (0.65 + card.phase * 0.08) + card.phase * 2.3);
      forceW.y += breeze * card.sway * 0.22 * Math.sin(time * (0.9 + card.phase * 0.1) + card.phase * 3.1);

      // Passage dans le repère local de la tête
      forceL.copy(forceW).applyQuaternion(invQuat);

      // Ressort amorti (Euler semi-implicite) : acc = F − ω0²·d − 2ζω0·v
      const w = card.omega;
      const damp = Math.min(0.9, 2 * card.zeta * w * dt);
      card.vel.addScaledVector(forceL, dt);
      card.vel.addScaledVector(card.disp, -w * w * dt);
      card.vel.multiplyScalar(1 - damp);
      card.disp.addScaledVector(card.vel, dt);

      const dLen = card.disp.length();
      if (dLen > card.maxDisp) {
        card.disp.multiplyScalar(card.maxDisp / dLen);
        card.vel.multiplyScalar(0.55);
      }

      // La carte pivote rigidement autour de sa racine : la pointe vise restDir + disp
      tipDir.copy(card.restDir).add(card.disp).normalize();
      card.mesh.quaternion.setFromUnitVectors(card.restDir, tipDir);
    }
  };

  return { cards, update };
}

/**
 * Convertit une carte statique en mèche physique : la géométrie est ré-originée à la racine
 * (pts[0]) et le mesh placé à cet endroit, de sorte que la mèche pivote autour de son implantation.
 * Rigidité / amortissement / prise au vent sont dérivés de la longueur de la mèche.
 */
function attachHairCard(
  group: THREE.Group,
  geo: THREE.BufferGeometry,
  mesh: THREE.Mesh,
  pts: THREE.Vector3[]
): void {
  const root = pts[0];
  const tip = pts[pts.length - 1];
  const restDir = tip.clone().sub(root);
  const length = Math.max(0.02, restDir.length());
  restDir.normalize();

  geo.translate(-root.x, -root.y, -root.z);
  mesh.position.copy(root);

  let handle = group.userData.hairPhysics as HairPhysicsHandle | undefined;
  if (!handle) {
    handle = createHairPhysicsHandle(group);
    group.userData.hairPhysics = handle;
  }
  const idx = handle.cards.length;
  const omega = THREE.MathUtils.clamp(6.2 * Math.pow(0.55 / Math.max(0.05, length), 0.42), 5.0, 17.0);
  const zeta = length > 0.3 ? 0.33 : 0.46;
  handle.cards.push({
    mesh,
    restDir,
    length,
    omega,
    zeta,
    windGain: THREE.MathUtils.clamp(length / 0.38, 0.22, 1.15),
    sway: THREE.MathUtils.clamp(length / 0.42, 0.25, 1.45),
    maxDisp: Math.min(0.105, length * 0.19),
    phase: idx * 1.37 + (root.x >= 0 ? 0.9 : 2.4) + (root.z < -0.05 ? 4.1 : 0),
    disp: new THREE.Vector3(),
    vel: new THREE.Vector3(),
  });
}

/** Met à jour la physique des cheveux du rig actif (à appeler après le placement de figureRoot). */
export function updateHairPhysics(
  hairGroup: THREE.Group | null,
  dt: number,
  time: number,
  forces: HairWindForces
): void {
  const handle = hairGroup?.userData.hairPhysics as HairPhysicsHandle | undefined;
  handle?.update(dt, time, forces);
}

/**
 * FEMME — « Être de lumière » longue chevelure dorée ondulée (planche de référence) :
 * - TIER 0 : calotte volumineuse (raie centrale, ligne frontale sculptée) couvrant le crâne
 * - TIER 1 : mèches couronnées depuis la raie + mèches encadrant tempes et joues
 * - TIER 2 : mèches avant en S retombant sur les clavicules et le long de la poitrine
 * - TIER 3 : cascade arrière (9 mèches) jusqu'au milieu du dos
 * - TIER 4 : vagues latérales derrière les épaules
 * - TIER 5 : mèches folles dorées pour une silhouette vivante et lumineuse
 * Toutes rattachées à l'os Head de la Femme. Coordonnées locales : headPos=[0, 0.654, 0.048],
 * sommet du crâne +0.179, occiput z≈-0.101, demi-largeur 0.100.
 */
function buildLongWavyHairForHead(
  hairMat: THREE.Material,
  disposables: THREE.BufferGeometry[]
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'LongWavyGoldenHair';

  const skullCenter = new THREE.Vector3(0, 0.03, 0.01);
  const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

  const addCard = (pts: THREE.Vector3[], width: number, arch = 0.02, segs = 26): void => {
    const geo = createHairCardGeometry(pts, width, arch, segs, skullCenter);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, hairMat);
    mesh.renderOrder = 3;
    group.add(mesh);
    attachHairCard(group, geo, mesh, pts);
  };

  // TIER 0 — Calotte de volume couronnée
  const capGeo = createHairCrownCapGeometry({
    rx: 0.121,
    ry: 0.129,
    rz: 0.148,
    cy: 0.071,
    cz: 0.020,
    phiLength: 0.68,
    frontZ: 0.045,
    frontBand: 0.075,
    hairlineY: 0.058,
    hairlineArch: 0.030,
    hairlineArchWidth: 0.055,
    napeDrop: 0.045,
    partDepth: 0.0045,
    partWidth: 0.016,
    moundLift: 0.006,
    uvVMin: 0.18,
    uvVMax: 0.66,
  });
  disposables.push(capGeo);
  const capMesh = new THREE.Mesh(capGeo, hairMat);
  capMesh.name = 'WavyCrownCap';
  capMesh.renderOrder = 3;
  group.add(capMesh);

  // TIER 1 — Mèches couronnées depuis la raie + mèches tempes/joues
  for (const s of [-1, 1] as const) {
    addCard(
      drapeHairPath(
        [
          v(s * 0.014, 0.188, 0.078),
          v(s * 0.060, 0.192, 0.055),
          v(s * 0.102, 0.166, 0.020),
          v(s * 0.124, 0.112, -0.022),
          v(s * 0.120, 0.062, -0.060),
        ],
        0.010,
        0.004,
        s * 1.3,
        12,
        10
      ),
      0.072,
      0.020,
      14
    );

    addCard(
      drapeHairPath(
        [
          v(s * 0.022, 0.184, 0.076),
          v(s * 0.076, 0.166, 0.072),
          v(s * 0.104, 0.112, 0.068),
          v(s * 0.114, 0.046, 0.058),
          v(s * 0.109, -0.030, 0.050),
          v(s * 0.102, -0.106, 0.058),
        ],
        0.013,
        0.006,
        s * 0.8 + 0.4,
        13,
        14
      ),
      0.050,
      0.016,
      14
    );
  }

  // TIER 2 — Mèches avant en S sur les clavicules et le long de la poitrine
  for (const s of [-1, 1] as const) {
    addCard(
      drapeHairPath(
        [
          v(s * 0.030, 0.182, 0.062),
          v(s * 0.086, 0.150, 0.056),
          v(s * 0.108, 0.062, 0.056),
          v(s * 0.104, -0.055, 0.066),
          v(s * 0.108, -0.145, 0.092),
          v(s * 0.126, -0.225, 0.128),
          v(s * 0.144, -0.285, 0.164),
          v(s * 0.163, -0.335, 0.176),
          v(s * 0.176, -0.385, 0.158),
          v(s * 0.170, -0.438, 0.146),
        ],
        0.026,
        0.014,
        s * 0.6 + 0.9,
        9.5,
        26
      ),
      0.062,
      0.020,
      26
    );

    addCard(
      drapeHairPath(
        [
          v(s * 0.046, 0.176, 0.046),
          v(s * 0.096, 0.132, 0.042),
          v(s * 0.112, 0.050, 0.048),
          v(s * 0.112, -0.055, 0.062),
          v(s * 0.120, -0.145, 0.090),
          v(s * 0.138, -0.220, 0.120),
          v(s * 0.156, -0.280, 0.152),
          v(s * 0.174, -0.330, 0.164),
          v(s * 0.181, -0.378, 0.150),
        ],
        0.024,
        0.012,
        s * 0.6 + 2.6,
        9.5,
        26
      ),
      0.056,
      0.018,
      26
    );

    addCard(
      drapeHairPath(
        [
          v(s * 0.038, 0.180, 0.054),
          v(s * 0.090, 0.140, 0.050),
          v(s * 0.110, 0.048, 0.052),
          v(s * 0.108, -0.060, 0.064),
          v(s * 0.114, -0.150, 0.090),
          v(s * 0.132, -0.225, 0.124),
          v(s * 0.150, -0.285, 0.158),
          v(s * 0.168, -0.335, 0.170),
          v(s * 0.178, -0.380, 0.154),
          v(s * 0.172, -0.408, 0.142),
        ],
        0.025,
        0.013,
        s * 0.6 + 1.75,
        9.5,
        26
      ),
      0.050,
      0.016,
      26
    );
  }

  // TIER 3 — Cascade arrière (9 mèches) depuis la couronne jusqu'au milieu du dos
  const backX = [0, 0.034, -0.034, 0.066, -0.066, 0.093, -0.093, 0.112, -0.112];
  for (let k = 0; k < backX.length; k++) {
    const x0 = backX[k];
    const ratio = Math.abs(x0) / 0.112;
    const sgn = x0 < 0 ? -1 : 1;
    const tipY = -0.405 - 0.120 * Math.cos(ratio * Math.PI * 0.5); // centre -0.525, bord -0.405
    addCard(
      drapeHairPath(
        [
          v(x0 * 0.78, 0.168, -0.050),
          v(x0 * 0.94, 0.108, -0.094),
          v(x0 * 1.00, 0.020, -0.108),
          v(x0 * 1.04, -0.080, -0.090),
          v(x0 * 1.09, -0.170, -0.098),
          v(x0 * 1.13, -0.250, -0.103),
          v(x0 * 1.15, -0.330, -0.090),
          v(x0 * 1.11, -0.400, -0.073),
          v(x0 * 1.04, tipY, -0.060),
        ],
        0.028,
        0.017,
        sgn * (0.7 + ratio * 1.4) + k * 0.63,
        9.5 + ratio * 1.5,
        26
      ),
      k < 5 ? 0.070 - ratio * 0.010 : 0.058,
      0.022,
      26
    );
  }

  // TIER 4 — Vagues latérales derrière les épaules
  for (const s of [-1, 1] as const) {
    addCard(
      drapeHairPath(
        [
          v(s * 0.092, 0.140, -0.045),
          v(s * 0.110, 0.060, -0.080),
          v(s * 0.114, -0.030, -0.088),
          v(s * 0.118, -0.120, -0.090),
          v(s * 0.128, -0.210, -0.098),
          v(s * 0.139, -0.300, -0.088),
          v(s * 0.143, -0.380, -0.064),
          v(s * 0.137, -0.442, -0.048),
        ],
        0.030,
        0.015,
        s * 0.7 + 0.2,
        9.5,
        24
      ),
      0.058,
      0.020,
      24
    );
  }

  // TIER 5 — Mèches folles : contour extérieur + pointes arrière
  for (const s of [-1, 1] as const) {
    addCard(
      drapeHairPath(
        [
          v(s * 0.092, 0.020, -0.060),
          v(s * 0.120, -0.100, -0.082),
          v(s * 0.132, -0.200, -0.088),
          v(s * 0.166, -0.295, -0.065),
          v(s * 0.184, -0.375, -0.005),
          v(s * 0.192, -0.440, 0.028),
        ],
        0.026,
        0.012,
        s * 0.9 + 1.7,
        12,
        18
      ),
      0.026,
      0.010,
      20
    );
    addCard(
      drapeHairPath(
        [
          v(s * 0.052, -0.360, -0.078),
          v(s * 0.076, -0.440, -0.064),
          v(s * 0.062, -0.505, -0.052),
          v(s * 0.084, -0.560, -0.046),
        ],
        0.028,
        0.013,
        s * 1.1 + 3.4,
        14,
        14
      ),
      0.024,
      0.009,
      16
    );
  }

  return group;
}

/**
 * HOMME — « Être de lumière » chevelure courte dorée balayée en arrière (planche de référence) :
 * coiffure masculine courte épousant le crâne (volume mesuré ~1 cm au-dessus du sommet),
 * mèches du dessus peignées vers l'arrière depuis la ligne frontale, frange latérale discrète,
 * côtés courts au-dessus des oreilles, pattes fines et nuque dégradée.
 * TOUTES rattachées à l'os Head de l'Homme. Coordonnées locales (Head pos=[0, 0.612, 0.046]) :
 * sommet du crâne +0.255, front z≈+0.130 (y 0.16–0.30), occiput z≈-0.099, demi-largeur 0.083 (haut) / 0.101 (tempes).
 */
function buildShortSweptHairForHead(
  hairMat: THREE.Material,
  disposables: THREE.BufferGeometry[]
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ShortSweptGoldenHair';

  const skullCenter = new THREE.Vector3(0, 0.14, 0.02);
  const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

  const addCard = (pts: THREE.Vector3[], width: number, arch = 0.012, segs = 14): void => {
    const geo = createHairCardGeometry(pts, width, arch, segs, skullCenter);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, hairMat);
    mesh.renderOrder = 3;
    group.add(mesh);
    attachHairCard(group, geo, mesh, pts);
  };

  // Calotte rasée-coiffée : ellipsoïde ajusté au crâne masculin (sommet 0.255 + ~0.8 cm de cheveu)
  const cap = {
    rx: 0.106,
    ry: 0.119,
    rz: 0.117,
    cy: 0.144,
    cz: 0.018,
  };
  // Hauteur de la calotte au-dessus d'un x donné (pour plaquer les mèches du dessus sans les empiler)
  const capTopAt = (x: number): number => {
    const u = Math.max(0, 1 - (x * x) / (cap.rx * cap.rx));
    return cap.cy + cap.ry * Math.sqrt(u);
  };

  // TIER 0 — Calotte courte ajustée au crâne (front dégagé, bord occipital vers la nuque)
  const capGeo = createHairCrownCapGeometry({
    rx: cap.rx,
    ry: cap.ry,
    rz: cap.rz,
    cy: cap.cy,
    cz: cap.cz,
    phiLength: 0.60,
    frontZ: 0.042,
    frontBand: 0.070,
    hairlineY: 0.150,
    hairlineArch: 0.050,
    hairlineArchWidth: 0.052,
    napeDrop: 0.046,
    partDepth: 0.0035,
    partWidth: 0.022,
    moundLift: 0.004,
    uvVMin: 0.18,
    uvVMax: 0.58,
  });
  disposables.push(capGeo);
  const capMesh = new THREE.Mesh(capGeo, hairMat);
  capMesh.name = 'ShortCrownCap';
  capMesh.renderOrder = 3;
  group.add(capMesh);

  // TIER 1 — Mèches du dessus : balayées vers l'arrière depuis la ligne frontale, plaquées sur la calotte
  const quiffX = [-0.060, -0.030, 0.000, 0.030, 0.060];
  for (let k = 0; k < quiffX.length; k++) {
    const x0 = quiffX[k];
    const lift = 0.004 + 0.007 * Math.exp(-Math.pow((x0 - 0.010) / 0.045, 2));
    addCard(
      drapeHairPath(
        [
          v(x0 * 0.66, 0.201, 0.124),
          v(x0 * 0.84, capTopAt(x0 * 0.84) - 0.002, 0.112),
          v(x0 * 0.94, capTopAt(x0 * 0.94) + lift, 0.060),
          v(x0 * 1.00, capTopAt(x0) + lift * 0.9, 0.004),
          v(x0 * 1.02, capTopAt(x0 * 1.02) + lift * 0.35, -0.058),
          v(x0 * 1.00, capTopAt(x0 * 1.00) - 0.010, -0.100),
          v(x0 * 0.90, 0.176, -0.108),
        ],
        0.003,
        0.001,
        k * 0.8 + x0 * 40,
        12,
        14
      ),
      0.040,
      0.010,
      16
    );
  }

  // TIER 2 — Frange latérale discrète : raie sur le côté gauche, mèches balayées vers la tempe droite
  addCard(
    drapeHairPath(
      [
        v(-0.030, 0.206, 0.118),
        v(0.010, 0.201, 0.128),
        v(0.052, 0.188, 0.118),
        v(0.086, 0.166, 0.086),
        v(0.102, 0.140, 0.046),
      ],
      0.0025,
      0.001,
      0.6,
      9,
      10
    ),
    0.034,
    0.010,
    14
  );
  addCard(
    drapeHairPath(
      [
        v(-0.040, 0.204, 0.116),
        v(-0.070, 0.194, 0.108),
        v(-0.093, 0.172, 0.082),
        v(-0.104, 0.144, 0.044),
      ],
      0.002,
      0.001,
      2.2,
      9,
      9
    ),
    0.028,
    0.009,
    12
  );

  // TIER 3 — Côtés courts au-dessus des oreilles + pattes fines
  for (const s of [-1, 1] as const) {
    addCard(
      drapeHairPath(
        [
          v(s * 0.070, 0.210, 0.088),
          v(s * 0.098, 0.188, 0.050),
          v(s * 0.106, 0.152, 0.008),
          v(s * 0.104, 0.110, -0.034),
          v(s * 0.093, 0.074, -0.068),
        ],
        0.0025,
        0.001,
        s * 0.9 + 0.4,
        11,
        12
      ),
      0.042,
      0.010,
      14
    );
    addCard(
      drapeHairPath(
        [
          v(s * 0.088, 0.170, 0.062),
          v(s * 0.103, 0.142, 0.032),
          v(s * 0.105, 0.104, -0.008),
          v(s * 0.096, 0.066, -0.050),
        ],
        0.002,
        0.001,
        s * 0.9 + 1.9,
        11,
        10
      ),
      0.032,
      0.009,
      12
    );
    // Patte courte devant l'oreille
    addCard(
      [
        v(s * 0.101, 0.128, 0.022),
        v(s * 0.100, 0.098, 0.026),
        v(s * 0.093, 0.070, 0.022),
      ],
      0.018,
      0.006,
      6
    );
  }

  // TIER 4 — Nuque dégradée : mèches courtes étagées sur l'occiput
  const napeX = [-0.068, -0.034, 0.000, 0.034, 0.068];
  for (let k = 0; k < napeX.length; k++) {
    const x0 = napeX[k];
    addCard(
      drapeHairPath(
        [
          v(x0 * 0.92, 0.150, -0.084),
          v(x0 * 1.00, 0.112, -0.101),
          v(x0 * 0.94, 0.074, -0.086),
          v(x0 * 0.78, 0.042, -0.062),
        ],
        0.003,
        0.001,
        x0 * 30 + 1.0,
        12,
        9
      ),
      0.040,
      0.010,
      10
    );
  }

  return group;
}

/**
 * Loads a pure-JS compiled v3 binary anatomical human rig (`/geometry/vitruve-homme.bin?v=3` or `vitruve-femme.bin?v=3`),
 * binds all anatomical attributes (`aLimbMask`, `aMuscleFlow`, `aAnatZones`),
 * builds the seamless 2-pass Depth+Starlight primary `SkinnedMesh` AND 3 limb-masked Vitruvian Echo `SkinnedMesh`es
 * (Horizontal T-Pose Arms, Raised Diagonal V-Pose Arms, Spread Diagonal Legs).
 */
export async function loadHumanRig(
  gender: CharacterGender,
  mats: HumanStarlightMaterials
): Promise<LoadedHumanRig> {
  const url = gender === 'femme' ? '/geometry/vitruve-femme.bin?v=5' : '/geometry/vitruve-homme.bin?v=5';
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const buf = await res.arrayBuffer();
  const dv = new DataView(buf);
  const headerLen = dv.getUint32(0, true);
  const rawHeader = new TextDecoder('utf-8').decode(new Uint8Array(buf, 4, headerLen));
  let headerEnd = rawHeader.length;
  while (headerEnd > 0 && rawHeader.codePointAt(headerEnd - 1) === 0) headerEnd -= 1;
  const headerJson = rawHeader.slice(0, headerEnd);
  const header: BinaryHeader = JSON.parse(headerJson);

  let offset = 4 + headerLen;
  const vCount = header.vCount;
  const iCount = header.iCount;
  const version = header.version ?? 2;

  const positions = new Float32Array(buf, offset, vCount * 3);
  offset += vCount * 3 * 4;
  const normals = new Float32Array(buf, offset, vCount * 3);
  offset += vCount * 3 * 4;
  const skinIndices = new Uint16Array(buf, offset, vCount * 4);
  offset += vCount * 4 * 2;
  const skinWeights = new Float32Array(buf, offset, vCount * 4);
  offset += vCount * 4 * 4;
  const limbMasks = new Float32Array(buf, offset, vCount * 2);
  offset += vCount * 2 * 4;

  let muscleFlow: Float32Array;
  let anatZones: Float32Array;
  if (version >= 3) {
    muscleFlow = new Float32Array(buf, offset, vCount);
    offset += vCount * 4;
    anatZones = new Float32Array(buf, offset, vCount * 4);
    offset += vCount * 4 * 4;
  } else {
    muscleFlow = new Float32Array(vCount);
    anatZones = new Float32Array(vCount * 4);
  }

  const indices = new Uint32Array(buf, offset, iCount);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setAttribute('aLimbMask', new THREE.Float32BufferAttribute(limbMasks, 2));
  geo.setAttribute('aMuscleFlow', new THREE.Float32BufferAttribute(muscleFlow, 1));
  geo.setAttribute('aAnatZones', new THREE.Float32BufferAttribute(anatZones, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  const group = new THREE.Group();
  group.name = `PureJS_Vitruvian_${gender}`;
  const extraDisposables: THREE.BufferGeometry[] = [];

  // 1. Primary 2-Pass Seamless Human SkinnedMesh (Depth Prepass + Radiant Champagne-Gold Starlight)
  const primaryRig = buildSkeletonFromMeta(header.bones);
  group.add(primaryRig.rootBone);

  const depthMesh = new THREE.SkinnedMesh(geo, mats.depthMat);
  depthMesh.frustumCulled = false;
  depthMesh.renderOrder = 1;
  group.add(depthMesh);

  const bodyMesh = new THREE.SkinnedMesh(geo, mats.bodyMat);
  bodyMesh.frustumCulled = false;
  bodyMesh.renderOrder = 2;
  group.add(bodyMesh);

  group.updateMatrixWorld(true);
  depthMesh.bind(primaryRig.skeleton, depthMesh.matrixWorld);
  bodyMesh.bind(primaryRig.skeleton, bodyMesh.matrixWorld);

  // Particules de dissolution (croissance 100%) : nuage de points échantillonné sur le
  // maillage du corps (espace repos ~ pose A-pose), piloté par uDissolve côté builder.
  const dissolvePoints = new THREE.Points(geo, mats.dissolveMat);
  dissolvePoints.frustumCulled = false;
  dissolvePoints.renderOrder = 3;
  dissolvePoints.visible = false;
  group.add(dissolvePoints);

  // 2. Chevelure dorée procédurale (planches de référence) :
  //    Femme = longue cascade ondulée ; Homme = chevelure courte balayée. Parentée à l'os Head.
  const headBone = primaryRig.boneMap.get('Head') ?? null;
  const chestBone = primaryRig.boneMap.get('Chest') ?? null;
  let hairGroup: THREE.Group | null = null;
  if (headBone) {
    hairGroup =
      gender === 'femme'
        ? buildLongWavyHairForHead(mats.hairMat, extraDisposables)
        : buildShortSweptHairForHead(mats.hairMat, extraDisposables);
    headBone.add(hairGroup);
  }

  // 3. Échos vitruviens (clones de membres Da Vinci) supprimés — seul le cercle est conservé.

  // 4. Load clean crown-to-soles détouré Front / Side / Back orthographic projection textures!
  const texLoader = new THREE.TextureLoader();
  const loadProjTex = (suffix: 'front' | 'side' | 'back'): Promise<THREE.Texture> =>
    new Promise((resolve, reject) => {
      texLoader.load(
        `/textures/${gender}-${suffix}.png?v=5`,
        (tex) => {
          tex.colorSpace = THREE.NoColorSpace;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        reject
      );
    });

  let projTextures: ProjectionTextureSet | null = null;
  try {
    const [front, side, back] = await Promise.all([
      loadProjTex('front'),
      loadProjTex('side'),
      loadProjTex('back'),
    ]);
    const defaultMin = gender === 'femme' ? -1.127 : -1.173;
    const defaultMax = gender === 'femme' ? 0.833 : 0.867;
    projTextures = {
      front,
      side,
      back,
      yMin: header.yMin ?? defaultMin,
      yMax: header.yMax ?? defaultMax,
    };
  } catch {
    projTextures = null;
  }

  return {
    group,
    bones: primaryRig.boneMap,
    headBone,
    chestBone,
    hairGroup,
    projTextures,
    dissolvePoints,
    dispose: () => {
      geo.dispose();
      projTextures?.front.dispose();
      projTextures?.side.dispose();
      projTextures?.back.dispose();
      for (const g of extraDisposables) g.dispose();
    },
  };
}
