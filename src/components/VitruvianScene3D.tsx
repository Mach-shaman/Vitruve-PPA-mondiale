import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';
import type {
  CameraPreset,
  CatalogScope,
  MoodDescriptor,
  RankedCurrency,
  ThemeMode,
} from '../types/ppa';
import { getDisplayCode } from '../utils/ppaCalculations';
import {
  getCountryTaxTransparency,
  getCrsShortBadge,
  getFatcaShortBadge,
} from '../data/taxTransparency';
import {
  createArmillaryGlobeRig,
  type CenterpieceRig,
} from '../three/centerpieceBuilder';
import { createNeuralNetwork } from '../three/neuralNetworkBuilder';
import type { NeuralNetworkRig } from '../three/neuralNetworkBuilder';
import { BLUEPRINT_GRID_FRAGMENT, BLUEPRINT_GRID_VERTEX } from '../three/starlightShaders';

export interface VitruvianScene3DProps {
  mood: MoodDescriptor;
  moodScorePct: number;
  survivalFactor: number;
  theme: ThemeMode;
  focusLatLon: readonly [lat: number, lon: number];
  currencies: RankedCurrency[];
  catalogScope: CatalogScope;
  selectedCountryCode: string | null;
  onSelectCountry: (countryCode: string) => void;
  onHoverNeuron?: () => void;
  onOrbitMotion?: (angularSpeed: number, azimuthRad: number, moodIntensity: number) => void;
  refAmount: number;
  refSymbol: string;
  cameraPreset: CameraPreset;
}

interface CameraPresetConfig {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  fov: number;
}

const CAMERA_PRESETS: Record<CameraPreset, CameraPresetConfig> = {
  vitruve: {
    position: [0.0, 0.04, 4.75],
    target: [0, 0, 0],
    fov: 40,
  },
  neurones: {
    position: [3.15, 1.75, 6.15],
    target: [0, 0, 0],
    fov: 48,
  },
  visage: {
    position: [0.12, 0.14, 2.85],
    target: [0, 0, 0],
    fov: 34,
  },
};

function formatSignedPct(value: number): string {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1).replace('.', ',')} %`;
}

function getBadgeToneClass(pct: number): string {
  if (pct >= 10) return 'text-emerald-300 border-emerald-400/35 bg-emerald-500/15';
  if (pct <= -10) return 'text-rose-300 border-rose-400/35 bg-rose-500/15';
  return 'text-[#E8C97A] border-[#D4AF5F]/35 bg-[#D4AF5F]/15';
}

export function VitruvianScene3D({
  mood,
  moodScorePct,
  survivalFactor,
  theme,
  focusLatLon,
  currencies,
  catalogScope,
  selectedCountryCode,
  onSelectCountry,
  onHoverNeuron,
  onOrbitMotion,
  refAmount,
  refSymbol,
  cameraPreset,
}: VitruvianScene3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const [hoveredCurrency, setHoveredCurrency] = useState<RankedCurrency | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Live reactive refs so the 60fps Three.js loop reads fresh props without recreating WebGL context
  const moodRef = useRef<MoodDescriptor>(mood);
  moodRef.current = mood;

  const survivalRef = useRef<number>(survivalFactor);
  survivalRef.current = survivalFactor;

  const growthRef = useRef<number>(moodScorePct);
  growthRef.current = moodScorePct;

  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  const focusLatLonRef = useRef<readonly [number, number]>(focusLatLon);
  focusLatLonRef.current = focusLatLon;

  const onSelectCountryRef = useRef<(countryCode: string) => void>(onSelectCountry);
  onSelectCountryRef.current = onSelectCountry;

  const onHoverNeuronRef = useRef<(() => void) | undefined>(onHoverNeuron);
  onHoverNeuronRef.current = onHoverNeuron;

  const onOrbitMotionRef = useRef<
    ((angularSpeed: number, azimuthRad: number, moodIntensity: number) => void) | undefined
  >(onOrbitMotion);
  onOrbitMotionRef.current = onOrbitMotion;

  const currenciesRef = useRef<RankedCurrency[]>(currencies);
  currenciesRef.current = currencies;

  const selectedCodeRef = useRef<string | null>(selectedCountryCode);
  selectedCodeRef.current = selectedCountryCode;

  // Imperative handles exposed to preset, theme & currency sync effects
  const globeRef = useRef<CenterpieceRig | null>(null);
  const neuralRef = useRef<NeuralNetworkRig | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const bloomPassRef = useRef<UnrealBloomPass | null>(null);
  const blueprintMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const dustMatRef = useRef<THREE.PointsMaterial | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const reducedMotionRef = useRef<boolean>(false);

  // Sync Globe target country lat/lon smoothly
  useEffect(() => {
    globeRef.current?.setTargetLatLon(focusLatLon[0], focusLatLon[1]);
  }, [focusLatLon]);

  // Sync Day / Night Theme cleanly into Three.js scene, lighting, bloom & rigs
  useEffect(() => {
    const isLight = theme === 'light';
    const scene = sceneRef.current;
    if (scene) {
      const bgHex = isLight ? '#EFEAE0' : '#0B1E33';
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, isLight ? 0.022 : 0.036);
    }
    if (bloomPassRef.current) {
      bloomPassRef.current.strength = isLight ? 0.10 : 0.42;
      bloomPassRef.current.threshold = isLight ? 0.94 : 0.88;
    }
    if (blueprintMatRef.current) {
      (blueprintMatRef.current.uniforms.uGridColor.value as THREE.Color).set(
        isLight ? '#B8A582' : '#1D466E'
      );
    }
    if (dustMatRef.current) {
      dustMatRef.current.blending = isLight ? THREE.NormalBlending : THREE.AdditiveBlending;
      dustMatRef.current.opacity = isLight ? 0.42 : 0.34;
      dustMatRef.current.needsUpdate = true;
    }
    neuralRef.current?.setTheme(theme);
    globeRef.current?.setTheme(theme);
  }, [theme]);

  // Sync currency data & selection state into the 3D neural hubs cleanly
  useEffect(() => {
    neuralRef.current?.syncCurrencies(currencies, selectedCountryCode);
  }, [currencies, selectedCountryCode]);

  // Smooth GSAP camera choreography when cameraPreset changes
  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const preset = CAMERA_PRESETS[cameraPreset];
    const duration = reducedMotionRef.current ? 0.01 : 1.35;

    gsap.killTweensOf(camera.position);
    gsap.killTweensOf(controls.target);
    gsap.killTweensOf(camera);

    gsap.to(camera.position, {
      x: preset.position[0],
      y: preset.position[1],
      z: preset.position[2],
      duration,
      ease: 'power3.inOut',
      overwrite: true,
    });

    gsap.to(controls.target, {
      x: preset.target[0],
      y: preset.target[1],
      z: preset.target[2],
      duration,
      ease: 'power3.inOut',
      overwrite: true,
      onUpdate: () => {
        controls.update();
      },
    });

    gsap.to(camera, {
      fov: preset.fov,
      duration,
      ease: 'power3.inOut',
      overwrite: true,
      onUpdate: () => {
        camera.updateProjectionMatrix();
      },
    });
  }, [cameraPreset]);

  // Mount pure Three.js engine once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = motionQuery.matches;

    const initialWidth = Math.max(container.clientWidth, 1);
    const initialHeight = Math.max(container.clientHeight, 1);

    // 1. Renderer — antialias strictly enabled at construction
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL indisponible sur cet appareil.');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialWidth, initialHeight, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    // 2. Scene & Studio Environment (Night: Prussian Midnight-Blueprint · Day: Ivory Architectural Atelier)
    const scene = new THREE.Scene();
    const initLight = themeRef.current === 'light';
    const initBg = initLight ? '#EFEAE0' : '#0B1E33';
    scene.background = new THREE.Color(initBg);
    scene.fog = new THREE.FogExp2(initBg, initLight ? 0.022 : 0.036);
    sceneRef.current = scene;

    let pmrem: THREE.PMREMGenerator | null = null;
    let roomEnv: RoomEnvironment | null = null;
    let envRT: THREE.WebGLRenderTarget | null = null;
    try {
      pmrem = new THREE.PMREMGenerator(renderer);
      roomEnv = new RoomEnvironment();
      envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.42;
    } catch {
      // Graceful fallback to direct studio lighting if PMREM fails
    }

    // 3. Camera & Controls
    const computeResponsiveZoom = (w: number, h: number): number => {
      const aspect = w / Math.max(h, 1);
      // Keep the entire globe + outer golden armillary rings framed horizontally as the stage narrows
      return Math.max(0.26, Math.min(1, aspect / 1.18));
    };

    const startPreset = CAMERA_PRESETS.vitruve;
    const camera = new THREE.PerspectiveCamera(startPreset.fov, initialWidth / initialHeight, 0.1, 60);
    camera.position.set(startPreset.position[0], startPreset.position[1], startPreset.position[2]);
    camera.zoom = computeResponsiveZoom(initialWidth, initialHeight);
    camera.updateProjectionMatrix();
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(startPreset.target[0], startPreset.target[1], startPreset.target[2]);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.enablePan = false;
    controls.minDistance = 3.8;
    controls.maxDistance = 9.5;
    controls.minPolarAngle = Math.PI * 0.18;
    controls.maxPolarAngle = Math.PI * 0.82;
    controls.autoRotate = !reducedMotionRef.current;
    controls.autoRotateSpeed = 0.14;
    controls.update();
    controlsRef.current = controls;

    // 4. Museum-Grade Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#DFCFAF', '#111622', 0.62);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFE8BD', 2.25);
    keyLight.position.set(3.6, 4.4, 4.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#6A9ED6', 1.25);
    rimLight.position.set(-4.2, 2.1, -3.6);
    scene.add(rimLight);

    const underFill = new THREE.DirectionalLight('#C89E4F', 0.55);
    underFill.position.set(0.4, -3.5, 2.2);
    scene.add(underFill);

    const coreMoodLight = new THREE.PointLight('#D4AF5F', 2.4, 7.5, 1.6);
    coreMoodLight.position.set(0, 0.25, 0.75);
    scene.add(coreMoodLight);

    // 5. Scene Pivot (smooth subtle pointer parallax without conflicting with OrbitControls)
    const scenePivot = new THREE.Group();
    scene.add(scenePivot);

    const globeRig = createArmillaryGlobeRig();
    globeRig.setTargetLatLon(focusLatLonRef.current[0], focusLatLonRef.current[1]);
    globeRig.setTheme(themeRef.current);
    scenePivot.add(globeRig.root);
    globeRef.current = globeRig;

    const neuralNetwork = createNeuralNetwork();
    neuralNetwork.syncCurrencies(currenciesRef.current, selectedCodeRef.current);
    neuralNetwork.setTheme(themeRef.current);
    scenePivot.add(neuralNetwork.group);
    neuralRef.current = neuralNetwork;

    // 6. Distant Atmospheric Golden Stardust Motes
    const DUST_COUNT = 150;
    const dustPositions = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      const u = Math.sin(i * 91.3 + 17.1) * 43758.5453;
      const v = Math.sin(i * 143.7 + 43.9) * 43758.5453;
      const w = Math.sin(i * 211.1 + 79.3) * 43758.5453;
      const r1 = u - Math.floor(u);
      const r2 = v - Math.floor(v);
      const r3 = w - Math.floor(w);
      const theta = r1 * Math.PI * 2;
      const phi = Math.acos(2 * r2 - 1);
      const radius = 4.4 + r3 * 4.2;
      dustPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      dustPositions[i * 3 + 1] = radius * Math.cos(phi) * 0.78;
      dustPositions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: new THREE.Color(initLight ? '#9E7828' : '#D4AF5F'),
      size: 0.028,
      transparent: true,
      opacity: initLight ? 0.42 : 0.34,
      blending: initLight ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: false,
    });
    dustMatRef.current = dustMat;
    const stardust = new THREE.Points(dustGeo, dustMat);
    scene.add(stardust);

    // 6B. Subtle Radial-Faded Architectural Blueprint Grid Backdrop
    const blueprintGridGeo = new THREE.PlaneGeometry(9.6, 9.6);
    const blueprintGridMat = new THREE.ShaderMaterial({
      vertexShader: BLUEPRINT_GRID_VERTEX,
      fragmentShader: BLUEPRINT_GRID_FRAGMENT,
      uniforms: {
        uGridColor: { value: new THREE.Color(initLight ? '#B8A582' : '#1D466E') },
        uOpacity: { value: 0.22 },
        uGridStep: { value: 0.28 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    blueprintMatRef.current = blueprintGridMat;
    const blueprintGridMesh = new THREE.Mesh(blueprintGridGeo, blueprintGridMat);
    blueprintGridMesh.position.set(0, 0, -2.35);
    blueprintGridMesh.renderOrder = -2;
    scene.add(blueprintGridMesh);
    const gridBackDir = new THREE.Vector3();

    // 7. Post-Processing Pipeline (Selective Golden Contour Bloom + OutputPass, with Direct Fallback)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let outputPass: OutputPass | null = null;
    try {
      composer = new EffectComposer(renderer);
      composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      composer.setSize(initialWidth, initialHeight);
      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(initialWidth, initialHeight),
        initLight ? 0.10 : 0.42,
        0.46,
        initLight ? 0.94 : 0.88
      );
      bloomPassRef.current = bloomPass;
      composer.addPass(bloomPass);

      outputPass = new OutputPass();
      composer.addPass(outputPass);
    } catch {
      composer = null;
      bloomPass = null;
      outputPass = null;
    }

    // 8. Pointer Parallax, Raycasting & Click Selection
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(99, 99);
    const pointerTargetParallax = new THREE.Vector2(0, 0);
    const pointerCurrentParallax = new THREE.Vector2(0, 0);
    const zeroParallax = new THREE.Vector2(0, 0);
    let isPointerInside = false;
    let isDragging = false;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let activeHoverCode: string | null = null;
    const hoveredWorldPos = new THREE.Vector3();
    let hasHoveredWorldPos = false;
    const projectedPos = new THREE.Vector3();

    const updatePointerFromEvent = (ev: PointerEvent): void => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      pointerNdc.set(nx, ny);
      pointerTargetParallax.set(nx, ny);
    };

    const handlePointerDown = (ev: PointerEvent): void => {
      pointerDownX = ev.clientX;
      pointerDownY = ev.clientY;
      isDragging = true;
      controls.autoRotate = false;
      updatePointerFromEvent(ev);
    };

    const handlePointerMove = (ev: PointerEvent): void => {
      isPointerInside = true;
      updatePointerFromEvent(ev);
    };

    const handlePointerUp = (ev: PointerEvent): void => {
      const travel = Math.hypot(ev.clientX - pointerDownX, ev.clientY - pointerDownY);
      isDragging = false;
      updatePointerFromEvent(ev);

      if (travel < 6) {
        raycaster.setFromCamera(pointerNdc, camera);
        const hit = neuralNetwork.pickCurrency(raycaster);
        if (hit) {
          onSelectCountryRef.current(hit.countryCode);
        }
      }

      if (!reducedMotionRef.current && !activeHoverCode) {
        controls.autoRotate = true;
      }
    };

    const handlePointerLeave = (): void => {
      isPointerInside = false;
      isDragging = false;
      pointerNdc.set(99, 99);
      pointerTargetParallax.set(0, 0);
      hasHoveredWorldPos = false;
      if (activeHoverCode !== null) {
        activeHoverCode = null;
        setHoveredCurrency(null);
      }
      renderer.domElement.style.cursor = 'grab';
      if (!reducedMotionRef.current) {
        controls.autoRotate = true;
      }
    };

    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    const handleMotionChange = (ev: MediaQueryListEvent): void => {
      reducedMotionRef.current = ev.matches;
      controls.autoRotate = !ev.matches && !isDragging && !activeHoverCode;
    };
    motionQuery.addEventListener('change', handleMotionChange);

    // 9. ResizeObserver + live frame sync for butter-smooth 60fps drag resizing
    let containerWidth = initialWidth;
    let containerHeight = initialHeight;

    const syncRendererSize = (w: number, h: number): void => {
      if (w === containerWidth && h === containerHeight) return;
      containerWidth = w;
      containerHeight = h;

      camera.aspect = w / h;
      camera.zoom = computeResponsiveZoom(w, h);
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);

      if (composer) {
        composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        composer.setSize(w, h);
      }
      if (bloomPass) {
        bloomPass.resolution.set(w, h);
      }
    };

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 1);
      const h = Math.max(Math.floor(entry.contentRect.height), 1);
      syncRendererSize(w, h);
    });
    resizeObserver.observe(container);

    // 10. Main 60fps Animation Loop
    let rafId = 0;
    let lastNow = performance.now();
    let elapsed = 0;
    const accentColor = new THREE.Color(moodRef.current.accentHex);
    const secondaryColor = new THREE.Color(moodRef.current.secondaryHex);
    const targetAccent = new THREE.Color();
    const targetSecondary = new THREE.Color();

    let prevAzimuth = controls.getAzimuthalAngle();
    let prevPolar = controls.getPolarAngle();
    let smoothedAngularSpeed = 0;

    const animate = (now: number): void => {
      rafId = window.requestAnimationFrame(animate);

      // Sync size immediately during pointer drag so planet scales with zero frame lag
      const liveW = Math.max(container.clientWidth, 1);
      const liveH = Math.max(container.clientHeight, 1);
      if (liveW !== containerWidth || liveH !== containerHeight) {
        syncRendererSize(liveW, liveH);
      }

      const rawDelta = (now - lastNow) * 0.001;
      lastNow = now;
      const delta = Math.min(Math.max(rawDelta, 0.001), 0.05);
      elapsed += delta;

      const currentMood = moodRef.current;
      const currentSurvival = survivalRef.current;
      const isReduced = reducedMotionRef.current;

      targetAccent.set(currentMood.accentHex);
      targetSecondary.set(currentMood.secondaryHex);
      const colorAlpha = 1 - Math.exp(-delta * 4.5);
      accentColor.lerp(targetAccent, colorAlpha);
      secondaryColor.lerp(targetSecondary, colorAlpha);

      // Update Armillary Globe + Celestial Astrolabe Network
      globeRig.update(
        elapsed,
        delta,
        currentMood.intensity,
        growthRef.current,
        currentSurvival,
        accentColor,
        secondaryColor,
        isReduced
      );
      neuralNetwork.update(elapsed, delta, currentMood.intensity, accentColor, secondaryColor, isReduced);

      // Mood-tinted studio core light & subtle stardust drift
      coreMoodLight.color.copy(accentColor);
      coreMoodLight.intensity = 2.1 + Math.abs(currentMood.intensity) * 0.85;
      if (themeRef.current === 'light') {
        dustMat.color.set('#966D19');
      } else {
        dustMat.color.copy(accentColor);
      }
      if (!isReduced) {
        stardust.rotation.y = elapsed * 0.018;
      }

      // Smooth pointer parallax on scenePivot
      const parallaxAlpha = 1 - Math.exp(-delta * 5.0);
      pointerCurrentParallax.lerp(isReduced ? zeroParallax : pointerTargetParallax, parallaxAlpha);
      scenePivot.rotation.y = pointerCurrentParallax.x * 0.085;
      scenePivot.rotation.x = -pointerCurrentParallax.y * 0.055;

      controls.update();

      // Keep architectural blueprint grid cleanly behind the sculpture across all 360° orbit angles
      gridBackDir.copy(camera.position).sub(controls.target).normalize();
      blueprintGridMesh.position.copy(controls.target).addScaledVector(gridBackDir, -2.45);
      blueprintGridMesh.lookAt(camera.position);
      blueprintGridMat.uniforms.uOpacity.value = 0.22 * (1 - currentSurvival * 0.85);

      // Measure real-time interactive orbit rotation velocity for immersive 3D spatial rotation audio
      const curAzimuth = controls.getAzimuthalAngle();
      const curPolar = controls.getPolarAngle();
      let dAz = curAzimuth - prevAzimuth;
      if (dAz > Math.PI) dAz -= Math.PI * 2;
      if (dAz < -Math.PI) dAz += Math.PI * 2;
      const dPol = curPolar - prevPolar;
      prevAzimuth = curAzimuth;
      prevPolar = curPolar;

      // Only trigger orbital rotation audio on user-driven drag/momentum (exclude gentle idle autoRotate)
      const rawSpinSpeed = Math.hypot(dAz, dPol) / delta;
      const userSpin = isDragging || rawSpinSpeed > 0.28 ? rawSpinSpeed : 0;
      smoothedAngularSpeed = THREE.MathUtils.lerp(
        smoothedAngularSpeed,
        userSpin,
        1 - Math.exp(-delta * 10)
      );
      onOrbitMotionRef.current?.(smoothedAngularSpeed, curAzimuth, currentMood.intensity);

      // Raycast currency hub nodes when pointer is over the canvas and not dragging
      if (isPointerInside && !isDragging) {
        raycaster.setFromCamera(pointerNdc, camera);
        const hit = neuralNetwork.pickCurrency(raycaster);
        if (hit && hit.currency) {
          hoveredWorldPos.copy(hit.worldPosition);
          hasHoveredWorldPos = true;
          renderer.domElement.style.cursor = 'pointer';
          controls.autoRotate = false;
          if (activeHoverCode !== hit.countryCode) {
            activeHoverCode = hit.countryCode;
            setHoveredCurrency(hit.currency);
            onHoverNeuronRef.current?.();
          }
        } else {
          hasHoveredWorldPos = false;
          renderer.domElement.style.cursor = 'grab';
          if (activeHoverCode !== null) {
            activeHoverCode = null;
            setHoveredCurrency(null);
            if (!isReduced) {
              controls.autoRotate = true;
            }
          }
        }
      } else if (isDragging) {
        renderer.domElement.style.cursor = 'grabbing';
      }

      // Project hovered 3D hub coordinate into smooth screen-space tooltip positioning
      if (hasHoveredWorldPos && tooltipRef.current) {
        projectedPos.copy(hoveredWorldPos).project(camera);
        if (projectedPos.z < 1) {
          const sx = (projectedPos.x * 0.5 + 0.5) * containerWidth;
          const sy = (-projectedPos.y * 0.5 + 0.5) * containerHeight;
          const clampedX = THREE.MathUtils.clamp(sx, 118, Math.max(118, containerWidth - 118));
          const clampedY = THREE.MathUtils.clamp(sy - 26, 62, Math.max(62, containerHeight - 30));
          tooltipRef.current.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -100%)`;
          tooltipRef.current.style.opacity = '1';
        } else {
          tooltipRef.current.style.opacity = '0';
        }
      }

      // Render frame (Post-processing Bloom or graceful direct fallback)
      if (composer) {
        try {
          composer.render();
        } catch {
          composer = null;
          renderer.render(scene, camera);
        }
      } else {
        renderer.render(scene, camera);
      }
    };

    rafId = window.requestAnimationFrame(animate);

    // 11. Complete Memory & Listener Disposal on Unmount
    return () => {
      window.cancelAnimationFrame(rafId);
      gsap.killTweensOf(camera.position);
      gsap.killTweensOf(controls.target);
      gsap.killTweensOf(camera);

      resizeObserver.disconnect();
      motionQuery.removeEventListener('change', handleMotionChange);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);

      globeRig.dispose();
      neuralNetwork.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      blueprintGridGeo.dispose();
      blueprintGridMat.dispose();

      controls.dispose();
      bloomPass?.dispose();
      outputPass?.dispose();
      composer?.dispose();
      envRT?.dispose();
      roomEnv?.dispose();
      pmrem?.dispose();
      renderer.dispose();

      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }

      globeRef.current = null;
      neuralRef.current = null;
      sceneRef.current = null;
      bloomPassRef.current = null;
      blueprintMatRef.current = null;
      dustMatRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, []);

  if (webglError) {
    return (
      <div className="relative flex h-full w-full items-center justify-center bg-[#0A0D12] text-center text-[#F3EFE6]/70">
        <div className="max-w-sm rounded-2xl border border-[#D4AF5F]/20 bg-[#121620]/80 px-6 py-5 backdrop-blur-md">
          <p className="font-display text-lg font-semibold text-[#E8C97A]">Scène 3D Vitruve</p>
          <p className="mt-1 text-sm text-[#9AA5B4]">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 overflow-hidden select-none bg-[#0B1E33]"
      role="img"
      aria-label={`Homme de Vitruve 3D en état ${mood.labelFr} (${formatSignedPct(moodScorePct)} de pouvoir d'achat comparé) entouré d'un réseau neuronal de devises interactif`}
    >
      {/* Subtle radial vignette preserving architectural depth (adapts to Day / Night) */}
      <div
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background:
            theme === 'light'
              ? 'radial-gradient(circle at 50% 48%, transparent 58%, rgba(168, 148, 114, 0.14) 86%, rgba(130, 112, 82, 0.24) 100%)'
              : 'radial-gradient(circle at 50% 48%, transparent 56%, rgba(6, 16, 28, 0.24) 82%, rgba(4, 11, 20, 0.56) 100%)',
        }}
      />

      {/* Sleek floating 3D tooltip when hovering a currency neuron */}
      <div
        ref={tooltipRef}
        className="pointer-events-none absolute left-0 top-0 z-20 will-change-transform transition-opacity duration-150"
        style={{ opacity: hoveredCurrency ? 1 : 0 }}
      >
        {hoveredCurrency && (
          <div className="min-w-[186px] rounded-xl border border-[#D4AF5F]/30 bg-[#0D1119]/88 px-3.5 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.55)] backdrop-blur-xl">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-xs font-semibold tracking-wider text-[#E8C97A]">
                  {getDisplayCode(hoveredCurrency, catalogScope)}
                </span>
                <span className="text-xs text-[#9AA5B4]">{hoveredCurrency.currencyCode}</span>
              </div>
              <span
                className={`rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${getBadgeToneClass(
                  hoveredCurrency.pouvoirDeViePct
                )}`}
              >
                {formatSignedPct(hoveredCurrency.pouvoirDeViePct)}
              </span>
            </div>
            <p className="mt-1 truncate text-xs font-medium text-[#F3EFE6]/90">
              {hoveredCurrency.countryNameFr}
            </p>
            {hoveredCurrency.countryCode !== 'BTC' && (() => {
              const tax = getCountryTaxTransparency(hoveredCurrency.countryCode);
              return (
                <div className="mt-1 flex items-center gap-1">
                  <span className="rounded bg-[#4F8FF7]/16 px-1.5 py-0.5 font-mono text-[10px] text-[#8AB8FF]">
                    {getCrsShortBadge(tax.crs, hoveredCurrency.countryCode)}
                  </span>
                  <span className="rounded bg-[#D4AF5F]/16 px-1.5 py-0.5 font-mono text-[10px] text-[#E8C97A]">
                    {getFatcaShortBadge(tax.fatca)}
                  </span>
                </div>
              );
            })()}
            <p className="mt-1 font-mono text-[11px] tabular-nums text-[#E8C97A]">
              {Math.round(refAmount).toLocaleString('fr-FR')} {refSymbol} →{' '}
              {Math.round(Math.max(0, refAmount * (1 + hoveredCurrency.pouvoirDeViePct / 100))).toLocaleString('fr-FR')}{' '}
              {refSymbol}
            </p>
            <p className="mt-0.5 text-[10px] tracking-wide text-[#9AA5B4]">
              Cliquer pour analyser la sphère
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default VitruvianScene3D;
