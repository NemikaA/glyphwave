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
  transitionProgress?: number;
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

export interface ExternalCanvasRenderParams {
  width: number;
  height: number;
  cols: number;
  rows: number;
  time: number;
  frame: AudioFrame;
  sourceCanvasA: HTMLCanvasElement;
  sourceCanvasB?: HTMLCanvasElement | null;
  transitionProgress?: number;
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

// Converts external Three.js RGB render into pipeline's internal (lum, colorPos, edgeHint) FBO format
const STORY_IMPORT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;

void main() {
  vec3 rgb = texture(uTex, vUv).rgb;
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

  vec2 fbUv = (vUv - 0.5) * (1.0 - 0.004 * (0.4 + uEnergy + uKick * 0.4)) + 0.5;
  vec4 prev = texture(uPrevFb, clamp(fbUv, 0.0, 1.0));

  float decay = clamp(uTrails, 0.0, 0.85);
  float mergedLum = max(cur.r, prev.r * decay);
  float mergedCol = cur.r >= prev.r * decay ? cur.g : mix(prev.g, cur.g, 0.35);
  float mergedEdge = max(cur.b, prev.b * decay * 0.5);

  fragColor = vec4(mergedLum, mergedCol, mergedEdge, 1.0);
}
`;

const ASCII_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uAtlasTex;
uniform sampler2D uShapeTex;
uniform sampler2D uLutTex;

uniform vec2 uGridSize;
uniform vec2 uSceneTexel;
uniform int uRampCount;
uniform int uAsciiMode;
uniform float uContrast;
uniform float uEdgeDetail;
uniform int uIsLightMode;
uniform vec3 uBgColor;
uniform vec3 uEdgeAccent;
uniform float uGlitch;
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
  float centerLum = centerSample.r;
  float colorPos = centerSample.g;
  float sceneEdgeHint = centerSample.b;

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

  float expP = max(1.0, uContrast);
  float maxV = max(max(v0, v1), max(max(v2, v3), max(v4, v5)));
  float minV = min(min(v0, v1), min(min(v2, v3), min(v4, v5)));

  float c0 = pow(clamp(v0, 0.0, 1.0), expP);
  float c1 = pow(clamp(v1, 0.0, 1.0), expP);
  float c2 = pow(clamp(v2, 0.0, 1.0), expP);
  float c3 = pow(clamp(v3, 0.0, 1.0), expP);
  float c4 = pow(clamp(v4, 0.0, 1.0), expP);
  float c5 = pow(clamp(v5, 0.0, 1.0), expP);

  float avgC = (c0 + c1 + c2 + c3 + c4 + c5) / 6.0;
  float avgRaw = (v0 + v1 + v2 + v3 + v4 + v5 + centerLum) / 7.0;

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
    if (abs(gx) > abs(gy) * 2.1) {
      atlasCol = 1; // '|'
    } else if (abs(gy) > abs(gx) * 2.1) {
      atlasCol = 2; // '-'
    } else if ((gx * gy) < 0.0) {
      atlasCol = 3; // '/'
    } else {
      atlasCol = 4; // '\'
    }
  } else if (uAsciiMode <= 1) {
    atlasRow = 1;
    if (avgRaw < 0.025 && maxV < 0.05) {
      atlasCol = 0;
    } else {
      float bestDist = 1e9;
      int bestIdx = 0;
      float dither = bayer4(cellId) * 0.035;
      vec3 targetA = clamp(vec3(c0, c1, c2) + dither, 0.0, 1.0);
      vec3 targetB = clamp(vec3(c3, c4, c5) + dither, 0.0, 1.0);

      for (int k = 0; k < 32; k++) {
        if (k >= uRampCount) break;
        float u = (float(k) + 0.5) / MAX_RAMP_F;
        vec4 svA = texture(uShapeTex, vec2(u, 0.25));
        vec4 svB = texture(uShapeTex, vec2(u, 0.75));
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
    atlasRow = 1;
    float lumDith = clamp(pow(avgRaw, expP * 0.85) + bayer4(cellId) * 0.05, 0.0, 1.0);
    atlasCol = int(round(lumDith * float(max(1, uRampCount - 1))));
  }

  vec2 cellTopDown = vec2(cellLocal.x, 1.0 - cellLocal.y);
  vec2 insetUv = clamp(cellTopDown, 0.02, 0.98);
  vec2 atlasUv = vec2(
    (float(atlasCol) + insetUv.x) / MAX_RAMP_F,
    (float(atlasRow) + insetUv.y) * 0.5
  );
  float glyphAlpha = texture(uAtlasTex, atlasUv).a;

  float lutU = clamp(colorPos * 0.72 + avgC * 0.28, 0.0, 1.0);
  vec3 glyphColor = texture(uLutTex, vec2(lutU, 0.5)).rgb;

  if (useEdgeGlyph) {
    glyphColor = mix(glyphColor, uEdgeAccent, 0.75);
  }

  float inkStrength = uIsLightMode == 1
    ? glyphAlpha * clamp(0.42 + avgRaw * 0.58 + (useEdgeGlyph ? 0.35 : 0.0), 0.0, 1.0)
    : glyphAlpha * clamp(0.32 + avgRaw * 0.78 + (useEdgeGlyph ? 0.42 : 0.0), 0.0, 1.0);

  vec3 finalRgb = mix(uBgColor, glyphColor, inkStrength);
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
  private storyImportProg: WebGLProgram;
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

  private storyTexA: WebGLTexture;
  private storyTexB: WebGLTexture;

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
    this.asciiProg = createProgram(gl, FULLSCREEN_VERT, ASCII_FRAG);
    this.blurProg = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG);
    this.compositeProg = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG);

    this.audioTex = this.createEmptyTex(64, 64, gl.R8, gl.RED, gl.LINEAR);
    this.storyTexA = this.createEmptyTex(1, 1, gl.RGBA8, gl.RGBA, gl.LINEAR);
    this.storyTexB = this.createEmptyTex(1, 1, gl.RGBA8, gl.RGBA, gl.LINEAR);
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
    isTransitioning: boolean;
    transitionProgress: number;
    transitionType: TransitionType;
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

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.fbReadIdx = writeIdx;
    this.fbValid = true;

    // Pass 3: Acerola Edge + Alex Harri 6D Shape-Vector ASCII Shader
    const theme = THEMES[opts.themeId];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboAscii!.fbo);
    gl.viewport(0, 0, this.fboAscii!.width, this.fboAscii!.height);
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

    gl.uniform2f(gl.getUniformLocation(this.asciiProg, 'uGridSize'), opts.cols, opts.rows);
    gl.uniform2f(gl.getUniformLocation(this.asciiProg, 'uSceneTexel'), 1 / opts.sceneW, 1 / opts.sceneH);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uRampCount'), atlas.rampCount);
    gl.uniform1i(gl.getUniformLocation(this.asciiProg, 'uAsciiMode'), modeMap[opts.asciiMode]);
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uContrast'), opts.contrast);
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uEdgeDetail'), opts.edgeDetail);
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
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uGlitch'), opts.glitch ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uSnare'), opts.frame.snareStrength);
    gl.uniform1f(gl.getUniformLocation(this.asciiProg, 'uTime'), opts.time);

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
    }

    const sceneW = Math.max(160, Math.min(720, cols * 4));
    const sceneH = Math.max(90, Math.min(720, rows * 6));

    this.fboSceneA = this.ensureFbo(this.fboSceneA, sceneW, sceneH, gl.LINEAR);
    this.fboSceneB = this.ensureFbo(this.fboSceneB, sceneW, sceneH, gl.LINEAR);
    this.fboFb[0] = this.ensureFbo(this.fboFb[0], sceneW, sceneH, gl.LINEAR);
    this.fboFb[1] = this.ensureFbo(this.fboFb[1], sceneW, sceneH, gl.LINEAR);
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
      isTransitioning,
      transitionProgress: params.transitionProgress ?? 1,
      transitionType: params.transitionType ?? 'crossfade',
      themeId: params.themeId,
      charsetId: params.charsetId,
      asciiMode: params.asciiMode,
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

    if (this.lastTimeRendered >= 0 && Math.abs(params.time - this.lastTimeRendered) > 0.35) {
      this.fbValid = false;
    }
    this.lastTimeRendered = params.time;

    gl.bindVertexArray(this.vao);

    const isTransitioning =
      Boolean(params.sourceCanvasB) && (params.transitionProgress ?? 1) < 0.999;

    if (isTransitioning && params.sourceCanvasB) {
      this.importExternalCanvasPass(params.sourceCanvasA, this.storyTexA, this.fboSceneA!);
      this.importExternalCanvasPass(params.sourceCanvasB, this.storyTexB, this.fboSceneB!);
    } else {
      this.importExternalCanvasPass(params.sourceCanvasA, this.storyTexA, this.fboSceneA!);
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
      isTransitioning,
      transitionProgress: params.transitionProgress ?? 1,
      transitionType: params.transitionType ?? 'crossfade',
      themeId: params.themeId,
      charsetId: params.charsetId,
      asciiMode: params.asciiMode,
      contrast: params.contrast,
      edgeDetail: params.edgeDetail,
      trails: params.trails,
      glow: params.glow,
      grain: params.grain,
      scanlines: params.scanlines,
      glitch: params.glitch,
    });
  }

  /**
   * Draws WebGL2 output onto target 2D canvas and optionally overlays:
   * - Swiss Editorial hairline frame + track title + scene/act tag
   * - Cinematic bottom-center lyrics or story subtitle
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
      subtitle?: string | null;
    },
  ): void {
    targetCtx.drawImage(this.canvas, 0, 0, width, height);

    const theme = THEMES[opts.themeId];
    const [ar, ag, ab] = theme.accentRgb;
    const pad = Math.max(14, Math.round(Math.min(width, height) * 0.026));

    // Bottom-center Story / Lyric Subtitle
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
    gl.deleteTexture(this.storyTexA);
    gl.deleteTexture(this.storyTexB);
    gl.deleteTexture(this.atlasTex);
    gl.deleteTexture(this.shapeTex);
    gl.deleteTexture(this.lutTex);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);

    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();
  }
}
