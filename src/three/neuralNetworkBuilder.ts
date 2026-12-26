import * as THREE from 'three';
import type { RankedCurrency, ThemeMode } from '../types/ppa';

export interface PickedCurrencyHit {
  countryCode: string;
  currencyCode: string;
  currency: RankedCurrency | null;
  worldPosition: THREE.Vector3;
}

export interface NeuralNetworkRig {
  group: THREE.Group;
  syncCurrencies: (currencies: RankedCurrency[], selectedCountryCode: string | null) => void;
  setTheme: (theme: ThemeMode) => void;
  update: (
    time: number,
    delta: number,
    moodIntensity: number,
    accentColor: THREE.Color,
    secondaryColor: THREE.Color,
    reducedMotion: boolean
  ) => void;
  pickCurrency: (raycaster: THREE.Raycaster) => PickedCurrencyHit | null;
  dispose: () => void;
}

interface AstrolabeRingConfig {
  radius: number;
  tilt: THREE.Euler;
  spinSpeed: number;
  pulseSpeed: number;
  pulseDir: 1 | -1;
  tickCount: number;
  hubSlots: number;
  phaseOffset: number;
}

interface AstrolabeRingRig {
  config: AstrolabeRingConfig;
  pivot: THREE.Group;
  ringMat: THREE.ShaderMaterial;
  ghostMat: THREE.MeshBasicMaterial;
  tickMat: THREE.MeshBasicMaterial;
}

interface CurrencyOrb {
  index: number;
  ringIndex: number;
  baseAngle: number;
  orbitSpeed: number;
  container: THREE.Group;
  coreMesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  outerGimbal: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  innerGimbal: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  selectBeacon: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  sigleSprite: THREE.Sprite;
  sigleMat: THREE.SpriteMaterial;
  currentSymbol: string;
  hitProxy: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  localPos: THREE.Vector3;
  worldInGroupPos: THREE.Vector3;
  phase: number;
  countryCode: string | null;
  currencyCode: string | null;
  currency: RankedCurrency | null;
  targetColor: THREE.Color;
  currentColor: THREE.Color;
  isSelected: boolean;
}

interface MeridianArcRig {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  mat: THREE.ShaderMaterial;
}

const HUB_COUNT = 20;
const STARDUST_COUNT = 180;

// Refined Swiss haute-horlogerie / museum palette (zero harsh neon!)
const COLOR_CHAMPAGNE = new THREE.Color('#E8CE88');
const COLOR_GOLD = new THREE.Color('#D4AF5F');
const COLOR_EMERALD_DEEP = new THREE.Color('#34C495');
const COLOR_EMERALD_GOLD = new THREE.Color('#7ADDB6');
const COLOR_AMBER_WARM = new THREE.Color('#E59A4B');
const COLOR_COPPER_RED = new THREE.Color('#D85E4B');
const COLOR_WHITE_WARM = new THREE.Color('#FFF8E2');

function getCurrencyPowerColor(pct: number, target: THREE.Color): THREE.Color {
  if (pct >= 45) {
    return target.copy(COLOR_EMERALD_GOLD).lerp(COLOR_CHAMPAGNE, 0.38);
  }
  if (pct >= 12) {
    const t = THREE.MathUtils.clamp((pct - 12) / 33, 0, 1);
    return target.copy(COLOR_EMERALD_DEEP).lerp(COLOR_EMERALD_GOLD, t);
  }
  if (pct >= -8) {
    const t = THREE.MathUtils.clamp((pct + 8) / 20, 0, 1);
    return target.copy(COLOR_GOLD).lerp(COLOR_CHAMPAGNE, t * 0.45);
  }
  if (pct >= -24) {
    const t = THREE.MathUtils.clamp((-pct - 8) / 16, 0, 1);
    return target.copy(COLOR_AMBER_WARM).lerp(COLOR_COPPER_RED, t * 0.55);
  }
  return target.copy(COLOR_COPPER_RED);
}

function seededRandom(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

// ============================================================================
// GLSL SHADERS — ASTROLABE ORBITAL RINGS, CRYSTAL ORBS, MERIDIAN ARCS & BOKEH
// ============================================================================

const ASTROLABE_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const ASTROLABE_RING_FRAG = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uPulseColor;
  uniform float uTime;
  uniform float uPulseSpeed;
  uniform float uPulseDir;
  uniform float uMoodGlow;
  uniform float uLightMode;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  float cometPulse(float u, float head, float tailLen) {
    float d = fract((head - u) * uPulseDir);
    float trail = smoothstep(tailLen, 0.0, d) * smoothstep(0.0, 0.015, d);
    float tip = exp(-d * 48.0);
    return clamp(trail * 0.72 + tip * 1.15, 0.0, 1.4);
  }

  void main() {
    float u = vUv.x;
    float head1 = fract(uTime * uPulseSpeed * uPulseDir);
    float head2 = fract(head1 + 0.5);
    float p1 = cometPulse(u, head1, 0.22);
    float p2 = cometPulse(u, head2, 0.16) * 0.65;
    float pulse = clamp(p1 + p2, 0.0, 1.35);

    float shimmer = 0.85 + 0.15 * sin(u * 62.8318 + uTime * 0.9);
    vec3 darkCol = mix(uBaseColor * shimmer, uPulseColor * 1.45 + vec3(0.22, 0.18, 0.10), clamp(pulse, 0.0, 1.0));
    vec3 lightCol = mix(uBaseColor, uPulseColor * 0.72, clamp(pulse * 0.85, 0.0, 1.0));
    vec3 col = mix(darkCol, lightCol, uLightMode);
    float baseAlpha = mix(0.28, 0.66, uLightMode);
    float alpha = (baseAlpha + pulse * mix(0.68, 0.34, uLightMode)) * uMoodGlow;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.96));
  }
`;

const CRYSTAL_ORB_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CRYSTAL_ORB_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uTime;
  uniform float uSelected;
  uniform float uLightMode;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

    // Crisp smoked-crystal dark interior (Night) or frosted porcelain lens (Day)
    float fresnel = pow(1.0 - ndotv, 2.55);
    float rim = smoothstep(0.12, 0.96, fresnel);

    vec3 L = normalize(vec3(0.55, 0.72, 0.55));
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.65;

    float caustic = 0.5 + 0.5 * sin(vLocalPos.y * 28.0 + uTime * 2.2 + vLocalPos.x * 18.0);
    vec3 darkCore = vec3(0.03, 0.06, 0.11) + uColor * (0.14 + caustic * 0.08);
    vec3 lightCore = vec3(0.97, 0.95, 0.90) - uColor * 0.08;
    vec3 smokedCore = mix(darkCore, lightCore, uLightMode);

    vec3 rimDark = uColor * (1.35 + uSelected * 0.45) + vec3(0.24, 0.20, 0.11);
    vec3 rimLight = mix(uColor * 0.62, vec3(0.55, 0.39, 0.10), 0.35);
    vec3 rimCol = mix(rimDark, rimLight, uLightMode);

    vec3 col = mix(smokedCore, rimCol, rim) + vec3(1.0, 0.96, 0.85) * spec * (1.0 - uLightMode * 0.45);
    float alpha = mix(0.68 + uLightMode * 0.18, 0.95, rim) * clamp(uIntensity, 0.65, 1.2);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.97));
  }
`;

const MERIDIAN_ARC_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MERIDIAN_ARC_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uPhase;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    // Graceful fade at arc tips + traveling glint
    float tipFade = sin(vUv.x * 3.14159265);
    float wave = exp(-pow(fract(vUv.x - uTime * 0.22 - uPhase) - 0.5, 2.0) * 90.0);
    vec3 col = uColor * (0.85 + wave * 1.45) + vec3(0.16, 0.13, 0.06) * wave;
    float alpha = tipFade * (uOpacity + wave * 0.55);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
  }
`;

const BOKEH_DUST_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vAlpha;
  varying float vWarm;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.55 + 0.45 * sin(uTime * 1.6 + aPhase);
    vAlpha = twinkle;
    vWarm = fract(aPhase * 3.17);
    gl_PointSize = aSize * uPixelRatio * (22.0 / max(-mvPos.z, 1.5));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BOKEH_DUST_FRAG = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying float vAlpha;
  varying float vWarm;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.05, d);
    float core = exp(-d * d * 18.0);
    vec3 col = mix(uColorA, uColorB, vWarm) * (0.9 + core * 0.65);
    gl_FragColor = vec4(col, (soft * 0.48 + core * 0.35) * vAlpha);
  }
`;

// ============================================================================
// HIGH-RESOLUTION (512x512) ENGRAVED ASTROLABE CURRENCY MEDALLION TEXTURE
// ============================================================================

function createEngravedSigleTexture(symbol: string, isLight: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size * 0.36);
    if (isLight) {
      grad.addColorStop(0, 'rgba(255, 253, 248, 0.82)');
      grad.addColorStop(0.72, 'rgba(247, 242, 232, 0.45)');
      grad.addColorStop(1, 'rgba(247, 242, 232, 0.0)');
    } else {
      grad.addColorStop(0, 'rgba(6, 15, 28, 0.72)');
      grad.addColorStop(0.7, 'rgba(6, 15, 28, 0.32)');
      grad.addColorStop(1, 'rgba(6, 15, 28, 0.0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.36, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isLight ? 'rgba(150, 109, 25, 0.48)' : 'rgba(232, 206, 136, 0.32)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.30, 0, Math.PI * 2);
    ctx.stroke();

    const len = symbol.length;
    const fontSize =
      len >= 5 ? 92 : len === 4 ? 112 : len === 3 ? 136 : len === 2 ? 168 : 206;
    ctx.font = `600 ${fontSize}px "Cormorant Garamond", "Plus Jakarta Sans", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (isLight) {
      ctx.shadowColor = 'rgba(255, 255, 255, 0.7)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#142030';
    } else {
      ctx.shadowColor = 'rgba(232, 206, 136, 0.75)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#FFF9E8';
    }
    ctx.fillText(symbol, size / 2, size / 2 + 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// MAIN FACTORY: ASTROLABE CÉLESTE / LÉONARD DE VINCI 3D NETWORK
// ============================================================================

export function createNeuralNetwork(): NeuralNetworkRig {
  const group = new THREE.Group();
  group.name = 'CelestialAstrolabeNetwork';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const sigleTextureCache = new Map<string, THREE.CanvasTexture>();

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  let isLightTheme = false;
  const getSigleTexture = (sym: string, light = isLightTheme): THREE.CanvasTexture => {
    const key = `${light ? 'L' : 'D'}:${sym || '¤'}`;
    const existing = sigleTextureCache.get(key);
    if (existing) return existing;
    const created = createEngravedSigleTexture(sym || '¤', light);
    sigleTextureCache.set(key, created);
    return created;
  };

  // =========================================================================
  // 1. FOUR PRECISION CONCENTRIC TILTED ASTROLABE ORBITAL RINGS + DEGREE TICKS
  // =========================================================================
  const ringConfigs: AstrolabeRingConfig[] = [
    {
      radius: 2.02,
      tilt: new THREE.Euler(0.32, 0.14, 0.24),
      spinSpeed: 0.042,
      pulseSpeed: 0.125,
      pulseDir: 1,
      tickCount: 72,
      hubSlots: 5,
      phaseOffset: 0.18,
    },
    {
      radius: 2.36,
      tilt: new THREE.Euler(-0.42, 0.28, -0.30),
      spinSpeed: -0.032,
      pulseSpeed: 0.098,
      pulseDir: -1,
      tickCount: 72,
      hubSlots: 5,
      phaseOffset: 0.62,
    },
    {
      radius: 2.68,
      tilt: new THREE.Euler(0.68, -0.22, -0.18),
      spinSpeed: 0.024,
      pulseSpeed: 0.082,
      pulseDir: 1,
      tickCount: 96,
      hubSlots: 5,
      phaseOffset: 1.05,
    },
    {
      radius: 2.96,
      tilt: new THREE.Euler(-0.62, -0.36, 0.44),
      spinSpeed: -0.019,
      pulseSpeed: 0.068,
      pulseDir: -1,
      tickCount: 96,
      hubSlots: 5,
      phaseOffset: 1.48,
    },
  ];

  const rings: AstrolabeRingRig[] = [];
  const tickGeo = trackGeo(new THREE.BoxGeometry(0.0055, 0.042, 0.004));
  const majorTickGeo = trackGeo(new THREE.BoxGeometry(0.0085, 0.082, 0.005));
  const dummyMat4 = new THREE.Matrix4();
  const dummyPos = new THREE.Vector3();
  const dummyQuat = new THREE.Quaternion();
  const dummyScale = new THREE.Vector3(1, 1, 1);
  const zAxis = new THREE.Vector3(0, 0, 1);

  for (let rIdx = 0; rIdx < ringConfigs.length; rIdx++) {
    const cfg = ringConfigs[rIdx];
    const pivot = new THREE.Group();
    pivot.rotation.copy(cfg.tilt);
    group.add(pivot);

    // Primary luminous horology track (Torus lies in XY plane)
    const mainRingGeo = trackGeo(new THREE.TorusGeometry(cfg.radius, 0.0052, 10, 160));
    const ringMat = trackMat(
      new THREE.ShaderMaterial({
        vertexShader: ASTROLABE_RING_VERT,
        fragmentShader: ASTROLABE_RING_FRAG,
        uniforms: {
          uBaseColor: { value: COLOR_GOLD.clone() },
          uPulseColor: { value: COLOR_WHITE_WARM.clone() },
          uTime: { value: 0 },
          uPulseSpeed: { value: cfg.pulseSpeed },
          uPulseDir: { value: cfg.pulseDir },
          uMoodGlow: { value: 0.92 },
          uLightMode: { value: 0 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const mainRingMesh = new THREE.Mesh(mainRingGeo, ringMat);
    pivot.add(mainRingMesh);

    // Companion fine double-bezel outer hairline
    const ghostRingGeo = trackGeo(new THREE.TorusGeometry(cfg.radius + 0.044, 0.0021, 8, 128));
    const ghostMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: COLOR_CHAMPAGNE.clone(),
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    pivot.add(new THREE.Mesh(ghostRingGeo, ghostMat));

    // Engraved astronomical degree tick marks (minor + major cardinal graduations)
    const minorCount = cfg.tickCount - Math.floor(cfg.tickCount / 6);
    const majorCount = Math.floor(cfg.tickCount / 6);
    const tickMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: COLOR_CHAMPAGNE.clone(),
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const minorInst = new THREE.InstancedMesh(tickGeo, tickMat, minorCount);
    const majorInst = new THREE.InstancedMesh(majorTickGeo, tickMat, majorCount);

    let mi = 0;
    let ma = 0;
    for (let k = 0; k < cfg.tickCount; k++) {
      const a = (k / cfg.tickCount) * Math.PI * 2;
      const isMajor = k % 6 === 0;
      const tickR = cfg.radius + (isMajor ? 0.022 : 0.016);
      dummyPos.set(Math.cos(a) * tickR, Math.sin(a) * tickR, 0);
      dummyQuat.setFromAxisAngle(zAxis, a - Math.PI * 0.5);
      dummyMat4.compose(dummyPos, dummyQuat, dummyScale);
      if (isMajor && ma < majorCount) {
        majorInst.setMatrixAt(ma++, dummyMat4);
      } else if (mi < minorCount) {
        minorInst.setMatrixAt(mi++, dummyMat4);
      }
    }
    minorInst.instanceMatrix.needsUpdate = true;
    majorInst.instanceMatrix.needsUpdate = true;
    pivot.add(minorInst);
    pivot.add(majorInst);

    rings.push({ config: cfg, pivot, ringMat, ghostMat, tickMat });
  }

  // =========================================================================
  // 2. GRACEFUL 3D ARCHITECTURAL MERIDIAN ARCS (Curved Tubular Connectors)
  // =========================================================================
  const meridianArcs: MeridianArcRig[] = [];
  const MERIDIAN_COUNT = 8;
  for (let i = 0; i < MERIDIAN_COUNT; i++) {
    const phi = (i / MERIDIAN_COUNT) * Math.PI * 2 + 0.25;
    const rA = ringConfigs[i % 2].radius;
    const rB = ringConfigs[2 + (i % 2)].radius;
    const pStart = new THREE.Vector3(Math.cos(phi) * rA, Math.sin(phi) * rA * 0.55, Math.sin(phi) * rA * 0.6);
    const pEnd = new THREE.Vector3(
      Math.cos(phi + 0.62) * rB,
      -Math.sin(phi + 0.4) * rB * 0.62,
      Math.cos(phi + 0.9) * rB * 0.58
    );
    const mid = pStart.clone().add(pEnd).multiplyScalar(0.5).normalize().multiplyScalar((rA + rB) * 0.55);
    const curve = new THREE.QuadraticBezierCurve3(pStart, mid, pEnd);
    const tubeGeo = trackGeo(new THREE.TubeGeometry(curve, 36, 0.0026, 6, false));
    const mat = trackMat(
      new THREE.ShaderMaterial({
        vertexShader: MERIDIAN_ARC_VERT,
        fragmentShader: MERIDIAN_ARC_FRAG,
        uniforms: {
          uColor: { value: COLOR_CHAMPAGNE.clone() },
          uTime: { value: 0 },
          uPhase: { value: i / MERIDIAN_COUNT },
          uOpacity: { value: 0.18 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const mesh = new THREE.Mesh(tubeGeo, mat);
    group.add(mesh);
    meridianArcs.push({ mesh, mat });
  }

  // =========================================================================
  // 3. 20 LUXURY CRYSTAL & BRASS-ASTROLABE CURRENCY ORBS ON THE ORBITAL TRACKS
  // =========================================================================
  const hubs: CurrencyOrb[] = [];
  const hitProxies: THREE.Object3D[] = [];
  const hitProxyToHub = new Map<THREE.Object3D, CurrencyOrb>();

  const orbCoreGeo = trackGeo(new THREE.SphereGeometry(0.114, 28, 20));
  const outerGimbalGeo = trackGeo(new THREE.TorusGeometry(0.154, 0.0042, 10, 48));
  const innerGimbalGeo = trackGeo(new THREE.TorusGeometry(0.134, 0.0024, 8, 40));
  const selectBeaconGeo = trackGeo(new THREE.TorusGeometry(0.188, 0.0032, 8, 48));
  const hitProxyGeo = trackGeo(new THREE.SphereGeometry(0.195, 10, 8));
  const hitProxyMat = trackMat(
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    })
  );

  let orbIdx = 0;
  for (let rIdx = 0; rIdx < rings.length; rIdx++) {
    const ring = rings[rIdx];
    const slots = ring.config.hubSlots;
    for (let s = 0; s < slots && orbIdx < HUB_COUNT; s++) {
      const baseAngle = (s / slots) * Math.PI * 2 + ring.config.phaseOffset;
      const container = new THREE.Group();
      const localPos = new THREE.Vector3(
        Math.cos(baseAngle) * ring.config.radius,
        Math.sin(baseAngle) * ring.config.radius,
        0
      );
      container.position.copy(localPos);

      // Smoked-crystal glass core with razor-sharp Fresnel rim
      const coreMat = trackMat(
        new THREE.ShaderMaterial({
          vertexShader: CRYSTAL_ORB_VERT,
          fragmentShader: CRYSTAL_ORB_FRAG,
          uniforms: {
            uColor: { value: COLOR_GOLD.clone() },
            uIntensity: { value: 0.95 },
            uTime: { value: 0 },
            uSelected: { value: 0 },
            uLightMode: { value: 0 },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.FrontSide,
        })
      );
      const coreMesh = new THREE.Mesh(orbCoreGeo, coreMat);
      container.add(coreMesh);

      // Engraved 512px currency medallion sprite
      const sigleMat = trackMat(
        new THREE.SpriteMaterial({
          map: getSigleTexture('€'),
          color: new THREE.Color('#FFF9E8'),
          transparent: true,
          opacity: 0.96,
          depthWrite: false,
        })
      );
      const sigleSprite = new THREE.Sprite(sigleMat);
      sigleSprite.scale.set(0.195, 0.195, 1);
      sigleSprite.renderOrder = 4;
      container.add(sigleSprite);

      // Outer precision astrolabe gimbal bezel
      const outerGimbalMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: COLOR_CHAMPAGNE.clone(),
          transparent: true,
          opacity: 0.58,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const outerGimbal = new THREE.Mesh(outerGimbalGeo, outerGimbalMat);
      outerGimbal.rotation.set(0.55 + orbIdx * 0.25, orbIdx * 0.4, 0);
      container.add(outerGimbal);

      // Inner counter-rotating tourbillon meridian ring
      const innerGimbalMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: COLOR_GOLD.clone(),
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const innerGimbal = new THREE.Mesh(innerGimbalGeo, innerGimbalMat);
      innerGimbal.rotation.set(-0.85, orbIdx * 0.65, 0.5);
      container.add(innerGimbal);

      // Active selection astronomical reticle ring (visible only on selected orb)
      const beaconMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: COLOR_WHITE_WARM.clone(),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const selectBeacon = new THREE.Mesh(selectBeaconGeo, beaconMat);
      container.add(selectBeacon);

      const hitProxy = new THREE.Mesh(hitProxyGeo, hitProxyMat);
      container.add(hitProxy);

      // Attach orb directly to its orbital ring pivot so it rides cleanly on the track!
      ring.pivot.add(container);

      const orb: CurrencyOrb = {
        index: orbIdx,
        ringIndex: rIdx,
        baseAngle,
        orbitSpeed: ring.config.spinSpeed * 1.15,
        container,
        coreMesh,
        outerGimbal,
        innerGimbal,
        selectBeacon,
        sigleSprite,
        sigleMat,
        currentSymbol: '€',
        hitProxy,
        localPos,
        worldInGroupPos: new THREE.Vector3(),
        phase: seededRandom(orbIdx + 91) * Math.PI * 2,
        countryCode: null,
        currencyCode: null,
        currency: null,
        targetColor: COLOR_GOLD.clone(),
        currentColor: COLOR_GOLD.clone(),
        isSelected: false,
      };

      hubs.push(orb);
      hitProxies.push(hitProxy);
      hitProxyToHub.set(hitProxy, orb);
      orbIdx++;
    }
  }

  // =========================================================================
  // 4. DYNAMIC GOLDEN SIGHTLINE TETHER (Vitruve Sacred Circle -> Selected Orb)
  // =========================================================================
  const TETHER_SEGMENTS = 32;
  const tetherPositions = new Float32Array((TETHER_SEGMENTS + 1) * 3);
  const tetherGeo = trackGeo(new THREE.BufferGeometry());
  const tetherPosAttr = new THREE.BufferAttribute(tetherPositions, 3);
  tetherPosAttr.setUsage(THREE.DynamicDrawUsage);
  tetherGeo.setAttribute('position', tetherPosAttr);

  const tetherMat = trackMat(
    new THREE.LineBasicMaterial({
      color: COLOR_CHAMPAGNE.clone(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const tetherLine = new THREE.Line(tetherGeo, tetherMat);
  group.add(tetherLine);

  // Glowing starlight beads gliding along the active sightline from Vitruve to the selected orb
  const BEAD_COUNT = 5;
  const beadGeo = trackGeo(new THREE.SphereGeometry(0.022, 10, 8));
  const beadMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: COLOR_WHITE_WARM.clone(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const beadMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < BEAD_COUNT; i++) {
    const m = new THREE.Mesh(beadGeo, beadMat);
    m.visible = false;
    group.add(m);
    beadMeshes.push(m);
  }

  // =========================================================================
  // 5. VOLUMETRIC SOFT-BOKEH CELESTIAL STARDUST FIELD (180 Custom GLSL Motes)
  // =========================================================================
  const dustPos = new Float32Array(STARDUST_COUNT * 3);
  const dustSizes = new Float32Array(STARDUST_COUNT);
  const dustPhases = new Float32Array(STARDUST_COUNT);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < STARDUST_COUNT; i++) {
    const yNorm = 1 - ((i + 0.5) / STARDUST_COUNT) * 2;
    const radial = Math.sqrt(Math.max(0.02, 1 - yNorm * yNorm));
    const theta = i * goldenAngle + 0.7;
    const rad = 1.85 + seededRandom(i + 503) * 1.65;
    dustPos[i * 3] = Math.cos(theta) * radial * rad;
    dustPos[i * 3 + 1] = yNorm * rad * 0.88;
    dustPos[i * 3 + 2] = Math.sin(theta) * radial * rad;
    dustSizes[i] = 1.6 + seededRandom(i + 709) * 3.4;
    dustPhases[i] = seededRandom(i + 907) * Math.PI * 2;
  }

  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dustSizes, 1));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhases, 1));

  const dustMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: BOKEH_DUST_VERT,
      fragmentShader: BOKEH_DUST_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2) },
        uColorA: { value: COLOR_CHAMPAGNE.clone() },
        uColorB: { value: new THREE.Color('#7FAFD8') },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  // =========================================================================
  // 6. CURRENCY SYNC & RAYCAST PICKING
  // =========================================================================
  const syncCurrencies = (
    currencies: RankedCurrency[],
    selectedCountryCode: string | null
  ): void => {
    for (let i = 0; i < hubs.length; i++) {
      const hub = hubs[i];
      const item = i < currencies.length ? currencies[i] : null;
      hub.currency = item;
      hub.countryCode = item ? item.countryCode : null;
      hub.currencyCode = item ? item.currencyCode : null;
      hub.isSelected = Boolean(
        item &&
          selectedCountryCode &&
          (item.countryCode === selectedCountryCode || item.currencyCode === selectedCountryCode)
      );

      if (item) {
        getCurrencyPowerColor(item.pouvoirDeViePct, hub.targetColor);
        if (hub.currentSymbol !== item.symbol) {
          hub.currentSymbol = item.symbol;
          hub.sigleMat.map = getSigleTexture(item.symbol);
          hub.sigleMat.needsUpdate = true;
        }
        hub.container.visible = true;
      } else {
        hub.targetColor.copy(COLOR_GOLD);
        hub.container.visible = false;
      }
    }
  };

  const pickWorldPos = new THREE.Vector3();
  const pickCurrency = (raycaster: THREE.Raycaster): PickedCurrencyHit | null => {
    const intersects = raycaster.intersectObjects(hitProxies, false);
    for (const hit of intersects) {
      const hub = hitProxyToHub.get(hit.object);
      if (hub && hub.countryCode && hub.currencyCode && hub.container.visible) {
        hub.container.getWorldPosition(pickWorldPos);
        return {
          countryCode: hub.countryCode,
          currencyCode: hub.currencyCode,
          currency: hub.currency,
          worldPosition: pickWorldPos.clone(),
        };
      }
    }
    return null;
  };

  const setTheme = (theme: ThemeMode): void => {
    isLightTheme = theme === 'light';
    const blend = isLightTheme ? THREE.NormalBlending : THREE.AdditiveBlending;

    for (const r of rings) {
      r.ringMat.uniforms.uLightMode.value = isLightTheme ? 1.0 : 0.0;
      r.ringMat.blending = blend;
      r.ringMat.needsUpdate = true;
      r.ghostMat.blending = blend;
      r.ghostMat.needsUpdate = true;
      r.tickMat.blending = blend;
      r.tickMat.needsUpdate = true;
    }

    for (const arc of meridianArcs) {
      arc.mat.blending = blend;
      arc.mat.needsUpdate = true;
    }

    for (const hub of hubs) {
      hub.coreMesh.material.uniforms.uLightMode.value = isLightTheme ? 1.0 : 0.0;
      hub.outerGimbal.material.blending = blend;
      hub.outerGimbal.material.needsUpdate = true;
      hub.innerGimbal.material.blending = blend;
      hub.innerGimbal.material.needsUpdate = true;
      hub.selectBeacon.material.blending = blend;
      hub.selectBeacon.material.needsUpdate = true;
      hub.sigleMat.map = getSigleTexture(hub.currentSymbol, isLightTheme);
      hub.sigleMat.color.set('#FFFFFF');
      hub.sigleMat.needsUpdate = true;
    }

    tetherMat.blending = blend;
    tetherMat.needsUpdate = true;
    beadMat.blending = blend;
    beadMat.needsUpdate = true;
    dustMat.blending = blend;
    dustMat.needsUpdate = true;
  };

  // =========================================================================
  // 7. PER-FRAME CELESTIAL CLOCKWORK UPDATE (Zero Heap Allocations!)
  // =========================================================================
  let smoothedMood = 0;
  const smoothAccent = new THREE.Color('#D4AF5F');
  const smoothSecondary = new THREE.Color('#6FA8DC');
  const tempRingColor = new THREE.Color();
  const tempAnchor = new THREE.Vector3();
  const tempCtrl = new THREE.Vector3();
  const tempPt = new THREE.Vector3();
  const tempPerp = new THREE.Vector3();
  const invGroupMatrix = new THREE.Matrix4();

  const update = (
    time: number,
    delta: number,
    moodIntensity: number,
    accentColor: THREE.Color,
    secondaryColor: THREE.Color,
    reducedMotion: boolean
  ): void => {
    const dt = Math.min(delta, 0.05);
    const lerpAlpha = 1 - Math.exp(-dt * 4.5);
    smoothedMood = THREE.MathUtils.lerp(
      smoothedMood,
      THREE.MathUtils.clamp(moodIntensity, -1, 1),
      lerpAlpha
    );
    smoothAccent.lerp(accentColor, lerpAlpha);
    smoothSecondary.lerp(secondaryColor, lerpAlpha);

    const motionScale = reducedMotion ? 0.1 : 1.0;
    const positiveM = Math.max(0, smoothedMood);
    const negativeM = Math.max(0, -smoothedMood);

    // Subtle majestic astrolabe precession
    if (!reducedMotion) {
      const baseRot = 0.028 + positiveM * 0.015 - negativeM * 0.008;
      group.rotation.y += dt * baseRot;
      group.rotation.x = Math.sin(time * 0.16) * 0.045;
    }

    // --- Update 4 Concentric Astrolabe Orbital Rings ---
    if (isLightTheme) {
      tempRingColor.set('#7A5612').lerp(smoothAccent, 0.16);
    } else {
      tempRingColor.copy(COLOR_GOLD).lerp(smoothAccent, 0.36);
    }
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (!reducedMotion) {
        // Gentle celestial clockwork rotation inside each ring's inclined orbital plane
        r.pivot.rotation.z += dt * r.config.spinSpeed * (0.85 + positiveM * 0.35);
      }
      r.ringMat.uniforms.uTime.value = time;
      (r.ringMat.uniforms.uBaseColor.value as THREE.Color).copy(tempRingColor);
      if (isLightTheme) {
        (r.ringMat.uniforms.uPulseColor.value as THREE.Color).set('#382304');
      } else {
        (r.ringMat.uniforms.uPulseColor.value as THREE.Color)
          .copy(smoothAccent)
          .lerp(COLOR_WHITE_WARM, 0.48);
      }
      r.ringMat.uniforms.uMoodGlow.value = isLightTheme
        ? 0.96
        : 0.82 + positiveM * 0.25 + negativeM * 0.1;

      r.ghostMat.color.copy(tempRingColor);
      r.ghostMat.opacity = isLightTheme ? 0.48 : 0.16 + positiveM * 0.08;
      r.tickMat.color.copy(tempRingColor).lerp(isLightTheme ? tempRingColor : COLOR_CHAMPAGNE, 0.45);
      r.tickMat.opacity = isLightTheme ? 0.74 : 0.38 + positiveM * 0.14;
    }

    // --- Update Curved Meridian Connectors ---
    for (let i = 0; i < meridianArcs.length; i++) {
      const arc = meridianArcs[i];
      arc.mat.uniforms.uTime.value = time;
      if (isLightTheme) {
        (arc.mat.uniforms.uColor.value as THREE.Color).set('#7D6538');
        arc.mat.uniforms.uOpacity.value = 0.22;
      } else {
        (arc.mat.uniforms.uColor.value as THREE.Color)
          .copy(smoothSecondary)
          .lerp(COLOR_CHAMPAGNE, 0.55);
        arc.mat.uniforms.uOpacity.value = 0.13 + positiveM * 0.08;
      }
    }

    // --- Update 20 Crystal & Astrolabe Currency Orbs ---
    let selectedHub: CurrencyOrb | null = null;

    for (let i = 0; i < hubs.length; i++) {
      const hub = hubs[i];
      if (!hub.container.visible) continue;
      if (hub.isSelected) selectedHub = hub;

      hub.currentColor.lerp(hub.targetColor, lerpAlpha * 1.4);

      // Gentle radial breathing along the orbital track
      const radius = rings[hub.ringIndex].config.radius;
      const breathe = Math.sin(time * 1.4 + hub.phase) * 0.018 * motionScale;
      hub.localPos.set(
        Math.cos(hub.baseAngle) * (radius + breathe),
        Math.sin(hub.baseAngle) * (radius + breathe),
        Math.sin(time * 0.9 + hub.phase) * 0.025 * motionScale
      );
      hub.container.position.copy(hub.localPos);

      const pulseBeat = Math.sin(time * (hub.isSelected ? 3.4 : 1.7) + hub.phase) * 0.5 + 0.5;
      const targetScale = hub.isSelected
        ? 1.32 + pulseBeat * 0.1 * motionScale
        : 0.96 + positiveM * 0.05;

      const nextS = THREE.MathUtils.lerp(hub.coreMesh.scale.x, targetScale, lerpAlpha * 2.2);
      hub.coreMesh.scale.setScalar(nextS);

      const coreMat = hub.coreMesh.material;
      (coreMat.uniforms.uColor.value as THREE.Color).copy(hub.currentColor);
      coreMat.uniforms.uTime.value = time;
      coreMat.uniforms.uSelected.value = hub.isSelected ? 1.0 : 0.0;
      coreMat.uniforms.uIntensity.value = hub.isSelected ? 1.15 : 0.92 + positiveM * 0.1;

      const spriteSize = 0.2 * nextS;
      hub.sigleSprite.scale.set(spriteSize, spriteSize, 1);
      hub.sigleMat.opacity = hub.isSelected ? 1.0 : 0.92;

      // Dual horology gimbal rotation
      const gimbalScale = hub.isSelected ? 1.38 : 1.0;
      hub.outerGimbal.scale.setScalar(
        THREE.MathUtils.lerp(hub.outerGimbal.scale.x, gimbalScale, lerpAlpha * 2)
      );
      hub.innerGimbal.scale.setScalar(hub.outerGimbal.scale.x);
      hub.outerGimbal.rotation.x += dt * (hub.isSelected ? 0.95 : 0.34) * motionScale;
      hub.outerGimbal.rotation.y += dt * (hub.isSelected ? 0.65 : 0.22) * motionScale;
      hub.innerGimbal.rotation.y -= dt * (hub.isSelected ? 1.15 : 0.45) * motionScale;
      hub.innerGimbal.rotation.z += dt * (hub.isSelected ? 0.72 : 0.28) * motionScale;

      hub.outerGimbal.material.color.copy(
        isLightTheme
          ? hub.isSelected
            ? tempRingColor
            : hub.currentColor.clone().multiplyScalar(0.68)
          : hub.isSelected
            ? COLOR_WHITE_WARM
            : hub.currentColor
      );
      hub.outerGimbal.material.opacity = hub.isSelected ? 0.92 : isLightTheme ? 0.68 : 0.48;
      hub.innerGimbal.material.color.set(isLightTheme ? '#966D19' : '#E8CE88');
      hub.innerGimbal.material.opacity = hub.isSelected ? 0.8 : isLightTheme ? 0.52 : 0.34;
      hub.selectBeacon.material.color.set(isLightTheme ? '#966D19' : '#FFF8E2');

      // Active selection astronomical reticle
      const beaconTargetOp = hub.isSelected ? 0.68 + pulseBeat * 0.25 : 0;
      hub.selectBeacon.material.opacity = THREE.MathUtils.lerp(
        hub.selectBeacon.material.opacity,
        beaconTargetOp,
        lerpAlpha * 3
      );
      hub.selectBeacon.rotation.z -= dt * 0.75 * motionScale;
      hub.selectBeacon.scale.setScalar(1.0 + pulseBeat * 0.09);
    }

    // --- Update Dynamic Golden Sightline Tether to Selected Currency Orb ---
    if (selectedHub) {
      group.updateMatrixWorld(false);
      invGroupMatrix.copy(group.matrixWorld).invert();
      selectedHub.container.getWorldPosition(selectedHub.worldInGroupPos);
      selectedHub.worldInGroupPos.applyMatrix4(invGroupMatrix);

      // Anchor cleanly on Vitruve's outer sacred ring (R = 1.38) in direction of the selected orb
      tempAnchor.copy(selectedHub.worldInGroupPos);
      tempAnchor.z *= 0.25;
      if (tempAnchor.lengthSq() < 0.001) tempAnchor.set(1, 0, 0);
      tempAnchor.normalize().multiplyScalar(1.38);

      // Graceful curved Bézier control point arcing delicately outward
      tempCtrl.addVectors(tempAnchor, selectedHub.worldInGroupPos).multiplyScalar(0.5);
      tempPerp.set(-tempAnchor.y, tempAnchor.x, 0.35).normalize();
      tempCtrl.addScaledVector(tempPerp, 0.32);

      for (let s = 0; s <= TETHER_SEGMENTS; s++) {
        const u = s / TETHER_SEGMENTS;
        const m = 1 - u;
        tempPt.set(
          m * m * tempAnchor.x + 2 * m * u * tempCtrl.x + u * u * selectedHub.worldInGroupPos.x,
          m * m * tempAnchor.y + 2 * m * u * tempCtrl.y + u * u * selectedHub.worldInGroupPos.y,
          m * m * tempAnchor.z + 2 * m * u * tempCtrl.z + u * u * selectedHub.worldInGroupPos.z
        );
        tetherPositions[s * 3] = tempPt.x;
        tetherPositions[s * 3 + 1] = tempPt.y;
        tetherPositions[s * 3 + 2] = tempPt.z;
      }
      tetherPosAttr.needsUpdate = true;
      tetherMat.color.copy(selectedHub.currentColor).lerp(COLOR_CHAMPAGNE, 0.5);
      tetherMat.opacity = THREE.MathUtils.lerp(tetherMat.opacity, 0.72, lerpAlpha * 2.5);

      beadMat.color.copy(COLOR_WHITE_WARM);
      beadMat.opacity = tetherMat.opacity;
      for (let b = 0; b < BEAD_COUNT; b++) {
        const u = ((time * 0.48 + b / BEAD_COUNT) % 1 + 1) % 1;
        const m = 1 - u;
        const bm = beadMeshes[b];
        bm.visible = true;
        bm.position.set(
          m * m * tempAnchor.x + 2 * m * u * tempCtrl.x + u * u * selectedHub.worldInGroupPos.x,
          m * m * tempAnchor.y + 2 * m * u * tempCtrl.y + u * u * selectedHub.worldInGroupPos.y,
          m * m * tempAnchor.z + 2 * m * u * tempCtrl.z + u * u * selectedHub.worldInGroupPos.z
        );
        const env = Math.sin(u * Math.PI);
        bm.scale.setScalar(0.55 + env * 0.95);
      }
    } else {
      tetherMat.opacity = THREE.MathUtils.lerp(tetherMat.opacity, 0, lerpAlpha * 3);
      beadMat.opacity = tetherMat.opacity;
      if (tetherMat.opacity < 0.02) {
        for (let b = 0; b < BEAD_COUNT; b++) beadMeshes[b].visible = false;
      }
    }

    // --- Update Volumetric Bokeh Celestial Stardust ---
    dustMat.uniforms.uTime.value = time;
    if (isLightTheme) {
      (dustMat.uniforms.uColorA.value as THREE.Color).set('#A87F2A');
      (dustMat.uniforms.uColorB.value as THREE.Color).set('#567391');
    } else {
      (dustMat.uniforms.uColorA.value as THREE.Color).copy(COLOR_CHAMPAGNE).lerp(smoothAccent, 0.35);
      (dustMat.uniforms.uColorB.value as THREE.Color).copy(smoothSecondary);
    }
    if (!reducedMotion) {
      dustPoints.rotation.y -= dt * 0.012;
    }
  };

  const dispose = (): void => {
    for (const geo of geometries) geo.dispose();
    for (const mat of materials) mat.dispose();
    for (const tex of sigleTextureCache.values()) tex.dispose();
    sigleTextureCache.clear();
    hitProxyToHub.clear();
  };

  return {
    group,
    syncCurrencies,
    setTheme,
    update,
    pickCurrency,
    dispose,
  };
}
