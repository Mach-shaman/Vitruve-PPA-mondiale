import * as THREE from 'three';
import type { CharacterGender } from '../types/ppa';
import {
  createHumanStarlightMaterials,
  loadHumanRig,
  updateHairPhysics,
} from './humanMeshLoader';
import type { LoadedHumanRig } from './humanMeshLoader';
import { loadMocapTest } from './mocapTest';
import type { MocapTestSession } from './mocapTest';
import {
  createStardustSpriteTexture,
  PINPOINT_STARDUST_FRAGMENT,
  PINPOINT_STARDUST_VERTEX,
  STARDUST_RIBBON_FRAGMENT,
  STARDUST_RIBBON_VERTEX,
} from './starlightShaders';

export interface VitruvianRig {
  root: THREE.Group;
  setGender: (gender: CharacterGender) => void;
  update: (
    time: number,
    delta: number,
    moodIntensity: number,
    growthPct: number,
    survivalFactor: number,
    accentColor: THREE.Color,
    secondaryColor: THREE.Color,
    reducedMotion: boolean,
    motion?: { orbitSpeed: number; azimuth: number }
  ) => void;
  dispose: () => void;
}

// ============================================================================
// PROCEDURAL CANVAS TEXTURES — Woven Tartan Plaid & Weathered Survival Canvas
// ============================================================================
function createTartanPlaidTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#6D1E19';
  ctx.fillRect(0, 0, size, size);

  const drawBands = (horizontal: boolean): void => {
    const drawStripe = (pos: number, thickness: number, color: string, alpha: number): void => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      if (horizontal) ctx.fillRect(0, pos, size, thickness);
      else ctx.fillRect(pos, 0, thickness, size);
      ctx.restore();
    };
    for (let base = 0; base < size; base += 256) {
      drawStripe(base + 0, 72, '#1E2522', 0.68);
      drawStripe(base + 128, 44, '#242A27', 0.62);
      drawStripe(base + 30, 12, '#C88D36', 0.85);
      drawStripe(base + 146, 8, '#D59C44', 0.82);
      drawStripe(base + 92, 18, '#8C2A22', 0.55);
      drawStripe(base + 204, 24, '#4B1613', 0.65);
      drawStripe(base + 35, 2.5, '#E4D4B6', 0.78);
      drawStripe(base + 190, 3, '#D9C6A5', 0.72);
    }
  };
  drawBands(true);
  drawBands(false);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.2, 2.2);
  texture.needsUpdate = true;
  return texture;
}

function createWeatheredTentTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#3B4031';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 42; i++) {
    const rx = (Math.sin(i * 73.1 + 11.7) * 0.5 + 0.5) * size;
    const ry = (Math.sin(i * 129.3 + 47.2) * 0.5 + 0.5) * size;
    const r = 14 + (Math.sin(i * 41.9) * 0.5 + 0.5) * 34;
    const grad = ctx.createRadialGradient(rx, ry, 2, rx, ry, r);
    const dark = i % 2 === 0;
    grad.addColorStop(0, dark ? 'rgba(20, 22, 18, 0.28)' : 'rgba(92, 86, 66, 0.16)');
    grad.addColorStop(1, 'rgba(20, 22, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(rx - r, ry - r, r * 2, r * 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.needsUpdate = true;
  return texture;
}

function setBoneRot(bones: Map<string, THREE.Bone>, name: string, rx: number, ry: number, rz: number): void {
  const b = bones.get(name);
  if (b) b.rotation.set(rx, ry, rz);
}

function hash01(seed: number): number {
  const v = Math.sin(seed * 47.31 + 13.73) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Evaluates a point on Femme's airy 2.1-turn organic S-curve stardust trail
 * weaving smoothly from ankles (-1.04) -> calves -> thighs -> hips/waist (-0.08) -> behind shoulder (+0.44).
 */
function sampleFemmeSpiralPoint(t: number, out: THREE.Vector3): THREE.Vector3 {
  const y = -1.04 + t * 1.48;
  // 2.1 gentle sensual turns starting slightly behind right calf, sweeping in front of thighs/waist, behind shoulder
  const ang = -0.65 + t * Math.PI * 2 * 2.10;

  // Anatomical radius hugging gracefully outside Femme's ankles (0.15) -> thighs (0.21) -> hips (0.24) -> waist/shoulder (0.22)
  const hipBell = Math.exp(-Math.pow((t - 0.62) / 0.22, 2)) * 0.045;
  const calfBell = Math.exp(-Math.pow((t - 0.28) / 0.24, 2)) * 0.035;
  const rad = 0.155 + 0.055 * Math.sin(t * Math.PI) + hipBell + calfBell;

  out.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad * 0.78);
  return out;
}

/**
 * Builds a single variable-width arched smoky ribbon strip (`140 x 6` segs) along Femme's spiral trail.
 * Combined with `STARDUST_RIBBON_FRAGMENT` (Gaussian cross-fade + FBM smoke) it has ZERO hard tube edges!
 */
function createFemmeSmokyRibbonGeometry(): THREE.BufferGeometry {
  const lengthSegs = 140;
  const crossSegs = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const ptNext = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    sampleFemmeSpiralPoint(t, pt);
    sampleFemmeSpiralPoint(Math.min(1, t + 0.005), ptNext);
    tangent.subVectors(ptNext, pt).normalize();

    radial.set(pt.x, 0.08, pt.z).normalize();
    binormal.crossVectors(tangent, radial).normalize();
    normal.crossVectors(binormal, tangent).normalize();

    // Organic variable width: wispy narrow at ends (0.055), airy billowing veil across thighs/hips/waist (0.115)
    const width = 0.055 + 0.062 * Math.sin(t * Math.PI) * (0.85 + 0.15 * Math.sin(t * Math.PI * 5.0));
    const halfW = width * 0.5;
    const archDepth = 0.014;

    for (let j = 0; j <= crossSegs; j++) {
      const s = j / crossSegs;
      const k = (s - 0.5) * 2;
      const arch = Math.cos(k * Math.PI * 0.5) * archDepth;
      const vx = pt.x + binormal.x * k * halfW + normal.x * arch;
      const vy = pt.y + binormal.y * k * halfW + normal.y * arch;
      const vz = pt.z + binormal.z * k * halfW + normal.z * arch;
      positions.push(vx, vy, vz);
      uvs.push(t, s);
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
 * Helper to create a pinpoint twinkling starlight Points ShaderMaterial.
 */
function createPinpointDustMaterial(colorHex: string, opacity: number, sizeScale = 1.0): THREE.ShaderMaterial {
  const pixelRatio = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  return new THREE.ShaderMaterial({
    vertexShader: PINPOINT_STARDUST_VERTEX,
    fragmentShader: PINPOINT_STARDUST_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uSizeScale: { value: sizeScale },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

// ============================================================================
// MAIN PURE THREE.JS VITRUVIAN RIG (ZERO BLENDER — 13k-VERT SEAMLESS HUMAN)
// ============================================================================
export function createVitruvianRig(): VitruvianRig {
  const root = new THREE.Group();
  root.name = 'VitruvianObservatoryRoot';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture | null>(t: T): T => {
    if (t) textures.push(t);
    return t;
  };

  const stardustTex = trackTex(createStardustSpriteTexture());
  const plaidTex = trackTex(createTartanPlaidTexture());
  const tentTex = trackTex(createWeatheredTentTexture());

  const humanMats = createHumanStarlightMaterials();

  // =========================================================================
  // 1. GENDER-SPECIFIC RAZOR-THIN VITRUVIAN DRAFTING GEOMETRY & STARDUST
  // =========================================================================
  const frameCoreColor = new THREE.Color('#FFE8A6').multiplyScalar(1.18);
  const frameCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: frameCoreColor,
      transparent: true,
      opacity: 0.94,
    })
  );

  const frameGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFE08A'),
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  const frameDustMat = trackMat(createPinpointDustMaterial('#FFF0B8', 0.88, 1.0));

  const geometryFrameGroup = new THREE.Group();
  geometryFrameGroup.name = 'VitruvianSacredGeometry';
  root.add(geometryFrameGroup);

  const addDraftingBeam = (
    parent: THREE.Group,
    width: number,
    height: number,
    x: number,
    y: number,
    z = 0
  ): void => {
    const core = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width, height, 0.0024)), frameCoreMat);
    core.position.set(x, y, z);
    parent.add(core);

    const glowW = width > height ? width + 0.006 : 0.0085;
    const glowH = height > width ? height + 0.006 : 0.0085;
    const glow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(glowW, glowH, 0.006)), frameGlowMat);
    glow.position.set(x, y, z - 0.002);
    parent.add(glow);
  };

  // -------------------------------------------------------------------------
  // 1A. FEMME SACRED GEOMETRY — Upper-Body Circle + Inscribed Square ONLY!
  //     (Crown to pubic/hip crease — her long slender legs extend freely below!)
  // -------------------------------------------------------------------------
  const FEMME_CIRCLE_CY = 0.34;
  const FEMME_CIRCLE_R = 0.74;
  const FEMME_SQ_HALF = 0.59;
  const FEMME_SQ_CY = 0.26; // Top +0.85 (crown/echo hands), Bottom -0.33 (hip crease)
  const FEMME_SQ_SIDE = FEMME_SQ_HALF * 2;

  const femmeFrameGroup = new THREE.Group();
  femmeFrameGroup.name = 'FemmeSacredGeometryFrame';
  geometryFrameGroup.add(femmeFrameGroup);

  const femmeCircleGroup = new THREE.Group();
  femmeCircleGroup.position.set(0, FEMME_CIRCLE_CY, -0.012);
  femmeFrameGroup.add(femmeCircleGroup);
  femmeCircleGroup.add(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(FEMME_CIRCLE_R, 0.0024, 10, 160)), frameCoreMat)
  );
  femmeCircleGroup.add(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(FEMME_CIRCLE_R, 0.0085, 8, 128)), frameGlowMat)
  );

  const femmeSquareGroup = new THREE.Group();
  femmeSquareGroup.visible = false; // Supprimé — seul le cercle vitruvien est conservé
  femmeSquareGroup.position.set(0, FEMME_SQ_CY, -0.016);
  femmeFrameGroup.add(femmeSquareGroup);
  addDraftingBeam(femmeSquareGroup, FEMME_SQ_SIDE + 0.004, 0.0024, 0, FEMME_SQ_HALF);
  addDraftingBeam(femmeSquareGroup, FEMME_SQ_SIDE + 0.004, 0.0024, 0, -FEMME_SQ_HALF);
  addDraftingBeam(femmeSquareGroup, 0.0024, FEMME_SQ_SIDE + 0.004, -FEMME_SQ_HALF, 0);
  addDraftingBeam(femmeSquareGroup, 0.0024, FEMME_SQ_SIDE + 0.004, FEMME_SQ_HALF, 0);

  // 420 fine pinpoint stardust motes tightly hugging Femme's Circle & Square edges!
  const FEMME_FRAME_DUST = 420;
  const femmeDustPos = new Float32Array(FEMME_FRAME_DUST * 3);
  const femmeDustSize = new Float32Array(FEMME_FRAME_DUST);
  const femmeDustPhase = new Float32Array(FEMME_FRAME_DUST);
  for (let i = 0; i < FEMME_FRAME_DUST; i++) {
    const h1 = hash01(i * 1.13 + 7.1);
    const h2 = hash01(i * 2.41 + 19.3);
    const h3 = hash01(i * 3.79 + 31.7);
    // Poussière recentrée sur le cercle seul (carré supprimé)
    const ang = (i / FEMME_FRAME_DUST) * Math.PI * 2 + (h1 - 0.5) * 0.04;
    const r = FEMME_CIRCLE_R + (h2 - 0.5) * 0.052;
    femmeDustPos[i * 3] = Math.cos(ang) * r;
    femmeDustPos[i * 3 + 1] = FEMME_CIRCLE_CY + Math.sin(ang) * r;
    femmeDustPos[i * 3 + 2] = -0.012 + (h3 - 0.5) * 0.025;
    femmeDustSize[i] = 0.014 + h3 * 0.010;
    femmeDustPhase[i] = h1;
  }
  const femmeDustGeo = trackGeo(new THREE.BufferGeometry());
  femmeDustGeo.setAttribute('position', new THREE.BufferAttribute(femmeDustPos, 3));
  femmeDustGeo.setAttribute('aSize', new THREE.BufferAttribute(femmeDustSize, 1));
  femmeDustGeo.setAttribute('aPhase', new THREE.BufferAttribute(femmeDustPhase, 1));
  const femmeFrameDust = new THREE.Points(femmeDustGeo, frameDustMat);
  femmeFrameGroup.add(femmeFrameDust);

  // -------------------------------------------------------------------------
  // 1B. HOMME SACRED GEOMETRY — Upper-to-Mid-Thigh Circle + Crown-to-Soles
  //     Framed Rectangle with Mid-Divider + Lower Golden Arc under Echo Feet!
  // -------------------------------------------------------------------------
  const HOMME_CIRCLE_CY = 0.28;
  const HOMME_CIRCLE_R = 0.89; // Top +1.17 (halo above crown), Bottom -0.61 (mid-thigh!)
  const HOMME_RECT_HALF_W = 0.73; // Left/Right x = ±0.73
  const HOMME_RECT_TOP = 0.87; // Exact crown & raised diagonal echo fingertips
  const HOMME_RECT_MID = -0.61; // Tangent to bottom of circle!
  const HOMME_RECT_BOT = -1.175; // Exact soles of primary feet
  const HOMME_RECT_H = HOMME_RECT_TOP - HOMME_RECT_BOT;
  const HOMME_RECT_CY = (HOMME_RECT_TOP + HOMME_RECT_BOT) * 0.5;
  const HOMME_LOWER_ARC_R = 1.385;
  const HOMME_LOWER_ARC_CY = 0.21;
  const HOMME_LOWER_ARC_SPAN = Math.PI * 0.48;

  const hommeFrameGroup = new THREE.Group();
  hommeFrameGroup.name = 'HommeSacredGeometryFrame';
  geometryFrameGroup.add(hommeFrameGroup);

  const hommeCircleGroup = new THREE.Group();
  hommeCircleGroup.position.set(0, HOMME_CIRCLE_CY, -0.012);
  hommeFrameGroup.add(hommeCircleGroup);
  hommeCircleGroup.add(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(HOMME_CIRCLE_R, 0.0024, 10, 160)), frameCoreMat)
  );
  hommeCircleGroup.add(
    new THREE.Mesh(trackGeo(new THREE.TorusGeometry(HOMME_CIRCLE_R, 0.0085, 8, 128)), frameGlowMat)
  );

  const hommeSquareGroup = new THREE.Group();
  hommeSquareGroup.visible = false; // Supprimé — seul le cercle vitruvien est conservé
  hommeSquareGroup.position.set(0, 0, -0.016);
  hommeFrameGroup.add(hommeSquareGroup);
  // Top rail (+0.87), Mid-divider (-0.61), Bottom rail (-1.175)
  addDraftingBeam(hommeSquareGroup, HOMME_RECT_HALF_W * 2 + 0.004, 0.0024, 0, HOMME_RECT_TOP);
  addDraftingBeam(hommeSquareGroup, HOMME_RECT_HALF_W * 2 + 0.004, 0.0022, 0, HOMME_RECT_MID);
  addDraftingBeam(hommeSquareGroup, HOMME_RECT_HALF_W * 2 + 0.004, 0.0024, 0, HOMME_RECT_BOT);
  // Left & Right full-height rails (crown +0.87 down to soles -1.175)
  addDraftingBeam(hommeSquareGroup, 0.0024, HOMME_RECT_H + 0.004, -HOMME_RECT_HALF_W, HOMME_RECT_CY);
  addDraftingBeam(hommeSquareGroup, 0.0024, HOMME_RECT_H + 0.004, HOMME_RECT_HALF_W, HOMME_RECT_CY);

  // Lower Sweeping Golden Arc catching primary soles & spread echo feet!
  const hommeLowerArcGroup = new THREE.Group();
  hommeLowerArcGroup.visible = false; // Supprimé — seul le cercle vitruvien est conservé
  hommeLowerArcGroup.position.set(0, HOMME_LOWER_ARC_CY, -0.014);
  hommeLowerArcGroup.rotation.z = -Math.PI * 0.5 - HOMME_LOWER_ARC_SPAN * 0.5;
  hommeFrameGroup.add(hommeLowerArcGroup);
  hommeLowerArcGroup.add(
    new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(HOMME_LOWER_ARC_R, 0.0022, 8, 96, HOMME_LOWER_ARC_SPAN)),
      frameCoreMat
    )
  );
  hommeLowerArcGroup.add(
    new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(HOMME_LOWER_ARC_R, 0.0080, 6, 72, HOMME_LOWER_ARC_SPAN)),
      frameGlowMat
    )
  );

  // 460 fine pinpoint stardust motes tightly hugging Homme's Circle, Frame Rails & Lower Arc!
  const HOMME_FRAME_DUST = 460;
  const hommeDustPos = new Float32Array(HOMME_FRAME_DUST * 3);
  const hommeDustSize = new Float32Array(HOMME_FRAME_DUST);
  const hommeDustPhase = new Float32Array(HOMME_FRAME_DUST);
  for (let i = 0; i < HOMME_FRAME_DUST; i++) {
    const h1 = hash01(i * 1.37 + 11.7);
    const h2 = hash01(i * 2.63 + 29.1);
    const h3 = hash01(i * 4.19 + 43.3);
    // Poussière recentrée sur le cercle seul (rectangle + arc inférieur supprimés)
    const ang = (i / HOMME_FRAME_DUST) * Math.PI * 2 + (h1 - 0.5) * 0.04;
    const r = HOMME_CIRCLE_R + (h2 - 0.5) * 0.056;
    hommeDustPos[i * 3] = Math.cos(ang) * r;
    hommeDustPos[i * 3 + 1] = HOMME_CIRCLE_CY + Math.sin(ang) * r;
    hommeDustPos[i * 3 + 2] = -0.012 + (h3 - 0.5) * 0.026;
    hommeDustSize[i] = 0.014 + h3 * 0.010;
    hommeDustPhase[i] = h1;
  }
  const hommeDustGeo = trackGeo(new THREE.BufferGeometry());
  hommeDustGeo.setAttribute('position', new THREE.BufferAttribute(hommeDustPos, 3));
  hommeDustGeo.setAttribute('aSize', new THREE.BufferAttribute(hommeDustSize, 1));
  hommeDustGeo.setAttribute('aPhase', new THREE.BufferAttribute(hommeDustPhase, 1));
  const hommeFrameDust = new THREE.Points(hommeDustGeo, frameDustMat);
  hommeFrameGroup.add(hommeFrameDust);

  // =========================================================================
  // 2. PURE THREE.JS 13,380-VERT SEAMLESS HOMME & FEMME RIGS (ZERO BLENDER!)
  // =========================================================================
  const figureRoot = new THREE.Group();
  figureRoot.name = 'VitruvianGoldenSculpture';
  root.add(figureRoot);

  let maleRig: LoadedHumanRig | null = null;
  let femaleRig: LoadedHumanRig | null = null;
  let currentGender: CharacterGender = 'homme';
  let isDisposed = false;

  // =========================================================================
  // 3. GENDER-AWARE ORGANIC STARDUST VFX (ZERO RIGID HULA-HOOP TUBES!)
  //    - Femme: Gossamer FBM smoky golden stardust veil + 650 comet-tail motes
  //    - Homme: Close-hugging 550-mote anatomical golden vapor aura
  // =========================================================================
  const femmeVfxGroup = new THREE.Group();
  femmeVfxGroup.name = 'FemmeSmokyStardustVFX';
  figureRoot.add(femmeVfxGroup);

  const femmeRibbonMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: STARDUST_RIBBON_VERTEX,
      fragmentShader: STARDUST_RIBBON_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.24 },
        uColor: { value: new THREE.Color('#FFDC85') },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const femmeRibbonGeo = trackGeo(createFemmeSmokyRibbonGeometry());
  const femmeRibbonMesh = new THREE.Mesh(femmeRibbonGeo, femmeRibbonMat);
  femmeRibbonMesh.renderOrder = 4;
  femmeVfxGroup.add(femmeRibbonMesh);

  // 650 pinpoint comet-tail stardust particles weaving smoothly along Femme's smoky ribbon!
  const FEMME_COMET_COUNT = 650;
  const femmeCometPos = new Float32Array(FEMME_COMET_COUNT * 3);
  const femmeCometSize = new Float32Array(FEMME_COMET_COUNT);
  const femmeCometPhase = new Float32Array(FEMME_COMET_COUNT);
  const femmeCometSeeds = new Float32Array(FEMME_COMET_COUNT * 5); // [tBase, offX, offY, offZ, speed]
  for (let i = 0; i < FEMME_COMET_COUNT; i++) {
    const h1 = hash01(i * 1.71 + 3.9);
    const h2 = hash01(i * 2.93 + 17.3);
    const h3 = hash01(i * 4.37 + 29.7);
    const h4 = hash01(i * 6.13 + 53.1);
    const h5 = hash01(i * 8.29 + 71.9);
    // 70% tightly clustered inside smoky ribbon core, 30% drifted gently outward up to ±0.09
    const isOuter = i >= Math.floor(FEMME_COMET_COUNT * 0.7);
    const scatter = isOuter ? 0.092 : 0.028;
    const ang = h2 * Math.PI * 2;
    const rad = Math.pow(h3, 0.7) * scatter;

    femmeCometSeeds[i * 5] = h1;
    femmeCometSeeds[i * 5 + 1] = Math.cos(ang) * rad;
    femmeCometSeeds[i * 5 + 2] = (h4 - 0.5) * scatter * 1.1;
    femmeCometSeeds[i * 5 + 3] = Math.sin(ang) * rad;
    femmeCometSeeds[i * 5 + 4] = 0.028 + h5 * 0.045;

    femmeCometSize[i] = isOuter ? 0.014 + h4 * 0.008 : 0.016 + h4 * 0.009;
    femmeCometPhase[i] = h2;
  }
  const femmeCometGeo = trackGeo(new THREE.BufferGeometry());
  const femmeCometPosAttr = new THREE.BufferAttribute(femmeCometPos, 3);
  femmeCometPosAttr.setUsage(THREE.DynamicDrawUsage);
  femmeCometGeo.setAttribute('position', femmeCometPosAttr);
  femmeCometGeo.setAttribute('aSize', new THREE.BufferAttribute(femmeCometSize, 1));
  femmeCometGeo.setAttribute('aPhase', new THREE.BufferAttribute(femmeCometPhase, 1));

  const femmeCometMat = trackMat(createPinpointDustMaterial('#FFE8A4', 0.92, 1.0));
  const femmeCometDust = new THREE.Points(femmeCometGeo, femmeCometMat);
  femmeCometDust.renderOrder = 4;
  femmeVfxGroup.add(femmeCometDust);

  // Homme — Close-hugging 550-mote anatomical golden vapor stardust aura (NO spiral tubes!)
  const hommeVfxGroup = new THREE.Group();
  hommeVfxGroup.name = 'HommeAnatomicalVaporAuraVFX';
  figureRoot.add(hommeVfxGroup);

  const HOMME_AURA_COUNT = 550;
  const hommeAuraPos = new Float32Array(HOMME_AURA_COUNT * 3);
  const hommeAuraSize = new Float32Array(HOMME_AURA_COUNT);
  const hommeAuraPhase = new Float32Array(HOMME_AURA_COUNT);
  const hommeAuraSeeds = new Float32Array(HOMME_AURA_COUNT * 5); // [baseY, theta, shellOffset, driftSpeed, zone]

  for (let i = 0; i < HOMME_AURA_COUNT; i++) {
    const h1 = hash01(i * 1.91 + 5.3);
    const h2 = hash01(i * 3.17 + 13.9);
    const h3 = hash01(i * 5.03 + 27.1);
    const h4 = hash01(i * 7.43 + 49.7);
    const h5 = hash01(i * 9.71 + 83.3);

    // Distribute organically across shoulders/delts, torso/lats, outer arms, quads, and calves
    const baseY = -1.08 + h1 * 1.72; // ankles (-1.08) up to shoulders/neck (+0.64)
    const theta = h2 * Math.PI * 2;
    const shellOffset = 0.032 + Math.pow(h3, 1.15) * 0.105;
    const driftSpeed = 0.025 + h4 * 0.055;

    hommeAuraSeeds[i * 5] = baseY;
    hommeAuraSeeds[i * 5 + 1] = theta;
    hommeAuraSeeds[i * 5 + 2] = shellOffset;
    hommeAuraSeeds[i * 5 + 3] = driftSpeed;
    hommeAuraSeeds[i * 5 + 4] = h5;

    hommeAuraSize[i] = 0.013 + h4 * 0.010;
    hommeAuraPhase[i] = h2;
  }

  const hommeAuraGeo = trackGeo(new THREE.BufferGeometry());
  const hommeAuraPosAttr = new THREE.BufferAttribute(hommeAuraPos, 3);
  hommeAuraPosAttr.setUsage(THREE.DynamicDrawUsage);
  hommeAuraGeo.setAttribute('position', hommeAuraPosAttr);
  hommeAuraGeo.setAttribute('aSize', new THREE.BufferAttribute(hommeAuraSize, 1));
  hommeAuraGeo.setAttribute('aPhase', new THREE.BufferAttribute(hommeAuraPhase, 1));

  const hommeAuraMat = trackMat(createPinpointDustMaterial('#FFE496', 0.86, 1.0));
  const hommeAuraDust = new THREE.Points(hommeAuraGeo, hommeAuraMat);
  hommeAuraDust.renderOrder = 4;
  hommeVfxGroup.add(hommeAuraDust);

  const syncGenderVisibility = (): void => {
    const isFemale = currentGender === 'femme';
    if (maleRig) maleRig.group.visible = !isFemale;
    if (femaleRig) femaleRig.group.visible = isFemale;
    femmeFrameGroup.visible = isFemale;
    hommeFrameGroup.visible = !isFemale;
    femmeVfxGroup.visible = isFemale;
    hommeVfxGroup.visible = !isFemale;
  };

  syncGenderVisibility();

  // [TEST MOCAP GRATUIT] ?mocap=idle|walk|run|agree|headShake|sad_pose|sneak_pose
  // Charge les clips Mixamo de Xbot.glb (three.js) et les retargete sur le squelette MPFB.
  const mocapParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const mocapClipName = mocapParams?.has('mocap') ? mocapParams.get('mocap') || 'idle' : null;
  let maleMocap: MocapTestSession | null = null;
  let femaleMocap: MocapTestSession | null = null;

  void loadHumanRig('homme', humanMats)
    .then((loaded) => {
      if (isDisposed) {
        loaded.dispose();
        return;
      }
      maleRig = loaded;
      figureRoot.add(loaded.group);
      syncGenderVisibility();
      if (mocapClipName) {
        void loadMocapTest(mocapClipName, loaded)
          .then((session) => {
            if (!session || isDisposed) {
              session?.dispose();
              return;
            }
            maleMocap = session;
          })
          .catch((err) => console.warn('[mocap test] Homme :', err));
      }
    })
    .catch((err) => {
      console.error('Failed to load pure-JS Homme rig:', err);
    });

  void loadHumanRig('femme', humanMats)
    .then((loaded) => {
      if (isDisposed) {
        loaded.dispose();
        return;
      }
      femaleRig = loaded;
      figureRoot.add(loaded.group);
      syncGenderVisibility();
      if (mocapClipName) {
        void loadMocapTest(mocapClipName, loaded)
          .then((session) => {
            if (!session || isDisposed) {
              session?.dispose();
              return;
            }
            femaleMocap = session;
          })
          .catch((err) => console.warn('[mocap test] Femme :', err));
      }
    })
    .catch((err) => {
      console.error('Failed to load pure-JS Femme rig:', err);
    });

  // =========================================================================
  // 4. -100% APOCALYPSE SURVIVAL MODE (TENT + PLAID + BEARD/SCARF + CAMPFIRE)
  // =========================================================================
  const plaidMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: plaidTex ?? undefined,
      color: new THREE.Color('#D8B5A8'),
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    })
  );
  const tentCanvasMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tentTex ?? undefined,
      color: new THREE.Color('#5F654F'),
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    })
  );
  const tentPoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#473524'),
      roughness: 0.88,
      metalness: 0.08,
      transparent: true,
      opacity: 0,
    })
  );
  const beardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#5A402A'),
      roughness: 0.92,
      metalness: 0.04,
      transparent: true,
      opacity: 0,
    })
  );
  const groundMatMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#272520'),
      roughness: 0.96,
      metalness: 0.02,
      transparent: true,
      opacity: 0,
    })
  );
  const rustyBrazierMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#422A1E'),
      roughness: 0.85,
      metalness: 0.48,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    })
  );
  const flameOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FF5A16'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const flameInnerMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFE07A'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  // Tartan Plaid Blanket draped over crouched shoulders
  const plaidBlanketGroup = new THREE.Group();
  plaidBlanketGroup.visible = false;
  figureRoot.add(plaidBlanketGroup);

  const capeGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.42, 0.64, 28, 10, true, Math.PI * 0.24, Math.PI * 1.52));
  const capePos = capeGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < capePos.count; i++) {
    const x = capePos.getX(i), y = capePos.getY(i), z = capePos.getZ(i);
    const t = (y + 0.32) / 0.64;
    const angle = Math.atan2(x, z);
    const fold = Math.sin(angle * 7.0) * 0.022 * (1 - t * 0.65);
    const shoulderArch = t > 0.72 ? -Math.pow((t - 0.72) / 0.28, 2) * 0.065 : 0;
    capePos.setXYZ(i, x * (1.06 + fold), y + shoulderArch, z * (0.86 + fold) - 0.02);
  }
  capeGeo.computeVertexNormals();
  const capeMesh = new THREE.Mesh(capeGeo, plaidMat);
  capeMesh.position.set(0, 0.24, 0.04);
  plaidBlanketGroup.add(capeMesh);

  const yokeGeo = trackGeo(new THREE.TorusGeometry(0.215, 0.052, 12, 28, Math.PI * 1.48));
  const yokeMesh = new THREE.Mesh(yokeGeo, plaidMat);
  yokeMesh.rotation.set(Math.PI * 0.52, 0, Math.PI * 0.76);
  yokeMesh.position.set(0, 0.50, 0.02);
  yokeMesh.scale.set(1.16, 0.85, 1.0);
  plaidBlanketGroup.add(yokeMesh);

  const frontFlapGeo = trackGeo(new THREE.PlaneGeometry(0.26, 0.54, 10, 10));
  const leftFrontFlap = new THREE.Mesh(frontFlapGeo, plaidMat);
  leftFrontFlap.position.set(-0.115, 0.25, 0.24);
  leftFrontFlap.rotation.set(0.08, -0.44, -0.14);
  plaidBlanketGroup.add(leftFrontFlap);

  const rightFrontFlap = new THREE.Mesh(frontFlapGeo, plaidMat);
  rightFrontFlap.position.set(0.115, 0.245, 0.255);
  rightFrontFlap.rotation.set(0.08, 0.44, 0.14);
  plaidBlanketGroup.add(rightFrontFlap);

  // Shaggy Survival Beard (Homme) + Wool Scarf (Femme)
  const survivalBeardGroup = new THREE.Group();
  survivalBeardGroup.visible = false;
  figureRoot.add(survivalBeardGroup);

  const beardJaw = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.078, 16, 12, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52)),
    beardMat
  );
  beardJaw.position.set(0, 0.62, 0.24);
  beardJaw.scale.set(1.04, 1.32, 0.96);
  survivalBeardGroup.add(beardJaw);

  const beardTuftGeo = trackGeo(new THREE.ConeGeometry(0.024, 0.115, 7));
  beardTuftGeo.rotateX(Math.PI);
  for (const [tx, ty, tz, rz, sc] of [
    [0, 0.51, 0.285, 0, 1.25],
    [-0.028, 0.52, 0.280, -0.14, 1.12],
    [0.028, 0.52, 0.280, 0.14, 1.12],
    [-0.050, 0.54, 0.262, -0.26, 0.92],
    [0.050, 0.54, 0.262, 0.26, 0.92],
  ] as const) {
    const tuft = new THREE.Mesh(beardTuftGeo, beardMat);
    tuft.position.set(tx, ty, tz);
    tuft.rotation.z = rz;
    tuft.scale.setScalar(sc);
    survivalBeardGroup.add(tuft);
  }

  const survivalScarfGroup = new THREE.Group();
  survivalScarfGroup.visible = false;
  figureRoot.add(survivalScarfGroup);
  const scarfWrapGeo = trackGeo(new THREE.TorusGeometry(0.086, 0.032, 10, 24));
  scarfWrapGeo.rotateX(Math.PI * 0.5);
  const scarfWrap = new THREE.Mesh(scarfWrapGeo, plaidMat);
  scarfWrap.position.set(0, 0.54, 0.18);
  survivalScarfGroup.add(scarfWrap);

  // A-Frame Tent & Flickering Tin Brazier Campfire
  const survivalSceneGroup = new THREE.Group();
  survivalSceneGroup.name = 'ApocalypseSurvivalDiorama';
  survivalSceneGroup.visible = false;
  root.add(survivalSceneGroup);

  const GROUND_Y = -1.24;
  const TENT_HALF_W = 1.18;
  const TENT_PEAK_Y = 0.62;
  const TENT_HEIGHT = TENT_PEAK_Y - GROUND_Y;
  const TENT_DEPTH = 2.08;
  const TENT_CENTER_Z = -0.08;
  const SLOPE_LEN = Math.hypot(TENT_HALF_W, TENT_HEIGHT);
  const SLOPE_ANGLE = Math.atan2(TENT_HALF_W, TENT_HEIGHT);

  const groundMatMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.12, 1.18, 0.035, 32)), groundMatMaterial);
  groundMatMesh.position.set(0, GROUND_Y - 0.015, TENT_CENTER_Z + 0.05);
  survivalSceneGroup.add(groundMatMesh);

  interface SwayPanel {
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
    basePositions: Float32Array;
    side: -1 | 1;
  }

  const createTentWall = (side: -1 | 1): SwayPanel => {
    const geo = trackGeo(new THREE.PlaneGeometry(TENT_DEPTH, SLOPE_LEN, 12, 8));
    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i), ly = posAttr.getY(i);
      const isBottom = ly < -SLOPE_LEN * 0.42;
      const tatter = isBottom ? Math.sin(lx * 13.0 + side * 2.1) * 0.045 : 0;
      const sag = -Math.sin(((ly + SLOPE_LEN * 0.5) / SLOPE_LEN) * Math.PI) * 0.045;
      posAttr.setXYZ(i, lx, ly + tatter, sag);
    }
    geo.computeVertexNormals();
    const basePositions = new Float32Array(posAttr.array as Float32Array);

    const mesh = new THREE.Mesh(geo, tentCanvasMat);
    mesh.position.set(side * (TENT_HALF_W * 0.5), GROUND_Y + TENT_HEIGHT * 0.5, TENT_CENTER_Z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = side === -1 ? -Math.PI * 0.5 : Math.PI * 0.5;
    mesh.rotation.x = -SLOPE_ANGLE;
    survivalSceneGroup.add(mesh);
    return { mesh, basePositions, side };
  };

  const leftTentPanel = createTentWall(-1);
  const rightTentPanel = createTentWall(1);

  const backTriShape = new THREE.Shape();
  backTriShape.moveTo(-TENT_HALF_W, 0);
  backTriShape.lineTo(TENT_HALF_W, 0);
  backTriShape.lineTo(0, TENT_HEIGHT);
  backTriShape.closePath();
  const backTriMesh = new THREE.Mesh(trackGeo(new THREE.ShapeGeometry(backTriShape)), tentCanvasMat);
  backTriMesh.position.set(0, GROUND_Y, TENT_CENTER_Z - TENT_DEPTH * 0.5);
  survivalSceneGroup.add(backTriMesh);

  const ridgePoleGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.024, TENT_DEPTH + 0.28, 10));
  ridgePoleGeo.rotateX(Math.PI * 0.5);
  const ridgePole = new THREE.Mesh(ridgePoleGeo, tentPoleMat);
  ridgePole.position.set(0, TENT_PEAK_Y + 0.015, TENT_CENTER_Z);
  survivalSceneGroup.add(ridgePole);

  const sidePoleGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.022, SLOPE_LEN + 0.18, 10));
  for (const pz of [TENT_CENTER_Z + TENT_DEPTH * 0.5, TENT_CENTER_Z - TENT_DEPTH * 0.5]) {
    for (const side of [-1, 1] as const) {
      const pole = new THREE.Mesh(sidePoleGeo, tentPoleMat);
      pole.position.set(side * (TENT_HALF_W * 0.5), GROUND_Y + TENT_HEIGHT * 0.5, pz);
      pole.rotation.z = side * SLOPE_ANGLE;
      survivalSceneGroup.add(pole);
    }
  }

  const campfireGroup = new THREE.Group();
  campfireGroup.position.set(-0.68, GROUND_Y, 0.78);
  survivalSceneGroup.add(campfireGroup);

  const brazierMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.165, 0.135, 0.21, 14, 1, true)), rustyBrazierMat);
  brazierMesh.position.y = 0.105;
  campfireGroup.add(brazierMesh);

  const brazierBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.135, 0.135, 0.02, 14)), rustyBrazierMat);
  brazierBase.position.y = 0.01;
  campfireGroup.add(brazierBase);

  const logGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.24, 8));
  const log1 = new THREE.Mesh(logGeo, tentPoleMat);
  log1.position.set(0, 0.16, 0);
  log1.rotation.set(0.35, 0.2, 1.15);
  campfireGroup.add(log1);

  const log2 = new THREE.Mesh(logGeo, tentPoleMat);
  log2.position.set(0, 0.16, 0);
  log2.rotation.set(-0.35, -0.4, -1.15);
  campfireGroup.add(log2);

  const emberBed = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.115, 14, 10)), flameOuterMat);
  emberBed.scale.set(1.0, 0.42, 1.0);
  emberBed.position.y = 0.155;
  campfireGroup.add(emberBed);

  const flameConeGeo = trackGeo(new THREE.ConeGeometry(0.088, 0.28, 9));
  const flameOuter1 = new THREE.Mesh(flameConeGeo, flameOuterMat);
  flameOuter1.position.set(0, 0.27, 0);
  campfireGroup.add(flameOuter1);

  const flameOuter2 = new THREE.Mesh(flameConeGeo, flameOuterMat);
  flameOuter2.position.set(0.032, 0.24, -0.02);
  flameOuter2.scale.set(0.72, 0.85, 0.72);
  campfireGroup.add(flameOuter2);

  const flameInner = new THREE.Mesh(flameConeGeo, flameInnerMat);
  flameInner.position.set(-0.01, 0.23, 0.012);
  flameInner.scale.set(0.55, 0.72, 0.55);
  campfireGroup.add(flameInner);

  const campfireLight = new THREE.PointLight('#FF5E1A', 0, 5.2, 1.5);
  campfireLight.position.set(0.08, 0.42, 0.08);
  campfireGroup.add(campfireLight);

  const EMBER_COUNT = 48;
  const emberPositions = new Float32Array(EMBER_COUNT * 3);
  const emberSeeds = new Float32Array(EMBER_COUNT * 3);
  for (let i = 0; i < EMBER_COUNT; i++) {
    emberSeeds[i * 3] = ((Math.sin(i * 61.7 + 3.1) * 43758.5453) % 1 + 1) % 1;
    emberSeeds[i * 3 + 1] = 0.35 + (((Math.sin(i * 97.3 + 17.9) * 43758.5453) % 1 + 1) % 1) * 0.55;
    emberSeeds[i * 3 + 2] = (((Math.sin(i * 151.1 + 41.3) * 43758.5453) % 1 + 1) % 1) * Math.PI * 2;
  }
  const emberGeo = trackGeo(new THREE.BufferGeometry());
  const emberPosAttr = new THREE.BufferAttribute(emberPositions, 3);
  emberPosAttr.setUsage(THREE.DynamicDrawUsage);
  emberGeo.setAttribute('position', emberPosAttr);
  const emberPointsMat = trackMat(
    new THREE.PointsMaterial({
      color: new THREE.Color('#FF8C36'),
      map: stardustTex ?? undefined,
      size: 0.052,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  campfireGroup.add(new THREE.Points(emberGeo, emberPointsMat));

  // =========================================================================
  // 5. PER-FRAME MOOD, 3-POSE VITRUVIAN ECHO & SURVIVAL CHOREOGRAPHY
  // =========================================================================
  let smoothedMood = 0;
  let smoothedSurvival = 0;
  const smoothAccent = new THREE.Color('#F5C862');
  const goldWarm = new THREE.Color('#FFE8A4');
  const emberOrange = new THREE.Color('#FF6422');
  const tmpRibbonPt = new THREE.Vector3();

  const setGender = (gender: CharacterGender): void => {
    currentGender = gender;
    syncGenderVisibility();
  };

  const updateTentWind = (panel: SwayPanel, time: number, survival: number, reducedMotion: boolean): void => {
    if (reducedMotion || survival < 0.05) return;
    const posAttr = panel.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const base = panel.basePositions;
    const windAmp = 0.045 * survival;
    for (let i = 0; i < posAttr.count; i++) {
      const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
      const bottomWeight = THREE.MathUtils.clamp((-by / (SLOPE_LEN * 0.5) + 0.35) * 0.85, 0, 1);
      const frontWeight = THREE.MathUtils.clamp((bx / (TENT_DEPTH * 0.5) + 0.5) * 0.8, 0.15, 1);
      const flutter = Math.sin(time * 3.4 + bx * 2.8 + by * 2.1 + panel.side) * windAmp * bottomWeight * frontWeight;
      posAttr.setXYZ(i, bx, by, bz + flutter);
    }
    posAttr.needsUpdate = true;
  };

  const update = (
    time: number,
    delta: number,
    moodIntensity: number,
    growthPct: number,
    survivalFactor: number,
    accentColor: THREE.Color,
    _secondaryColor: THREE.Color,
    reducedMotion: boolean,
    motion?: { orbitSpeed: number; azimuth: number }
  ): void => {
    const dt = Math.min(delta, 0.05);
    const lerpAlpha = 1 - Math.exp(-dt * 4.4);

    smoothedMood = THREE.MathUtils.lerp(smoothedMood, THREE.MathUtils.clamp(moodIntensity, -1, 1), lerpAlpha);
    smoothedSurvival = THREE.MathUtils.lerp(smoothedSurvival, THREE.MathUtils.clamp(survivalFactor, 0, 1), lerpAlpha);
    smoothAccent.lerp(accentColor, lerpAlpha);

    const motionScale = reducedMotion ? 0.14 : 1.0;
    const m = smoothedMood;
    const positiveM = Math.max(0, m);
    const negativeM = Math.max(0, -m);
    const surv = smoothedSurvival * smoothedSurvival * (3 - 2 * smoothedSurvival);
    const isFemale = currentGender === 'femme';

    // Croissance -> particules : à +100% le corps s'effrite en particules d'or (rampe 70→100%)
    const dissolve = THREE.MathUtils.smoothstep(THREE.MathUtils.clamp(growthPct, 0, 100), 70, 100);
    humanMats.uniforms.body.uDissolve.value = dissolve;
    humanMats.uniforms.dissolve.uTime.value = reducedMotion ? time * 0.2 : time;
    humanMats.uniforms.dissolve.uDissolve.value = dissolve;
    const showDissolve = dissolve > 0.02;
    if (femaleRig?.dissolvePoints) femaleRig.dissolvePoints.visible = isFemale && showDissolve;
    if (maleRig?.dissolvePoints) maleRig.dissolvePoints.visible = !isFemale && showDissolve;

    // 1. Update Dark-Glass Starlight & Hair Shaders
    const shaderTime = reducedMotion ? time * 0.2 : time;
    humanMats.uniforms.body.uTime.value = shaderTime;
    humanMats.uniforms.body.uAccentColor.value.copy(smoothAccent);
    humanMats.uniforms.body.uMoodIntensity.value = m;
    humanMats.uniforms.body.uSurvivalFactor.value = surv;
    humanMats.uniforms.body.uIsFemale.value = isFemale ? 1.0 : 0.0;

    humanMats.uniforms.hair.uTime.value = shaderTime;
    humanMats.uniforms.hair.uMoodIntensity.value = m;
    humanMats.uniforms.hair.uSurvivalFactor.value = surv;

    // 2. Pose Active 19-Bone Seamless Human Rig (échos vitruviens supprimés — cercle seul)
    const activeRig = isFemale ? femaleRig : maleRig;
    if (activeRig?.projTextures) {
      humanMats.uniforms.body.uFrontTex.value = activeRig.projTextures.front;
      humanMats.uniforms.body.uSideTex.value = activeRig.projTextures.side;
      humanMats.uniforms.body.uBackTex.value = activeRig.projTextures.back;
      humanMats.uniforms.body.uBoundsY.value.set(activeRig.projTextures.yMin, activeRig.projTextures.yMax);
      humanMats.uniforms.body.uHasProj.value = 1.0;
    } else {
      humanMats.uniforms.body.uHasProj.value = 0.0;
    }
    if (activeRig) {
      const b = activeRig.bones;

      // =========================================================================
      // SURVIVAL POSE — « jambes croisées » assise près du feu (cross-legged)
      // Debout serein (A-pose + respiration + balancement mood) -> assise :
      // genoux écartés, tibias croisés devant le bassin, mains posées sur les
      // cuisses, torse droit légèrement penché vers le feu. Physique préservée,
      // aucun éclat sous le sol (figureRoot est rabaissé plus bas plus loin).
      // Angles validés par solve IK numérique sur le rig MPFB (femme-ethereal).
      // =========================================================================
      const isFem = isFemale;
      const L = THREE.MathUtils.lerp;

      // ----- TORSO : A-pose serein (mood) -> penché doux vers le feu, regard haut -----
      const standSpine = negativeM * 0.11 - positiveM * 0.04;
      const standChest = negativeM * 0.07 - positiveM * 0.03;
      const standHeadX = negativeM * 0.20 - positiveM * 0.06;
      const standHeadY = Math.sin(time * 0.55) * 0.048 * motionScale;
      const sitSpine = isFem ? 0.28 : 0.30;      // flexion lombaire douce
      const sitChest = isFem ? 0.22 : 0.24;      // flexion thoracique
      const sitNeckX = isFem ? -0.14 : -0.16;    // nuque en extension (menton haut)
      const sitHeadX = isFem ? -0.16 : -0.18;    // tête redressée vers le feu
      const sitHeadY = Math.sin(time * 0.55) * 0.018 * motionScale; // sway apaisé

      setBoneRot(b, 'Hips', 0, 0, 0);
      setBoneRot(b, 'Spine', L(standSpine, sitSpine, surv), 0, 0);
      setBoneRot(b, 'Chest', L(standChest, sitChest, surv), 0, 0);
      setBoneRot(b, 'Neck', L(standHeadX * 0.42, sitNeckX, surv), L(standHeadY * 0.38, sitHeadY * 0.38, surv), 0);
      setBoneRot(b, 'Head', L(standHeadX * 0.58, sitHeadX, surv), L(standHeadY * 0.62, sitHeadY * 0.62, surv), 0);

      // ----- BRAS : A-pose serein -> mains posées sur les cuisses, coudes relâchés -----
      const armBreath = Math.sin(time * 1.4 - 0.4) * 0.018 * motionScale * (1 - surv * 0.7);
      const baseArmZ = isFem ? -0.32 : -0.34;
      const standArmZ = baseArmZ + positiveM * 0.08 - negativeM * 0.08 + armBreath;
      const standArmFwd = negativeM * 0.10;
      const standUpX = isFem ? 0.06 : 0.08;
      const standFoX = isFem ? 0.06 : 0.08;
      const standFoY = (isFem ? 0.56 : 0.62) - negativeM * 0.16;
      const standFoZ = isFem ? -0.08 : -0.10;
      const standHaX = isFem ? 0.06 : 0.08;
      const standHaY = isFem ? 0.12 : 0.14;
      // Solution assise (poignets sur les cuisses, coudes sous l'épaule, pas croisés)
      const sitShX = 0.276, sitShY = -0.002, sitShZ = -0.252;
      const sitUpX = -0.661, sitUpY = -0.021, sitUpZ = -0.721;
      const sitFoX = -0.564, sitFoY = -0.017, sitFoZ = 0.121;
      const sitHaY = 0.2;

      setBoneRot(b, 'ShoulderL', L(0, sitShX, surv), L(0, sitShY, surv), L(0, sitShZ, surv));
      setBoneRot(b, 'ShoulderR', L(0, sitShX, surv), L(0, -sitShY, surv), L(0, -sitShZ, surv));
      setBoneRot(b, 'UpperArmL', L(standUpX, sitUpX, surv), L(-standArmFwd, sitUpY, surv), L(standArmZ, sitUpZ, surv));
      setBoneRot(b, 'UpperArmR', L(standUpX, sitUpX, surv), L(standArmFwd, -sitUpY, surv), L(-standArmZ, -sitUpZ, surv));
      setBoneRot(b, 'ForearmL', L(standFoX, sitFoX, surv), L(standFoY, sitFoY, surv), L(standFoZ, sitFoZ, surv));
      setBoneRot(b, 'ForearmR', L(standFoX, sitFoX, surv), L(-standFoY, -sitFoY, surv), L(-standFoZ, -sitFoZ, surv));
      setBoneRot(b, 'HandL', L(standHaX, 0, surv), L(standHaY, sitHaY, surv), 0);
      setBoneRot(b, 'HandR', L(standHaX, 0, surv), L(-standHaY, -sitHaY, surv), 0);

      // ----- JAMBES : debout -> assise jambes croisées -----
      // Flexion hanche ~75° + abduction ~31° SANS torsion, genou fléchi ~142°,
      // tibias croisés devant le bassin, orteils posés au sol.
      const sitThighRx = -1.302, sitThighRy = 0.0, sitThighRz = 0.547;
      const sitShinRx = 3.074, sitShinRy = 0.042, sitShinRz = -0.613;
      const sitFootRx = 0.6;

      setBoneRot(b, 'ThighL', L(0, sitThighRx, surv), L(0, sitThighRy, surv), L(0, sitThighRz, surv));
      setBoneRot(b, 'ThighR', L(0, sitThighRx, surv), L(0, -sitThighRy, surv), L(0, -sitThighRz, surv));
      setBoneRot(b, 'ShinL', L(0, sitShinRx, surv), L(0, sitShinRy, surv), L(0, sitShinRz, surv));
      setBoneRot(b, 'ShinR', L(0, sitShinRx, surv), L(0, -sitShinRy, surv), L(0, -sitShinRz, surv));
      setBoneRot(b, 'FootL', L(0, sitFootRx, surv), 0, 0);
      setBoneRot(b, 'FootR', L(0, sitFootRx, surv), 0, 0);

      // [TEST MOCAP GRATUIT] clip Mixamo retargeté (prioritaire sur la pose procédurale debout)
      const mocap = isFemale ? femaleMocap : maleMocap;
      if (mocap && surv < 0.05) {
        mocap.apply(dt, time, b);
      }
    }

    // 3. Gender-Aware Organic Stardust VFX (Smoky Veil + Comet Dust on Femme; Close Vapor Aura on Homme)
    // La dissolution en particules éteint aussi le voile VFX (aura/rubans/comètes) :
    // à croissance 100%, seules les particules du corps restent.
    const vfxVisibility = Math.max(0, 1 - surv * 0.92) * (1 - dissolve * 0.95);
    const vfxSpeed = reducedMotion ? 0.12 : 1.0 + positiveM * 0.35 - negativeM * 0.15;

    if (isFemale) {
      femmeVfxGroup.visible = vfxVisibility > 0.02;
      femmeRibbonMat.uniforms.uTime.value = shaderTime * vfxSpeed;
      femmeRibbonMat.uniforms.uOpacity.value = (0.23 + positiveM * 0.05) * vfxVisibility;
      femmeRibbonMat.uniforms.uColor.value.copy(goldWarm).lerp(emberOrange, surv * 0.65);

      femmeCometMat.uniforms.uTime.value = shaderTime;
      femmeCometMat.uniforms.uOpacity.value = (0.90 + positiveM * 0.10) * vfxVisibility;
      femmeCometMat.uniforms.uColor.value.copy(goldWarm).lerp(emberOrange, surv * 0.68);

      // Gentle breathing swirl along Femme's organic S-curve trail
      const slowSpin = Math.sin(shaderTime * 0.22) * 0.14;
      femmeVfxGroup.rotation.y = slowSpin;

      for (let i = 0; i < FEMME_COMET_COUNT; i++) {
        const tBase = femmeCometSeeds[i * 5];
        const ox = femmeCometSeeds[i * 5 + 1];
        const oy = femmeCometSeeds[i * 5 + 2];
        const oz = femmeCometSeeds[i * 5 + 3];
        const spd = femmeCometSeeds[i * 5 + 4];
        const t = (tBase + shaderTime * spd * vfxSpeed) % 1;
        sampleFemmeSpiralPoint(t, tmpRibbonPt);
        const flutter = Math.sin(shaderTime * 1.4 + t * 18.0 + i) * 0.008 * motionScale;
        femmeCometPos[i * 3] = tmpRibbonPt.x + ox + flutter;
        femmeCometPos[i * 3 + 1] = tmpRibbonPt.y + oy;
        femmeCometPos[i * 3 + 2] = tmpRibbonPt.z + oz - flutter * 0.6;
      }
      femmeCometPosAttr.needsUpdate = true;
    } else {
      hommeVfxGroup.visible = vfxVisibility > 0.02;
      hommeAuraMat.uniforms.uTime.value = shaderTime;
      hommeAuraMat.uniforms.uOpacity.value = (0.84 + positiveM * 0.12) * vfxVisibility;
      hommeAuraMat.uniforms.uColor.value.copy(goldWarm).lerp(emberOrange, surv * 0.68);

      for (let i = 0; i < HOMME_AURA_COUNT; i++) {
        const baseY = hommeAuraSeeds[i * 5];
        const theta0 = hommeAuraSeeds[i * 5 + 1];
        const shellOff = hommeAuraSeeds[i * 5 + 2];
        const spd = hommeAuraSeeds[i * 5 + 3];
        const h5 = hommeAuraSeeds[i * 5 + 4];

        // Slow upward rising vapor loop from ankles (-1.12) to shoulders/crown (+0.76)
        const span = 1.88;
        const y = -1.12 + (((baseY + 1.12 + shaderTime * spd * vfxSpeed) % span) + span) % span;
        const theta = theta0 + shaderTime * (0.08 + h5 * 0.06) * motionScale;

        // Anatomical width profile hugging Homme's calves -> thighs -> waist -> lats -> broad deltoids!
        let rx = 0.21;
        let rz = 0.13;
        if (y > 0.22) {
          // Broad chest & deltoids / upper arms
          const shBell = Math.exp(-Math.pow((y - 0.44) / 0.18, 2));
          rx = 0.23 + shBell * 0.14;
          rz = 0.15 + shBell * 0.03;
        } else if (y > -0.18) {
          // Tapered athletic waist & hips
          rx = 0.195 + Math.exp(-Math.pow((y + 0.12) / 0.12, 2)) * 0.035;
          rz = 0.135;
        } else {
          // Quads & calves
          const thighBell = Math.exp(-Math.pow((y + 0.36) / 0.22, 2));
          rx = 0.19 + thighBell * 0.065;
          rz = 0.12 + thighBell * 0.035;
        }

        const rX = rx + shellOff;
        const rZ = rz + shellOff * 0.78;
        hommeAuraPos[i * 3] = Math.cos(theta) * rX;
        hommeAuraPos[i * 3 + 1] = y;
        hommeAuraPos[i * 3 + 2] = Math.sin(theta) * rZ;
      }
      hommeAuraPosAttr.needsUpdate = true;
    }

    // 4. Gender-Specific Sacred Vitruvian Drafting Geometry & Perimeter Stardust
    const frameVisibility = 1 - surv * 0.80;
    frameCoreMat.opacity = 0.94 * frameVisibility;
    frameGlowMat.opacity = (0.14 + positiveM * 0.04) * (1 - surv * 0.92);
    frameDustMat.uniforms.uTime.value = shaderTime;
    frameDustMat.uniforms.uOpacity.value = (0.86 + positiveM * 0.14) * (1 - surv * 0.92);

    const activeCircle = isFemale ? femmeCircleGroup : hommeCircleGroup;
    const activeSquare = isFemale ? femmeSquareGroup : hommeSquareGroup;
    const circleSpin = reducedMotion ? 0 : dt * (0.045 + positiveM * 0.045 - negativeM * 0.02) * (1 - surv * 0.85);
    activeCircle.rotation.z += circleSpin;
    activeCircle.rotation.x = THREE.MathUtils.lerp(0, 0.28, surv);

    const targetSquareRoll = -negativeM * 0.035 - surv * 0.20;
    activeSquare.rotation.z = THREE.MathUtils.lerp(activeSquare.rotation.z, targetSquareRoll, lerpAlpha * 1.4);
    activeSquare.rotation.x = Math.sin(time * 0.55) * 0.012 * motionScale + negativeM * 0.025 + surv * 0.22;

    // Arc inférieur de l'Homme supprimé (seul le cercle vitruvien est conservé).

    // 5. Cold Shiver & Subtle Poise -> Grounded Survival Crouch
    const shiver =
      surv > 0.1 && !reducedMotion
        ? (Math.sin(time * 28.0) * 0.6 + Math.sin(time * 43.0) * 0.4) * surv * 0.014
        : 0;
    // Flottement clair : lévitation lente (balancement vertical double fréquence +
    // dérive latérale + léger roulis) — les deux personnages flottent au-dessus du cercle.
    const floatWave =
      (Math.sin(time * 0.75) * 0.045 + Math.sin(time * 1.31 + 1.7) * 0.018) * motionScale * (1 - surv);
    const heavySway = Math.sin(time * 0.9) * 0.016 * negativeM * motionScale * (1 - surv);
    const floatDriftX = Math.sin(time * 0.5) * 0.022 * motionScale * (1 - surv);
    const floatRoll = Math.sin(time * 0.62 + 0.8) * 0.014 * motionScale * (1 - surv);

    // Assise jambes croisées : la figure est rabaissée pour que bassin + orteils
    // reposent sur le tapis (sol monde GROUND_Y = -1.24). Était -0.78 (crouch).
    // Hover +0.05 : la figure flotte (pieds hors du sol) quand survie inactive.
    figureRoot.position.y = THREE.MathUtils.lerp(0.05 + m * 0.04 + floatWave, -1.06, surv);
    figureRoot.position.x = floatDriftX + heavySway + shiver * 0.55;
    figureRoot.position.z = THREE.MathUtils.lerp(0, -0.06, surv);
    figureRoot.rotation.z = floatRoll - heavySway * 0.30 + shiver * 0.35;
    figureRoot.rotation.y = Math.sin(time * 0.42) * 0.032 * motionScale * (1 - surv * 0.75);

    // 5b. PHYSIQUE SPRING-BONES DE LA CHEVELURE : inertie du crâne (poses, sauts d'assise, lévitation),
    // brise d'ambiance et vent apparent quand l'utilisateur orbite la caméra à la souris.
    const orbitSpeed = motion?.orbitSpeed ?? 0;
    const orbitAz = motion?.azimuth ?? 0;
    const orbitWind = THREE.MathUtils.clamp(orbitSpeed * 0.55, -3.2, 3.2);
    updateHairPhysics(activeRig?.hairGroup ?? null, dt, time, {
      windX: -Math.cos(orbitAz) * orbitWind,
      windZ: Math.sin(orbitAz) * orbitWind,
      breeze: motionScale * (0.42 + surv * 0.6),
    });

    // 6. -100% APOCALYPSE SURVIVAL MODE (Tent + Plaid + Beard/Scarf + Crackling Campfire)
    const survivalActive = surv > 0.006;
    survivalSceneGroup.visible = survivalActive;
    plaidBlanketGroup.visible = survivalActive;
    survivalBeardGroup.visible = survivalActive && !isFemale;
    survivalScarfGroup.visible = survivalActive && isFemale;

    if (survivalActive) {
      survivalSceneGroup.scale.setScalar(0.65 + 0.35 * surv);
      survivalSceneGroup.position.y = (1 - surv) * -0.45;

      tentCanvasMat.opacity = Math.min(0.96, surv * 1.15);
      tentPoleMat.opacity = Math.min(1, surv * 1.2);
      groundMatMaterial.opacity = Math.min(0.95, surv * 1.2);
      rustyBrazierMat.opacity = Math.min(1, surv * 1.2);

      plaidMat.opacity = Math.min(0.98, surv * 1.25);
      plaidBlanketGroup.scale.setScalar(0.82 + 0.18 * surv);

      beardMat.opacity = Math.min(0.98, surv * 1.25);
      const beardGrowth = 0.4 + 0.6 * surv;
      survivalBeardGroup.scale.set(0.88 + 0.12 * surv, beardGrowth, beardGrowth);
      survivalScarfGroup.scale.setScalar(0.75 + 0.25 * surv);

      updateTentWind(leftTentPanel, time, surv, reducedMotion);
      updateTentWind(rightTentPanel, time, surv, reducedMotion);

      const flicker = reducedMotion
        ? 0.9
        : 0.78 + Math.sin(time * 11.3) * 0.14 + Math.sin(time * 19.7) * 0.08 + Math.cos(time * 7.1) * 0.06;

      flameOuterMat.opacity = surv * 0.88 * flicker;
      flameInnerMat.opacity = surv * 0.94 * flicker;

      flameOuter1.scale.set(0.95 + flicker * 0.12, 0.85 + flicker * 0.35, 0.95 + flicker * 0.12);
      flameOuter1.rotation.z = reducedMotion ? 0 : Math.sin(time * 8.4) * 0.12;
      flameOuter2.scale.set(0.68, 0.68 + flicker * 0.3, 0.68);
      flameOuter2.rotation.z = reducedMotion ? 0 : -Math.cos(time * 9.8) * 0.14;
      flameInner.scale.set(0.52, 0.58 + flicker * 0.28, 0.52);

      campfireLight.intensity = surv * 4.6 * flicker;

      emberPointsMat.opacity = surv * 0.88;
      for (let i = 0; i < EMBER_COUNT; i++) {
        const seedPhase = emberSeeds[i * 3];
        const speed = emberSeeds[i * 3 + 1];
        const swirlAngle = emberSeeds[i * 3 + 2];
        const cycle = (seedPhase + (reducedMotion ? time * 0.08 : time * speed * 0.42)) % 1;
        const riseY = 0.2 + cycle * 1.48;
        const spread = 0.06 + cycle * 0.28;
        const angle = swirlAngle + time * (reducedMotion ? 0.2 : 1.3) + cycle * 2.4;
        emberPositions[i * 3] = Math.cos(angle) * spread;
        emberPositions[i * 3 + 1] = riseY;
        emberPositions[i * 3 + 2] = Math.sin(angle) * spread;
      }
      emberPosAttr.needsUpdate = true;
    } else {
      campfireLight.intensity = 0;
    }
  };

  const dispose = (): void => {
    isDisposed = true;
    maleMocap?.dispose();
    femaleMocap?.dispose();
    maleMocap = null;
    femaleMocap = null;
    maleRig?.dispose();
    femaleRig?.dispose();
    maleRig = null;
    femaleRig = null;
    humanMats.dispose();
    for (const geo of geometries) geo.dispose();
    for (const mat of materials) mat.dispose();
    for (const tex of textures) tex.dispose();
  };

  return { root, setGender, update, dispose };
}
