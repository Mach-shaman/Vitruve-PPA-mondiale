import * as THREE from 'three';

/**
 * Ultra-Translucent Dark-Glass Starlight & VFX Shaders (Pure Three.js + GLSL, ZERO Blender)
 * Calibrated pixel-for-pixel to the Vitruvian Woman & Vitruvian Man turnaround sheets:
 * - Ultra-translucent dark smoky-amber glass interior (alpha 0.24–0.38 so midnight-navy blueprint shows through!)
 * - Razor-crisp incandescent champagne-gold Fresnel silhouette contour driving selective UnrealBloomPass
 * - Directional anatomical myofascial flow from baked `aMuscleFlow` (Homme ONLY; Femme = 0 veins!)
 * - Anatomical contour creases (`aAnatZones.y`), face clarity dampening (`aAnatZones.x`), sternum solar nexus (`aAnatZones.z`)
 * - Two-scale crisp pinpoint diamond stardust suspended inside the glass volume
 * - Razor-sharp golden-outline Da Vinci multi-pose limb echoes (zero muddy grey)
 * - High-density 512x512 multi-strand silk hair texture + dual-band anisotropic golden hair shader
 * - Organic FBM smoky golden stardust veil shader & twinkling pinpoint starlight particle shader
 * - Anti-aliased radial-faded Prussian-navy architectural blueprint grid shader
 */

export const SKINNED_STARLIGHT_VERTEX = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>

  attribute vec2 aLimbMask;
  attribute float aMuscleFlow;
  attribute vec4 aAnatZones;

  varying vec3 vNormalWorld;
  varying vec3 vRestNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec2 vLimbMask;
  varying float vMuscleFlow;
  varying vec4 vAnatZones;

  void main() {
    vLocalPos = position;
    vRestNormal = normalize(normal);
    vLimbMask = aLimbMask;
    vMuscleFlow = aMuscleFlow;
    vAnatZones = aAnatZones;

    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>

    #include <begin_vertex>
    #include <skinning_vertex>

    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    vWorldPos = worldPosition.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * objectNormal);
    vViewDir = normalize(cameraPosition - worldPosition.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const DEPTH_ONLY_FRAGMENT = /* glsl */ `
  void main() {
    gl_FragColor = vec4(0.0);
  }
`;

export const RADIANT_GOLD_BODY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAccentColor;
  uniform float uMoodIntensity;
  uniform float uSurvivalFactor;
  uniform float uIsFemale;
  uniform sampler2D uFrontTex;
  uniform sampler2D uSideTex;
  uniform sampler2D uBackTex;
  uniform vec2 uBoundsY;
  uniform float uHasProj;
  uniform float uDissolve;

  varying vec3 vNormalWorld;
  varying vec3 vRestNormal;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec2 vLimbMask;
  varying float vMuscleFlow;
  varying vec4 vAnatZones;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  // Two-scale ultra-fine pinpoint diamond stardust suspended INSIDE the translucent dark glass!
  float pinpointLayer(vec3 p, float scale, float densityCutoff, float dotRadius) {
    vec3 sp = p * scale;
    vec3 cell = floor(sp);
    vec3 f = fract(sp) - 0.5;
    float rnd = hash31(cell);
    if (rnd < densityCutoff) return 0.0;
    vec3 offset = vec3(
      hash31(cell + 1.37),
      hash31(cell + 5.71),
      hash31(cell + 9.23)
    ) - 0.5;
    float d = length(f - offset * 0.62);
    float twinkle = 0.42 + 0.58 * sin(uTime * (2.2 + rnd * 4.8) + rnd * 52.0);
    return smoothstep(dotRadius, 0.008, d) * twinkle;
  }

  float internalStardust(vec3 p) {
    float fineDust = pinpointLayer(p, 44.0, 0.68, 0.088) * 0.92;
    float accentStars = pinpointLayer(p + vec3(0.31, -0.17, 0.43), 24.0, 0.80, 0.072) * 1.25;
    return clamp(fineDust + accentStars, 0.0, 1.6);
  }

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

    // --- CROISSANCE 100% : le corps s'effrite en particules d'or (discard par cellule bruitée) ---
    float crumbleCut = uDissolve * 1.18;
    float crumbleCell = hash31(floor(vLocalPos * 7.0) + 0.17);
    if (crumbleCell < crumbleCut - 0.10) discard;
    float crumbleEdge = smoothstep(crumbleCut - 0.10, crumbleCut, crumbleCell) * step(0.001, uDissolve);

    float faceDetail = vAnatZones.x;
    float contourCrease = vAnatZones.y;
    float sternumNexus = vAnatZones.z;
    float thicknessDepth = vAnatZones.w;

    // High-contrast sculptural raking studio lighting (deep smoky shadow troughs, crisp highlights!)
    vec3 keyDir = normalize(vec3(0.42, 0.68, 0.58));
    vec3 fillDir = normalize(vec3(-0.75, 0.15, 0.35));

    float diffKey = pow(clamp(dot(N, keyDir), 0.0, 1.0), 1.65);
    float diffSide = pow(clamp(dot(N, fillDir), 0.0, 1.0), 2.0) * 0.22;
    float spec = pow(clamp(dot(reflect(-keyDir, N), V), 0.0, 1.0), 42.0) * 0.56;
    float sculptLight = clamp(diffKey * 0.72 + diffSide, 0.0, 1.0);

    // Screen-space curvature + baked anatomical contour mask (underbust crescent, cleavage,
    // clavicles, subgluteal fold on Femme; lower pec shelf, 6-pack grooves, back spine on Homme)
    float curvature = clamp((length(dFdx(N)) + length(dFdy(N))) * 2.2, 0.0, 1.0);
    float creaseRim = smoothstep(0.02, 0.22, curvature) * (0.26 + contourCrease * 0.62 + faceDetail * 0.46);

    // Multi-band Fresnel: ultra-tight razor silhouette + face-dampened mid rim (keeps eyes/lips crystal clear!)
    float fresnelBroad = pow(1.0 - ndotv, 2.2);
    float fresnelMid = pow(1.0 - ndotv, 3.8) * mix(1.0, 0.48, faceDetail);
    float fresnelRazor = pow(1.0 - ndotv, 6.8);

    // Reference warm luminous champagne-gold glass palette calibrated directly to détouré cutout histograms
    vec3 coreShadowAmber = vec3(0.085, 0.068, 0.042);
    vec3 midSculptBronze = vec3(0.56, 0.43, 0.24);
    vec3 radiantGold = vec3(0.95, 0.80, 0.48);
    vec3 razorIvoryGold = vec3(1.00, 0.96, 0.85);

    float negMood = max(0.0, -uMoodIntensity);
    float posMood = max(0.0, uMoodIntensity);

    vec3 copperTint = vec3(0.95, 0.44, 0.18);
    vec3 activeGold = mix(radiantGold, copperTint, negMood * 0.36);
    activeGold = mix(activeGold, uAccentColor, 0.06 + negMood * 0.12);

    // --- FEMME ÉTHÉRÉE « ÊTRE DE LUMIÈRE » : or primordial chaud, noyau incandescent, filaments dorés ---
    // (uIsFemale = 0 côté Homme : palette et rendu strictement inchangés)
    float fem = clamp(uIsFemale, 0.0, 1.0);
    vec3 etherealGold = vec3(1.00, 0.77, 0.33);
    vec3 etherealIvory = vec3(1.00, 0.93, 0.72);
    vec3 etherealDeep = vec3(0.24, 0.15, 0.055);
    float breath = 0.74 + 0.26 * sin(uTime * 1.35 + vLocalPos.y * 3.2);

    // Procedural base (used on outer arms & blended smoothly with exact Front/Side/Back détouré cutouts!)
    vec3 procCol = mix(coreShadowAmber, midSculptBronze, sculptLight * (0.86 + 0.14 * faceDetail));
    vec3 femProc = mix(etherealDeep, mix(etherealDeep, etherealGold, 0.74), clamp(0.03 + sculptLight * 0.90 + diffKey * 0.08, 0.0, 1.0));
    femProc += etherealGold * (0.012 * breath * (1.0 - faceDetail * 0.4));
    procCol = mix(procCol, femProc, fem);

    float directCrease = contourCrease * (0.16 + fresnelBroad * 0.28 + diffKey * 0.14);
    vec3 hiWarm = mix(mix(activeGold, razorIvoryGold, 0.42), etherealIvory, fem);
    procCol += hiWarm * (creaseRim * mix(0.44, 0.34, fem) + directCrease * mix(0.38, 0.28, fem));
    procCol += mix(razorIvoryGold, etherealIvory, fem) * spec * mix(0.58, 0.42, faceDetail);

    float pulseWave = 0.78 + 0.22 * sin(vLocalPos.y * 6.5 - uTime * 1.4);
    float filamentVis = vMuscleFlow * (1.0 - uIsFemale) * 0.55 * pulseWave * (1.0 + posMood * 0.18) * (1.0 - uSurvivalFactor);
    procCol += mix(activeGold, razorIvoryGold, 0.56) * filamentVis;

    float sternumAmp = mix(0.32, 0.07 * 1.0, uIsFemale) * (1.0 + posMood * 0.18) * (1.0 - uSurvivalFactor);
    procCol += mix(radiantGold, razorIvoryGold, 0.52) * sternumNexus * sternumAmp;

    // --- TRI-VIEW ORTHOGRAPHIC PROJECTION FROM USER'S OWN DÉTOURÉ FRONT / SIDE / BACK CUTOUTS ---
    // Computed in REST-POSE coordinates (vLocalPos, vRestNormal) so projection sticks 100% rigidly during animation!
    vec3 col = procCol;
    float projLumaBoost = 0.0;
    if (uHasProj > 0.5) {
      float figH = max(0.5, uBoundsY.y - uBoundsY.x);
      float vH = clamp((vLocalPos.y - uBoundsY.x) / figH, 0.0, 1.0);
      // Matches build_projection_textures.py: padBot=0.02, padTop=0.04 (span 1.06), halfWidthRatio=0.34 (span 0.68)
      float uvY = clamp((vH + 0.02) / 1.06, 0.002, 0.998);
      float uFront = clamp(0.5 + (vLocalPos.x / figH) / 0.68, 0.002, 0.998);
      float uBack  = clamp(0.5 - (vLocalPos.x / figH) / 0.68, 0.002, 0.998);
      float uSide  = clamp(0.5 + (vLocalPos.z / figH) / 0.68, 0.002, 0.998);

      vec4 sFront = texture2D(uFrontTex, vec2(uFront, uvY));
      vec4 sBack  = texture2D(uBackTex,  vec2(uBack,  uvY));
      vec4 sSide  = texture2D(uSideTex,  vec2(uSide,  uvY));

      vec3 rn = normalize(vRestNormal);
      // Masques directionnels resserrés : chaque vue ne projette que sa propre silhouette
      // (plus de fuite side/back sur le front = plus de « superposition » interne).
      float wF = pow(max(0.0, rn.z), 3.2) * smoothstep(0.22, 0.55, sFront.a);
      float wB = pow(max(0.0, -rn.z), 3.2) * smoothstep(0.22, 0.55, sBack.a);
      float wS = pow(abs(rn.x), 3.2) * smoothstep(0.22, 0.55, sSide.a);
      float wSum = wF + wB + wS;

      if (wSum > 0.02) {
        vec4 proj = (sFront * wF + sBack * wB + sSide * wS) / wSum;
        vec3 projSrc = clamp(proj.rgb, 0.0, 1.0);
        // Convert sRGB cutout texture cleanly into warm linear starlight light matching scene ACESFilmic
        // Homme : écrasement du canal bleu -> or chaud assumé (aligné sur l'être de lumière Femme)
        vec3 projLin = pow(projSrc, vec3(1.55, 1.72, 2.05)) * vec3(1.22, 0.98, 0.55);
        if (uIsFemale > 0.5) {
          // Être de lumière : or chaud satiné (canal bleu écrasé), contraste renforcé pour révéler
          // le visage (yeux, lèvres, modelé) et la chevelure sans brûler en blanc.
          projLin = pow(projSrc, vec3(1.86, 2.26, 2.86)) * vec3(1.06, 0.76, 0.34);
          float hot = smoothstep(0.72, 0.99, dot(projSrc, vec3(0.3333)));
          projLin += vec3(0.16, 0.10, 0.028) * hot * hot; // cœur incandescent or-blanc (yeux, liserés)
        }
        // Subtle mood tinting on the projected reference art while preserving 100% of original golden beauty
        projLin = mix(projLin, projLin * mix(vec3(1.0), copperTint * 1.25, negMood * 0.42), 0.65);

        // Mask out outer arms (vLimbMask.x) where pose diverges from static sheet -> smooth blend into matched procedural arms!
        // Femme : la planche est en A-pose identique au maillage -> la projection se prolonge loin sur les bras.
        float limbReject = smoothstep(0.24, 0.68, vLimbMask.x) * (1.0 - fem * 0.82);
        float bodyZoneMask = 1.0 - limbReject;
        float projBlend = bodyZoneMask * smoothstep(0.28, 0.66, proj.a) * (1.0 - uSurvivalFactor * 0.85);

        // Blend exact reference details (luminous eyes, face, hairline, bust, pecs, sternum, glutes, myofascial gold!)
        col = mix(procCol, projLin + procCol * mix(0.18, 0.06, fem), projBlend * mix(0.90, 0.95, fem));
        projLumaBoost = dot(projLin, vec3(0.299, 0.587, 0.114)) * projBlend;
      }
    }

    // --- FEMME ÉTHÉRÉE : filaments de lumière ascendante + noyau incandescent (aucun effet côté Homme) ---
    if (fem > 0.01) {
      float col1 = sin(vLocalPos.x * 33.0 + sin(vLocalPos.y * 7.5 - uTime * 0.9) * 1.7 + vLocalPos.z * 11.0);
      float col2 = sin(vLocalPos.x * 18.0 - vLocalPos.y * 12.0 + uTime * 1.15 + vLocalPos.z * 17.0);
      float fil1 = pow(clamp(col1 * 0.5 + 0.5, 0.0, 1.0), 8.0) * 0.80;
      float fil2 = pow(clamp(col2 * 0.5 + 0.5, 0.0, 1.0), 10.0) * 0.55;
      float filMask = smoothstep(0.12, 0.82, ndotv) * (1.0 - faceDetail * 0.55) * (1.0 - uSurvivalFactor);
      col += etherealGold * (fil1 + fil2) * filMask * (0.55 + 0.45 * breath) * 0.20;
      col += etherealGold * (0.004 + sternumNexus * 0.05) * breath * (1.0 - faceDetail * 0.35) * (1.0 - uSurvivalFactor);
      col += etherealGold * fresnelBroad * 0.055 * breath * (1.0 - uSurvivalFactor);
    }

    // Two-scale crisp pinpoint diamond stardust suspended inside the translucent glass volume!
    vec3 innerCoord = vLocalPos - V * 0.032;
    float stars = internalStardust(innerCoord) * mix(1.0, 0.25, faceDetail);
    col += mix(razorIvoryGold, etherealIvory, fem) * stars * mix(1.15, 0.22, uSurvivalFactor);

    // Razor-sharp incandescent champagne-gold silhouette outline (tight glowing golden rim around entire 3D contour!)
    vec3 rimColor = mix(mix(activeGold, razorIvoryGold, 0.48 + fresnelRazor * 0.52), mix(etherealGold, etherealIvory, 0.46 + fresnelRazor * 0.54), fem);
    float rimGain = 1.0 + fem * 0.04;
    col += rimColor * (fresnelMid * 0.68 * rimGain + fresnelRazor * 1.55 * rimGain);

    // Bord incandescent le long de la frontière de dissolution (croissance -> particules)
    col += mix(razorIvoryGold, etherealIvory, fem) * crumbleEdge * 0.8;

    // At -100% Fin du Monde, dims into flickering dying-star campfire embers under the survival tent
    vec3 dyingEmber = mix(vec3(0.18, 0.075, 0.028), vec3(0.92, 0.44, 0.15), diffKey * 0.56 + fresnelMid * 0.60);
    float emberFlicker = 0.85 + 0.15 * sin(uTime * 11.5 + vWorldPos.y * 4.0);
    col = mix(col, dyingEmber * emberFlicker + radiantGold * stars * 0.22, uSurvivalFactor * 0.88);

    // Corps de lumière SOLIDE (alpha 0.58..0.80) : le fond/la seconde silhouette ne transparaît plus
    // = disparition de la sensation de « superposition » sur les deux personnages.
    float baseAlpha = mix(0.58, 0.80, thicknessDepth * 0.35 + sculptLight * 0.35 + clamp(projLumaBoost, 0.0, 1.0) * 0.55);
    baseAlpha = mix(baseAlpha, 0.86, faceDetail * 0.65);
    baseAlpha += fem * 0.03; // Femme : corps de lumière légèrement plus présent
    float alpha = clamp(
      baseAlpha + fresnelMid * 0.52 * rimGain + fresnelRazor * 0.34 * rimGain + stars * 0.40 + filamentVis * 0.28,
      0.0,
      0.98
    );
    alpha = mix(alpha, 0.96, uSurvivalFactor);
    // Dissolution croissance 100% : le corps cède la place aux particules
    alpha *= 1.0 - uDissolve * 0.97;

    float brightness = mix(1.0 + posMood * 0.08, 0.80, uSurvivalFactor);
    brightness *= 1.0 - fem * 0.10;
    gl_FragColor = vec4(col * brightness, alpha);
  }
`;

/**
 * Crisp Translucent Champagne-Gold Outline Da Vinci Multi-Pose Echo Fragment Shader:
 * uMaskMode = 1.0 -> Horizontal T-pose & Raised Diagonal V-pose arms emerging cleanly from shoulders!
 * uMaskMode = 2.0 -> Spread diagonal legs emerging cleanly from Homme's hips!
 */
export const SKINNED_ECHO_FRAGMENT = /* glsl */ `
  uniform vec3 uGoldColor;
  uniform float uOpacity;
  uniform float uMaskMode;
  uniform float uTime;

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vLocalPos;
  varying vec2 vLimbMask;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    float mask = uMaskMode < 1.5 ? vLimbMask.x : vLimbMask.y;
    if (mask < 0.02) discard;

    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

    float fresnel = pow(1.0 - ndotv, 2.8);
    float razor = pow(1.0 - ndotv, 5.8);

    // Fine pinpoint stardust motes inside the translucent golden light-echo limbs
    vec3 sp = vLocalPos * 36.0;
    vec3 cell = floor(sp);
    vec3 f = fract(sp) - 0.5;
    float rnd = hash31(cell);
    float spark = 0.0;
    if (rnd > 0.78) {
      vec3 off = vec3(hash31(cell + 2.1), hash31(cell + 6.3), hash31(cell + 10.7)) - 0.5;
      float d = length(f - off * 0.55);
      float tw = 0.45 + 0.55 * sin(uTime * (2.6 + rnd * 4.5) + rnd * 38.0);
      spark = smoothstep(0.11, 0.015, d) * tw;
    }

    vec3 warmGold = max(uGoldColor, vec3(1.0, 0.80, 0.40));
    vec3 ivoryGold = vec3(1.00, 0.96, 0.82);
    vec3 col = mix(warmGold, ivoryGold, 0.38 + razor * 0.60) + ivoryGold * spark * 0.85;

    float alpha = (0.03 + fresnel * 0.72 + razor * 0.95 + spark * 0.36) * mask * uOpacity;
    if (alpha < 0.012) discard;
    gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 0.92));
  }
`;

export const HAIR_CARD_VERTEX = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * Luminous Dual-Band Anisotropic Golden Silk Hair Shader:
 * Matches the radiant champagne-gold waves across Front, 3/4, Side Profile & Back views!
 */
export const HAIR_CARD_FRAGMENT = /* glsl */ `
  uniform sampler2D uHairMap;
  uniform float uTime;
  uniform float uMoodIntensity;
  uniform float uSurvivalFactor;

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vec4 tex = texture2D(uHairMap, vUv);
    if (tex.a < 0.035) discard;

    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

    vec3 keyDir = normalize(vec3(0.42, 0.72, 0.56));
    float diff = clamp(abs(dot(N, keyDir)), 0.0, 1.0);

    vec3 deepHoneyShadow = vec3(0.105, 0.058, 0.018);
    vec3 richGoldenSilk = vec3(0.56, 0.33, 0.082);
    vec3 sunlitGold = vec3(0.96, 0.64, 0.19);
    vec3 starlightIvory = vec3(1.00, 0.86, 0.50);

    float strandLum = tex.r;

    // Translucent dark-bronze-to-champagne silk waves matching femme-front.png & femme-back.png (NO white foam!)
    float waveBand1 = pow(clamp(sin((vUv.y * 3.2 + diff * 0.50) * 3.14159), 0.0, 1.0), 4.5) * 0.20;
    float waveBand2 = pow(clamp(sin((vUv.y * 6.4 - 0.80 + diff * 0.30) * 3.14159), 0.0, 1.0), 6.5) * 0.12;

    float rimSoft = pow(1.0 - ndotv, 2.8);
    float rimCrisp = pow(1.0 - ndotv, 5.4);

    vec3 col = mix(deepHoneyShadow, richGoldenSilk, clamp(0.12 + diff * 0.38 + strandLum * 0.34, 0.0, 1.0));
    col += sunlitGold * (waveBand1 * 1.25 + waveBand2 * 1.15);
    col += sunlitGold * rimSoft * 0.24;
    col += starlightIvory * (rimSoft * 0.10 + rimCrisp * 0.50 + pow(strandLum, 4.0) * 0.08);

    // Subtle campfire ember dim in -100% survival mode
    vec3 emberHair = vec3(0.32, 0.15, 0.06);
    col = mix(col, emberHair, uSurvivalFactor * 0.80);

    float posMood = max(0.0, uMoodIntensity);
    float alpha = clamp(tex.a * (0.82 + rimSoft * 0.18) * mix(1.0, 0.92, uSurvivalFactor), 0.0, 0.95);
    gl_FragColor = vec4(col * (0.98 + posMood * 0.08), alpha);
  }
`;

/**
 * Organic FBM Smoky Golden Stardust Veil Ribbon Shader (Femme Spiral Trail — ZERO hard tube edges!)
 */
export const STARDUST_RIBBON_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const STARDUST_RIBBON_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise2D(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Soft Gaussian cross-section: ZERO hard ribbon edges!
    float crossMask = exp(-pow((vUv.y - 0.5) * 3.9, 2.0));
    // Smooth tapered tip fade at ankles and shoulder end
    float tipFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.84, vUv.x);

    // Flowing smoky wispy nebula advection along the ribbon
    vec2 flowUv = vec2(vUv.x * 7.5 - uTime * 0.24, (vUv.y - 0.5) * 2.8);
    float wisp1 = fbm(flowUv);
    float wisp2 = fbm(flowUv * 1.9 + vec2(-uTime * 0.16, 3.1));
    float smoke = smoothstep(0.24, 0.82, wisp1 * 0.65 + wisp2 * 0.35);

    // Delicate embedded pinpoint stardust glints dancing inside the smoke veil
    vec2 starUv = vec2(vUv.x * 54.0 - uTime * 0.45, vUv.y * 8.0);
    vec2 sCell = floor(starUv);
    vec2 sFrac = fract(starUv) - 0.5;
    float sRnd = hash21(sCell);
    float microSpark = 0.0;
    if (sRnd > 0.72) {
      vec2 sOff = vec2(hash21(sCell + 3.1), hash21(sCell + 7.4)) - 0.5;
      float sd = length(sFrac - sOff * 0.5);
      float tw = 0.4 + 0.6 * sin(uTime * (3.0 + sRnd * 5.0) + sRnd * 40.0);
      microSpark = smoothstep(0.18, 0.02, sd) * tw;
    }

    float veilAlpha = crossMask * tipFade * (smoke * 0.88 + 0.12) * uOpacity;
    float finalAlpha = clamp(veilAlpha + microSpark * crossMask * tipFade * uOpacity * 1.4, 0.0, 0.58);
    if (finalAlpha < 0.004) discard;

    vec3 ivory = vec3(1.00, 0.96, 0.82);
    vec3 col = mix(uColor, ivory, 0.32 + crossMask * 0.28 + microSpark * 0.65);
    gl_FragColor = vec4(col * (1.05 + microSpark * 0.85), finalAlpha);
  }
`;

/**
 * Variable-Size Twinkling Pinpoint Diamond Stardust Points Shader:
 * Used for Femme's comet-tail ribbon dust, Homme's close-hugging golden vapor aura, and Vitruvian frame sparkles!
 */
export const PINPOINT_STARDUST_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSizeScale;

  attribute float aSize;
  attribute float aPhase;

  varying float vTwinkle;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float tw = 0.45 + 0.55 * sin(uTime * (2.1 + fract(aPhase * 7.3) * 3.6) + aPhase * 62.8318);
    vTwinkle = tw;
    float dist = max(-mvPosition.z, 0.5);
    gl_PointSize = clamp(aSize * uSizeScale * uPixelRatio * (340.0 / dist) * (0.82 + tw * 0.36), 1.2, 26.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const PINPOINT_STARDUST_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;

  varying float vTwinkle;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p);
    if (r > 0.5) discard;

    // Crisp incandescent diamond pinpoint core + silky golden halo
    float core = exp(-r * r * 58.0);
    float halo = exp(-r * r * 11.5) * 0.52;
    float intensity = (core + halo) * vTwinkle;

    vec3 ivory = vec3(1.00, 0.97, 0.86);
    vec3 col = mix(uColor, ivory, clamp(core * 1.15, 0.0, 1.0));
    float alpha = clamp(intensity * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * (1.12 + core * 0.65), alpha);
  }
`;

/**
 * Anti-Aliased Prussian-Navy Architectural Blueprint Coordinate Grid Backdrop Shader
 */
export const BLUEPRINT_GRID_VERTEX = /* glsl */ `
  varying vec2 vLocalPos;

  void main() {
    vLocalPos = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const BLUEPRINT_GRID_FRAGMENT = /* glsl */ `
  uniform vec3 uGridColor;
  uniform float uOpacity;
  uniform float uGridStep;

  varying vec2 vLocalPos;

  void main() {
    vec2 coord = vLocalPos / uGridStep;
    vec2 grid = abs(fract(coord - 0.5) - 0.5) / max(fwidth(coord), vec2(0.0005));
    float minorLine = 1.0 - min(min(grid.x, grid.y), 1.0);

    vec2 majorCoord = vLocalPos / (uGridStep * 4.0);
    vec2 majorGrid = abs(fract(majorCoord - 0.5) - 0.5) / max(fwidth(majorCoord), vec2(0.0005));
    float majorLine = 1.0 - min(min(majorGrid.x, majorGrid.y), 1.0);

    float line = clamp(minorLine * 0.62 + majorLine * 0.55, 0.0, 1.0);

    // Smooth radial fade into midnight-blueprint Prussian navy
    float radial = length(vLocalPos);
    float fade = 1.0 - smoothstep(1.35, 4.15, radial);

    float alpha = line * fade * uOpacity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uGridColor, alpha);
  }
`;

/**
 * Generates a high-res 512x512 procedural silky golden hair-strand CanvasTexture:
 * - Rich translucent golden under-glow body for lush crown & cascade volume
 * - 320 undulating overlapping strands across 3 depth tiers (180 warm gold, 100 champagne-ivory highlights, 40 dark-amber depth grooves)
 * - Pinpoint golden starlight sparkles woven into the waves
 * - Natural jagged multi-strand tapered wavy tips (zero hard rectangular edges!)
 */
export function createGoldenHairStrandTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);

  // 1. Opaque golden crown base (covers skull completely, feathered only at far sides)
  const bgGrad = ctx.createLinearGradient(0, 0, w, 0);
  bgGrad.addColorStop(0.0, 'rgba(160, 110, 40, 0.85)');
  bgGrad.addColorStop(0.08, 'rgba(190, 145, 65, 0.95)');
  bgGrad.addColorStop(0.5, 'rgba(220, 180, 95, 0.98)');
  bgGrad.addColorStop(0.92, 'rgba(190, 145, 65, 0.95)');
  bgGrad.addColorStop(1.0, 'rgba(160, 110, 40, 0.85)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h * 0.92); // Taller: covers crown + upper forehead

  const drawStrand = (
    i: number,
    seedOffset: number,
    strokeHex: [number, number, number],
    minW: number,
    maxW: number,
    minA: number,
    maxA: number
  ): void => {
    const r1 = ((Math.sin((i + seedOffset) * 47.13 + 3.71) * 43758.5453) % 1 + 1) % 1;
    const r2 = ((Math.sin((i + seedOffset) * 93.77 + 19.13) * 43758.5453) % 1 + 1) % 1;
    const r3 = ((Math.sin((i + seedOffset) * 157.31 + 41.97) * 43758.5453) % 1 + 1) % 1;

    const baseX = (0.06 + r1 * 0.88) * w;
    const edgeEnv = Math.sin(r1 * Math.PI);
    const endY = (0.64 + r2 * 0.35) * h;
    const waveAmp = 5 + r3 * 13;
    const waveFreq = 0.014 + r2 * 0.011;
    const phase = r1 * Math.PI * 2;
    const alpha = (minA + r2 * (maxA - minA)) * (0.35 + 0.65 * edgeEnv);

    ctx.strokeStyle = `rgba(${strokeHex[0]}, ${strokeHex[1]}, ${strokeHex[2]}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = minW + r3 * (maxW - minW);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(baseX, 0);
    for (let y = 0; y <= endY; y += 10) {
      const t = y / endY;
      const dx = Math.sin(y * waveFreq + phase) * waveAmp * Math.sin(t * Math.PI);
      ctx.lineTo(baseX + dx, y);
    }
    ctx.stroke();
  };

  // 2A. 220 dense warm-gold base strands (#E5B860) — more coverage
  for (let i = 0; i < 220; i++) {
    drawStrand(i, 11, [229, 184, 96], 2.2, 3.6, 0.55, 0.82);
  }

  // 2B. 50 dark-amber depth grooves (#4A2D0C)
  for (let i = 0; i < 50; i++) {
    drawStrand(i, 409, [74, 45, 12], 1.4, 2.6, 0.35, 0.52);
  }

  // 2C. 120 fine bright champagne-ivory highlight strands (#FFF1C4)
  for (let i = 0; i < 120; i++) {
    drawStrand(i, 811, [255, 241, 196], 1.1, 2.0, 0.65, 0.92);
  }

  // 3. 48 pinpoint golden starlight sparkles nestled along the waves
  for (let i = 0; i < 48; i++) {
    const rx = ((Math.sin(i * 71.3 + 5.1) * 43758.5453) % 1 + 1) % 1;
    const ry = ((Math.sin(i * 131.7 + 23.9) * 43758.5453) % 1 + 1) % 1;
    const sx = (0.14 + rx * 0.72) * w;
    const sy = (0.08 + ry * 0.76) * h;
    const sr = 1.6 + ((i * 19) % 5) * 0.55;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr * 2.2);
    g.addColorStop(0.0, 'rgba(255, 252, 235, 0.95)');
    g.addColorStop(0.45, 'rgba(255, 228, 150, 0.50)');
    g.addColorStop(1.0, 'rgba(255, 220, 120, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Jagged multi-strand wispy tip mask + STRONG root opacity (hides skull completely!)
  ctx.globalCompositeOperation = 'destination-in';
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mctx = maskCanvas.getContext('2d');
  if (mctx) {
    // Draw 36 vertical overlapping gradient strips - denser coverage
    const strips = 36;
    const stripW = w / strips;
    for (let s = 0; s < strips; s++) {
      const u = (s + 0.5) / strips;
      const sideArch = Math.sin(u * Math.PI);
      const jitter = ((Math.sin(s * 39.7 + 13.3) * 43758.5453) % 1 + 1) % 1;
      const tipEnd = Math.min(1.0, 0.80 + sideArch * 0.12 + jitter * 0.10); // Higher tips
      const tipStart = Math.max(0.68, tipEnd - 0.20);
      const mg = mctx.createLinearGradient(0, 0, 0, h);
      mg.addColorStop(0.0, 'rgba(255,255,255,0.95)'); // Very opaque at roots
      mg.addColorStop(0.08, 'rgba(255,255,255,1.0)');
      mg.addColorStop(tipStart, 'rgba(255,255,255,0.98)');
      mg.addColorStop(tipEnd, 'rgba(255,255,255,0.0)');
      mg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      mctx.fillStyle = mg;
      mctx.fillRect(s * stripW - 1, 0, stripW + 2, h);
    }
    ctx.drawImage(maskCanvas, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStardustSpriteTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 253, 240, 1.0)');
  grad.addColorStop(0.20, 'rgba(255, 224, 140, 0.92)');
  grad.addColorStop(0.52, 'rgba(245, 182, 68, 0.32)');
  grad.addColorStop(1.0, 'rgba(245, 182, 68, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Particules de dissolution « Croissance 100% » : chaque point échantillonne le corps
 * (espace repos, aligné sur le maillage), puis s'élève en spirale dorée quand
 * uDissolve monte — le corps (discard shader) cède la place aux particules.
 */
export const DISSOLVE_PARTICLE_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uDissolve;
  varying float vT;
  varying float vSeed;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec3 p = position;
    float seed = hash31(floor(p * 5.3) + 0.37);
    // Émission continue : chaque particule cycle sur sa propre phase de montée,
    // tant que uDissolve reste élevé (croissance ~100%) — pas de fin en dur.
    float speed = 0.10 + seed * 0.10;
    float phase = fract(seed * 7.13 + uTime * speed);
    float gate = smoothstep(0.02, 0.2, uDissolve);
    // Densité 45% : évite que l'additif saturé ne fasse déborder le bloom (brouillard)
    float densGate = step(fract(seed * 13.71), 0.45);
    float life = sin(phase * 3.14159) * densGate;
    vT = life * gate;
    vSeed = seed;

    float rise = phase * (0.5 + seed * 0.95);
    float swirlA = uTime * (0.6 + seed * 0.8) + seed * 40.0;
    vec3 drift = vec3(sin(swirlA) * 0.05 * phase, rise, cos(swirlA * 0.83) * 0.05 * phase);

    vec4 mv = modelViewMatrix * vec4(p + drift, 1.0);
    gl_PointSize = (0.010 + 0.016 * life) * (1000.0 / max(1.0, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

export const DISSOLVE_PARTICLE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uDissolve;
  varying float vT;
  varying float vSeed;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float sprite = smoothstep(0.5, 0.10, d);
    float tw = 0.6 + 0.4 * sin(uTime * (3.0 + vSeed * 5.0) + vSeed * 60.0);
    float alpha = sprite * vT * tw;
    if (alpha < 0.02) discard;
    vec3 gold = vec3(1.0, 0.82, 0.42);
    vec3 ivory = vec3(1.0, 0.96, 0.85);
    // Luminance gardée SOUS le seuil bloom (0.88) : étincelles nettes, aucun brouillard
    gl_FragColor = vec4(mix(gold, ivory, 0.3 + 0.5 * vSeed) * 0.60, alpha * 0.16);
  }
`;
