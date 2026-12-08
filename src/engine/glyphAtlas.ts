import { CHARSETS, type CharsetId } from '../visuals/themes.ts';

/**
 * Acerola directional edge glyphs placed in Atlas Row 0:
 * col 0: ' ' (empty)
 * col 1: '|' (vertical edge)
 * col 2: '-' (horizontal edge)
 * col 3: '/' (45-deg edge)
 * col 4: '\' (-45-deg edge)
 */
export const EDGE_GLYPHS = [' ', '|', '-', '/', '\\'] as const;
export const MAX_RAMP_GLYPHS = 32;

export interface GlyphAtlasData {
  canvas: HTMLCanvasElement;
  cellW: number;
  cellH: number;
  atlasCols: number;
  atlasRows: number;
  rampCount: number;
  /**
   * 32 x 2 RGBA8 texture data storing Alex Harri's staggered 2x3 6D shape vectors:
   * - Row 0 (y=0): [v0, v1, v2, overallAvg]
   * - Row 1 (y=1): [v3, v4, v5, 0]
   * Normalized so the brightest component across the ramp = 255.
   */
  shapeVectors: Uint8Array;
}

/**
 * Pure helper computing normalized 6D staggered sub-cell shape vectors
 * from an RGBA bitmap strip of `count` glyphs of size `cellW x cellH`.
 *
 * The 6 sub-regions form a staggered 2x3 grid inside each character cell:
 *   Left column regions slightly shifted down; right column shifted up (Harri 2024),
 *   producing distinct density vectors for strokes like '|', '-', '/', '\', '.', '@'.
 */
export function computeShapeVectorsFromPixels(
  rgba: Uint8ClampedArray | Uint8Array,
  atlasW: number,
  cellW: number,
  cellH: number,
  count: number,
  rowOffsetPx = 0,
): Uint8Array {
  const safeCount = Math.min(MAX_RAMP_GLYPHS, Math.max(1, count));
  const raw6 = new Float32Array(safeCount * 6);
  const rawAvg = new Float32Array(safeCount);

  // 6 staggered sampling circles: (cx, cy, radius) in normalized [0..1] cell coordinates
  const centers: Array<[number, number]> = [
    [0.28, 0.22], // top-left
    [0.72, 0.16], // top-right (staggered up)
    [0.28, 0.54], // mid-left
    [0.72, 0.46], // mid-right
    [0.28, 0.84], // bot-left (staggered down)
    [0.72, 0.78], // bot-right
  ];
  const radX = 0.28;
  const radY = 0.22;

  let maxComp = 1e-5;

  for (let g = 0; g < safeCount; g++) {
    const sums = new Float64Array(6);
    const weights = new Float64Array(6);
    let totalLum = 0;
    let totalPx = 0;

    const x0 = g * cellW;
    for (let ly = 0; ly < cellH; ly++) {
      const ny = (ly + 0.5) / cellH;
      const py = rowOffsetPx + ly;
      for (let lx = 0; lx < cellW; lx++) {
        const nx = (lx + 0.5) / cellW;
        const px = x0 + lx;
        const pIdx = (py * atlasW + px) * 4;
        // Alpha-weighted white glyph coverage
        const alpha = (rgba[pIdx + 3] ?? 0) / 255;
        const lum =
          ((rgba[pIdx] ?? 0) * 0.299 +
            (rgba[pIdx + 1] ?? 0) * 0.587 +
            (rgba[pIdx + 2] ?? 0) * 0.114) /
          255;
        const val = lum * alpha;
        totalLum += val;
        totalPx++;

        for (let c = 0; c < 6; c++) {
          const dx = (nx - centers[c][0]) / radX;
          const dy = (ny - centers[c][1]) / radY;
          const d2 = dx * dx + dy * dy;
          if (d2 <= 1.25) {
            const w = Math.max(0, 1.25 - d2);
            sums[c] += val * w;
            weights[c] += w;
          }
        }
      }
    }

    for (let c = 0; c < 6; c++) {
      const v = weights[c] > 0 ? sums[c] / weights[c] : 0;
      raw6[g * 6 + c] = v;
      if (v > maxComp) maxComp = v;
    }
    rawAvg[g] = totalPx > 0 ? totalLum / totalPx : 0;
  }

  // Normalize across the charset so max component hits 1.0 (255)
  const invMax = 1 / maxComp;
  const maxAvg = Math.max(1e-5, ...rawAvg);
  const out = new Uint8Array(MAX_RAMP_GLYPHS * 2 * 4);

  for (let g = 0; g < safeCount; g++) {
    const r0 = g * 4;
    const r1 = (MAX_RAMP_GLYPHS + g) * 4;

    out[r0 + 0] = Math.min(255, Math.round(raw6[g * 6 + 0] * invMax * 255));
    out[r0 + 1] = Math.min(255, Math.round(raw6[g * 6 + 1] * invMax * 255));
    out[r0 + 2] = Math.min(255, Math.round(raw6[g * 6 + 2] * invMax * 255));
    out[r0 + 3] = Math.min(255, Math.round((rawAvg[g] / maxAvg) * 255));

    out[r1 + 0] = Math.min(255, Math.round(raw6[g * 6 + 3] * invMax * 255));
    out[r1 + 1] = Math.min(255, Math.round(raw6[g * 6 + 4] * invMax * 255));
    out[r1 + 2] = Math.min(255, Math.round(raw6[g * 6 + 5] * invMax * 255));
    out[r1 + 3] = 255;
  }

  return out;
}

export function buildGlyphAtlas(
  charsetId: CharsetId,
  cellW = 24,
  cellH = 36,
): GlyphAtlasData {
  const charset = CHARSETS[charsetId] ?? CHARSETS.editorial;
  const rampChars = Array.from(charset.ramp).slice(0, MAX_RAMP_GLYPHS);
  const rampCount = rampChars.length;

  const atlasCols = MAX_RAMP_GLYPHS;
  const atlasRows = 2;
  const canvas = document.createElement('canvas');
  canvas.width = atlasCols * cellW;
  canvas.height = atlasRows * cellH;

  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  const fontSize = Math.round(cellH * 0.84);
  ctx.font = `700 ${fontSize}px "JetBrains Mono", "Cascadia Mono", "Fira Code", Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Row 0: Acerola directional edge strokes [' ', '|', '-', '/', '\']
  for (let c = 0; c < EDGE_GLYPHS.length; c++) {
    const ch = EDGE_GLYPHS[c];
    if (ch === ' ') continue;
    ctx.fillText(ch, c * cellW + cellW * 0.5, cellH * 0.53);
  }

  // Row 1: Ramp characters for 6D shape matching & luminance shading
  for (let c = 0; c < rampCount; c++) {
    const ch = rampChars[c];
    if (ch === ' ') continue;
    ctx.fillText(ch, c * cellW + cellW * 0.5, cellH + cellH * 0.53);
  }

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const shapeVectors = computeShapeVectorsFromPixels(
    imgData.data,
    canvas.width,
    cellW,
    cellH,
    rampCount,
    cellH, // Row 1 offset
  );

  return {
    canvas,
    cellW,
    cellH,
    atlasCols,
    atlasRows,
    rampCount,
    shapeVectors,
  };
}
