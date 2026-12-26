import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { LoadedHumanRig } from './humanMeshLoader';

/**
 * TEST MOCAP GRATUIT (aucun achat, aucun compte) — active via `?mocap=idle|walk|run|agree|headShake|sad_pose|sneak_pose`
 *
 * Source : `public/models/Xbot.glb` (personnage de test du dépôt three.js, squelette Mixamo
 * `mixamorig*` + clips d'animation Mixamo). Les rotations sont retargetées en temps réel sur
 * le squelette MPFB 19 os de l'app par deltas d'orientation monde :
 *   D_world = R_source_anim_monde * R_source_repos_monde⁻¹
 *   R_cible_monde = D_world * C_cible          (C_cible = pose de repos canonique, bras en T)
 *   R_cible_locale = R_parent_cible_monde⁻¹ * R_cible_monde
 * La pose de repos MPFB est en A-pose : on retire l'offset A-pose des bras dans C_cible pour
 * que les clips (bras le long du corps) retombent naturellement.
 */

export interface MocapTestSession {
  clipName: string;
  apply: (dt: number, time: number, bones: Map<string, THREE.Bone>) => void;
  dispose: () => void;
}

/** Correspondance squelette Mixamo (Xbot) -> squelette MPFB 19 os de l'app */
const BONE_MAP: ReadonlyArray<readonly [string, string]> = [
  ['Hips', 'mixamorigHips'],
  ['Spine', 'mixamorigSpine'],
  ['Chest', 'mixamorigSpine2'],
  ['Neck', 'mixamorigNeck'],
  ['Head', 'mixamorigHead'],
  ['ShoulderL', 'mixamorigLeftShoulder'],
  ['UpperArmL', 'mixamorigLeftArm'],
  ['ForearmL', 'mixamorigLeftForeArm'],
  ['HandL', 'mixamorigLeftHand'],
  ['ShoulderR', 'mixamorigRightShoulder'],
  ['UpperArmR', 'mixamorigRightArm'],
  ['ForearmR', 'mixamorigRightForeArm'],
  ['HandR', 'mixamorigRightHand'],
  ['ThighL', 'mixamorigLeftUpLeg'],
  ['ShinL', 'mixamorigLeftLeg'],
  ['FootL', 'mixamorigLeftFoot'],
  ['ThighR', 'mixamorigRightUpLeg'],
  ['ShinR', 'mixamorigRightLeg'],
  ['FootR', 'mixamorigRightFoot'],
];

/** Ordre hiérarchique cible (parents avant enfants) */
const ORDER = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'ShoulderL',
  'UpperArmL',
  'ForearmL',
  'HandL',
  'ShoulderR',
  'UpperArmR',
  'ForearmR',
  'HandR',
  'ThighL',
  'ShinL',
  'FootL',
  'ThighR',
  'ShinR',
  'FootR',
] as const;

const TARGET_PARENT: Readonly<Record<string, string | null>> = {
  Hips: null,
  Spine: 'Hips',
  Chest: 'Spine',
  Neck: 'Chest',
  Head: 'Neck',
  ShoulderL: 'Chest',
  UpperArmL: 'ShoulderL',
  ForearmL: 'UpperArmL',
  HandL: 'ForearmL',
  ShoulderR: 'Chest',
  UpperArmR: 'ShoulderR',
  ForearmR: 'UpperArmR',
  HandR: 'ForearmR',
  ThighL: 'Hips',
  ShinL: 'ThighL',
  FootL: 'ShinL',
  ThighR: 'Hips',
  ShinR: 'ThighR',
  FootR: 'ShinR',
};

export async function loadMocapTest(clipName: string, rig: LoadedHumanRig): Promise<MocapTestSession | null> {
  const gltf = await new GLTFLoader().loadAsync('/models/Xbot.glb');
  const srcRoot = gltf.scene;
  const wanted = (clipName || 'idle').toLowerCase();
  const clip =
    gltf.animations.find((a) => a.name.toLowerCase() === wanted) ??
    gltf.animations.find((a) => a.name.toLowerCase().includes(wanted)) ??
    gltf.animations.find((a) => a.name.toLowerCase() === 'idle');
  if (!clip) {
    disposeObject(srcRoot);
    return null;
  }

  // Squelette source : nom -> node (les joints Xbot sont des Object3D, pas tous des THREE.Bone)
  const srcBones = new Map<string, THREE.Object3D>();
  srcRoot.traverse((o) => {
    if (o.name) srcBones.set(o.name, o);
  });

  // Pose de repos de la source (avant toute animation) : orientations monde
  srcRoot.updateMatrixWorld(true);
  const srcBoneFor = new Map<string, THREE.Object3D>();
  const srcRestQ = new Map<string, THREE.Quaternion>();
  for (const [tgt, srcName] of BONE_MAP) {
    const sb = srcBones.get(srcName);
    if (!sb) {
      const all = Array.from(srcBones.keys());
      console.warn('[mocap test] os source manquant :', srcName, '| total nodes :', all.length, '| noms :', all.join(', '));
      continue;
    }
    srcBoneFor.set(tgt, sb);
    srcRestQ.set(tgt, sb.getWorldQuaternion(new THREE.Quaternion()));
  }
  const srcHips = srcBones.get('mixamorigHips') ?? null;
  const srcRestHipsPos = srcHips ? srcHips.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();

  const mixer = new THREE.AnimationMixer(srcRoot);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopRepeat, Infinity);
  action.play();

  // Pose canonique cible : repos MPFB (orientations identité) + bras remontés en T
  // (notre repos d'animation est en A-pose : UpperArm L = Rz(-offset), R = Rz(+offset)).
  const armOffset = rig.group.name.toLowerCase().includes('femme') ? 0.32 : 0.34;
  const rL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), armOffset);
  const rR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -armOffset);
  const canonQ: Record<string, THREE.Quaternion> = {};
  for (const n of ORDER) canonQ[n] = new THREE.Quaternion();
  canonQ.UpperArmL.copy(rL);
  canonQ.ForearmL.copy(rL);
  canonQ.HandL.copy(rL);
  canonQ.UpperArmR.copy(rR);
  canonQ.ForearmR.copy(rR);
  canonQ.HandR.copy(rR);

  const hips = rig.bones.get('Hips') ?? null;
  const restHipsPos = hips ? hips.position.clone() : new THREE.Vector3();

  // Scratch
  const qS = new THREE.Quaternion();
  const qD = new THREE.Quaternion();
  const qInv = new THREE.Quaternion();
  const qT = new THREE.Quaternion();
  const qWorld: Record<string, THREE.Quaternion> = {};
  for (const n of ORDER) qWorld[n] = new THREE.Quaternion();
  const pTmp = new THREE.Vector3();

  let smoothedDt = 1 / 60;

  const apply = (dt: number, _time: number, bones: Map<string, THREE.Bone>): void => {
    smoothedDt = THREE.MathUtils.lerp(smoothedDt, Math.min(Math.max(dt, 0.001), 0.05), 0.35);
    mixer.update(smoothedDt);
    srcRoot.updateMatrixWorld(true);

    for (const name of ORDER) {
      const tgt = bones.get(name);
      if (!tgt) continue;
      const src = srcBoneFor.get(name);
      if (src) {
        src.getWorldQuaternion(qS);
        qInv.copy(srcRestQ.get(name) as THREE.Quaternion).invert();
        qD.copy(qS).multiply(qInv); // delta monde source
        qT.copy(qD).multiply(canonQ[name]); // orientation monde cible
      } else {
        qT.identity();
      }
      qWorld[name].copy(qT);
      const parentName = TARGET_PARENT[name];
      if (parentName) {
        qInv.copy(qWorld[parentName]).invert();
        tgt.quaternion.copy(qInv).multiply(qT);
      } else {
        tgt.quaternion.copy(qT);
      }
    }

    // Translation du bassin (oscillation / déplacement du clip), bornée pour rester dans le cercle
    if (hips && srcHips) {
      srcHips.getWorldPosition(pTmp);
      pTmp.sub(srcRestHipsPos);
      pTmp.x = THREE.MathUtils.clamp(pTmp.x, -0.42, 0.42);
      pTmp.z = THREE.MathUtils.clamp(pTmp.z, -0.42, 0.42);
      pTmp.y = THREE.MathUtils.clamp(pTmp.y, -0.32, 0.32);
      hips.position.copy(restHipsPos).add(pTmp);
    }
  };

  return {
    clipName: clip.name,
    apply,
    dispose: () => {
      mixer.stopAllAction();
      disposeObject(srcRoot);
    },
  };
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (!mat) continue;
      for (const key of Object.keys(mat)) {
        const val = (mat as unknown as Record<string, unknown>)[key];
        if (val && (val as THREE.Texture).isTexture) (val as THREE.Texture).dispose();
      }
      mat.dispose();
    }
  });
}
