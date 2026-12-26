import * as THREE from 'three';
import type { ThemeMode } from '../types/ppa';

export interface CenterpieceRig {
  root: THREE.Group;
  setTargetLatLon: (latDeg: number, lonDeg: number) => void;
  setTheme: (theme: ThemeMode) => void;
  update: (
    time: number,
    delta: number,
    moodIntensity: number,
    moodScorePct: number,
    survivalFactor: number,
    accentColor: THREE.Color,
    secondaryColor: THREE.Color,
    reducedMotion: boolean
  ) => void;
  dispose: () => void;
}

// ============================================================================
// PROCEDURAL CONTINENTAL LAND MASK (Lightweight, accurate world silhouettes!)
// ============================================================================

interface EllipticalLandBlob {
  lat: number;
  lon: number;
  rLat: number;
  rLon: number;
  rot?: number;
}

const LAND_BLOBS: readonly EllipticalLandBlob[] = [
  // North America
  { lat: 56, lon: -112, rLat: 15, rLon: 26 },
  { lat: 42, lon: -102, rLat: 13, rLon: 22 },
  { lat: 36, lon: -84, rLat: 10, rLon: 13 },
  { lat: 23, lon: -102, rLat: 9, rLon: 7, rot: -0.5 },
  { lat: 64, lon: -152, rLat: 6, rLon: 13 }, // Alaska
  { lat: 72, lon: -42, rLat: 9, rLon: 16 }, // Greenland
  { lat: 14, lon: -86, rLat: 5, rLon: 7, rot: -0.6 }, // Central America
  // South America
  { lat: 2, lon: -66, rLat: 11, rLon: 13 },
  { lat: -12, lon: -54, rLat: 14, rLon: 15 },
  { lat: -28, lon: -63, rLat: 13, rLon: 9 },
  { lat: -44, lon: -69, rLat: 10, rLon: 5 },
  // Europe
  { lat: 48, lon: 11, rLat: 9, rLon: 16 },
  { lat: 41, lon: -4, rLat: 4.5, rLon: 5.5 }, // Iberia
  { lat: 54, lon: -2, rLat: 4.5, rLon: 4.5 }, // UK/Ireland
  { lat: 62, lon: 16, rLat: 8, rLon: 9 }, // Scandinavia
  { lat: 43, lon: 13, rLat: 4.5, rLon: 3 }, // Italy
  { lat: 54, lon: 34, rLat: 10, rLon: 18 }, // Eastern Europe
  // Africa
  { lat: 24, lon: 8, rLat: 12, rLon: 22 },
  { lat: 14, lon: 24, rLat: 12, rLon: 20 },
  { lat: 0, lon: 24, rLat: 11, rLon: 14 },
  { lat: -15, lon: 25, rLat: 13, rLon: 11 },
  { lat: -28, lon: 24, rLat: 8, rLon: 8 },
  { lat: -19, lon: 47, rLat: 5.5, rLon: 3 }, // Madagascar
  // Middle East & Asia
  { lat: 25, lon: 45, rLat: 9, rLon: 10 }, // Arabia
  { lat: 39, lon: 36, rLat: 4.5, rLon: 9 }, // Anatolia
  { lat: 58, lon: 78, rLat: 14, rLon: 42 }, // Siberia / North Asia
  { lat: 62, lon: 128, rLat: 10, rLon: 28 }, // Far East Russia
  { lat: 40, lon: 68, rLat: 10, rLon: 18 }, // Central Asia
  { lat: 34, lon: 104, rLat: 14, rLon: 20 }, // China
  { lat: 22, lon: 79, rLat: 12, rLon: 9 }, // India
  { lat: 16, lon: 103, rLat: 9, rLon: 7 }, // Indochina / Vietnam / Thailand
  { lat: 36, lon: 139, rLat: 5.5, rLon: 3.5, rot: 0.5 }, // Japan
  { lat: 13, lon: 122, rLat: 5, rLon: 3 }, // Philippines
  { lat: -3, lon: 114, rLat: 5, rLon: 14 }, // Indonesia
  // Australia & NZ
  { lat: -25, lon: 134, rLat: 11, rLon: 17 },
  { lat: -42, lon: 173, rLat: 5, rLon: 3.5, rot: 0.5 },
];

function isLand(latDeg: number, lonDeg: number): boolean {
  for (let i = 0; i < LAND_BLOBS.length; i++) {
    const b = LAND_BLOBS[i];
    let dLon = lonDeg - b.lon;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    const dLat = latDeg - b.lat;
    let x = dLon;
    let y = dLat;
    if (b.rot) {
      const c = Math.cos(b.rot);
      const s = Math.sin(b.rot);
      x = dLon * c - dLat * s;
      y = dLon * s + dLat * c;
    }
    const nx = x / b.rLon;
    const ny = y / b.rLat;
    if (nx * nx + ny * ny <= 1.0) return true;
  }
  return false;
}

function latLonToVec3(latDeg: number, lonDeg: number, radius: number, out: THREE.Vector3): THREE.Vector3 {
  const lat = THREE.MathUtils.degToRad(latDeg);
  const lon = THREE.MathUtils.degToRad(lonDeg);
  const cosLat = Math.cos(lat);
  // Standard Three.js sphere: lon=0 faces +Z, lon=+90E faces +X
  out.set(
    radius * cosLat * Math.sin(lon),
    radius * Math.sin(lat),
    radius * cosLat * Math.cos(lon)
  );
  return out;
}

// ============================================================================
// 1. GLOBE ARMILLAIRE EN OR & CRISTAL (Default Luxury Centerpiece)
// ============================================================================

const GLOBE_CORE_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vObjPos;
  void main() {
    vObjPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GLOBE_CORE_FRAG = /* glsl */ `
  uniform vec3 uOceanDark;
  uniform vec3 uOceanRim;
  uniform vec3 uAccent;
  uniform float uTime;
  uniform float uSurvival;
  uniform float uLightMode;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vObjPos;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.5);

    // Subtle upper-left studio specular
    vec3 L = normalize(vec3(0.45, 0.7, 0.55));
    float diff = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 36.0) * (0.35 - uLightMode * 0.12);

    vec3 baseCol = mix(uOceanDark, uOceanRim, diff * 0.55);

    // Atmospheric Fresnel corona
    vec3 rimCol = mix(uAccent, vec3(0.95, 0.32, 0.14), uSurvival * 0.8);
    vec3 col = mix(baseCol, rimCol, fresnel * (0.78 - uLightMode * 0.25)) + vec3(1.0, 0.96, 0.88) * spec;

    // Dramatic ember fracture veins when survivalFactor > 0 (-60% -> -100% eclipse!)
    if (uSurvival > 0.02) {
      float n1 = noise(vObjPos * 5.2 + vec3(0.0, uTime * 0.15, 0.0));
      float n2 = noise(vObjPos * 10.5 - vec3(uTime * 0.12, 0.0, 0.0));
      float ridge = 1.0 - abs(n1 * 2.0 - 1.0);
      float crack = smoothstep(0.84 - uSurvival * 0.14, 0.98, ridge * (0.7 + 0.3 * n2));
      // Eclipse darkening of interior + molten copper fissures
      col = mix(col, vec3(0.05, 0.03, 0.04), uSurvival * 0.52 * (1.0 - fresnel));
      col += vec3(1.15, 0.36, 0.12) * crack * uSurvival * 1.4;
      col += vec3(1.0, 0.42, 0.14) * pow(fresnel, 1.6) * uSurvival * 0.95;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const GLOBE_DOTS_VERT = /* glsl */ `
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vPulse;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vPulse = 0.82 + 0.18 * sin(uTime * 1.8 + aPhase);
    gl_PointSize = 4.6 * uPixelRatio * (5.2 / max(-mvPos.z, 1.5));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GLOBE_DOTS_FRAG = /* glsl */ `
  uniform vec3 uDotColor;
  uniform float uOpacity;
  varying float vPulse;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.12, d) * vPulse * uOpacity;
    gl_FragColor = vec4(uDotColor * (0.95 + 0.25 * vPulse), a);
  }
`;

export function createArmillaryGlobeRig(): CenterpieceRig {
  const root = new THREE.Group();
  root.name = 'ArmillaryGlobeCenterpiece';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const GLOBE_R = 1.04;

  // Spinning planetary body group (rotates smoothly to face selected country!)
  const planetGroup = new THREE.Group();
  root.add(planetGroup);

  // 1. Optical Globe Core with atmospheric Fresnel & Eclipse cracks
  const coreGeo = trackGeo(new THREE.SphereGeometry(GLOBE_R, 64, 48));
  const coreMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: GLOBE_CORE_VERT,
      fragmentShader: GLOBE_CORE_FRAG,
      uniforms: {
        uOceanDark: { value: new THREE.Color('#09192D') },
        uOceanRim: { value: new THREE.Color('#143558') },
        uAccent: { value: new THREE.Color('#D4AF5F') },
        uTime: { value: 0 },
        uSurvival: { value: 0 },
        uLightMode: { value: 0 },
      },
      transparent: false,
    })
  );
  planetGroup.add(new THREE.Mesh(coreGeo, coreMat));

  // 2. Procedural Fibonacci Continent Dots (~2,400 crisp land points)
  const TOTAL_SAMPLES = 7800;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const landCoords: number[] = [];
  const landPhases: number[] = [];
  const tmpV = new THREE.Vector3();

  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const y = 1 - ((i + 0.5) / TOTAL_SAMPLES) * 2;
    const latDeg = THREE.MathUtils.radToDeg(Math.asin(y));
    const lonRad = ((i * goldenAngle) % (Math.PI * 2)) - Math.PI;
    const lonDeg = THREE.MathUtils.radToDeg(lonRad);
    if (isLand(latDeg, lonDeg)) {
      latLonToVec3(latDeg, lonDeg, GLOBE_R + 0.012, tmpV);
      landCoords.push(tmpV.x, tmpV.y, tmpV.z);
      landPhases.push(i * 0.13);
    }
  }

  const dotsGeo = trackGeo(new THREE.BufferGeometry());
  dotsGeo.setAttribute('position', new THREE.Float32BufferAttribute(landCoords, 3));
  dotsGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(landPhases, 1));

  const dotsMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: GLOBE_DOTS_VERT,
      fragmentShader: GLOBE_DOTS_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2) },
        uDotColor: { value: new THREE.Color('#F2D890') },
        uOpacity: { value: 0.92 },
      },
      transparent: true,
      depthWrite: false,
    })
  );
  const dotsMesh = new THREE.Points(dotsGeo, dotsMat);
  dotsMesh.renderOrder = 2;
  planetGroup.add(dotsMesh);

  // 3. Delicate Lat/Lon Wireframe Graticule on Globe Surface
  const graticuleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#D4AF5F'),
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  const meridianGeo = trackGeo(new THREE.TorusGeometry(GLOBE_R + 0.008, 0.0022, 6, 96));
  for (let m = 0; m < 6; m++) {
    const mesh = new THREE.Mesh(meridianGeo, graticuleMat);
    mesh.rotation.y = (m / 6) * Math.PI;
    planetGroup.add(mesh);
  }
  const latAngles = [-30, 0, 30];
  for (const deg of latAngles) {
    const rLat = Math.cos(THREE.MathUtils.degToRad(deg)) * (GLOBE_R + 0.008);
    const yLat = Math.sin(THREE.MathUtils.degToRad(deg)) * (GLOBE_R + 0.008);
    const latGeo = trackGeo(new THREE.TorusGeometry(rLat, deg === 0 ? 0.003 : 0.0018, 6, 96));
    const mesh = new THREE.Mesh(latGeo, graticuleMat);
    mesh.rotation.x = Math.PI * 0.5;
    mesh.position.y = yLat;
    planetGroup.add(mesh);
  }

  // 4. Active Country Target Beacon + Rising Light Spire (attached to planetGroup!)
  const beaconGroup = new THREE.Group();
  const beaconRingGeo = trackGeo(new THREE.RingGeometry(0.032, 0.052, 32));
  const beaconMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFF4D0'),
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const beaconRing = new THREE.Mesh(beaconRingGeo, beaconMat);
  beaconGroup.add(beaconRing);

  const spireGeo = trackGeo(new THREE.CylinderGeometry(0.003, 0.012, 0.28, 8));
  spireGeo.rotateX(Math.PI * 0.5);
  spireGeo.translate(0, 0, 0.14);
  const spireMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E8CE88'),
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );
  const spireMesh = new THREE.Mesh(spireGeo, spireMat);
  beaconGroup.add(spireMesh);
  planetGroup.add(beaconGroup);

  // 5. Outer Armillary Brass Cage (Fixed Sacred Outer Ring + Tilted Ecliptic Ring + Polar Axis)
  const cageMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E8CE88'),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const sacredCircleGeo = trackGeo(new THREE.TorusGeometry(1.36, 0.0085, 12, 160));
  const sacredCircle = new THREE.Mesh(sacredCircleGeo, cageMat);
  root.add(sacredCircle);

  const eclipticGeo = trackGeo(new THREE.TorusGeometry(1.24, 0.0055, 10, 128));
  const eclipticRing = new THREE.Mesh(eclipticGeo, cageMat);
  eclipticRing.rotation.set(Math.PI * 0.5 + 0.41, 0, 0.18);
  root.add(eclipticRing);

  const axisGeo = trackGeo(new THREE.CylinderGeometry(0.0035, 0.0035, 2.74, 8));
  const axisRod = new THREE.Mesh(axisGeo, cageMat);
  axisRod.rotation.z = -0.22;
  root.add(axisRod);

  // State for smooth country focus rotation
  let targetRotY = 0;
  let targetRotX = 0.22;
  let isLightTheme = false;
  const beaconPos = new THREE.Vector3();
  const beaconNormal = new THREE.Vector3();
  const forwardZ = new THREE.Vector3(0, 0, 1);

  const setTargetLatLon = (latDeg: number, lonDeg: number): void => {
    // Rotate planet so (latDeg, lonDeg) faces +Z camera nicely!
    targetRotY = -THREE.MathUtils.degToRad(lonDeg);
    targetRotX = THREE.MathUtils.clamp(THREE.MathUtils.degToRad(latDeg) * 0.65, -0.58, 0.58);
    latLonToVec3(latDeg, lonDeg, GLOBE_R + 0.02, beaconPos);
    beaconGroup.position.copy(beaconPos);
    beaconNormal.copy(beaconPos).normalize();
    beaconGroup.quaternion.setFromUnitVectors(forwardZ, beaconNormal);
  };

  setTargetLatLon(46.6, 2.2); // Start facing France/Europe

  const setTheme = (theme: ThemeMode): void => {
    isLightTheme = theme === 'light';
    if (isLightTheme) {
      (coreMat.uniforms.uOceanDark.value as THREE.Color).set('#C5D5E4');
      (coreMat.uniforms.uOceanRim.value as THREE.Color).set('#E4ECF3');
      coreMat.uniforms.uLightMode.value = 1.0;
      (dotsMat.uniforms.uDotColor.value as THREE.Color).set('#6E4D0D');
      dotsMat.uniforms.uOpacity.value = 0.98;
      graticuleMat.color.set('#6A5328');
      graticuleMat.opacity = 0.36;
      cageMat.color.set('#876115');
      cageMat.opacity = 0.9;
      beaconMat.color.set('#8A5B0B');
      spireMat.color.set('#9E6B12');
    } else {
      (coreMat.uniforms.uOceanDark.value as THREE.Color).set('#09192D');
      (coreMat.uniforms.uOceanRim.value as THREE.Color).set('#143558');
      coreMat.uniforms.uLightMode.value = 0.0;
      (dotsMat.uniforms.uDotColor.value as THREE.Color).set('#F2D890');
      dotsMat.uniforms.uOpacity.value = 0.92;
      graticuleMat.color.set('#D4AF5F');
      graticuleMat.opacity = 0.22;
      cageMat.color.set('#E8CE88');
      cageMat.opacity = 0.72;
      beaconMat.color.set('#FFF4D0');
      spireMat.color.set('#E8CE88');
    }
  };

  const update = (
    time: number,
    delta: number,
    moodIntensity: number,
    _moodScorePct: number,
    survivalFactor: number,
    accentColor: THREE.Color,
    _secondaryColor: THREE.Color,
    reducedMotion: boolean
  ): void => {
    const dt = Math.min(delta, 0.05);
    const alpha = 1 - Math.exp(-dt * 3.8);

    // Smooth shortest-angle rotation toward the selected country + gentle living drift
    let diffY = targetRotY - planetGroup.rotation.y;
    while (diffY > Math.PI) diffY -= Math.PI * 2;
    while (diffY < -Math.PI) diffY += Math.PI * 2;
    planetGroup.rotation.y += diffY * alpha;
    planetGroup.rotation.x = THREE.MathUtils.lerp(planetGroup.rotation.x, targetRotX, alpha);

    // Subtle levitation breath
    if (!reducedMotion) {
      root.position.y = Math.sin(time * 1.15) * 0.032;
      eclipticRing.rotation.z += dt * 0.065;
    }

    coreMat.uniforms.uTime.value = time;
    coreMat.uniforms.uSurvival.value = survivalFactor;
    (coreMat.uniforms.uAccent.value as THREE.Color).copy(accentColor);

    dotsMat.uniforms.uTime.value = time;
    if (!isLightTheme) {
      (dotsMat.uniforms.uDotColor.value as THREE.Color)
        .set('#F2D890')
        .lerp(accentColor, 0.32 + survivalFactor * 0.45);
    }

    // Pulsing target beacon
    const pulse = 1 + Math.sin(time * 3.6) * 0.24;
    beaconRing.scale.setScalar(pulse);
    spireMesh.scale.set(1, 1, 0.85 + Math.max(0, moodIntensity) * 0.45);
  };

  const dispose = (): void => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return { root, setTargetLatLon, setTheme, update, dispose };
}

// ============================================================================
// 2. NOYAU D'OR LIQUIDE QUI S'EFFRITE (Liquid Gold Erosion Core)
// ============================================================================

const GOLD_CORE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uErosion;
  uniform float uProsper;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vPos;
  varying float vDisp;

  float gyroid(vec3 p) {
    return dot(sin(p), cos(p.yzx));
  }

  void main() {
    float g1 = gyroid(position * 3.4 + vec3(uTime * 0.55, -uTime * 0.4, uTime * 0.3));
    float g2 = gyroid(position * 7.8 - vec3(uTime * 0.8, uTime * 0.6, 0.0));

    // Smooth liquid gold undulation in prosperity; jagged carved erosion pits in loss!
    float smoothWave = g1 * (0.045 + uProsper * 0.03);
    float carve = -abs(g2) * uErosion * 0.14;
    float disp = smoothWave + carve;

    vDisp = disp;
    vec3 displaced = position + normal * disp;
    vPos = displaced;

    // Approximate perturbed normal
    vec3 nMod = normalize(normal + vec3(g2 * 0.18 * (0.25 + uErosion), g1 * 0.14, g2 * 0.15));
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    vNormal = normalize(normalMatrix * nMod);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GOLD_CORE_FRAG = /* glsl */ `
  uniform vec3 uGoldLight;
  uniform vec3 uGoldMid;
  uniform vec3 uGoldDark;
  uniform vec3 uAccent;
  uniform float uErosion;
  uniform float uSurvival;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec3 vPos;
  varying float vDisp;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.4);

    vec3 L1 = normalize(vec3(0.55, 0.78, 0.52));
    vec3 L2 = normalize(vec3(-0.6, -0.35, 0.5));
    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    vec3 H1 = normalize(L1 + V);
    float spec = pow(max(dot(N, H1), 0.0), 48.0);

    // Rich 24k molten gold shading
    vec3 goldCol = mix(uGoldDark, uGoldMid, diff1 * 0.85 + diff2 * 0.25);
    goldCol = mix(goldCol, uGoldLight, clamp(spec * 1.1 + fresnel * 0.65, 0.0, 1.0));

    // When eroded, deep crevices oxidize into dark volcanic bronze while glowing embers crackle
    float pitMask = smoothstep(-0.01, -0.09, vDisp) * uErosion;
    vec3 oxidized = vec3(0.12, 0.07, 0.06);
    vec3 ember = vec3(1.25, 0.34, 0.12) * (0.7 + 0.3 * sin(uTime * 5.0 + vPos.y * 8.0));

    vec3 col = mix(goldCol, oxidized, pitMask * 0.82);
    col += ember * smoothstep(0.35, 0.92, pitMask) * (0.65 + uSurvival * 1.15);

    // Subtle mood-tinted Fresnel aura
    col += uAccent * fresnel * 0.35;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createLiquidGoldCoreRig(): CenterpieceRig {
  const root = new THREE.Group();
  root.name = 'LiquidGoldCoreCenterpiece';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Sculptural Molten Gold Sphere (high-subdivision icosahedron for smooth vertex erosion)
  const coreGeo = trackGeo(new THREE.IcosahedronGeometry(0.88, 5));
  const coreMat = trackMat(
    new THREE.ShaderMaterial({
      vertexShader: GOLD_CORE_VERT,
      fragmentShader: GOLD_CORE_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uErosion: { value: 0 },
        uProsper: { value: 0.5 },
        uSurvival: { value: 0 },
        uGoldLight: { value: new THREE.Color('#FFF2C2') },
        uGoldMid: { value: new THREE.Color('#D8AE52') },
        uGoldDark: { value: new THREE.Color('#5A3F10') },
        uAccent: { value: new THREE.Color('#D4AF5F') },
      },
    })
  );
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  root.add(coreMesh);

  // 2. Two Precision Brushed-Gold Gyroscope Containment Rings
  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E8CE88'),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  const ring1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.22, 0.007, 10, 140)), ringMat);
  const ring2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.36, 0.005, 10, 140)), ringMat);
  ring1.rotation.set(0.55, 0.25, 0);
  ring2.rotation.set(-0.48, 0.65, 0.3);
  root.add(ring1);
  root.add(ring2);

  // 3. 320 Eroding Gold Dust Particles peeling off when purchasing power drops!
  const DUST_N = 320;
  const baseDirs = new Float32Array(DUST_N * 3);
  const dustPositions = new Float32Array(DUST_N * 3);
  const dustPhases = new Float32Array(DUST_N);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < DUST_N; i++) {
    const y = 1 - ((i + 0.5) / DUST_N) * 2;
    const rad = Math.sqrt(Math.max(0.01, 1 - y * y));
    const th = i * goldenAngle;
    const x = Math.cos(th) * rad;
    const z = Math.sin(th) * rad;
    baseDirs[i * 3] = x;
    baseDirs[i * 3 + 1] = y;
    baseDirs[i * 3 + 2] = z;
    dustPositions[i * 3] = x * 0.9;
    dustPositions[i * 3 + 1] = y * 0.9;
    dustPositions[i * 3 + 2] = z * 0.9;
    dustPhases[i] = (i * 0.37) % 1;
  }

  const dustGeo = trackGeo(new THREE.BufferGeometry());
  const dustPosAttr = new THREE.BufferAttribute(dustPositions, 3);
  dustPosAttr.setUsage(THREE.DynamicDrawUsage);
  dustGeo.setAttribute('position', dustPosAttr);

  const dustMat = trackMat(
    new THREE.PointsMaterial({
      color: new THREE.Color('#E8C46A'),
      size: 0.032,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    })
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  root.add(dustPoints);

  const setTheme = (theme: ThemeMode): void => {
    if (theme === 'light') {
      ringMat.color.set('#9C7422');
      ringMat.opacity = 0.85;
      dustMat.color.set('#A87618');
    } else {
      ringMat.color.set('#E8CE88');
      ringMat.opacity = 0.72;
      dustMat.color.set('#E8C46A');
    }
  };

  let smoothErosion = 0;

  const update = (
    time: number,
    delta: number,
    moodIntensity: number,
    _moodScorePct: number,
    survivalFactor: number,
    accentColor: THREE.Color,
    _secondaryColor: THREE.Color,
    reducedMotion: boolean
  ): void => {
    const dt = Math.min(delta, 0.05);
    const targetErosion = THREE.MathUtils.clamp(-moodIntensity, 0, 1);
    smoothErosion = THREE.MathUtils.lerp(smoothErosion, targetErosion, 1 - Math.exp(-dt * 4));
    const prosper = THREE.MathUtils.clamp(moodIntensity, 0, 1);

    coreMat.uniforms.uTime.value = time;
    coreMat.uniforms.uErosion.value = smoothErosion;
    coreMat.uniforms.uProsper.value = prosper;
    coreMat.uniforms.uSurvival.value = survivalFactor;
    (coreMat.uniforms.uAccent.value as THREE.Color).copy(accentColor);

    // Shrink slightly under severe inflation erosion, expand warmly in prosperity
    const targetScale = 1.0 + prosper * 0.09 - smoothErosion * 0.18;
    coreMesh.scale.setScalar(THREE.MathUtils.lerp(coreMesh.scale.x, targetScale, 1 - Math.exp(-dt * 4)));

    if (!reducedMotion) {
      coreMesh.rotation.y += dt * (0.24 + prosper * 0.12);
      ring1.rotation.x += dt * 0.22;
      ring1.rotation.y += dt * 0.14;
      ring2.rotation.y -= dt * 0.18;
      ring2.rotation.z += dt * 0.11;
      root.position.y = Math.sin(time * 1.25) * 0.036;
    }

    // Animate gold dust shedding outward proportional to erosion!
    const shedSpan = 0.12 + smoothErosion * 0.85;
    for (let i = 0; i < DUST_N; i++) {
      const cycle = (dustPhases[i] + time * (0.14 + smoothErosion * 0.24)) % 1;
      const r = 0.86 + cycle * shedSpan;
      const bx = baseDirs[i * 3];
      const by = baseDirs[i * 3 + 1];
      const bz = baseDirs[i * 3 + 2];
      // Slight upward thermal drift when eroding
      dustPositions[i * 3] = bx * r;
      dustPositions[i * 3 + 1] = by * r + cycle * smoothErosion * 0.28;
      dustPositions[i * 3 + 2] = bz * r;
    }
    dustPosAttr.needsUpdate = true;
    dustMat.opacity = 0.28 + smoothErosion * 0.65;
  };

  const dispose = (): void => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return {
    root,
    setTargetLatLon: () => {},
    setTheme,
    update,
    dispose,
  };
}
