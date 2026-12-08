import type { SectionType } from '../../audio/types.ts';

export type CinemaSceneId =
  | 'chrome'
  | 'cathedral'
  | 'ribbon'
  | 'singularity'
  | 'topography'
  | 'origami'
  | 'bloom'
  | 'monolith';

export interface CinemaSceneMeta {
  id: CinemaSceneId;
  name: string;
  tagline: string;
  preferredSections: SectionType[];
  fragmentBody: string;
}

export const COMMON_SCENE_GLSL = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform sampler2D uAudioTex;

uniform float uTime;
uniform float uEnergy;
uniform float uEnergySmooth;
uniform float uSubBass;
uniform float uBass;
uniform float uMid;
uniform float uTreble;
uniform float uVocal;
uniform float uHarmonic;
uniform float uPercussive;
uniform float uHarmonicShift;
uniform float uKick;
uniform float uSnare;
uniform float uBeatPhase;
uniform float uReactivity;
uniform float uSpeed;
uniform float uSeed;

mat2 rot2D(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(0.0001, k);
  return min(a, b) - h * h * k * 0.25;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash13(i + vec3(0,0,0)), hash13(i + vec3(1,0,0)), f.x),
      mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x),
      f.y
    ),
    mix(
      mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x),
      mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise3(p);
    p = p * 2.04 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return v;
}

// uAudioTex is 64x64 R8: cols 0..31 = spectrum32, col 32..63 = features/chroma; row 0 = now, row 63 = ~2.2s ago
float sampleSpectrum(float bin01, float age01) {
  return texture(uAudioTex, vec2(clamp(bin01, 0.0, 1.0) * 0.49, clamp(age01, 0.0, 1.0))).r;
}

float sampleHistoryFeature(float slot01, float age01) {
  return texture(uAudioTex, vec2(0.52 + clamp(slot01, 0.0, 1.0) * 0.46, clamp(age01, 0.0, 1.0))).r;
}

vec2 centeredUv() {
  return (vUv * uResolution - 0.5 * uResolution) / max(1.0, min(uResolution.x, uResolution.y));
}

// Outputs vec3(luminance, colorPos01, rimMask01) packed cleanly in RGBA
vec4 packScene(float lum, float colorPos, float edgeHint) {
  return vec4(clamp(lum, 0.0, 1.0), clamp(colorPos, 0.0, 1.0), clamp(edgeHint, 0.0, 1.0), 1.0);
}
`;

// 1. Liquid Chrome — Sculptural ferrofluid / molten mercury orb with studio Fresnel & negative space
const CHROME_SCENE_GLSL = `
float mapChrome(vec3 p, float t, float rBass, float rVocal, float rHarm) {
  p.xz *= rot2D(t * 0.42 + uHarmonicShift * 0.25);
  p.yz *= rot2D(t * 0.28);

  // Core sculpted sphere + morphing orbital droplets
  float baseR = 0.92 + rBass * 0.14 + uKick * 0.1 * uReactivity;
  float n1 = fbm3(p * 1.45 + vec3(0.0, -t * 0.55, uHarmonicShift * 0.35));
  float n2 = sin(p.x * 3.8 + t * 1.5) * cos(p.y * 3.8 - t * 1.2) * sin(p.z * 3.8 + t);
  float disp = (n1 - 0.45) * (0.34 + rVocal * 0.38) + n2 * (0.08 + rHarm * 0.14);

  float dCore = length(p) - baseR + disp;

  // Two smooth orbiting mercury satellites
  vec3 o1 = vec3(cos(t * 1.25), sin(t * 0.9) * 0.65, sin(t * 1.25)) * (1.28 + rVocal * 0.2);
  vec3 o2 = vec3(cos(-t * 1.05 + 2.1), cos(t * 1.1) * 0.6, sin(-t * 1.05 + 2.1)) * (1.24 + rBass * 0.22);
  float s1 = length(p - o1) - (0.30 + uTreble * 0.1 * uReactivity);
  float s2 = length(p - o2) - (0.28 + rVocal * 0.1);

  float d = smin(dCore, s1, 0.55);
  d = smin(d, s2, 0.55);
  return d * 0.72;
}

vec3 normChrome(vec3 p, float t, float rBass, float rVocal, float rHarm) {
  vec2 e = vec2(0.008, 0.0);
  float d = mapChrome(p, t, rBass, rVocal, rHarm);
  return normalize(vec3(
    d - mapChrome(p - e.xyy, t, rBass, rVocal, rHarm),
    d - mapChrome(p - e.yxy, t, rBass, rVocal, rHarm),
    d - mapChrome(p - e.yyx, t, rBass, rVocal, rHarm)
  ));
}

void main() {
  vec2 uv = centeredUv();
  float t = uTime * uSpeed;
  float rBass = uBass * uReactivity;
  float rVocal = uVocal * uReactivity;
  float rHarm = uHarmonic * uReactivity;

  vec3 ro = vec3(0.0, 0.0, -3.55 + uKick * 0.16 * uReactivity);
  vec3 rd = normalize(vec3(uv, 1.55));

  float d = 0.0;
  float minClose = 10.0;
  bool hit = false;
  for (int i = 0; i < 52; i++) {
    vec3 p = ro + rd * d;
    float s = mapChrome(p, t, rBass, rVocal, rHarm);
    minClose = min(minClose, s);
    if (s < 0.006) {
      hit = true;
      break;
    }
    d += s;
    if (d > 7.5) break;
  }

  float lum = 0.0;
  float colPos = 0.25;
  float edgeHint = 0.0;

  if (hit) {
    vec3 p = ro + rd * d;
    vec3 n = normChrome(p, t, rBass, rVocal, rHarm);
    vec3 refl = reflect(rd, n);

    // Three-point editorial studio lighting + crisp chrome reflection bands
    float key = max(0.0, dot(n, normalize(vec3(0.65, 0.75, -0.4))));
    float fill = max(0.0, dot(n, normalize(vec3(-0.75, -0.25, -0.35)))) * 0.35;
    float fresnel = pow(1.0 - max(0.0, dot(n, -rd)), 2.6);
    float studioEnv = smoothstep(-0.15, 0.55, sin(refl.y * 5.2 + refl.x * 2.4 + t * 0.4));

    lum = 0.10 + key * 0.52 + fill + studioEnv * 0.36 + fresnel * (0.58 + rVocal * 0.35);
    colPos = clamp(0.18 + fresnel * 0.55 + studioEnv * 0.25 + rHarm * 0.2, 0.0, 1.0);
    edgeHint = clamp(fresnel * 1.1, 0.0, 1.0);
  } else {
    // Subtle dark aura silhouette separation
    float aura = exp(-minClose * 7.5) * (0.28 + uEnergySmooth * 0.35);
    lum = aura * 0.55;
    colPos = 0.55 + rVocal * 0.3;
  }

  fragColor = packScene(lum, colPos, edgeHint);
}
`;

// 2. Brutalist Cathedral — Infinite KIFS architectural arches & volumetric shafts
const CATHEDRAL_SCENE_GLSL = `
float mapCathedral(vec3 p, float t, float rBass, float rHarm) {
  // Infinite repeating hall along Z
  float cellZ = 3.2;
  p.z = mod(p.z + cellZ * 0.5, cellZ) - cellZ * 0.5;

  // Gothic mirror symmetry
  p.x = abs(p.x) - 1.35;
  p.y = p.y - 0.15;

  vec3 z = p;
  float dr = 1.0;
  float scale = 1.78 + rBass * 0.08 + rHarm * 0.06;

  for (int i = 0; i < 4; i++) {
    z = clamp(z, -1.0, 1.0) * 2.0 - z;
    float r2 = dot(z, z);
    if (r2 < 0.45) {
      z *= 2.2;
      dr *= 2.2;
    } else if (r2 < 1.0) {
      float inv = 1.0 / max(0.05, r2);
      z *= inv;
      dr *= inv;
    }
    z = z * scale + vec3(-0.35, -0.55, 0.25);
    dr = dr * scale + 1.0;
  }

  float fractalDist = (length(z) - 0.35) / max(1.0, dr);
  // Central arched tunnel void so camera never clips inside geometry
  float hallVoid = 0.85 - length(vec2(p.x + 1.35, p.y * 0.85));
  return max(fractalDist, hallVoid) * 0.8;
}

vec3 normCathedral(vec3 p, float t, float rBass, float rHarm) {
  vec2 e = vec2(0.012, 0.0);
  float d = mapCathedral(p, t, rBass, rHarm);
  return normalize(vec3(
    d - mapCathedral(p - e.xyy, t, rBass, rHarm),
    d - mapCathedral(p - e.yxy, t, rBass, rHarm),
    d - mapCathedral(p - e.yyx, t, rBass, rHarm)
  ));
}

void main() {
  vec2 uv = centeredUv();
  float t = uTime * uSpeed;
  float rBass = uBass * uReactivity;
  float rHarm = uHarmonic * uReactivity;
  float rVocal = uVocal * uReactivity;

  float camZ = t * (1.55 + uEnergySmooth * 0.9);
  vec3 ro = vec3(sin(t * 0.35) * 0.25, cos(t * 0.28) * 0.18, camZ);
  vec3 rd = normalize(vec3(uv, 1.3));
  rd.xy *= rot2D(sin(t * 0.22 + uHarmonicShift * 0.2) * 0.22);

  float d = 0.0;
  float glowAcc = 0.0;
  bool hit = false;

  for (int i = 0; i < 48; i++) {
    vec3 p = ro + rd * d;
    float s = mapCathedral(p, t, rBass, rHarm);
    glowAcc += exp(-abs(s) * 9.0) * 0.045;
    if (s < 0.012) {
      hit = true;
      break;
    }
    d += s;
    if (d > 14.0) break;
  }

  float lum = 0.0;
  float colPos = 0.2;
  float edgeHint = 0.0;

  if (hit) {
    vec3 p = ro + rd * d;
    vec3 n = normCathedral(p, t, rBass, rHarm);
    float diff = max(0.0, dot(n, normalize(vec3(0.4, 0.85, -0.5))));
    float fresnel = pow(1.0 - max(0.0, dot(n, -rd)), 2.0);
    float fog = exp(-d * 0.14);

    // Periodic stone light bands along depth
    float lightShaft = 0.5 + 0.5 * sin(p.z * 2.2 - t * 2.0);
    lum = (0.14 + diff * 0.58 + fresnel * 0.45) * fog + glowAcc * (0.55 + rVocal * 0.5) * lightShaft;
    colPos = clamp(0.15 + fresnel * 0.5 + (1.0 - fog) * 0.3 + lightShaft * 0.2, 0.0, 1.0);
    edgeHint = clamp(fresnel * fog * 1.1, 0.0, 1.0);
  } else {
    lum = clamp(glowAcc * (0.7 + rVocal * 0.6), 0.0, 0.9);
    colPos = 0.72;
  }

  fragColor = packScene(lum, colPos, edgeHint);
}
`;

// 3. Celestial Silk — Layered 3D luminous ribbon waves dancing with vocals & harmonic chords
const RIBBON_SCENE_GLSL = `
void main() {
  vec2 uv = centeredUv();
  float t = uTime * uSpeed;
  float rVocal = uVocal * uReactivity;
  float rHarm = uHarmonic * uReactivity;
  float rBass = uBass * uReactivity;

  // Perspective camera tilt looking across undulating 3D silk ribbons
  vec2 p = uv * vec2(1.15, 1.35);
  float totalLum = 0.0;
  float totalCol = 0.0;
  float totalEdge = 0.0;

  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float depth = 0.35 + fi * 0.13;
    float specVal = sampleSpectrum(fi / 6.0, fi * 0.06);

    float waveFreq = 2.4 + fi * 0.35;
    float phase = t * (0.65 + fi * 0.08) + uHarmonicShift * 0.45 + fi * 0.95;

    float yWave =
      sin(p.x * waveFreq + phase) * (0.22 + rVocal * 0.16 + specVal * 0.12) +
      cos(p.x * (waveFreq * 1.8) - phase * 0.7) * (0.09 + rHarm * 0.11) +
      (fi - 2.5) * 0.16;

    float dist = abs(p.y - yWave);
    float thickness = 0.038 + rBass * 0.02 + specVal * 0.018;

    // Silk ribbon core + soft fold shading
    float core = smoothstep(thickness * 2.2, 0.0, dist);
    float ridge = smoothstep(thickness * 0.55, 0.0, dist);
    float foldShade = 0.55 + 0.45 * cos(p.x * 5.0 + phase + fi);

    float layerVal = (core * 0.62 + ridge * 0.55) * foldShade * (1.08 - depth * 0.35);
    totalLum = max(totalLum, layerVal);
    totalCol += ridge * (fi / 5.0) * 0.45;
    totalEdge = max(totalEdge, ridge * 0.95);
  }

  // Subtle ambient stardust around ribbons
  float grainHash = hash12(floor(vUv * 120.0) + floor(t * 6.0));
  if (grainHash > 0.992) {
    totalLum = max(totalLum, 0.35 + uTreble * 0.45);
  }

  float colPos = clamp(0.22 + totalCol + rVocal * 0.28 + sin(uv.x * 2.0 + t * 0.3) * 0.12, 0.0, 1.0);
  fragColor = packScene(totalLum, colPos, totalEdge);
}
`;

// 4. Event Horizon — Gravitationally lensed black hole & Doppler plasma accretion disk
const SINGULARITY_SCENE_GLSL = `
void main() {
  vec2 uv = centeredUv();
  float t = uTime * uSpeed;
  float rBass = uBass * uReactivity;
  float rSub = uSubBass * uReactivity;
  float rVocal = uVocal * uReactivity;
  float rKick = uKick * uReactivity;

  // Camera slightly tilted above accretion plane
  vec3 ro = vec3(0.0, 0.52, -3.45 + rKick * 0.14);
  vec3 rd = normalize(vec3(uv, 1.65));
  rd.yz *= rot2D(-0.14);

  vec3 pos = ro;
  vec3 vel = rd;
  float blackHoleR = 0.62 + rSub * 0.12 + rKick * 0.08;
  float accGlow = 0.0;
  float accColor = 0.0;
  bool absorbed = false;

  // Geodesic ray bending around point mass
  for (int i = 0; i < 48; i++) {
    float r = length(pos);
    if (r < blackHoleR) {
      absorbed = true;
      break;
    }

    // Gravitational deflection force ~ 1/r^3
    vec3 grav = -pos * (0.28 / max(0.18, r * r * r));
    vel = normalize(vel + grav * 0.14);
    float stepSize = clamp(r * 0.15, 0.055, 0.28);
    vec3 nextPos = pos + vel * stepSize;

    // Intersect thin glowing accretion disk near y = 0
    if (abs(pos.y) < 0.22) {
      float diskR = length(pos.xz);
      if (diskR > blackHoleR * 1.22 && diskR < 2.25) {
        float ang = atan(pos.z, pos.x);
        float swirl = fbm3(vec3(diskR * 3.5 - t * 0.8, ang * 2.0 + t * 1.4, t * 0.3));
        float radialProfile = smoothstep(blackHoleR * 1.2, blackHoleR * 1.6, diskR) *
                              smoothstep(2.25, 1.1, diskR);
        float planeFade = exp(-abs(pos.y) * 18.0);
        // Doppler beaming: left/approaching side burns brighter
        float doppler = 0.7 + 0.55 * cos(ang + 0.4);
        float energyBoost = 0.65 + rBass * 0.45 + rVocal * 0.35;

        float contrib = radialProfile * planeFade * (0.35 + swirl * 0.85) * doppler * energyBoost * 0.24;
        accGlow += contrib;
        accColor += contrib * clamp(1.25 - (diskR - blackHoleR) * 0.6, 0.0, 1.0);
      }
    }

    pos = nextPos;
    if (r > 7.5) break;
  }

  // Photon ring bright edge right around event horizon
  float screenR = length(uv);
  float photonRing = exp(-abs(screenR - 0.36 - rSub * 0.04) * 26.0) * (0.65 + rKick * 0.5);

  float lum = accGlow + photonRing;
  if (absorbed && photonRing < 0.2) {
    lum *= 0.22; // Keep shadow silhouette crisp black
  } else if (!absorbed) {
    // Distant subtle stars
    float star = hash12(floor(vel.xy * 110.0));
    if (star > 0.994) lum = max(lum, 0.42 + uTreble * 0.35);
  }

  float colPos = clamp(accColor / max(0.05, accGlow) * 0.85 + photonRing * 0.35, 0.0, 1.0);
  fragColor = packScene(clamp(lum, 0.0, 1.0), colPos, clamp(photonRing * 1.2, 0.0, 1.0));
}
`;

// 5. Acoustic Topography — Editorial Joy-Division x TouchDesigner 3D audio mountain ridges
const TOPOGRAPHY_SCENE_GLSL = `
void main() {
  vec2 uv = vUv;
  float t = uTime * uSpeed;
  float react = uReactivity;

  float lum = 0.0;
  float colPos = 0.2;
  float edgeHint = 0.0;

  // Render 22 perspective ridge lines from back (top) to front (bottom)
  const int LAYERS = 22;
  float occludedY = -1.0;

  for (int i = LAYERS - 1; i >= 0; i--) {
    float depth01 = float(i) / float(LAYERS - 1); // 0 = front, 1 = back
    float baseLineY = 0.14 + (1.0 - depth01) * 0.68;

    // Sample deterministic temporal audio history
    float bin01 = abs(uv.x * 2.0 - 1.0);
    float spec = sampleSpectrum(bin01 * 0.85, depth01 * 0.92);
    float histEnergy = sampleHistoryFeature(0.05, depth01 * 0.92);

    // Sculpt smooth editorial peaks concentrated toward center
    float envelope = exp(-pow((uv.x - 0.5) * 2.15, 2.0));
    float ridgeNoise = 0.55 + 0.45 * sin(uv.x * 14.0 + depth01 * 7.0 + t * 0.35) * cos(uv.x * 6.0 - depth01 * 4.0);
    float elev = (0.028 + spec * 0.16 + histEnergy * 0.08) * react * envelope * (0.45 + 0.55 * ridgeNoise);
    float ridgeY = 1.0 - baseLineY + elev;

    // Horizon perspective coordinate check (vUv.y = 0 is bottom, 1 is top)
    float screenY = baseLineY + elev;

    if (uv.y <= screenY && uv.y > occludedY) {
      float distFromCrest = screenY - uv.y;
      // Crisp bright crest isoline + subtle shaded slope beneath
      float crest = smoothstep(0.015, 0.002, distFromCrest);
      float slopeShade = exp(-distFromCrest * 36.0) * 0.42;

      // Cross-contour topographic hatching lines
      float hatch = smoothstep(0.85, 0.98, sin((uv.y - elev * 0.4) * 140.0));
      float lineIntensity = max(crest * (0.78 + spec * 0.35), slopeShade + hatch * 0.12);

      lum = max(lum, lineIntensity * (0.45 + 0.65 * (1.0 - depth01 * 0.65)));
      colPos = clamp(0.25 + spec * 0.5 + (1.0 - depth01) * 0.25, 0.0, 1.0);
      edgeHint = max(edgeHint, crest);
      occludedY = screenY;
    }
    // Suppress unused variable warning
    ridgeY;
  }

  fragColor = packScene(clamp(lum, 0.0, 1.0), colPos, edgeHint);
}
`;

// 6. Glass Origami — Faceted crystalline shards with sharp studio edges & chorus expansion
const ORIGAMI_SCENE_GLSL = `
float sdOcta(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}

float mapOrigami(vec3 p, float t, float rPerc, float rVocal, float rBass) {
  float spread = 0.45 + rBass * 0.28 + uKick * 0.22 * uReactivity;
  float minD = 10.0;

  // 5 rotating crystalline origami shards
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    vec3 q = p;
    q.xz *= rot2D(t * 0.48 + fi * 1.256 + uHarmonicShift * 0.2);
    q.xy *= rot2D(t * 0.33 - fi * 0.85);

    vec3 offset = vec3(
      sin(fi * 2.1 + t * 0.7),
      cos(fi * 1.7 - t * 0.6),
      sin(fi * 1.3 + t * 0.5)
    ) * (i == 0 ? 0.0 : spread);

    vec3 sPos = q - offset;
    // Sharpen & stretch facets
    sPos.y *= 0.78;
    float size = (i == 0 ? 0.92 : 0.46) * (1.0 + rVocal * 0.14 + rPerc * 0.08);
    float dShard = sdOcta(sPos, size);
    // Subtract thin diagonal plane slice for architectural origami facets
    float slice = abs(dot(sPos, normalize(vec3(1.0, 0.6, -0.4)))) - size * 0.44;
    dShard = max(dShard, slice);
    minD = min(minD, dShard);
  }
  return minD * 0.82;
}

vec3 normOrigami(vec3 p, float t, float rPerc, float rVocal, float rBass) {
  vec2 e = vec2(0.008, 0.0);
  float d = mapOrigami(p, t, rPerc, rVocal, rBass);
  return normalize(vec3(
    d - mapOrigami(p - e.xyy, t, rPerc, rVocal, rBass),
    d - mapOrigami(p - e.yxy, t, rPerc, rVocal, rBass),
    d - mapOrigami(p - e.yyx, t, rPerc, rVocal, rBass)
  ));
}

void main() {
  vec2 uv = centeredUv();
  float t = uTime * uSpeed;
  float rPerc = uPercussive * uReactivity;
  float rVocal = uVocal * uReactivity;
  float rBass = uBass * uReactivity;

  vec3 ro = vec3(0.0, 0.0, -3.5);
  vec3 rd = normalize(vec3(uv, 1.55));

  float d = 0.0;
  float minD = 10.0;
  bool hit = false;
  for (int i = 0; i < 48; i++) {
    vec3 p = ro + rd * d;
    float s = mapOrigami(p, t, rPerc, rVocal, rBass);
    minD = min(minD, s);
    if (s < 0.006) {
      hit = true;
      break;
    }
    d += s;
    if (d > 8.0) break;
  }

  float lum = 0.0;
  float colPos = 0.3;
  float edgeHint = 0.0;

  if (hit) {
    vec3 p = ro + rd * d;
    vec3 n = normOrigami(p, t, rPerc, rVocal, rBass);
    float key = max(0.0, dot(n, normalize(vec3(0.8, 0.65, -0.4))));
    float rim = pow(1.0 - max(0.0, dot(n, -rd)), 2.2);
    float spec = pow(max(0.0, dot(reflect(rd, n), normalize(vec3(-0.6, 0.8, -0.5)))), 12.0);

    lum = 0.14 + key * 0.56 + rim * 0.55 + spec * 0.45;
    colPos = clamp(0.2 + rim * 0.55 + spec * 0.35 + rVocal * 0.2, 0.0, 1.0);
    edgeHint = clamp(rim * 1.15, 0.0, 1.0);
  } else {
    lum = exp(-minD * 9.0) * (0.22 + uEnergySmooth * 0.28);
    colPos = 0.6;
  }

  fragColor = packScene(clamp(lum, 0.0, 1.0), colPos, edgeHint);
}
`;

// 7. Abyssal Bloom — Organic bioluminescent floral/medusa sculpture in dark ink space
const BLOOM_SCENE_GLSL = `
void main() {
  vec2 uv = centeredUv();
  float t = uTime * uSpeed;
  float rVocal = uVocal * uReactivity;
  float rHarm = uHarmonic * uReactivity;
  float rBass = uBass * uReactivity;

  float r = length(uv);
  float a = atan(uv.y, uv.x);

  // Subtle swaying bioluminescent core + spiraling petals
  float pulse = 1.0 + 0.14 * sin(t * 1.8) + rBass * 0.18;
  float petalCount = 7.0;

  float lum = 0.0;
  float colPos = 0.25;
  float edgeHint = 0.0;

  for (int layer = 0; layer < 4; layer++) {
    float fl = float(layer);
    float rot = t * (0.22 - fl * 0.09) + uHarmonicShift * 0.25 + fl * 0.6;
    float wa = a + rot + 0.35 * sin(r * 4.5 - t * 1.4);

    float spec = sampleSpectrum(fract((a + 3.14159) / 6.28318), fl * 0.12);
    float petalRadius = (0.22 + fl * 0.11 + rHarm * 0.08 + spec * 0.10) * pulse *
                        (0.68 + 0.32 * cos(wa * petalCount));

    float contour = exp(-abs(r - petalRadius) * (24.0 - fl * 3.0));
    float innerVeins = smoothstep(0.5, 1.0, cos(wa * petalCount * 2.0)) *
                       smoothstep(petalRadius, 0.05, r) * (0.32 + rVocal * 0.35);

    float layerInten = contour * (0.85 - fl * 0.12) + innerVeins * 0.55;
    lum = max(lum, layerInten);
    colPos += contour * (0.18 + fl * 0.16);
    edgeHint = max(edgeHint, contour);
  }

  // Soft glowing core orb
  float core = exp(-r * (7.5 - rVocal * 2.0)) * (0.65 + uKick * 0.45 * uReactivity);
  lum = clamp(lum + core, 0.0, 1.0);
  colPos = clamp(colPos * 0.65 + core * 0.45, 0.0, 1.0);

  fragColor = packScene(lum, colPos, clamp(edgeHint, 0.0, 1.0));
}
`;

// 8. Audio Monolith — Brutalist obsidian slab + orbiting harmonic rings + perspective floor
const MONOLITH_SCENE_GLSL = `
float sdBox3(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

float sdRing(vec3 p, float R, float r) {
  vec2 q = vec2(length(p.xz) - R, p.y);
  return length(q) - r;
}

float mapMonolith(vec3 p, float t, float rBass, float rVocal) {
  // Ground floor plane
  float floorD = p.y + 1.25;

  // Rotating levitating brutalist monolith
  vec3 mp = p - vec3(0.0, 0.05 + sin(t * 1.1) * 0.06, 0.0);
  mp.xz *= rot2D(t * 0.38 + uHarmonicShift * 0.18);
  float slab = sdBox3(mp, vec3(0.46, 1.08 + rBass * 0.08, 0.22)) - 0.03;

  // Orbiting tilted harmonic rings
  vec3 r1p = p - vec3(0.0, 0.05, 0.0);
  r1p.xy *= rot2D(0.45 + sin(t * 0.5) * 0.25);
  r1p.yz *= rot2D(t * 0.65);
  float ring1 = sdRing(r1p, 1.12 + rVocal * 0.14, 0.045 + uKick * 0.02 * uReactivity);

  vec3 r2p = p - vec3(0.0, 0.05, 0.0);
  r2p.xy *= rot2D(-0.55);
  r2p.xz *= rot2D(-t * 0.55);
  float ring2 = sdRing(r2p, 1.38 + rBass * 0.15, 0.038);

  return min(floorD, min(slab, min(ring1, ring2))) * 0.85;
}

vec3 normMonolith(vec3 p, float t, float rBass, float rVocal) {
  vec2 e = vec2(0.008, 0.0);
  float d = mapMonolith(p, t, rBass, rVocal);
  return normalize(vec3(
    d - mapMonolith(p - e.xyy, t, rBass, rVocal),
    d - mapMonolith(p - e.yxy, t, rBass, rVocal),
    d - mapMonolith(p - e.yyx, t, rBass, rVocal)
  ));
}

void main() {
  vec2 uv = centeredUv();
  float t = uTime * uSpeed;
  float rBass = uBass * uReactivity;
  float rVocal = uVocal * uReactivity;

  vec3 ro = vec3(0.0, 0.28, -3.75);
  vec3 rd = normalize(vec3(uv, 1.55));
  rd.yz *= rot2D(-0.08);

  float d = 0.0;
  bool hit = false;
  for (int i = 0; i < 48; i++) {
    vec3 p = ro + rd * d;
    float s = mapMonolith(p, t, rBass, rVocal);
    if (s < 0.008) {
      hit = true;
      break;
    }
    d += s;
    if (d > 14.0) break;
  }

  float lum = 0.0;
  float colPos = 0.2;
  float edgeHint = 0.0;

  if (hit) {
    vec3 p = ro + rd * d;
    vec3 n = normMonolith(p, t, rBass, rVocal);
    float fog = exp(-d * 0.14);

    if (p.y < -1.2) {
      // Architectural perspective grid lines on floor
      vec2 grid = abs(fract(p.xz * 1.15 - vec2(0.0, t * 0.6)) - 0.5);
      float line = smoothstep(0.05, 0.008, min(grid.x, grid.y));
      lum = line * 0.55 * fog;
      colPos = 0.28;
      edgeHint = line * 0.6;
    } else {
      float key = max(0.0, dot(n, normalize(vec3(0.6, 0.8, -0.5))));
      float rim = pow(1.0 - max(0.0, dot(n, -rd)), 2.2);
      lum = (0.16 + key * 0.52 + rim * 0.62) * fog;
      colPos = clamp(0.25 + rim * 0.55 + rVocal * 0.2, 0.0, 1.0);
      edgeHint = clamp(rim * 1.15, 0.0, 1.0);
    }
  } else {
    // Distant subtle halo behind monolith
    float halo = exp(-length(uv - vec2(0.0, 0.05)) * 4.5) * (0.28 + rVocal * 0.35);
    lum = halo;
    colPos = 0.7;
  }

  fragColor = packScene(clamp(lum, 0.0, 1.0), colPos, edgeHint);
}
`;

export const CINEMA_SCENES: Record<CinemaSceneId, CinemaSceneMeta> = {
  chrome: {
    id: 'chrome',
    name: 'Liquid Chrome',
    tagline: 'Sculptural 3D ferrofluid orb with studio Fresnel & negative space',
    preferredSections: ['drop', 'verse', 'breakdown'],
    fragmentBody: CHROME_SCENE_GLSL,
  },
  cathedral: {
    id: 'cathedral',
    name: 'Brutalist Cathedral',
    tagline: 'Infinite Gothic KIFS architecture & volumetric light shafts',
    preferredSections: ['drop', 'buildup'],
    fragmentBody: CATHEDRAL_SCENE_GLSL,
  },
  ribbon: {
    id: 'ribbon',
    name: 'Celestial Silk',
    tagline: 'Layered 3D silk ribbons driven by vocals & chord shifts',
    preferredSections: ['intro', 'verse', 'breakdown', 'outro'],
    fragmentBody: RIBBON_SCENE_GLSL,
  },
  singularity: {
    id: 'singularity',
    name: 'Event Horizon',
    tagline: 'Gravitationally lensed black hole & Doppler accretion disk',
    preferredSections: ['drop', 'buildup', 'outro'],
    fragmentBody: SINGULARITY_SCENE_GLSL,
  },
  topography: {
    id: 'topography',
    name: 'Acoustic Topography',
    tagline: 'Editorial 3D ridge terrain sculpted from live spectrum history',
    preferredSections: ['intro', 'verse', 'breakdown'],
    fragmentBody: TOPOGRAPHY_SCENE_GLSL,
  },
  origami: {
    id: 'origami',
    name: 'Glass Origami',
    tagline: 'Faceted 3D shards bursting open on choruses & drops',
    preferredSections: ['drop', 'buildup'],
    fragmentBody: ORIGAMI_SCENE_GLSL,
  },
  bloom: {
    id: 'bloom',
    name: 'Abyssal Bloom',
    tagline: 'Organic bioluminescent petals pulsing with harmony & melody',
    preferredSections: ['intro', 'breakdown', 'verse', 'outro'],
    fragmentBody: BLOOM_SCENE_GLSL,
  },
  monolith: {
    id: 'monolith',
    name: 'Audio Monolith',
    tagline: 'Obsidian monolith with orbiting harmonic rings & perspective floor',
    preferredSections: ['verse', 'buildup', 'drop'],
    fragmentBody: MONOLITH_SCENE_GLSL,
  },
};

export const CINEMA_SCENE_LIST: CinemaSceneMeta[] = [
  CINEMA_SCENES.chrome,
  CINEMA_SCENES.topography,
  CINEMA_SCENES.ribbon,
  CINEMA_SCENES.singularity,
  CINEMA_SCENES.cathedral,
  CINEMA_SCENES.origami,
  CINEMA_SCENES.bloom,
  CINEMA_SCENES.monolith,
];
