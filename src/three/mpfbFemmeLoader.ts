import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { HumanStarlightMaterials, ProjectionTextureSet } from './humanMeshLoader';

/**
 * Loads the from-scratch Blender 5.3 + MPFB 2.0 sculpted & rigged Femme GLB
 * (`/models/vitruve-femme-mpfb.glb`) with:
 * - Production 53-bone MPFB `game_engine` skeleton (pelvis, spine_01..03, neck_01, head,
 *   clavicle_l/r, upperarm_l/r, lowerarm_l/r, hand_l/r + 5 articulated fingers, thigh_l/r, calf_l/r, foot_l/r)
 * - 2-pass Depth Prepass + Radiant Champagne-Gold Starlight shader with NEW clean A-Pose Front/Side/Back cutouts
 * - Sculpted Blender real-scalp HairCap + 52 S-wave golden hair strands (`Femme_GoldenHair`) bound to `head`
 * - Limb-masked translucent golden Da Vinci Echo Arms (Horizontal T-pose & Raised Diagonal V-pose)
 */

interface BoneBinding {
  bone: THREE.Bone;
  restLocalQuat: THREE.Quaternion;
  restWorldQuat: THREE.Quaternion;
  invRestWorldQuat: THREE.Quaternion;
}

export interface LoadedMpfbFemmeRig {
  group: THREE.Group;
  bones: Map<string, BoneBinding>;
  echoHorizBones: Map<string, BoneBinding>;
  echoDiagBones: Map<string, BoneBinding>;
  echoHorizGroup: THREE.Group;
  echoDiagGroup: THREE.Group;
  projTextures: ProjectionTextureSet | null;
  poseWorldEuler: (bones: Map<string, BoneBinding>, name: string, rx: number, ry: number, rz: number) => void;
  setBoneScale: (bones: Map<string, BoneBinding>, name: string, s: number) => void;
  dispose: () => void;
}

const _tmpQWorld = new THREE.Quaternion();
const _tmpQDelta = new THREE.Quaternion();
const _tmpAxisX = new THREE.Vector3(1, 0, 0);
const _tmpAxisY = new THREE.Vector3(0, 1, 0);
const _tmpAxisZ = new THREE.Vector3(0, 0, 1);

function poseBoneWorldEuler(
  bones: Map<string, BoneBinding>,
  name: string,
  rx: number,
  ry: number,
  rz: number
): void {
  const b = bones.get(name);
  if (!b) return;
  _tmpQWorld.identity();
  if (rz !== 0) {
    _tmpQDelta.setFromAxisAngle(_tmpAxisZ, rz);
    _tmpQWorld.premultiply(_tmpQDelta);
  }
  if (ry !== 0) {
    _tmpQDelta.setFromAxisAngle(_tmpAxisY, ry);
    _tmpQWorld.premultiply(_tmpQDelta);
  }
  if (rx !== 0) {
    _tmpQDelta.setFromAxisAngle(_tmpAxisX, rx);
    _tmpQWorld.premultiply(_tmpQDelta);
  }
  _tmpQDelta
    .copy(b.invRestWorldQuat)
    .multiply(_tmpQWorld)
    .multiply(b.restWorldQuat);
  b.bone.quaternion.copy(b.restLocalQuat).multiply(_tmpQDelta);
}

function setBindingScale(bones: Map<string, BoneBinding>, name: string, s: number): void {
  const b = bones.get(name);
  if (b) b.bone.scale.setScalar(s);
}

function captureBoneBindings(root: THREE.Object3D): Map<string, BoneBinding> {
  root.updateMatrixWorld(true);
  const map = new Map<string, BoneBinding>();
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      const bone = obj as THREE.Bone;
      const restLocalQuat = bone.quaternion.clone();
      const restWorldQuat = new THREE.Quaternion();
      bone.getWorldQuaternion(restWorldQuat);
      const invRestWorldQuat = restWorldQuat.clone().invert();
      map.set(bone.name, {
        bone,
        restLocalQuat,
        restWorldQuat,
        invRestWorldQuat,
      });
    }
  });
  return map;
}

function gauss(x: number, c: number, w: number): number {
  const d = (x - c) / w;
  return Math.exp(-d * d);
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

const ARM_BONE_KEYWORDS = [
  'upperarm_',
  'lowerarm_',
  'hand_',
  'index_',
  'middle_',
  'ring_',
  'pinky_',
  'thumb_',
];

const LEG_BONE_KEYWORDS = ['thigh_', 'calf_', 'foot_', 'ball_'];

/**
 * Computes the exact `aLimbMask`, `aMuscleFlow` (0 for Femme), and `aAnatZones` attributes
 * expected by `SKINNED_STARLIGHT_VERTEX` & `RADIANT_GOLD_BODY_FRAGMENT` directly on the
 * MPFB 2.0 SkinnedMesh geometry!
 */
function attachAnatomicalAttributes(skinned: THREE.SkinnedMesh): { yMin: number; yMax: number } {
  const geo = skinned.geometry;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const skinIdx = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const skinW = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  const vCount = pos.count;

  const skeleton = skinned.skeleton;
  const armBoneIndices = new Set<number>();
  const legBoneIndices = new Set<number>();
  let shLX = 0.194;
  let hipLY = -0.095;

  if (skeleton) {
    skeleton.bones.forEach((b, idx) => {
      const lower = b.name.toLowerCase();
      if (ARM_BONE_KEYWORDS.some((kw) => lower.includes(kw))) armBoneIndices.add(idx);
      if (LEG_BONE_KEYWORDS.some((kw) => lower.includes(kw))) legBoneIndices.add(idx);
      if (lower === 'upperarm_l') {
        const wp = new THREE.Vector3();
        b.getWorldPosition(wp);
        shLX = Math.max(0.14, Math.abs(wp.x));
      }
      if (lower === 'thigh_l') {
        const wp = new THREE.Vector3();
        b.getWorldPosition(wp);
        hipLY = wp.y;
      }
    });
  }

  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < vCount; i++) {
    const y = pos.getY(i);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }

  const limbMasks = new Float32Array(vCount * 2);
  const muscleFlow = new Float32Array(vCount); // Strictly 0 for Femme (pure smooth starlight glass!)
  const anatZones = new Float32Array(vCount * 4);

  for (let i = 0; i < vCount; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(x);

    // 1. Arm & Leg echo masks directly from real MPFB game_engine hand-authored skin weights!
    let armW = 0;
    let legW = 0;
    if (skinIdx && skinW) {
      for (let k = 0; k < 4; k++) {
        const bi = skinIdx.getComponent(i, k);
        const bw = skinW.getComponent(i, k);
        if (armBoneIndices.has(bi)) armW += bw;
        if (legBoneIndices.has(bi)) legW += bw;
      }
    }
    const armFeather = smoothstep(shLX * 0.84, shLX * 1.18, ax);
    const legFeather = smoothstep(hipLY, hipLY - 0.12, y);
    limbMasks[i * 2] = Math.min(1, armW * armFeather);
    limbMasks[i * 2 + 1] = Math.min(1, legW * legFeather);

    // 2. aAnatZones: (faceDetail, contourCrease, sternumNexus, thicknessDepth)
    const faceDetail =
      smoothstep(0.56, 0.62, y) *
      (1.0 - smoothstep(0.76, 0.82, y)) *
      smoothstep(0.015, 0.085, z) *
      (1.0 - smoothstep(0.065, 0.105, ax));

    // Glowing classical contour creases: underbust crescent, cleavage, clavicles, gluteal cleft & fold
    const frontMask = smoothstep(0.02, 0.08, z);
    const backMask = smoothstep(-0.02, -0.07, z);
    const underbust = gauss(y, 0.242, 0.022) * gauss(ax, 0.074, 0.052) * frontMask;
    const cleavage = gauss(ax, 0.0, 0.018) * gauss(y, 0.305, 0.055) * frontMask;
    const clavicles = gauss(y, 0.435, 0.018) * gauss(ax, 0.085, 0.068) * frontMask;
    const gluteFold = gauss(y, -0.215, 0.022) * gauss(ax, 0.072, 0.055) * backMask;
    const gluteCleft = gauss(ax, 0.0, 0.015) * gauss(y, -0.140, 0.075) * backMask;
    const contourCrease = Math.min(1.0, underbust * 0.95 + cleavage * 0.55 + clavicles * 0.65 + gluteFold * 0.85 + gluteCleft * 0.65);

    const sternumNexus = gauss(ax, 0.0, 0.055) * gauss(y, 0.34, 0.075) * frontMask * 0.35;
    const radialEst = Math.hypot(ax * 0.65, z);
    const thicknessDepth = Math.min(1.0, Math.max(0.12, radialEst / 0.16));

    anatZones[i * 4] = faceDetail;
    anatZones[i * 4 + 1] = contourCrease;
    anatZones[i * 4 + 2] = sternumNexus;
    anatZones[i * 4 + 3] = thicknessDepth;
  }

  geo.setAttribute('aLimbMask', new THREE.BufferAttribute(limbMasks, 2));
  geo.setAttribute('aMuscleFlow', new THREE.BufferAttribute(muscleFlow, 1));
  geo.setAttribute('aAnatZones', new THREE.BufferAttribute(anatZones, 4));
  return { yMin, yMax };
}

export async function loadMpfbFemmeRig(mats: HumanStarlightMaterials): Promise<LoadedMpfbFemmeRig> {
  const url = '/models/vitruve-femme-mpfb.glb?v=1';
  const loader = new GLTFLoader();

  const [primaryGltf, echoHorizGltf, echoDiagGltf] = await Promise.all([
    loader.loadAsync(url),
    loader.loadAsync(url),
    loader.loadAsync(url),
  ]);

  const group = new THREE.Group();
  group.name = 'MPFB_Vitruvian_Femme';

  const geometries: THREE.BufferGeometry[] = [];
  const disposeOldMats = new Set<THREE.Material>();

  const collectAndDisposeOldMat = (m: THREE.Material | THREE.Material[] | undefined): void => {
    if (!m) return;
    if (Array.isArray(m)) m.forEach((x) => disposeOldMats.add(x));
    else disposeOldMats.add(m);
  };

  let yMin = -1.127;
  let yMax = 0.833;

  // 1. Setup Primary MPFB Femme Scene:
  //    - Femme_Body -> 2-pass Depth Prepass (order 1) + Radiant Champagne-Gold Starlight (order 2)
  //    - Femme_GoldenHair -> Translucent Golden Silk Hair Shader (order 3)
  primaryGltf.scene.updateMatrixWorld(true);
  const depthClonesToAdd: Array<{ parent: THREE.Object3D; mesh: THREE.SkinnedMesh }> = [];

  primaryGltf.scene.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      sm.frustumCulled = false;
      geometries.push(sm.geometry);
      collectAndDisposeOldMat(sm.material);

      const lower = sm.name.toLowerCase();
      if (lower.includes('hair')) {
        sm.material = mats.hairMat;
        sm.renderOrder = 3;
      } else {
        const bounds = attachAnatomicalAttributes(sm);
        yMin = bounds.yMin;
        yMax = bounds.yMax;
        sm.material = mats.bodyMat;
        sm.renderOrder = 2;

        // Add Depth-Only Prepass clone sharing exact geometry & skeleton!
        const depthMesh = new THREE.SkinnedMesh(sm.geometry, mats.depthMat);
        depthMesh.frustumCulled = false;
        depthMesh.renderOrder = 1;
        depthMesh.bind(sm.skeleton, sm.bindMatrix);
        if (sm.parent) {
          depthClonesToAdd.push({ parent: sm.parent, mesh: depthMesh });
        }
      }
    }
  });
  for (const item of depthClonesToAdd) {
    item.parent.add(item.mesh);
  }
  group.add(primaryGltf.scene);

  // 2. Setup Echo Arm Clones (Horizontal T-Pose & Diagonal V-Pose — body arm-masked only, hide hair!)
  const setupEchoScene = (scene: THREE.Group, name: string): THREE.Group => {
    const holder = new THREE.Group();
    holder.name = name;
    scene.updateMatrixWorld(true);
    scene.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = obj as THREE.SkinnedMesh;
        sm.frustumCulled = false;
        geometries.push(sm.geometry);
        collectAndDisposeOldMat(sm.material);

        if (sm.name.toLowerCase().includes('hair')) {
          sm.visible = false;
        } else {
          attachAnatomicalAttributes(sm);
          sm.material = mats.echoArmMat;
          sm.renderOrder = 2;
        }
      }
    });
    holder.add(scene);
    group.add(holder);
    return holder;
  };

  const echoHorizGroup = setupEchoScene(echoHorizGltf.scene, 'MPFB_EchoHoriz_Femme');
  const echoDiagGroup = setupEchoScene(echoDiagGltf.scene, 'MPFB_EchoDiag_Femme');

  for (const m of disposeOldMats) m.dispose();

  const bones = captureBoneBindings(primaryGltf.scene);
  const echoHorizBones = captureBoneBindings(echoHorizGltf.scene);
  const echoDiagBones = captureBoneBindings(echoDiagGltf.scene);

  // 3. Load NEW clean A-Pose Front / Side / Back détouré textures (`?v=2`)
  const texLoader = new THREE.TextureLoader();
  const loadProjTex = (suffix: 'front' | 'side' | 'back'): Promise<THREE.Texture> =>
    new Promise((resolve, reject) => {
      texLoader.load(
        `/textures/femme-${suffix}.png?v=2`,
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
    projTextures = { front, side, back, yMin, yMax };
  } catch {
    projTextures = null;
  }

  return {
    group,
    bones,
    echoHorizBones,
    echoDiagBones,
    echoHorizGroup,
    echoDiagGroup,
    projTextures,
    poseWorldEuler: poseBoneWorldEuler,
    setBoneScale: setBindingScale,
    dispose: () => {
      for (const g of geometries) g.dispose();
      projTextures?.front.dispose();
      projTextures?.side.dispose();
      projTextures?.back.dispose();
    },
  };
}
