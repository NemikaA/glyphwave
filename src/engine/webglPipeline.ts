import { sampleTrackAt } from '../audio/analyzer.ts';
import type { AnalyzedTrack, AudioFrame } from '../audio/types.ts';
import type { TransitionType } from '../visuals/grid.ts';
import {
  THEMES,
  sampleThemeLut,
  type CharsetId,
  type ThemeId,
} from '../visuals/themes.ts';
import {
  MAX_RAMP_GLYPHS,
  buildGlyphAtlas,
  type GlyphAtlasData,
} from './glyphAtlas.ts';
import {
  CINEMA_SCENES,
  COMMON_SCENE_GLSL,
  type CinemaSceneId,
} from './shaders/scenes.ts';

export type AsciiRenderMode = 'pro-edge-shape' | 'shape-6d' | 'classic-luma';
export type LayerStyleId =
  | 'anime-split'
  | 'pure-lines'
  | 'atkinson-dither'
  | 'unified';

/**
 * Pure reference helper mirroring the GPU temporal hysteresis decision
 * (IFAKA/ascii-shader "typist with memory") for deterministic unit testing.
 */
export function selectGlyphWithHysteresis(
  prevIdx: number,
  prevError: number,
  bestIdx: number,
  bestError: number,
  stability: number,
  edgeChanged = false,
): number {
  if (prevIdx < 0 || edgeChanged || stability <= 0) return bestIdx;
  const margin = stability * 0.22;
  return bestError + margin < prevError ? bestIdx : prevIdx;
}

export function computeCellFlickerRate(sequence: number[][]): number {
  if (sequence.length < 3 || sequence[0].length === 0) return 0;
  let flips = 0;
  let total = 0;
  for (let t = 1; t < sequence.length - 1; t++) {
    const prev = sequence[t - 1];
    const cur = sequence[t];
    const next = sequence[t + 1];
    for (let i = 0; i < cur.length; i++) {
      total++;
      if (prev[i] === next[i] && cur[i] !== prev[i]) {
        flips++;
      }
    }
  }
  return total > 0 ? flips / total : 0;
}

export interface PipelineRenderParams {
  width: number;
  height: number;
  cols: number;
  rows: number;
  time: number;
  track: AnalyzedTrack;
  frame: AudioFrame;
  sceneId: CinemaSceneId;
  prevSceneId?: CinemaSceneId | null;
  transitionProgress?: number;
  transitionType?: TransitionType;
  themeId: ThemeId;
  charsetId: CharsetId;
  asciiMode: AsciiRenderMode;
  layerStyle: LayerStyleId;
  stability: number;
  dualTone: number;
  contrast: number;
  edgeDetail: number;
  trails: number;
  glow: number;
  grain: number;
  scanlines: boolean;
  glitch: boolean;
  reactivity: number;
  speed: number;
}

export interface ExternalCanvasRenderParams {
  width: number;
  height: number;
  cols: number;
  rows: number;
  time: number;
  frame: AudioFrame;
  sourceCanvasA: HTMLCanvasElement;
  sourceCanvasB?: HTMLCanvasElement | null;
  gbufferCanvas?: HTMLCanvasElement | null;
  transitionProgress?: number;
  transitionType?: TransitionType;
  themeId: ThemeId;
  charsetId: CharsetId;
  asciiMode: AsciiRenderMode;
  layerStyle: LayerStyleId;
  stability: number;
  dualTone: number;
  contrast: number;
  edgeDetail: number;
  trails: number;
  glow: number;
  grain: number;
  scanlines: boolean;
  glitch: boolean;
}

const FULLSCREEN_VERT = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const STORY_IMPORT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform int uPassThroughRgb;

void main() {
  vec3 rgb = texture(uTex, vUv).rgb;
  if (uPassThroughRgb == 1) {
    fragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
    return;
  }
  float lum = dot(rgb, vec3(0.299, 0.587, 0.114));
  float colPos = clamp(lum * 0.78 + max(0.0, rgb.r - rgb.b) * 0.45, 0.0, 1.0);
  float edgeHint = smoothstep(0.55, 0.96, lum);
  fragColor = vec4(clamp(lum, 0.0, 1.0), colPos, edgeHint, 1.0);
}
`;

const FEEDBACK_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneA;
uniform sampler2D uSceneB;
uniform sampler2D uPrevFb;
uniform float uMixB;
uniform int uTransType;
uniform float uTrails;
uniform float uEnergy;
uniform float uKick;
uniform int uIsTrueColorSrc;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec4 a = texture(uSceneA, vUv);
  vec4 cur = a;

  if (uMixB > 0.001) {
    vec4 b = texture(uSceneB, vUv);
    float w = uMixB;
    if (uTransType == 1) {
      float dist = length(vUv - 0.5) * 1.42;
      float edge = uMixB * 1.35 - 0.15;
      w = 1.0 - smoothstep(edge, edge + 0.18, dist);
    } else if (uTransType == 2) {
      float edge = uMixB * 1.25 - 0.12;
      w = 1.0 - smoothstep(edge, edge + 0.14, 1.0 - vUv.y);
    } else if (uTransType == 3) {
      w = step(hash12(floor(vUv * 120.0)), uMixB);
    }
    cur = mix(a, b, clamp(w, 0.0, 1.0));
  }

  vec2 fbUv = (vUv - 0.5) * (1.0 - 0.004 * (0.4 + uEnergy + uKick * 0.4)) + 0.5;
  vec4 prev = texture(uPrevFb, clamp(fbUv, 0.0, 1.0));

  float decay = clamp(uTrails, 0.0, 0.85);
  if (uIsTrueColorSrc == 1) {
    vec3 mergedRgb = max(cur.rgb, prev.rgb * decay);
    fragColor = vec4(mergedRgb, 1.0);
    return;
  }

  float mergedLum = max(cur.r, prev.r * decay);
  float mergedCol = cur.r >= prev.r * decay ? cur.g : mix(prev.g, cur.g, 0.35);
  float mergedEdge = max(cur.b, prev.b * decay * 0.5);

  fragColor = vec4(mergedLum, mergedCol, mergedEdge, 1.0);
}
`;

// Pass 3A: Per-Cell MRT Solver (cols x rows)
// Combines Acerola 5-tap edge voting (G-Buffer Depth + View Normals + Luma),
// Alex Harri 6D shape vectors, IFAKA temporal glyph hysteresis,
// Amir-Abushanab dual-tone FG/BG fitting, and multi-layer styles.
const CELL_SOLVER_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;

layout(location = 0) out vec4 outGlyph;   // (col/32, row/2, error, flags: bit0=edge, bit1=isHero)
layout(location = 1) out vec4 outFgColor; // (fgR, fgG, fgB, inkStrength)
layout(location = 2) out vec4 outBgColor; // (bgR, bgG, bgB, 1.0)

uniform sampler2D uSceneTex;
uniform sampler2D uGBufTex;
uniform sampler2D uPrevGlyphTex;
uniform sampler2D uShapeTex;
uniform sampler2D uLutTex;

uniform vec2 uGridSize;
uniform vec2 uSceneTexel;
uniform int uRampCount;
uniform int uAsciiMode;     // 0=pro-edge-shape, 1=shape-6d, 2=classic-luma
uniform int uLayerStyle;    // 0=anime-split, 1=pure-lines, 2=atkinson-dither, 3=unified
uniform int uHasGBuffer;
uniform int uHasPrevGlyph;
uniform float uStability;   // 0..1 temporal hysteresis strength
uniform float uDualTone;    // 0..1 FG/BG cell color fitting strength
uniform float uContrast;
uniform float uEdgeDetail;
uniform int uIsLightMode;
uniform int uUseTrueColor;
uniform vec3 uBgColor;
uniform vec3 uEdgeAccent;
uniform float uGlitch;
uniform float uSnare;
uniform float uTime;

const float MAX_RAMP_F = 32.0;

float bayer8(vec2 p) {
  vec2 c = floor(mod(p, 8.0));
  int x = int(c.x);
  int y = int(c.y);
  // Recursive 8x8 Bayer threshold approximation via bit-interleaving
  float v = 0.0;
  float scale = 0.5;
  for (int b = 2; b >= 0; b--) {
    int bx = (x >> b) & 1;
    int by = (y >> b) & 1;
    int cell = (by << 1) | (bx ^ by);
    float m = cell == 0 ? 0.0 : cell == 1 ? 2.0 : cell == 2 ? 3.0 : 1.0;
    v += m * scale;
    scale *= 0.25;
  }
  return clamp(v / 1.3333, 0.0, 1.0) - 0.5;
}

float sampleLumAt(vec2 uv) {
  vec3 c = texture(uSceneTex, clamp(uv, 0.0, 1.0)).rgb;
  if (uUseTrueColor == 1) {
    float luma = dot(c, vec3(0.299, 0.587, 0.114));
    float maxCh = max(c.r, max(c.g, c.b));
    return mix(luma, maxCh, 0.45);
  }
  return c.r;
}

// Computes multi-channel gradient (Luma + G-Buffer Depth + G-Buffer View Normals)
vec3 computeEdgeGrad(vec2 uv, vec2 stepUv) {
  float tl = sampleLumAt(uv + vec2(-stepUv.x,  stepUv.y));
  float tc = sampleLumAt(uv + vec2(      0.0,  stepUv.y));
  float tr = sampleLumAt(uv + vec2( stepUv.x,  stepUv.y));
  float ml = sampleLumAt(uv + vec2(-stepUv.x,       0.0));
  float mr = sampleLumAt(uv + vec2( stepUv.x,       0.0));
  float bl = sampleLumAt(uv + vec2(-stepUv.x, -stepUv.y));
  float bc = sampleLumAt(uv + vec2(      0.0, -stepUv.y));
  float br = sampleLumAt(uv + vec2( stepUv.x, -stepUv.y));

  float gx = (-tl - 2.0 * ml - bl + tr + 2.0 * mr + br) * 0.42;
  float gy = ( tl + 2.0 * tc + tr - bl - 2.0 * bc - br) * 0.42;

  if (uHasGBuffer == 1) {
    vec3 gtl = texture(uGBufTex, clamp(uv + vec2(-stepUv.x,  stepUv.y), 0.0, 1.0)).rgb;
    vec3 gtc = texture(uGBufTex, clamp(uv + vec2(      0.0,  stepUv.y), 0.0, 1.0)).rgb;
    vec3 gtr = texture(uGBufTex, clamp(uv + vec2( stepUv.x,  stepUv.y), 0.0, 1.0)).rgb;
    vec3 gml = texture(uGBufTex, clamp(uv + vec2(-stepUv.x,       0.0), 0.0, 1.0)).rgb;
    vec3 gmr = texture(uGBufTex, clamp(uv + vec2( stepUv.x,       0.0), 0.0, 1.0)).rgb;
    vec3 gbl = texture(uGBufTex, clamp(uv + vec2(-stepUv.x, -stepUv.y), 0.0, 1.0)).rgb;
    vec3 gbc = texture(uGBufTex, clamp(uv + vec2(      0.0, -stepUv.y), 0.0, 1.0)).rgb;
    vec3 gbr = texture(uGBufTex, clamp(uv + vec2( stepUv.x, -stepUv.y), 0.0, 1.0)).rgb;

    // Depth silhouette edges (B channel has guaranteed >= 0.10 jump between Hero & Sun/BG)
    float dgx = (-gtl.b - 2.0 * gml.b - gbl.b + gtr.b + 2.0 * gmr.b + gbr.b) * 1.45;
    float dgy = ( gtl.b + 2.0 * gtc.b + gtr.b - gbl.b - 2.0 * gbc.b - gbr.b) * 1.45;

    // Surface normal crease edges (R=nx, G=ny)
    float ngx = (-gtl.r - 2.0 * gml.r - gbl.r + gtr.r + 2.0 * gmr.r + gbr.r) * 0.65;
    float ngy = ( gtl.g + 2.0 * gtc.g + gtr.g - gbl.g - 2.0 * gbc.g - gbr.g) * 0.65;

    // Pick strongest structural edge gradient while preserving sign direction
    float lumaMag = length(vec2(gx, gy));
    float depthMag = length(vec2(dgx, dgy));
    float normMag = length(vec2(ngx, ngy));

    vec2 winGrad = vec2(gx, gy);
    if (depthMag >= lumaMag && depthMag >= normMag) {
      winGrad = vec2(dgx, dgy);
    } else if (normMag > lumaMag) {
      winGrad = vec2(ngx, ngy);
    }
    return vec3(winGrad, max(lumaMag, max(depthMag, normMag)));
  }

  return vec3(gx, gy, length(vec2(gx, gy)));
}

float evalShapeError(int k, vec3 targetA, vec3 targetB) {
  float u = (float(k) + 0.5) / MAX_RAMP_F;
  vec4 svA = texture(uShapeTex, vec2(u, 0.25));
  vec4 svB = texture(uShapeTex, vec2(u, 0.75));
  vec3 dA = targetA - svA.rgb;
  vec3 dB = targetB - svB.rgb;
  return dot(dA, dA) + dot(dB, dB);
}

void main() {
  vec2 cellId = floor(vUv * uGridSize);
  vec2 sampleCellId = cellId;

  if (uGlitch > 0.5 && uSnare > 0.48) {
    float rowH = fract(sin(cellId.y * 91.7 + floor(uTime * 28.0) * 17.3) * 43758.5453);
    if (rowH > 0.90) {
      sampleCellId.x += floor((rowH - 0.93) * 28.0 * uSnare);
    }
  }

  vec2 cellUvBase = sampleCellId / uGridSize;
  vec2 cellUvSize = 1.0 / uGridSize;
  vec2 cellCenterUv = cellUvBase + cellUvSize * 0.5;

  vec4 centerSample = texture(uSceneTex, clamp(cellCenterUv, 0.0, 1.0));
  float centerLum = uUseTrueColor == 1
    ? mix(dot(centerSample.rgb, vec3(0.299, 0.587, 0.114)), max(centerSample.r, max(centerSample.g, centerSample.b)), 0.45)
    : centerSample.r;
  float colorPos = uUseTrueColor == 1
    ? clamp(centerLum * 0.78 + max(0.0, centerSample.r - centerSample.b) * 0.45, 0.0, 1.0)
    : centerSample.g;
  float sceneEdgeHint = uUseTrueColor == 1
    ? smoothstep(0.55, 0.96, centerLum)
    : centerSample.b;

  // Determine Foreground Hero vs Background layer from G-Buffer depth
  bool isHero = false;
  if (uHasGBuffer == 1) {
    float gDepth = texture(uGBufTex, clamp(cellCenterUv, 0.0, 1.0)).b;
    isHero = gDepth > 0.51;
  }

  // 1. Sample 6 staggered sub-regions (Alex Harri 6D shape vector)
  vec2 s0 = vec2(0.28, 1.0 - 0.22);
  vec2 s1 = vec2(0.72, 1.0 - 0.16);
  vec2 s2 = vec2(0.28, 1.0 - 0.54);
  vec2 s3 = vec2(0.72, 1.0 - 0.46);
  vec2 s4 = vec2(0.28, 1.0 - 0.84);
  vec2 s5 = vec2(0.72, 1.0 - 0.78);

  float v0 = sampleLumAt(cellUvBase + cellUvSize * s0);
  float v1 = sampleLumAt(cellUvBase + cellUvSize * s1);
  float v2 = sampleLumAt(cellUvBase + cellUvSize * s2);
  float v3 = sampleLumAt(cellUvBase + cellUvSize * s3);
  float v4 = sampleLumAt(cellUvBase + cellUvSize * s4);
  float v5 = sampleLumAt(cellUvBase + cellUvSize * s5);

  float maxV = max(max(v0, v1), max(max(v2, v3), max(v4, v5)));
  float minV = min(min(v0, v1), min(min(v2, v3), min(v4, v5)));
  float avgRaw = (v0 + v1 + v2 + v3 + v4 + v5 + centerLum) / 7.0;

  // Contrast exponentiation (softer on BG in anime-split mode so hero stands out cleanly)
  float layerContrast = (uLayerStyle == 0 && uHasGBuffer == 1 && !isHero)
    ? max(1.0, uContrast * 0.75)
    : max(1.0, uContrast);

  float c0 = pow(clamp(v0, 0.0, 1.0), layerContrast);
  float c1 = pow(clamp(v1, 0.0, 1.0), layerContrast);
  float c2 = pow(clamp(v2, 0.0, 1.0), layerContrast);
  float c3 = pow(clamp(v3, 0.0, 1.0), layerContrast);
  float c4 = pow(clamp(v4, 0.0, 1.0), layerContrast);
  float c5 = pow(clamp(v5, 0.0, 1.0), layerContrast);
  float avgC = (c0 + c1 + c2 + c3 + c4 + c5) / 6.0;

  // 2. Acerola 5-Tap Multi-Sample Edge-Angle Voting inside the cell
  vec2 stepUv = max(uSceneTexel * 1.5, cellUvSize * 0.35);
  float votePipe = 0.0;
  float voteDash = 0.0;
  float voteSlash = 0.0;
  float voteBack = 0.0;
  float maxEdgeMag = 0.0;

  vec2 tapOffsets[5] = vec2[5](
    vec2(0.0, 0.0),
    vec2(-0.22,  0.22),
    vec2( 0.22,  0.22),
    vec2(-0.22, -0.22),
    vec2( 0.22, -0.22)
  );

  for (int t = 0; t < 5; t++) {
    vec3 eg = computeEdgeGrad(cellCenterUv + tapOffsets[t] * cellUvSize, stepUv);
    maxEdgeMag = max(maxEdgeMag, eg.z);
    if (eg.z > 0.14) {
      float agx = abs(eg.x);
      float agy = abs(eg.y);
      if (agx > agy * 2.05) {
        votePipe += eg.z;
      } else if (agy > agx * 2.05) {
        voteDash += eg.z;
      } else if ((eg.x * eg.y) < 0.0) {
        voteSlash += eg.z;
      } else {
        voteBack += eg.z;
      }
    }
  }

  float totalVotes = votePipe + voteDash + voteSlash + voteBack;
  float edgePower = maxEdgeMag + sceneEdgeHint * 0.2 * (maxV - minV + 0.15);
  float baseThresh = mix(0.68, 0.18, clamp(uEdgeDetail, 0.0, 1.0));
  if (uLayerStyle == 1) baseThresh *= 0.78; // pure-lines favors structural lines

  bool useEdgeGlyph =
    (uAsciiMode == 0) &&
    (uEdgeDetail > 0.02) &&
    (edgePower > baseThresh) &&
    (totalVotes > 0.2) &&
    (maxV > 0.05 || (uHasGBuffer == 1 && isHero));

  int chosenCol = 0;
  int chosenRow = 1;
  float chosenErr = 0.0;

  if (useEdgeGlyph) {
    chosenRow = 0;
    float bestV = votePipe;
    chosenCol = 1; // '|'
    if (voteDash > bestV) { bestV = voteDash; chosenCol = 2; } // '-'
    if (voteSlash > bestV) { bestV = voteSlash; chosenCol = 3; } // '/'
    if (voteBack > bestV) { bestV = voteBack; chosenCol = 4; } // '\'
    chosenErr = 0.0;
  } else {
    chosenRow = 1;

    if (uLayerStyle == 1) {
      // Pure Line Art (IFAKA): sparse stipple marks only in bright areas, clean calm void elsewhere
      float dither = bayer8(cellId);
      float markThresh = isHero ? 0.22 : 0.42;
      if (avgRaw + dither * 0.16 < markThresh) {
        chosenCol = 0;
      } else {
        int maxSparse = min(max(1, uRampCount - 1), isHero ? 5 : 3);
        chosenCol = clamp(int(round(avgC * float(maxSparse))), 1, maxSparse);
      }
    } else if (uLayerStyle == 2) {
      // Atkinson / Bayer 8x8 Dither (Codeptor/glyph aesthetic)
      float dither = bayer8(cellId);
      float q = clamp(pow(avgRaw, layerContrast * 0.85) + dither * 0.36, 0.0, 1.0);
      chosenCol = int(round(q * float(max(1, uRampCount - 1))));
    } else if (uAsciiMode <= 1) {
      // Alex Harri 6D Shape-Vector matching
      if (avgRaw < 0.022 && maxV < 0.045) {
        chosenCol = 0;
        chosenErr = 0.0;
      } else {
        float dither = bayer8(cellId) * (uLayerStyle == 0 && !isHero ? 0.08 : 0.035);
        float bgScale = (uLayerStyle == 0 && uHasGBuffer == 1 && !isHero) ? 0.72 : 1.0;
        vec3 targetA = clamp(vec3(c0, c1, c2) * bgScale + dither, 0.0, 1.0);
        vec3 targetB = clamp(vec3(c3, c4, c5) * bgScale + dither, 0.0, 1.0);

        float bestDist = 1e9;
        int bestIdx = 0;
        for (int k = 0; k < 32; k++) {
          if (k >= uRampCount) break;
          float dist = evalShapeError(k, targetA, targetB);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = k;
          }
        }

        // IFAKA Temporal Hysteresis ("Typist with Memory")
        if (uHasPrevGlyph == 1 && uStability > 0.01) {
          vec4 prev = texture(uPrevGlyphTex, vUv);
          int prevCol = int(round(prev.r * MAX_RAMP_F));
          int prevRow = int(round(prev.g * 2.0));
          bool prevWasEdge = prev.a > 0.45 && prev.a < 0.75;
          if (prevRow == 1 && !prevWasEdge && prevCol >= 0 && prevCol < uRampCount) {
            float prevDist = evalShapeError(prevCol, targetA, targetB);
            if (bestDist + uStability * 0.22 >= prevDist) {
              bestIdx = prevCol;
              bestDist = prevDist;
            }
          }
        }

        chosenCol = bestIdx;
        chosenErr = clamp(bestDist, 0.0, 1.0);
      }
    } else {
      // Classic luma ramp
      float lumDith = clamp(pow(avgRaw, layerContrast * 0.85) + bayer8(cellId) * 0.05, 0.0, 1.0);
      chosenCol = int(round(lumDith * float(max(1, uRampCount - 1))));
    }
  }

  // 3. Dual-Tone FG/BG Cell Color Fitting (Amir-Abushanab/ascii-fx) or True-Color Preservation
  float highLum = max(max(v0, v1), max(v2, max(v3, max(v4, v5))));
  float lowLum = min(min(v0, v1), min(min(v2, v3), min(v4, v5)));

  vec3 fgRgb;
  vec3 bgRgb;
  float inkStrength;

  if (uUseTrueColor == 1) {
    vec3 cTap0 = centerSample.rgb;
    vec3 cTap1 = texture(uSceneTex, clamp(cellUvBase + cellUvSize * s0, 0.0, 1.0)).rgb;
    vec3 cTap2 = texture(uSceneTex, clamp(cellUvBase + cellUvSize * s1, 0.0, 1.0)).rgb;
    vec3 cTap3 = texture(uSceneTex, clamp(cellUvBase + cellUvSize * s4, 0.0, 1.0)).rgb;
    vec3 cTap4 = texture(uSceneTex, clamp(cellUvBase + cellUvSize * s5, 0.0, 1.0)).rgb;
    float w0 = max(cTap0.r, max(cTap0.g, cTap0.b)) + 0.002;
    float w1 = max(cTap1.r, max(cTap1.g, cTap1.b)) + 0.002;
    float w2 = max(cTap2.r, max(cTap2.g, cTap2.b)) + 0.002;
    float w3 = max(cTap3.r, max(cTap3.g, cTap3.b)) + 0.002;
    float w4 = max(cTap4.r, max(cTap4.g, cTap4.b)) + 0.002;
    vec3 peakRgb = (cTap0 * w0 + cTap1 * w1 + cTap2 * w2 + cTap3 * w3 + cTap4 * w4) / (w0 + w1 + w2 + w3 + w4);
    float maxCh = max(peakRgb.r, max(peakRgb.g, peakRgb.b));
    float peakMax = max(max(w0, w1), max(w2, max(w3, w4)));
    vec3 vividRgb = maxCh > 0.008 ? peakRgb / maxCh : vec3(0.0);
    float lumLift = clamp(pow(peakMax, 0.52) * 1.22, 0.0, 1.0);
    fgRgb = mix(peakRgb * 1.25, vividRgb * lumLift, 0.82);
    if (useEdgeGlyph) {
      fgRgb = mix(fgRgb, vividRgb * max(0.75, lumLift), 0.35);
    }
    bgRgb = mix(uBgColor, peakRgb * 0.28, uDualTone * clamp(lowLum * 0.5, 0.0, 0.45));
    inkStrength = clamp(0.76 + highLum * 0.28, 0.0, 1.0);
  } else {
    float fgLutU = clamp(colorPos * 0.65 + max(avgC, highLum) * 0.35, 0.0, 1.0);
    fgRgb = texture(uLutTex, vec2(fgLutU, 0.5)).rgb;
    if (useEdgeGlyph) {
      fgRgb = mix(fgRgb, uEdgeAccent, isHero ? 0.85 : 0.65);
    }

    vec3 localBgTone = texture(uLutTex, vec2(clamp(lowLum * 0.7, 0.0, 1.0), 0.5)).rgb;
    float bgMixAmt = uDualTone * clamp(lowLum * 0.55, 0.0, 0.48) * (uIsLightMode == 1 ? 0.25 : 0.65);
    bgRgb = mix(uBgColor, localBgTone, bgMixAmt);

    inkStrength = uIsLightMode == 1
      ? clamp(0.45 + avgRaw * 0.55 + (useEdgeGlyph ? 0.38 : 0.0), 0.0, 1.0)
      : clamp((isHero ? 0.48 : 0.28) + avgRaw * 0.72 + (useEdgeGlyph ? 0.42 : 0.0), 0.0, 1.0);

    if (uLayerStyle == 0 && uHasGBuffer == 1 && !isHero && !useEdgeGlyph) {
      inkStrength *= 0.72; // Calmer background contrast in Anime Split mode
    }
  }

  float flagVal = (useEdgeGlyph ? 0.5 : 0.0) + (isHero ? 0.25 : 0.0);
  outGlyph = vec4(float(chosenCol) / MAX_RAMP_F, float(chosenRow) / 2.0, chosenErr, flagVal);
  outFgColor = vec4(fgRgb, inkStrength);
  outBgColor = vec4(bgRgb, 1.0);
}
`;

// Pass 3B: Full-Resolution Crisp Glyph Rasterizer
const ASCII_RASTER_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uGlyphTex;
uniform sampler2D uFgTex;
uniform sampler2D uBgTex;
uniform sampler2D uAtlasTex;
uniform vec2 uGridSize;

const float MAX_RAMP_F = 32.0;

void main() {
  vec2 gridPos = vUv * uGridSize;
  vec2 cellUv = (floor(gridPos) + 0.5) / uGridSize;
  vec2 cellLocal = fract(gridPos);

  vec4 gInfo = texture(uGlyphTex, cellUv);
  vec4 fg = texture(uFgTex, cellUv);
  vec3 bg = texture(uBgTex, cellUv).rgb;

  int atlasCol = int(round(gInfo.r * MAX_RAMP_F));
  int atlasRow = int(round(gInfo.g * 2.0));

  vec2 cellTopDown = vec2(cellLocal.x, 1.0 - cellLocal.y);
  vec2 insetUv = clamp(cellTopDown, 0.04, 0.96);
  vec2 atlasUv = vec2(
    (float(atlasCol) + insetUv.x) / MAX_RAMP_F,
    (float(atlasRow) + insetUv.y) * 0.5
  );
  float glyphAlpha = texture(uAtlasTex, atlasUv).a;

  vec3 finalRgb = mix(bg, fg.rgb, glyphAlpha * fg.a);
  fragColor = vec4(finalRgb, 1.0);
}
`;

const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uDir;
uniform float uThreshold;
uniform int uExtract;

void main() {
  vec3 sum = vec3(0.0);
  float weights[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);

  for (int i = -4; i <= 4; i++) {
    int wi = i < 0 ? -i : i;
    vec3 c = texture(uTex, clamp(vUv + uDir * float(i) * 1.6, 0.0, 1.0)).rgb;
    if (uExtract == 1) {
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      c *= smoothstep(uThreshold, uThreshold + 0.35, lum);
    }
    sum += c * weights[wi];
  }
  fragColor = vec4(sum, 1.0);
}
`;

const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uAsciiTex;
uniform sampler2D uBloomTex;
uniform vec2 uResolution;
uniform float uGlow;
uniform float uGrain;
uniform int uScanlines;
uniform int uGlitch;
uniform int uIsLightMode;
uniform float uKick;
uniform float uSnare;
uniform float uTime;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 uv = (vUv - 0.5) * (1.0 - uKick * 0.008) + 0.5;
  vec3 col = texture(uAsciiTex, uv).rgb;

  if (uGlitch == 1 && (uKick > 0.52 || uSnare > 0.52)) {
    float shift = (uKick * 2.0 + uSnare * 3.0) / max(1.0, uResolution.x);
    float r = texture(uAsciiTex, clamp(uv + vec2(shift, 0.0), 0.0, 1.0)).r;
    float b = texture(uAsciiTex, clamp(uv - vec2(shift, 0.0), 0.0, 1.0)).b;
    col = vec3(mix(col.r, r, 0.65), col.g, mix(col.b, b, 0.65));
  }

  if (uIsLightMode == 0 && uGlow > 0.02) {
    vec3 bloom = texture(uBloomTex, uv).rgb;
    col += bloom * (uGlow * (0.85 + uKick * 0.25));
  }

  if (uScanlines == 1) {
    float scan = 0.88 + 0.12 * sin(uv.y * uResolution.y * 1.57);
    col *= scan;
  }

  if (uGrain > 0.005) {
    float g = (hash12(uv * uResolution + fract(uTime * 19.3) * 100.0) - 0.5) * uGrain;
    col += g;
  }

  float dist = length((vUv - 0.5) * vec2(1.0, uResolution.y / max(1.0, uResolution.x)));
  float vig = 1.0 - smoothstep(0.42, 0.96, dist) * (uIsLightMode == 1 ? 0.14 : 0.16);
  col *= vig;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

interface FboTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

interface CellMrtTarget {
  fbo: WebGLFramebuffer;
  glyphTex: WebGLTexture;
  fgTex: WebGLTexture;
  bgTex: WebGLTexture;
  width: number;
  height: number;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function createProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Failed to create WebGL program');
  gl.attachShader(prog, vert);
  gl.attachShader(prog, frag);
  gl.linkProgram(prog);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'Unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

export class WebGLAsciiEngine {
  public readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;

  private scenePrograms = new Map<CinemaSceneId, WebGLProgram>();
  private storyImportProg: WebGLProgram;
  private feedbackProg: WebGLProgram;
  private cellSolverProg: WebGLProgram;
  private asciiRasterProg: WebGLProgram;
  private blurProg: WebGLProgram;
  private compositeProg: WebGLProgram;

  private fboSceneA: FboTarget | null = null;
  private fboSceneB: FboTarget | null = null;
  private fboFb: [FboTarget | null, FboTarget | null] = [null, null];
  private fbReadIdx = 0;
  private fbValid = false;

  private cellMrt: [CellMrtTarget | null, CellMrtTarget | null] = [null, null];
  private cellReadIdx = 0;
  private cellStateValid = false;

  private fboAscii: FboTarget | null = null;
  private fboBloomA: FboTarget | null = null;
  private fboBloomB: FboTarget | null = null;

  private audioTex: WebGLTexture;
  private audioData = new Uint8Array(64 * 64);

  private storyTexA: WebGLTexture;
  private storyTexB: WebGLTexture;
  private gbufTex: WebGLTexture;

  private atlasTex: WebGLTexture;
  private shapeTex: WebGLTexture;
  private lutTex: WebGLTexture;

  private cachedCharset: CharsetId | null = null;
  private cachedAtlas: GlyphAtlasData | null = null;
  private cachedTheme: ThemeId | null = null;

  private lastTimeRendered = -1;
  private lastUseTrueColor = false;
  private disposed = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1280;
    this.canvas.height = 720;

    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 is required for GlyphWave cinema shaders.');
    }
    this.gl = gl;

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) throw new Error('Failed to create quad buffers');
    this.vao = vao;
    this.vbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.storyImportProg = createProgram(gl, FULLSCREEN_VERT, STORY_IMPORT_FRAG);
    this.feedbackProg = createProgram(gl, FULLSCREEN_VERT, FEEDBACK_FRAG);
    this.cellSolverProg = createProgram(gl, FULLSCREEN_VERT, CELL_SOLVER_FRAG);
    this.asciiRasterProg = createProgram(gl, FULLSCREEN_VERT, ASCII_RASTER_FRAG);
    this.blurProg = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG);
    this.compositeProg = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG);

    this.audioTex = this.createEmptyTex(64, 64, gl.R8, gl.RED, gl.LINEAR);
    this.storyTexA = this.createEmptyTex(1, 1, gl.RGBA8, gl.RGBA, gl.LINEAR);
    this.storyTexB = this.createEmptyTex(1, 1, gl.RGBA8, gl.RGBA, gl.LINEAR);
    this.gbufTex = this.createEmptyTex(1, 1, gl.RGBA8, gl.RGBA, gl.LINEAR);
    this.atlasTex = this.createEmptyTex(1, 1, gl.RGBA8, gl.RGBA, gl.LINEAR);
    this.shapeTex = this.createEmptyTex(MAX_RAMP_GLYPHS, 2, gl.RGBA8, gl.RGBA, gl.NEAREST);
    this.lutTex = this.createEmptyTex(64, 1, gl.RGBA8, gl.RGBA, gl.LINEAR);
  }

  private createEmptyTex(
    w: number,
    h: number,
    internalFormat: number,
    format: number,
    filter: number,
  ): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  private ensureFbo(
    existing: FboTarget | null,
    width: number,
    height: number,
    filter = this.gl.LINEAR,
  ): FboTarget {
    const gl = this.gl;
    const w = Math.max(4, width);
    const h = Math.max(4, height);
    if (existing && existing.width === w && existing.height === h) {
      return existing;
    }
    if (existing) {
      gl.deleteFramebuffer(existing.fbo);
      gl.deleteTexture(existing.tex);
    }

    const tex = this.createEmptyTex(w, h, gl.RGBA8, gl.RGBA, filter);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return { fbo, tex, width: w, height: h };
  }

  private ensureCellMrt(
    existing: CellMrtTarget | null,
    cols: number,
    rows: number,
  ): CellMrtTarget {
    const gl = this.gl;
    const w = Math.max(8, cols);
    const h = Math.max(8, rows);
    if (existing && existing.width === w && existing.height === h) {
      return existing;
    }
    if (existing) {
      gl.deleteFramebuffer(existing.fbo);
      gl.deleteTexture(existing.glyphTex);
      gl.deleteTexture(existing.fgTex);
      gl.deleteTexture(existing.bgTex);
    }

    const glyphTex = this.createEmptyTex(w, h, gl.RGBA8, gl.RGBA, gl.NEAREST);
    const fgTex = this.createEmptyTex(w, h, gl.RGBA8, gl.RGBA, gl.NEAREST);
    const bgTex = this.createEmptyTex(w, h, gl.RGBA8, gl.RGBA, gl.NEAREST);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glyphTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, fgTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, bgTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Cell MRT FBO incomplete: status ${status}`);
    }

    this.cellStateValid = false;
    return { fbo, glyphTex, fgTex, bgTex, width: w, height: h };
  }

  private getSceneProgram(sceneId: CinemaSceneId): WebGLProgram {
    let prog = this.scenePrograms.get(sceneId);
    if (!prog) {
      const meta = CINEMA_SCENES[sceneId];
      prog = createProgram(
        this.gl,
        FULLSCREEN_VERT,
        `${COMMON_SCENE_GLSL}\n${meta.fragmentBody}`,
      );
      this.scenePrograms.set(sceneId, prog);
    }
    return prog;
  }

  private ensureAtlas(charsetId: CharsetId): GlyphAtlasData {
    if (this.cachedCharset === charsetId && this.cachedAtlas) {
      return this.cachedAtlas;
    }
    const gl = this.gl;
    const atlas = buildGlyphAtlas(charsetId, 24, 36);

    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);

    gl.bindTexture(gl.TEXTURE_2D, this.shapeTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      MAX_RAMP_GLYPHS,
      2,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      atlas.shapeVectors,
    );

    this.cachedCharset = charsetId;
    this.cachedAtlas = atlas;
    return atlas;
  }

  private ensureThemeLut(themeId: ThemeId): void {
    if (this.cachedTheme === themeId) return;
    const gl = this.gl;
    const theme = THEMES[themeId];
    const lut = sampleThemeLut(theme, 64);
    const bytes = new Uint8Array(64 * 4);
    for (let i = 0; i < 64; i++) {
      bytes[i * 4 + 0] = lut[i][0];
      bytes[i * 4 + 1] = lut[i][1];
      bytes[i * 4 + 2] = lut[i][2];
      bytes[i * 4 + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 64, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    this.cachedTheme = themeId;
  }

  private uploadAudioHistory(track: AnalyzedTrack, time: number): void {
    const gl = this.gl;
    for (let row = 0; row < 64; row++) {
      const histTime = Math.max(0, time - row * 0.035);
      const hf = sampleTrackAt(track, histTime);
      const rowOffset = row * 64;
      for (let k = 0; k < 32; k++) {
        const v = Math.max(0, Math.min(255, Math.round(hf.spectrum32[k] * 255)));
        this.audioData[rowOffset + k] = v;
      }
      this.audioData[rowOffset + 32] = Math.round(hf.energySmooth * 255);
      this.audioData[rowOffset + 33] = Math.round(hf.bass * 255);
      this.audioData[rowOffset + 34] = Math.round(hf.vocal * 255);
      this.audioData[rowOffset + 35] = Math.round(hf.harmonic * 255);
      this.audioData[rowOffset + 36] = Math.round(hf.percussive * 255);
      this.audioData[rowOffset + 37] = Math.round(hf.treble * 255);
      for (let c = 0; c < 12; c++) {
        this.audioData[rowOffset + 38 + c] = Math.round(hf.chroma12[c] * 255);
      }
    }

    gl.bindTexture(gl.TEXTURE_2D, this.audioTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R8,
      64,
      64,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      this.audioData,
    );
  }

  public resetFeedback(): void {
    this.fbValid = false;
    this.cellStateValid = false;
  }

  private renderScenePass(
    sceneId: CinemaSceneId,
    target: FboTarget,
    params: PipelineRenderParams,
  ): void {
    const gl = this.gl;
    const prog = this.getSceneProgram(sceneId);
    const f = params.frame;

    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.width, target.height);
    gl.useProgram(prog);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.audioTex);
    gl.uniform1i(gl.getUniformLocation(prog, 'uAudioTex'), 0);

    gl.uniform2f(gl.getUniformLocation(prog, 'uResolution'), target.width, target.height);
    gl.uniform1f(gl.getUniformLocation(prog, 'uTime'), params.time);
    gl.uniform1f(gl.getUniformLocation(prog, 'uEnergy'), f.energy);
    gl.uniform1f(gl.getUniformLocation(prog, 'uEnergySmooth'), f.energySmooth);
    gl.uniform1f(gl.getUniformLocation(prog, 'uSubBass'), f.subBass);
    gl.uniform1f(gl.getUniformLocation(prog, 'uBass'), f.bass);
    gl.uniform1f(gl.getUniformLocation(prog, 'uMid'), f.mid);
    gl.uniform1f(gl.getUniformLocation(prog, 'uTreble'), f.treble);
    gl.uniform1f(gl.getUniformLocation(prog, 'uVocal'), f.vocal);
    gl.uniform1f(gl.getUniformLocation(prog, 'uHarmonic'), f.harmonic);
    gl.uniform1f(gl.getUniformLocation(prog, 'uPercussive'), f.percussive);
    gl.uniform1f(gl.getUniformLocation(prog, 'uHarmonicShift'), f.harmonicShift);
    gl.uniform1f(gl.getUniformLocation(prog, 'uKick'), f.kickStrength);
    gl.uniform1f(gl.getUniformLocation(prog, 'uSnare'), f.snareStrength);
    gl.uniform1f(gl.getUniformLocation(prog, 'uBeatPhase'), f.beatPhase);
    gl.uniform1f(gl.getUniformLocation(prog, 'uReactivity'), params.reactivity);
    gl.uniform1f(gl.getUniformLocation(prog, 'uSpeed'), params.speed);
    gl.uniform1f(gl.getUniformLocation(prog, 'uSeed'), (params.track.seed % 1000) * 0.01);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private importExternalCanvasPass(
    sourceCanvas: HTMLCanvasElement,
    uploadTex: WebGLTexture,
    target: FboTarget,
    passThroughRgb: boolean,
  ): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, uploadTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, target.width, target.height);
    gl.useProgram(this.storyImportProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, uploadTex);
    gl.uniform1i(gl.getUniformLocation(this.storyImportProg, 'uTex'), 0);
    gl.uniform1i(gl.getUniformLocation(this.storyImportProg, 'uPassThroughRgb'), passThroughRgb ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private runPostPasses(opts: {
    outW: number;
    outH: number;
    sceneW: number;
    sceneH: number;
    cols: number;
    rows: number;
    time: number;
    frame: AudioFrame;
    hasGBuffer: boolean;
    useTrueColor: boolean;
    isTransitioning: boolean;
    transitionProgress: number;
    transitionType: TransitionType;
    themeId: ThemeId;
    charsetId: CharsetId;
    asciiMode: AsciiRenderMode;
    layerStyle: LayerStyleId;
    stability: number;
    dualTone: number;
    contrast: number;
    edgeDetail: number;
    trails: number;
    glow: number;
    grain: number;
    scanlines: boolean;
    glitch: boolean;
  }): void {
    const gl = this.gl;
    const atlas = this.ensureAtlas(opts.charsetId);
    this.ensureThemeLut(opts.themeId);

    // Pass 2: Transition + TouchDesigner Temporal Feedback
    const writeIdx = 1 - this.fbReadIdx;
    const prevTarget = this.fboFb[this.fbReadIdx]!;
    const writeTarget = this.fboFb[writeIdx]!;

    gl.bindFramebuffer(gl.FRAMEBUFFER, writeTarget.fbo);
    gl.viewport(0, 0, writeTarget.width, writeTarget.height);
    gl.useProgram(this.feedbackProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboSceneA!.tex);
    gl.uniform1i(gl.getUniformLocation(this.feedbackProg, 'uSceneA'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fboSceneB!.tex);
    gl.uniform1i(gl.getUniformLocation(this.feedbackProg, 'uSceneB'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, prevTarget.tex);
    gl.uniform1i(gl.getUniformLocation(this.feedbackProg, 'uPrevFb'), 2);

    const tMap: Record<TransitionType, number> = {
      crossfade: 0,
      radial: 1,
      scanline: 2,
      dissolve: 3,
    };
    gl.uniform1f(
      gl.getUniformLocation(this.feedbackProg, 'uMixB'),
      opts.isTransitioning ? opts.transitionProgress : 0,
    );
    gl.uniform1i(
      gl.getUniformLocation(this.feedbackProg, 'uTransType'),
      tMap[opts.transitionType],
    );
    gl.uniform1f(
      gl.getUniformLocation(this.feedbackProg, 'uTrails'),
      this.fbValid ? opts.trails : 0,
    );
    gl.uniform1f(gl.getUniformLocation(this.feedbackProg, 'uEnergy'), opts.frame.energySmooth);
    gl.uniform1f(gl.getUniformLocation(this.feedbackProg, 'uKick'), opts.frame.kickStrength);
    gl.uniform1i(
      gl.getUniformLocation(this.feedbackProg, 'uIsTrueColorSrc'),
      opts.useTrueColor ? 1 : 0,
    );

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.fbReadIdx = writeIdx;
    this.fbValid = true;

    // Pass 3A: Per-Cell MRT Solver (cols x rows)
    const theme = THEMES[opts.themeId];
    const cellWriteIdx = 1 - this.cellReadIdx;
    const prevCell = this.cellMrt[this.cellReadIdx]!;
    const writeCell = this.cellMrt[cellWriteIdx]!;

    gl.bindFramebuffer(gl.FRAMEBUFFER, writeCell.fbo);
    gl.viewport(0, 0, writeCell.width, writeCell.height);
    gl.useProgram(this.cellSolverProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, writeTarget.tex);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uSceneTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.gbufTex);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uGBufTex'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, prevCell.glyphTex);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uPrevGlyphTex'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.shapeTex);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uShapeTex'), 3);

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uLutTex'), 4);

    const modeMap: Record<AsciiRenderMode, number> = {
      'pro-edge-shape': 0,
      'shape-6d': 1,
      'classic-luma': 2,
    };
    const layerMap: Record<LayerStyleId, number> = {
      'anime-split': 0,
      'pure-lines': 1,
      'atkinson-dither': 2,
      unified: 3,
    };

    gl.uniform2f(gl.getUniformLocation(this.cellSolverProg, 'uGridSize'), opts.cols, opts.rows);
    gl.uniform2f(gl.getUniformLocation(this.cellSolverProg, 'uSceneTexel'), 1 / opts.sceneW, 1 / opts.sceneH);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uRampCount'), atlas.rampCount);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uAsciiMode'), modeMap[opts.asciiMode]);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uLayerStyle'), layerMap[opts.layerStyle]);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uHasGBuffer'), opts.hasGBuffer ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uHasPrevGlyph'), this.cellStateValid ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.cellSolverProg, 'uStability'), opts.stability);
    gl.uniform1f(gl.getUniformLocation(this.cellSolverProg, 'uDualTone'), opts.dualTone);
    gl.uniform1f(gl.getUniformLocation(this.cellSolverProg, 'uContrast'), opts.contrast);
    gl.uniform1f(gl.getUniformLocation(this.cellSolverProg, 'uEdgeDetail'), opts.edgeDetail);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uIsLightMode'), theme.isLightMode ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.cellSolverProg, 'uUseTrueColor'), opts.useTrueColor ? 1 : 0);
    gl.uniform3f(
      gl.getUniformLocation(this.cellSolverProg, 'uBgColor'),
      theme.bgRgb[0] / 255,
      theme.bgRgb[1] / 255,
      theme.bgRgb[2] / 255,
    );
    gl.uniform3f(
      gl.getUniformLocation(this.cellSolverProg, 'uEdgeAccent'),
      theme.edgeAccentRgb[0] / 255,
      theme.edgeAccentRgb[1] / 255,
      theme.edgeAccentRgb[2] / 255,
    );
    gl.uniform1f(gl.getUniformLocation(this.cellSolverProg, 'uGlitch'), opts.glitch ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.cellSolverProg, 'uSnare'), opts.frame.snareStrength);
    gl.uniform1f(gl.getUniformLocation(this.cellSolverProg, 'uTime'), opts.time);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.cellReadIdx = cellWriteIdx;
    this.cellStateValid = true;

    // Pass 3B: Full-Resolution Crisp Glyph Rasterizer
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboAscii!.fbo);
    gl.viewport(0, 0, this.fboAscii!.width, this.fboAscii!.height);
    gl.useProgram(this.asciiRasterProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, writeCell.glyphTex);
    gl.uniform1i(gl.getUniformLocation(this.asciiRasterProg, 'uGlyphTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, writeCell.fgTex);
    gl.uniform1i(gl.getUniformLocation(this.asciiRasterProg, 'uFgTex'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, writeCell.bgTex);
    gl.uniform1i(gl.getUniformLocation(this.asciiRasterProg, 'uBgTex'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(gl.getUniformLocation(this.asciiRasterProg, 'uAtlasTex'), 3);

    gl.uniform2f(gl.getUniformLocation(this.asciiRasterProg, 'uGridSize'), opts.cols, opts.rows);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Pass 4a: Downscaled 2-pass Bloom
    const bloomW = this.fboBloomA!.width;
    const bloomH = this.fboBloomA!.height;
    if (!theme.isLightMode && opts.glow > 0.02) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBloomA!.fbo);
      gl.viewport(0, 0, bloomW, bloomH);
      gl.useProgram(this.blurProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fboAscii!.tex);
      gl.uniform1i(gl.getUniformLocation(this.blurProg, 'uTex'), 0);
      gl.uniform2f(gl.getUniformLocation(this.blurProg, 'uDir'), 1 / bloomW, 0);
      gl.uniform1f(gl.getUniformLocation(this.blurProg, 'uThreshold'), 0.25);
      gl.uniform1i(gl.getUniformLocation(this.blurProg, 'uExtract'), 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBloomB!.fbo);
      gl.viewport(0, 0, bloomW, bloomH);
      gl.bindTexture(gl.TEXTURE_2D, this.fboBloomA!.tex);
      gl.uniform2f(gl.getUniformLocation(this.blurProg, 'uDir'), 0, 1 / bloomH);
      gl.uniform1i(gl.getUniformLocation(this.blurProg, 'uExtract'), 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // Pass 4b: Final Screen Composite
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, opts.outW, opts.outH);
    gl.useProgram(this.compositeProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboAscii!.tex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uAsciiTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fboBloomB!.tex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uBloomTex'), 1);

    gl.uniform2f(gl.getUniformLocation(this.compositeProg, 'uResolution'), opts.outW, opts.outH);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uGlow'), opts.glow);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uGrain'), opts.grain);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uScanlines'), opts.scanlines ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uGlitch'), opts.glitch ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uIsLightMode'), theme.isLightMode ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uKick'), opts.frame.kickStrength);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uSnare'), opts.frame.snareStrength);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uTime'), opts.time);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  private ensureTargets(width: number, height: number, cols: number, rows: number) {
    const gl = this.gl;
    const outW = Math.max(64, width & ~1);
    const outH = Math.max(64, height & ~1);

    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW;
      this.canvas.height = outH;
      this.fbValid = false;
      this.cellStateValid = false;
    }

    const sceneW = Math.max(160, Math.min(720, cols * 4));
    const sceneH = Math.max(90, Math.min(720, rows * 6));

    this.fboSceneA = this.ensureFbo(this.fboSceneA, sceneW, sceneH, gl.LINEAR);
    this.fboSceneB = this.ensureFbo(this.fboSceneB, sceneW, sceneH, gl.LINEAR);
    this.fboFb[0] = this.ensureFbo(this.fboFb[0], sceneW, sceneH, gl.LINEAR);
    this.fboFb[1] = this.ensureFbo(this.fboFb[1], sceneW, sceneH, gl.LINEAR);
    this.cellMrt[0] = this.ensureCellMrt(this.cellMrt[0], cols, rows);
    this.cellMrt[1] = this.ensureCellMrt(this.cellMrt[1], cols, rows);
    this.fboAscii = this.ensureFbo(this.fboAscii, outW, outH, gl.LINEAR);

    const bloomW = Math.max(64, Math.floor(outW / 4));
    const bloomH = Math.max(64, Math.floor(outH / 4));
    this.fboBloomA = this.ensureFbo(this.fboBloomA, bloomW, bloomH, gl.LINEAR);
    this.fboBloomB = this.ensureFbo(this.fboBloomB, bloomW, bloomH, gl.LINEAR);

    return { outW, outH, sceneW, sceneH };
  }

  public render(params: PipelineRenderParams): void {
    if (this.disposed) return;
    const gl = this.gl;
    const { outW, outH, sceneW, sceneH } = this.ensureTargets(
      params.width,
      params.height,
      params.cols,
      params.rows,
    );

    if (this.lastTimeRendered >= 0 && Math.abs(params.time - this.lastTimeRendered) > 0.35) {
      this.fbValid = false;
      this.cellStateValid = false;
    }
    this.lastTimeRendered = params.time;

    this.uploadAudioHistory(params.track, params.time);
    gl.bindVertexArray(this.vao);

    const isTransitioning =
      Boolean(params.prevSceneId) &&
      params.prevSceneId !== params.sceneId &&
      (params.transitionProgress ?? 1) < 0.999;

    if (isTransitioning && params.prevSceneId) {
      this.renderScenePass(params.prevSceneId, this.fboSceneA!, params);
      this.renderScenePass(params.sceneId, this.fboSceneB!, params);
    } else {
      this.renderScenePass(params.sceneId, this.fboSceneA!, params);
    }

    this.runPostPasses({
      outW,
      outH,
      sceneW,
      sceneH,
      cols: params.cols,
      rows: params.rows,
      time: params.time,
      frame: params.frame,
      hasGBuffer: false,
      useTrueColor: false,
      isTransitioning,
      transitionProgress: params.transitionProgress ?? 1,
      transitionType: params.transitionType ?? 'crossfade',
      themeId: params.themeId,
      charsetId: params.charsetId,
      asciiMode: params.asciiMode,
      layerStyle: params.layerStyle,
      stability: params.stability,
      dualTone: params.dualTone,
      contrast: params.contrast,
      edgeDetail: params.edgeDetail,
      trails: params.trails,
      glow: params.glow,
      grain: params.grain,
      scanlines: params.scanlines,
      glitch: params.glitch,
    });
  }

  public renderFromExternalCanvas(params: ExternalCanvasRenderParams): void {
    if (this.disposed) return;
    const gl = this.gl;
    const { outW, outH, sceneW, sceneH } = this.ensureTargets(
      params.width,
      params.height,
      params.cols,
      params.rows,
    );

    const useTrueColor = params.themeId === 'true-color';
    if (
      (this.lastTimeRendered >= 0 && Math.abs(params.time - this.lastTimeRendered) > 0.35) ||
      useTrueColor !== this.lastUseTrueColor
    ) {
      this.fbValid = false;
      this.cellStateValid = false;
    }
    this.lastTimeRendered = params.time;
    this.lastUseTrueColor = useTrueColor;

    gl.bindVertexArray(this.vao);

    const isTransitioning =
      Boolean(params.sourceCanvasB) && (params.transitionProgress ?? 1) < 0.999;

    if (isTransitioning && params.sourceCanvasB) {
      this.importExternalCanvasPass(
        params.sourceCanvasA,
        this.storyTexA,
        this.fboSceneA!,
        useTrueColor,
      );
      this.importExternalCanvasPass(
        params.sourceCanvasB,
        this.storyTexB,
        this.fboSceneB!,
        useTrueColor,
      );
    } else {
      this.importExternalCanvasPass(
        params.sourceCanvasA,
        this.storyTexA,
        this.fboSceneA!,
        useTrueColor,
      );
    }

    const hasGBuffer = Boolean(params.gbufferCanvas);
    if (params.gbufferCanvas) {
      gl.bindTexture(gl.TEXTURE_2D, this.gbufTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        params.gbufferCanvas,
      );
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }

    this.runPostPasses({
      outW,
      outH,
      sceneW,
      sceneH,
      cols: params.cols,
      rows: params.rows,
      time: params.time,
      frame: params.frame,
      hasGBuffer,
      useTrueColor,
      isTransitioning,
      transitionProgress: params.transitionProgress ?? 1,
      transitionType: params.transitionType ?? 'crossfade',
      themeId: params.themeId,
      charsetId: params.charsetId,
      asciiMode: params.asciiMode,
      layerStyle: params.layerStyle,
      stability: params.stability,
      dualTone: params.dualTone,
      contrast: params.contrast,
      edgeDetail: params.edgeDetail,
      trails: params.trails,
      glow: params.glow,
      grain: params.grain,
      scanlines: params.scanlines,
      glitch: params.glitch,
    });
  }

  public drawCompositeTo2D(
    targetCtx: CanvasRenderingContext2D,
    width: number,
    height: number,
    opts: {
      showHud: boolean;
      themeId: ThemeId;
      trackName: string;
      bpm: number;
      mood: string;
      sceneName: string;
      progress01: number;
      subtitle?: string | null;
    },
  ): void {
    targetCtx.drawImage(this.canvas, 0, 0, width, height);

    const theme = THEMES[opts.themeId];
    const [ar, ag, ab] = theme.accentRgb;
    const pad = Math.max(14, Math.round(Math.min(width, height) * 0.026));

    if (opts.subtitle && opts.subtitle.trim().length > 0) {
      targetCtx.save();
      const subSize = Math.max(12, Math.round(Math.min(width, height) * 0.025));
      targetCtx.font = `600 ${subSize}px "Inter", system-ui, sans-serif`;
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'bottom';

      const maxSubW = Math.max(120, width - pad * 4);
      let text = opts.subtitle.trim();
      while (text.length > 10 && targetCtx.measureText(text).width > maxSubW) {
        text = `${text.slice(0, -4)}…`;
      }

      const subY = height - pad - (opts.showHud ? Math.max(24, Math.round(subSize * 1.4)) : 10);
      const tw = targetCtx.measureText(text).width;
      const boxW = tw + 24;
      const boxH = subSize + 14;

      targetCtx.fillStyle = theme.isLightMode
        ? 'rgba(243, 239, 230, 0.85)'
        : 'rgba(4, 6, 12, 0.72)';
      targetCtx.fillRect(width * 0.5 - boxW * 0.5, subY - boxH + 4, boxW, boxH);

      targetCtx.fillStyle = theme.isLightMode
        ? 'rgba(18, 18, 22, 0.94)'
        : 'rgba(248, 250, 252, 0.96)';
      targetCtx.fillText(text, width * 0.5, subY - 3);
      targetCtx.restore();
    }

    if (!opts.showHud) return;

    const fontSize = Math.max(10, Math.round(Math.min(width, height) * 0.019));

    targetCtx.save();

    targetCtx.strokeStyle = theme.isLightMode
      ? 'rgba(18, 18, 22, 0.24)'
      : `rgba(${ar}, ${ag}, ${ab}, 0.22)`;
    targetCtx.lineWidth = 1;
    targetCtx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

    targetCtx.font = `600 ${fontSize}px "JetBrains Mono", Consolas, monospace`;
    targetCtx.textBaseline = 'top';
    const textColor = theme.isLightMode
      ? 'rgba(18, 18, 22, 0.78)'
      : `rgba(${ar}, ${ag}, ${ab}, 0.85)`;
    const mutedColor = theme.isLightMode
      ? 'rgba(18, 18, 22, 0.52)'
      : 'rgba(240, 244, 255, 0.56)';

    const maxTextW = Math.max(80, width - pad * 2 - 20);
    let topLabel = `${opts.trackName.toUpperCase()}  ·  ${opts.bpm} BPM  ·  ${opts.mood.toUpperCase()}`;
    if (targetCtx.measureText(topLabel).width > maxTextW) {
      topLabel = `${opts.trackName.toUpperCase()} · ${opts.bpm} BPM`;
      while (topLabel.length > 10 && targetCtx.measureText(topLabel).width > maxTextW) {
        topLabel = `${topLabel.slice(0, -4)}…`;
      }
    }
    targetCtx.fillStyle = textColor;
    targetCtx.fillText(topLabel, pad + 10, pad + 9);

    targetCtx.textBaseline = 'bottom';
    targetCtx.fillStyle = mutedColor;
    targetCtx.fillText(opts.sceneName.toUpperCase(), pad + 10, height - pad - 10);

    const barW = width - pad * 2;
    targetCtx.fillStyle = textColor;
    targetCtx.fillRect(pad, height - pad - 2, barW * Math.max(0, Math.min(1, opts.progress01)), 2);

    targetCtx.restore();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;

    for (const prog of this.scenePrograms.values()) {
      gl.deleteProgram(prog);
    }
    this.scenePrograms.clear();

    gl.deleteProgram(this.storyImportProg);
    gl.deleteProgram(this.feedbackProg);
    gl.deleteProgram(this.cellSolverProg);
    gl.deleteProgram(this.asciiRasterProg);
    gl.deleteProgram(this.blurProg);
    gl.deleteProgram(this.compositeProg);

    const targets = [
      this.fboSceneA,
      this.fboSceneB,
      this.fboFb[0],
      this.fboFb[1],
      this.fboAscii,
      this.fboBloomA,
      this.fboBloomB,
    ];
    for (const f of targets) {
      if (f) {
        gl.deleteFramebuffer(f.fbo);
        gl.deleteTexture(f.tex);
      }
    }

    for (const mrt of this.cellMrt) {
      if (mrt) {
        gl.deleteFramebuffer(mrt.fbo);
        gl.deleteTexture(mrt.glyphTex);
        gl.deleteTexture(mrt.fgTex);
        gl.deleteTexture(mrt.bgTex);
      }
    }

    gl.deleteTexture(this.audioTex);
    gl.deleteTexture(this.storyTexA);
    gl.deleteTexture(this.storyTexB);
    gl.deleteTexture(this.gbufTex);
    gl.deleteTexture(this.atlasTex);
    gl.deleteTexture(this.shapeTex);
    gl.deleteTexture(this.lutTex);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);

    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();
  }
}
