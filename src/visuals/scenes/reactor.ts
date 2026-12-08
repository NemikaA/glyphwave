import type { AsciiGrid } from '../grid.ts';
import type { AsciiScene, SceneRenderContext } from './types.ts';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const reactorScene: AsciiScene = {
  id: 'reactor',
  name: 'Oscilloscope Reactor',
  tagline: 'Circular spectrum analyzer, dual harmonic waves & HUD arcs',
  preferredSections: ['drop', 'buildup', 'verse'],
  render(grid: AsciiGrid, ctx: SceneRenderContext) {
    const { cols, rows } = grid;
    const { time, frame, reactivity, speed } = ctx;
    const t = time * speed;
    const react = reactivity;

    const cx = cols * 0.5;
    const cy = rows * 0.5;
    const aspect = 1.9;
    const norm = Math.max(1, Math.min(cols, rows * aspect) * 0.5);

    const bass = frame.bass * react;
    const mid = frame.mid * react;
    const treble = frame.treble * react;
    const kick = frame.kickStrength * react;

    const baseRingR = 0.42 + kick * 0.09 + bass * 0.06;
    const hudOuterR = 0.78 + mid * 0.06;

    for (let y = 0; y < rows; y++) {
      const dy = ((y - cy) * aspect) / norm;
      const ny = (y / Math.max(1, rows - 1)) * 2 - 1;
      for (let x = 0; x < cols; x++) {
        const dx = (x - cx) / norm;
        const nx = (x / Math.max(1, cols - 1)) * 2 - 1;

        const r = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);

        // 1. Symmetric radial spectrum ring
        const normAng = Math.abs(angle) / Math.PI; // 0..1 symmetric top/bottom
        const binF = normAng * 31;
        const b0 = Math.min(31, Math.floor(binF));
        const b1 = Math.min(31, b0 + 1);
        const spec =
          (frame.spectrum32[b0] + (frame.spectrum32[b1] - frame.spectrum32[b0]) * (binF - b0)) *
          react;

        const outerBarR = baseRingR + spec * 0.34;
        let inten = 0;
        let color = 0.3;

        if (r >= baseRingR * 0.88 && r <= outerBarR) {
          // Segmented radial bars
          const spoke = Math.abs(Math.sin(angle * 24));
          if (spoke > 0.25) {
            const barFade = 1 - (r - baseRingR * 0.88) / Math.max(0.06, outerBarR - baseRingR * 0.88);
            inten = clamp01(0.45 + spec * 0.65 * (0.4 + barFade * 0.6));
            color = clamp01(0.35 + spec * 0.65);
          }
        }

        // 2. Inner dual harmonic oscilloscope wave
        if (r < baseRingR * 0.82) {
          const waveY1 =
            Math.sin(nx * (4.5 + bass * 3) + t * 5.2) * (0.18 + mid * 0.24) +
            Math.sin(nx * 11 - t * 8.1) * (0.06 + treble * 0.14);
          const waveY2 =
            Math.cos(nx * (3.8 + mid * 2.5) - t * 4.4) * (0.16 + bass * 0.22);

          const dWave1 = Math.abs(ny - waveY1);
          const dWave2 = Math.abs(ny - waveY2);
          const wInten =
            Math.exp(-dWave1 * 26) * 0.95 + Math.exp(-dWave2 * 26) * 0.72;
          if (wInten > inten) {
            inten = clamp01(wInten);
            color = clamp01(0.75 + dWave1 * 2);
          }
        }

        // 3. Rotating segmented HUD arc rings
        const hudDist = Math.abs(r - hudOuterR);
        if (hudDist < 0.032) {
          const seg = Math.sin((angle + t * 0.9) * 6);
          if (seg > 0.1) {
            const hudVal = clamp01((1 - hudDist / 0.032) * (0.55 + kick * 0.45));
            if (hudVal > inten) {
              inten = hudVal;
              color = 0.92;
            }
          }
        }

        const idx = y * cols + x;
        grid.intensity[idx] = inten;
        grid.colorPos[idx] = color;
        grid.charOverride[idx] = -1;
      }
    }
  },
};
