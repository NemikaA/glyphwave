export type TransitionType = 'crossfade' | 'radial' | 'scanline' | 'dissolve';

export interface AsciiGrid {
  cols: number;
  rows: number;
  intensity: Float32Array;
  colorPos: Float32Array;
  charOverride: Int16Array; // -1 = map intensity via ramp, >= 0 = index into EXTRA_GLYPHS
}

export function createAsciiGrid(cols: number, rows: number): AsciiGrid {
  const size = cols * rows;
  const charOverride = new Int16Array(size);
  charOverride.fill(-1);
  return {
    cols,
    rows,
    intensity: new Float32Array(size),
    colorPos: new Float32Array(size),
    charOverride,
  };
}

export function clearGrid(grid: AsciiGrid): void {
  grid.intensity.fill(0);
  grid.colorPos.fill(0);
  grid.charOverride.fill(-1);
}

export function setCell(
  grid: AsciiGrid,
  x: number,
  y: number,
  intensity: number,
  colorPos: number,
  charOverride = -1,
): void {
  if (x < 0 || x >= grid.cols || y < 0 || y >= grid.rows) return;
  const idx = y * grid.cols + x;
  const clampedI = intensity < 0 ? 0 : intensity > 1 ? 1 : intensity;
  const clampedC = colorPos < 0 ? 0 : colorPos > 1 ? 1 : colorPos;
  grid.intensity[idx] = Number.isFinite(clampedI) ? clampedI : 0;
  grid.colorPos[idx] = Number.isFinite(clampedC) ? clampedC : 0;
  grid.charOverride[idx] = charOverride;
}

export function maxCell(
  grid: AsciiGrid,
  x: number,
  y: number,
  intensity: number,
  colorPos: number,
  charOverride = -1,
): void {
  if (x < 0 || x >= grid.cols || y < 0 || y >= grid.rows) return;
  const idx = y * grid.cols + x;
  const clampedI = intensity < 0 ? 0 : intensity > 1 ? 1 : intensity;
  if (!Number.isFinite(clampedI) || clampedI <= grid.intensity[idx]) return;
  const clampedC = colorPos < 0 ? 0 : colorPos > 1 ? 1 : colorPos;
  grid.intensity[idx] = clampedI;
  grid.colorPos[idx] = Number.isFinite(clampedC) ? clampedC : 0;
  grid.charOverride[idx] = charOverride;
}

function hashCell(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export function blendGrids(
  from: AsciiGrid,
  to: AsciiGrid,
  t: number,
  mode: TransitionType,
  out: AsciiGrid,
): void {
  const progress = t < 0 ? 0 : t > 1 ? 1 : t;
  const cols = out.cols;
  const rows = out.rows;
  const cx = cols * 0.5;
  const cy = rows * 0.5;
  const maxR = Math.hypot(cx, cy) || 1;

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      let w = progress;

      if (mode === 'radial') {
        const dist = Math.hypot(x - cx, (y - cy) * 1.7) / maxR;
        const edge = progress * 1.35 - 0.15;
        w = dist < edge ? 1 : dist < edge + 0.18 ? 1 - (dist - edge) / 0.18 : 0;
      } else if (mode === 'scanline') {
        const normY = y / Math.max(1, rows - 1);
        const edge = progress * 1.25 - 0.12;
        w = normY < edge ? 1 : normY < edge + 0.14 ? 1 - (normY - edge) / 0.14 : 0;
      } else if (mode === 'dissolve') {
        const h = hashCell(x, y);
        w = progress > h ? 1 : 0;
      }

      const iA = from.intensity[idx];
      const iB = to.intensity[idx];
      out.intensity[idx] = iA + (iB - iA) * w;

      const cA = from.colorPos[idx];
      const cB = to.colorPos[idx];
      out.colorPos[idx] = cA + (cB - cA) * w;

      out.charOverride[idx] = w >= 0.5 ? to.charOverride[idx] : from.charOverride[idx];
    }
  }
}
