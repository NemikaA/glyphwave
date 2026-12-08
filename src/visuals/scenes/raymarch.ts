import { clearGrid, type AsciiGrid } from '../grid.ts';
import type { AsciiScene, SceneRenderContext } from './types.ts';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdTorus(
  px: number,
  py: number,
  pz: number,
  majorR: number,
  minorR: number,
): number {
  const qx = Math.hypot(px, pz) - majorR;
  return Math.hypot(qx, py) - minorR;
}

function sdOctahedron(px: number, py: number, pz: number, s: number): number {
  return (Math.abs(px) + Math.abs(py) + Math.abs(pz) - s) * 0.57735027;
}

function sdBox(px: number, py: number, pz: number, b: number): number {
  const dx = Math.abs(px) - b;
  const dy = Math.abs(py) - b;
  const dz = Math.abs(pz) - b;
  return (
    Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) +
    Math.min(Math.max(dx, dy, dz), 0)
  );
}

export const raymarchScene: AsciiScene = {
  id: 'raymarch',
  name: '3D Raymarch Morph',
  tagline: 'Real-time SDF 3D torus, octahedron & orbiting metaballs',
  preferredSections: ['drop', 'verse', 'breakdown'],
  render(grid: AsciiGrid, ctx: SceneRenderContext) {
    clearGrid(grid);
    const { cols, rows } = grid;
    const { time, frame, reactivity, speed } = ctx;
    const t = time * speed;
    const react = reactivity;

    const bass = frame.bass * react;
    const mid = frame.mid * react;
    const treble = frame.treble * react;
    const kick = frame.kickStrength * react;

    // Precompute rotation matrices
    const ax = t * 0.85 + kick * 0.2;
    const ay = t * 1.15;
    const cx = Math.cos(ax);
    const sx = Math.sin(ax);
    const cy = Math.cos(ay);
    const sy = Math.sin(ay);

    // Smooth morph factor cycling across bars
    const morphCycle = (Math.sin(t * 0.45) + 1) * 0.5;
    const scalePulse = 1 + kick * 0.22 + bass * 0.14;
    const dispAmp = 0.08 + mid * 0.16;

    // Orbiting metaball positions
    const orb1x = Math.cos(t * 1.7) * 1.35;
    const orb1y = Math.sin(t * 1.3) * 0.75;
    const orb1z = Math.sin(t * 1.7) * 1.35;
    const orb2x = Math.cos(-t * 1.4 + 2.1) * 1.3;
    const orb2y = Math.cos(t * 1.9) * 0.8;
    const orb2z = Math.sin(-t * 1.4 + 2.1) * 1.3;

    const sceneSdf = (wx: number, wy: number, wz: number): number => {
      // Rotate into object space
      const x1 = wx * cy - wz * sy;
      const z1 = wx * sy + wz * cy;
      const y2 = wy * cx - z1 * sx;
      const z2 = wy * sx + z1 * cx;

      const dTorus = sdTorus(x1, y2, z2, 0.86 * scalePulse, 0.31 + bass * 0.09);
      const dOcta = sdOctahedron(x1, y2, z2, 1.25 * scalePulse);
      const dBox = sdBox(x1, y2, z2, 0.72 * scalePulse) - 0.08;

      const core =
        morphCycle < 0.5
          ? dTorus + (dOcta - dTorus) * (morphCycle * 2)
          : dOcta + (dBox - dOcta) * ((morphCycle - 0.5) * 2);

      // Audio surface ripple
      const ripple =
        Math.sin(x1 * 4.5 + t * 3) *
        Math.cos(y2 * 4.5 - t * 2) *
        Math.sin(z2 * 4.5) *
        dispAmp;

      // Metaballs
      const m1 = Math.hypot(wx - orb1x, wy - orb1y, wz - orb1z) - (0.34 + treble * 0.12);
      const m2 = Math.hypot(wx - orb2x, wy - orb2y, wz - orb2z) - (0.32 + mid * 0.12);

      return smin(core + ripple, Math.min(m1, m2), 0.52);
    };

    const invCols = 2 / Math.max(1, cols);
    const invRows = 2 / Math.max(1, rows);
    const aspect = (cols / Math.max(1, rows)) * 0.52;

    // Light direction (normalized)
    const lx = 0.577;
    const ly = 0.677;
    const lz = -0.459;

    const camZ = -3.35 + kick * 0.25;

    for (let y = 0; y < rows; y++) {
      const ny = -(y * invRows - 1);
      for (let x = 0; x < cols; x++) {
        const nx = (x * invCols - 1) * aspect;

        // Ray direction
        const invLen = 1 / Math.hypot(nx, ny, 1.65);
        const rdx = nx * invLen;
        const rdy = ny * invLen;
        const rdz = 1.65 * invLen;

        let dist = 0;
        let hit = false;
        let minClosest = 10;

        for (let step = 0; step < 18; step++) {
          const px = rdx * dist;
          const py = rdy * dist;
          const pz = camZ + rdz * dist;
          const d = sceneSdf(px, py, pz);
          if (d < minClosest) minClosest = d;
          if (d < 0.025) {
            hit = true;
            break;
          }
          dist += d;
          if (dist > 6.5) break;
        }

        const idx = y * cols + x;
        if (hit) {
          const hx = rdx * dist;
          const hy = rdy * dist;
          const hz = camZ + rdz * dist;
          const e = 0.03;
          const nxNorm = sceneSdf(hx + e, hy, hz) - sceneSdf(hx - e, hy, hz);
          const nyNorm = sceneSdf(hx, hy + e, hz) - sceneSdf(hx, hy - e, hz);
          const nzNorm = sceneSdf(hx, hy, hz + e) - sceneSdf(hx, hy, hz - e);
          const nLen = Math.hypot(nxNorm, nyNorm, nzNorm) || 1;
          const nux = nxNorm / nLen;
          const nuy = nyNorm / nLen;
          const nuz = nzNorm / nLen;

          const diffuse = Math.max(0, nux * lx + nuy * ly + nuz * lz);
          const viewDot = Math.max(0, -(nux * rdx + nuy * rdy + nuz * rdz));
          const fresnel = Math.pow(1 - viewDot, 2.2);

          const intensity = clamp01(0.2 + diffuse * 0.65 + fresnel * (0.45 + kick * 0.4));
          const colorPos = clamp01(0.2 + fresnel * 0.55 + diffuse * 0.25 + mid * 0.2);
          grid.intensity[idx] = intensity;
          grid.colorPos[idx] = colorPos;
        } else {
          // Volumetric aura glow around closest miss
          const glow = Math.exp(-minClosest * 5.2) * (0.38 + frame.energySmooth * 0.45);
          if (glow > 0.05) {
            grid.intensity[idx] = clamp01(glow);
            grid.colorPos[idx] = clamp01(0.65 + treble * 0.35);
          }
        }
      }
    }
  },
};
