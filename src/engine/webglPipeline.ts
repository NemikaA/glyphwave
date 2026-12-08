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
  transitionProgress?: number; // 0..1 when transitioning
  transitionType?: TransitionType;
  themeId: ThemeId;
  charsetId: CharsetId;
  asciiMode: AsciiRenderMode;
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

const FULLSCREEN_VERT = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Pass 2: Blend transitioning scenes + TouchDesigner temporal feedback ping-pong
const FEEDBACK_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneA;
uniform sampler2D uSceneB;
uniform sampler2D uPrevFb;
uniform float uMixB;
uniform int uTransType; // 0=crossfade, 1=radial, 2=scanline, 3=dissolve
uniform float uTrails;
uniform float uEnergy;
uniform float uKick;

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

  // Subtle inward zoom feedback (TouchDesigner style optical persistence)
  vec2 fbUv = (vUv - 0.5) * (1.0 - 0.0055 * (0.4 + uEnergy + uKick * 0.6)) + 0.5;
  vec4 prev = texture(uPrevFb, clamp(fbUv, 0.0, 1.0));

  float decay = clamp(uTrails, 0.0, 0.85);
  float mergedLum = max(cur.r, prev.r * decay);
  float mergedCol = cur.r >= prev.r * decay ? cur.g : mix(prev.g, cur.g, 0.35);
  float mergedEdge = max(cur.b, prev.b * decay * 0.5);

  fragColor = vec4(mergedLum, mergedCol, mergedEdge, 1.0);
}
`;

// Pass 3: Acerola Sobel Edge Glyphs + Alex Harri 6D Shape Vectors + Contrast Enhancement
const ASCII_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uAtlasTex;
uniform sampler2D uShapeTex;
uniform sampler2D uLutTex;

uniform vec2 uGridSize;      // (cols, rows)
uniform vec2 uSceneTexel;    // 1.0 / sceneRes
uniform int uRampCount;      // active glyphs in row 1 (<= 32)
uniform int uAsciiMode;      // 0=pro-edge-shape, 1=shape-6d, 2=classic-luma
uniform float uContrast;     // exponentiation (e.g. 1.2..3.0)
uniform float uEdgeDetail;   // 0..1 edge threshold control
uniform int uIsLightMode;    // 0=dark ink studio, 1=risograph light paper
uniform vec3 uBgColor;
uniform vec3 uEdgeAccent;
uniform float uGlitch;       // 0..1 chromatic / row tear
uniform float uSnare;
uniform float uTime;

const float MAX_RAMP_F = 32.0;

float bayer4(vec2 p) {
  vec2 c = floor(mod(p, 4.0));
  int idx = int(c.x) + int(c.y) * 4;
  float m[16] = float[16](
     0.0,  8.0,  2.0, 10.0,
    12.0,  4.0, 14.0,  6.0,
     3.0, 11.0,  1.0,  9.0,
    15.0,  7.0, 13.0,  5.0
  );
  return (m[idx] / 16.0) - 0.5;
}

float sampleLumAt(vec2 uv) {
  return texture(uSceneTex, clamp(uv, 0.0, 1.0)).r;
}

void main() {
  vec2 gridPos = vUv * uGridSize;
  vec2 cellId = floor(gridPos);
  vec2 cellLocal = fract(gridPos);

  // Subtle transient row glitch tear on snares
  vec2 sampleCellId = cellId;
  if (uGlitch > 0.5 && uSnare > 0.42) {
    float rowH = fract(sin(cellId.y * 91.7 + floor(uTime * 28.0) * 17.3) * 43758.5453);
    if (rowH > 0.88) {
      sampleCellId.x += floor((rowH - 0.92) * 32.0 * uSnare);
    }
  }

  vec2 cellUvBase = sampleCellId / uGridSize;
  vec2 cellUvSize = 1.0 / uGridSize;
  vec2 cellCenterUv = cellUvBase + cellUvSize * 0.5;

  vec4 centerSample = texture(uSceneTex, clamp(cellCenterUv, 0.0, 1.0));
  float centerLum = centerSample.r;
  float colorPos = centerSample.g;
  float sceneEdgeHint = centerSample.b;

  // 1. Sample 6 staggered sub-regions inside cell (matching Alex Harri 6D shape vectors)
  // Convert top-down template coords into bottom-up WebGL UVs via (1.0 - ny)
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

  // Alex Harri contrast exponentiation to sharpen silhouettes & crush muddy midtones
  float expP = max(1.0, uContrast);
  float maxV = max(max(v0, v1), max(max(v2, v3), max(v4, v5)));
  float minV = min(min(v0, v1), min(min(v2, v3), min(v4, v5)));

  // Normalize within high-contrast local boundaries before exponentiating
  float c0 = pow(clamp(v0, 0.0, 1.0), expP);
  float c1 = pow(clamp(v1, 0.0, 1.0), expP);
  float c2 = pow(clamp(v2, 0.0, 1.0), expP);
  float c3 = pow(clamp(v3, 0.0, 1.0), expP);
  float c4 = pow(clamp(v4, 0.0, 1.0), expP);
  float c5 = pow(clamp(v5, 0.0, 1.0), expP);

  float avgC = (c0 + c1 + c2 + c3 + c4 + c5) / 6.0;
  float avgRaw = (v0 + v1 + v2 + v3 + v4 + v5 + centerLum) / 7.0;

  // 2. Acerola Sobel 3x3 gradient for directional edge stroke detection
  vec2 stepUv = max(uSceneTexel * 2.0, cellUvSize * 0.45);
  float tl = sampleLumAt(cellCenterUv + vec2(-stepUv.x,  stepUv.y));
  float tc = sampleLumAt(cellCenterUv + vec2(      0.0,  stepUv.y));
  float tr = sampleLumAt(cellCenterUv + vec2( stepUv.x,  stepUv.y));
  float ml = sampleLumAt(cellCenterUv + vec2(-stepUv.x,       0.0));
  float mr = sampleLumAt(cellCenterUv + vec2( stepUv.x,       0.0));
  float bl = sampleLumAt(cellCenterUv + vec2(-stepUv.x, -stepUv.y));
  float bc = sampleLumAt(cellCenterUv + vec2(      0.0, -stepUv.y));
  float br = sampleLumAt(cellCenterUv + vec2( stepUv.x, -stepUv.y));

  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy =  tl + 2.0 * tc + tr - bl - 2.0 * bc - br;
  float edgeMag = length(vec2(gx, gy)) * 0.45 + sceneEdgeHint * 0.28 * (maxV - minV + 0.25);

  float edgeThreshold = mix(0.62, 0.17, clamp(uEdgeDetail, 0.0, 1.0));
  bool useEdgeGlyph = (uAsciiMode == 0) && (uEdgeDetail > 0.02) && (edgeMag > edgeThreshold) && (maxV > 0.08);

  int atlasCol = 0;
  int atlasRow = 1;

  if (useEdgeGlyph) {
    atlasRow = 0;
    // Tangent direction is perpendicular to gradient (gx, gy).
    // Note gy is top-minus-bottom (y-up screen space):
    // - vertical edge (grad ~ horizontal, atan ~ 0 or PI) -> '|' (col 1)
    // - horizontal edge (grad ~ vertical, atan ~ +/-PI/2) -> '-' (col 2)
    // - '/' tangent (grad ~ (-1, +1) or (+1, -1)) -> '/' (col 3)
    // - '\' tangent (grad ~ (+1, +1) or (-1, -1)) -> '\' (col 4)
    float theta = atan(gy, gx);
    float absTheta = abs(theta);
    float sector = mod(absTheta + 0.392699, 3.14159265); // shift by PI/8

    if (abs(gx) > abs(gy) * 2.1) {
      atlasCol = 1; // '|'
    } else if (abs(gy) > abs(gx) * 2.1) {
      atlasCol = 2; // '-'
    } else if ((gx * gy) < 0.0) {
      atlasCol = 3; // '/'
    } else {
      atlasCol = 4; // '\\'
    }
    // Silence unused var if optimized
    sector;
  } else if (uAsciiMode <= 1) {
    // Alex Harri 6D Shape-Vector matching across active ramp
    atlasRow = 1;
    if (avgRaw < 0.025 && maxV < 0.05) {
      atlasCol = 0; // empty space
    } else {
      float bestDist = 1e9;
      int bestIdx = 0;
      float dither = bayer4(cellId) * 0.035;
      vec3 targetA = clamp(vec3(c0, c1, c2) + dither, 0.0, 1.0);
      vec3 targetB = clamp(vec3(c3, c4, c5) + dither, 0.0, 1.0);

      for (int k = 0; k < 32; k++) {
        if (k >= uRampCount) break;
        float u = (float(k) + 0.5) / MAX_RAMP_F;
        vec4 svA = texture(uShapeTex, vec2(u, 0.25)); // (v0, v1, v2, avg)
        vec4 svB = texture(uShapeTex, vec2(u, 0.75)); // (v3, v4, v5, 0)
        vec3 dA = targetA - svA.rgb;
        vec3 dB = targetB - svB.rgb;
        float dist = dot(dA, dA) + dot(dB, dB);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = k;
        }
      }
      atlasCol = bestIdx;
    }
  } else {
    // Classic luminance ramp with subtle ordered dithering
    atlasRow = 1;
    float lumDith = clamp(pow(avgRaw, expP * 0.85) + bayer4(cellId) * 0.05, 0.0, 1.0);
    atlasCol = int(round(lumDith * float(max(1, uRampCount - 1))));
  }

  // Sample glyph mask from atlas (UNPACK_FLIP_Y_WEBGL is false: row 0 is top [0..0.5], row 1 is bottom [0.5..1.0])
  vec2 cellTopDown = vec2(cellLocal.x, 1.0 - cellLocal.y);
  // Small inset avoids bleeding from neighboring glyphs
  vec2 insetUv = clamp(cellTopDown, 0.02, 0.98);
  vec2 atlasUv = vec2(
    (float(atlasCol) + insetUv.x) / MAX_RAMP_F,
    (float(atlasRow) + insetUv.y) * 0.5
  );
  float glyphAlpha = texture(uAtlasTex, atlasUv).a;

  // Theme color lookup
  float lutU = clamp(colorPos * 0.72 + avgC * 0.28, 0.0, 1.0);
  vec3 glyphColor = texture(uLutTex, vec2(lutU, 0.5)).rgb;

  if (useEdgeGlyph) {
    glyphColor = mix(glyphColor, uEdgeAccent, 0.75);
  }

  // Subtle brightness modulation by local energy so gradients feel organic
  float inkStrength = uIsLightMode == 1
    ? glyphAlpha * clamp(0.42 + avgRaw * 0.58 + (useEdgeGlyph ? 0.35 : 0.0), 0.0, 1.0)
    : glyphAlpha * clamp(0.32 + avgRaw * 0.78 + (useEdgeGlyph ? 0.42 : 0.0), 0.0, 1.0);

  vec3 finalRgb = mix(uBgColor, glyphColor, inkStrength);
  fragColor = vec4(finalRgb, 1.0);
}
`;

// Pass 4a: Bright-pass + separable blur for phosphor bloom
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

// Pass 4b: Final composite with bloom, transient chromatic split, CRT scanlines, grain & vignette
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
  // Subtle beat zoom pulse
  vec2 uv = (vUv - 0.5) * (1.0 - uKick * 0.014) + 0.5;

  vec3 col = texture(uAsciiTex, uv).rgb;

  // Beat chromatic split (shifted R/B channels on heavy transients)
  if (uGlitch == 1 && (uKick > 0.45 || uSnare > 0.45)) {
    float shift = (uKick * 2.5 + uSnare * 3.5) / max(1.0, uResolution.x);
    float r = texture(uAsciiTex, clamp(uv + vec2(shift, 0.0), 0.0, 1.0)).r;
    float b = texture(uAsciiTex, clamp(uv - vec2(shift, 0.0), 0.0, 1.0)).b;
    col = vec3(mix(col.r, r, 0.65), col.g, mix(col.b, b, 0.65));
  }

  // Phosphor bloom (additive in dark mode)
  if (uIsLightMode == 0 && uGlow > 0.02) {
    vec3 bloom = texture(uBloomTex, uv).rgb;
    col += bloom * (uGlow * (0.85 + uKick * 0.35));
  }

  // Optional CRT scanlines
  if (uScanlines == 1) {
    float scan = 0.88 + 0.12 * sin(uv.y * uResolution.y * 1.57);
    col *= scan;
  }

  // Subtle 35mm film / paper grain
  if (uGrain > 0.005) {
    float g = (hash12(uv * uResolution + fract(uTime * 19.3) * 100.0) - 0.5) * uGrain;
    col += g;
  }

  // Soft studio vignette
  float dist = length((vUv - 0.5) * vec2(1.0, uResolution.y / max(1.0, uResolution.x)));
  float vig = 1.0 - smoothstep(0.38, 0.92, dist) * (uIsLightMode == 1 ? 0.14 : 0.36);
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
  private feedbackProg: WebGLProgram;
  private asciiProg: WebGLProgram;
  private blurProg: WebGLProgram;
  private compositeProg: WebGLProgram;

  private fboSceneA: FboTarget | null = null;
  private fboSceneB: FboTarget | null = null;
  private fboFb: [FboTarget | null, FboTarget | null] = [null, null];
  private fbReadIdx = 0;
  private fbValid = false;

  private fboAscii: FboTarget | null = null;
  private fboBloomA: FboTarget | null = null;
  private fboBloomB: FboTarget | null = null;

  private audioTex: WebGLTexture;
  private audioData = new Uint8Array(64 * 64);

  private atlasTex: WebGLTexture;
  private shapeTex: WebGLTexture;
  private lutTex: WebGLTexture;

  private cachedCharset: CharsetId | null = null;
  private cachedAtlas: GlyphAtlasData | null = null;
  private cachedTheme: ThemeId | null = null;

  private lastTimeRendered = -1;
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

    // Fullscreen quad VAO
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

    // Core pipeline programs
    this.feedbackProg = createProgram(gl, FULLSCREEN_VERT, FEEDBACK_FRAG);
    this.asciiProg = createProgram(gl, FULLSCREEN_VERT, ASCII_FRAG);
    this.blurProg = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG);
    this.compositeProg = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG);

    // Textures
    this.audioTex = this.createEmptyTex(64, 64, gl.R8, gl.RED, gl.LINEAR);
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
    // Populate 64 rows x 64 cols: row 0 = current time, row 63 = ~2.2s ago
    for (let row = 0; row < 64; row++) {
      const histTime = Math.max(0, time - row * 0.035);
      const hf = sampleTrackAt(track, histTime);
      const rowOffset = row * 64;
      for (let k = 0; k < 32; k++) {
        const v = Math.max(0, Math.min(255, Math.round(hf.spectrum32[k] * 255)));
        this.audioData[rowOffset + k] = v;
      }
      // Cols 32..63 encode scalar features & chroma12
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

  public render(params: PipelineRenderParams): void {
    if (this.disposed) return;
    const gl = this.gl;
    const outW = Math.max(64, params.width & ~1);
    const outH = Math.max(64, params.height & ~1);

    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW;
      this.canvas.height = outH;
      this.fbValid = false;
    }

    // Detect timeline seek / jump and reset feedback trails cleanly
    if (
      this.lastTimeRendered >= 0 &&
      Math.abs(params.time - this.lastTimeRendered) > 0.35
    ) {
      this.fbValid = false;
    }
    this.lastTimeRendered = params.time;

    // Scene renders at 3x cell resolution for crisp Sobel gradients & 6D sub-sampling
    const sceneW = Math.max(160, Math.min(720, params.cols * 4));
    const sceneH = Math.max(90, Math.min(720, params.rows * 6));

    this.fboSceneA = this.ensureFbo(this.fboSceneA, sceneW, sceneH, gl.LINEAR);
    this.fboSceneB = this.ensureFbo(this.fboSceneB, sceneW, sceneH, gl.LINEAR);
    this.fboFb[0] = this.ensureFbo(this.fboFb[0], sceneW, sceneH, gl.LINEAR);
    this.fboFb[1] = this.ensureFbo(this.fboFb[1], sceneW, sceneH, gl.LINEAR);
    this.fboAscii = this.ensureFbo(this.fboAscii, outW, outH, gl.LINEAR);

    const bloomW = Math.max(64, Math.floor(outW / 4));
    const bloomH = Math.max(64, Math.floor(outH / 4));
    this.fboBloomA = this.ensureFbo(this.fboBloomA, bloomW, bloomH, gl.LINEAR);
    this.fboBloomB = this.ensureFbo(this.fboBloomB, bloomW, bloomH, gl.LINEAR);

    const atlas = this.ensureAtlas(params.charsetId);
    this.ensureThemeLut(params.themeId);
    this.uploadAudioHistory(params.track, params.time);

    gl.bindVertexArray(this.vao);

    // Pass 1: Render primary (and transition-from) 3D scenes
    const isTransitioning =
      Boolean(params.prevSceneId) &&
      params.prevSceneId !== params.sceneId &&
      (params.transitionProgress ?? 1) < 0.999;

    if (isTransitioning && params.prevSceneId) {
      this.renderScenePass(params.prevSceneId, this.fboSceneA, params);
      this.renderScenePass(params.sceneId, this.fboSceneB, params);
    } else {
      this.renderScenePass(params.sceneId, this.fboSceneA, params);
    }

    // Pass 2: Transition + TouchDesigner Temporal Feedback
    const writeIdx = 1 - this.fbReadIdx;
    const prevTarget = this.fboFb[this.fbReadIdx]!;
    const writeTarget = this.fboFb[writeIdx]!;

    gl.bindFramebuffer(gl.FRAMEBUFFER, writeTarget.fbo);
    gl.viewport(0, 0, writeTarget.width, writeTarget.height);
    gl.useProgram(this.feedbackProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboSceneA.tex);
    gl.uniform1i(gl.getUniformLocation(this.feedbackProg, 'uSceneA'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fboSceneB.tex);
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
      isTransitioning ? params.transitionProgress ?? 0 : 0,
    );
    gl.uniform1i(
      gl.getUniformLocation(this.feedbackProg, 'uTransType'),
      tMap[params.transitionType ?? 'crossfade'],
    );
    gl.uniform1f(
      gl.getUniformLocation(this.feedbackProg, 'uTrails'),
      this.fbValid ? params.trails : 0,
    );
    gl.uniform1f(gl.getUniformLocation(this.feedbackProg, 'uEnergy'), params.frame.energySmooth);
    gl.uniform1f(gl.getUniformLocation(this.feedbackProg, 'uKick'), params.frame.kickStrength);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.fbReadIdx = writeIdx;
    this.fbValid = true;

    // Pass 3: Acerola Edge + Alex Harri 6D Shape-Vector ASCII Shader
    const theme = THEMES[params.themeId];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboAscii.fbo);
    gl.viewport(0, 0, this.fboAscii.width, this.fboAscii.height);
    gl.useProgram(this.asciiProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, writeTarget.tex);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uSceneTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uAtlasTex'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.shapeTex);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uShapeTex'), 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uLutTex'), 3);

    const modeMap: Record<AsciiRenderMode, number> = {
      'pro-edge-shape': 0,
      'shape-6d': 1,
      'classic-luma': 2,
    };

    gl.uniform2f(gl.getUniformLocation(this.asciiProg, 'uGridSize'), params.cols, params.rows);
    gl.uniform2f(gl.getUniformLocation(this.asciiProg, 'uSceneTexel'), 1 / sceneW, 1 / sceneH);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uRampCount'), atlas.rampCount);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uAsciiMode'), modeMap[params.asciiMode]);
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uContrast'), params.contrast);
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uEdgeDetail'), params.edgeDetail);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uIsLightMode'), theme.isLightMode ? 1 : 0);
    gl.uniform3f(
      gl.getUniformLocation(this.asciiProg, 'uBgColor'),
      theme.bgRgb[0] / 255,
      theme.bgRgb[1] / 255,
      theme.bgRgb[2] / 255,
    );
    gl.uniform3f(
      gl.getUniformLocation(this.asciiProg, 'uEdgeAccent'),
      theme.edgeAccentRgb[0] / 255,
      theme.edgeAccentRgb[1] / 255,
      theme.edgeAccentRgb[2] / 255,
    );
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uGlitch'), params.glitch ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uSnare'), params.frame.snareStrength);
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uTime'), params.time);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Pass 4a: Downscaled 2-pass Bloom (skip in light paper mode or zero glow)
    if (!theme.isLightMode && params.glow > 0.02) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBloomA.fbo);
      gl.viewport(0, 0, this.fboBloomA.width, this.fboBloomA.height);
      gl.useProgram(this.blurProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fboAscii.tex);
      gl.uniform1i(gl.getUniformLocation(this.blurProg, 'uTex'), 0);
      gl.uniform2f(gl.getUniformLocation(this.blurProg, 'uDir'), 1 / bloomW, 0);
      gl.uniform1f(gl.getUniformLocation(this.blurProg, 'uThreshold'), 0.25);
      gl.uniform1i(gl.getUniformLocation(this.blurProg, 'uExtract'), 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboBloomB.fbo);
      gl.viewport(0, 0, this.fboBloomB.width, this.fboBloomB.height);
      gl.bindTexture(gl.TEXTURE_2D, this.fboBloomA.tex);
      gl.uniform2f(gl.getUniformLocation(this.blurProg, 'uDir'), 0, 1 / bloomH);
      gl.uniform1i(gl.getUniformLocation(this.blurProg, 'uExtract'), 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // Pass 4b: Final Screen Composite
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, outW, outH);
    gl.useProgram(this.compositeProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboAscii.tex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uAsciiTex'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.fboBloomB.tex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uBloomTex'), 1);

    gl.uniform2f(gl.getUniformLocation(this.compositeProg, 'uResolution'), outW, outH);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uGlow'), params.glow);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uGrain'), params.grain);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uScanlines'), params.scanlines ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uGlitch'), params.glitch ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uIsLightMode'), theme.isLightMode ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uKick'), params.frame.kickStrength);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uSnare'), params.frame.snareStrength);
    gl.uniform1f(gl.getUniformLocation(this.compositeProg, 'uTime'), params.time);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  /**
   * Draws the WebGL2 render onto a target 2D canvas and optionally overlays
   * a refined Swiss Editorial Reel frame (hairline border + crisp track info).
   */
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
    },
  ): void {
    targetCtx.drawImage(this.canvas, 0, 0, width, height);

    if (!opts.showHud) return;

    const theme = THEMES[opts.themeId];
    const [ar, ag, ab] = theme.accentRgb;
    const pad = Math.max(14, Math.round(Math.min(width, height) * 0.026));
    const fontSize = Math.max(10, Math.round(Math.min(width, height) * 0.019));

    targetCtx.save();

    // Subtle editorial hairline inset frame
    targetCtx.strokeStyle = theme.isLightMode
      ? 'rgba(18, 18, 22, 0.24)'
      : `rgba(${ar}, ${ag}, ${ab}, 0.22)`;
    targetCtx.lineWidth = 1;
    targetCtx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

    // Top-left track metadata & bottom-right scene + progress hairline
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

    // Minimal playback hairline bar along bottom frame edge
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

    gl.deleteProgram(this.feedbackProg);
    gl.deleteProgram(this.asciiProg);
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

    gl.deleteTexture(this.audioTex);
    gl.deleteTexture(this.atlasTex);
    gl.deleteTexture(this.shapeTex);
    gl.deleteTexture(this.lutTex);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);

    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();
  }
}
