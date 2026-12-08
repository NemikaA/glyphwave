import type { AsciiGrid } from '../grid.ts';
import type { AsciiScene, SceneRenderContext } from './types.ts';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const plasmaScene: AsciiScene = {
  id: 'plasma',
  name: 'Harmonic Plasma',
  tagline: 'Domain-warped wave interference & beat-triggered ripples',
  preferredSections: ['intro', 'breakdown', 'verse'],
  render(grid: AsciiGrid, ctx: SceneRenderContext) {
    const { cols, rows } = grid;
    const { time, frame, seed, reactivity, speed } = ctx;
    const t = time * speed;
    const react = reactivity;

    const bass = frame.bass * react;
    const mid = frame.mid * react;
    const treble = frame.treble * react;
    const kick = frame.kickStrength * react;

    const cx = cols * 0.5;
    const cy = rows * 0.5;
    const aspect = 1.9;
    const norm = Math.max(1, Math.min(cols, rows * aspect) * 0.5);

    const f1 = 2.6 + bass * 2.1;
    const f2 = 3.2 + mid * 2.4;
    const rippleRadius = frame.beatPhase * 1.45;
    const phaseSeed = (seed % 100) * 0.1;

    for (let y = 0; y < rows; y++) {
      const ny = ((y - cy) * aspect) / norm;
      for (let x = 0; x < cols; x++) {
        const nx = (x - cx) / norm;

        // Domain warp
        const wx = nx + 0.35 * Math.sin(ny * 2.2 + t * 0.8 + phaseSeed);
        const wy = ny + 0.35 * Math.cos(nx * 2.1 - t * 0.7 + phaseSeed);

        const v1 = Math.sin(wx * f1 + t * 1.3);
        const v2 = Math.sin(wy * f2 - t * 1.1);
        const v3 = Math.sin((wx + wy) * 2.4 + t * 0.9);
        const dist = Math.hypot(wx, wy);
        const v4 = Math.sin(dist * (4.2 + treble * 3.0) - t * 2.5);

        const wave = (v1 + v2 + v3 + v4) * 0.25; // -1..1
        const normalized = (wave + 1) * 0.5;

        // Sharp interference contour lines
        const contour = Math.pow(1 - Math.abs(wave), 2.4) * (0.4 + mid * 0.5);

        // Beat ripple pulse
        const rDist = Math.abs(dist - rippleRadius);
        const ripple = kick > 0.08 ? Math.exp(-rDist * 10) * kick * 0.7 : 0;

        const intensity = clamp01(normalized * 0.62 + contour * 0.48 + ripple);
        const colorPos = clamp01(
          0.5 + 0.45 * Math.sin(wave * 3.1 + t * 0.6) + treble * 0.2,
        );

        const idx = y * cols + x;
        grid.intensity[idx] = intensity;
        grid.colorPos[idx] = colorPos;
        grid.charOverride[idx] = -1;
      }
    }
  },
};
