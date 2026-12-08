import type { AsciiGrid } from '../grid.ts';
import type { AsciiScene, SceneRenderContext } from './types.ts';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const mandalaScene: AsciiScene = {
  id: 'mandala',
  name: 'Kaleidoscope Mandala',
  tagline: 'N-fold symmetric sacred geometry & radial frequency petals',
  preferredSections: ['breakdown', 'intro', 'verse'],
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

    // N-fold symmetry shifts cleanly on 2-bar boundaries
    const foldOptions = [6, 8, 10, 12];
    const folds = foldOptions[Math.floor(frame.barIndex / 2) % foldOptions.length];
    const sector = (Math.PI * 2) / folds;
    const spin = t * 0.38;

    for (let y = 0; y < rows; y++) {
      const dy = ((y - cy) * aspect) / norm;
      for (let x = 0; x < cols; x++) {
        const dx = (x - cx) / norm;
        const r = Math.hypot(dx, dy);
        let a = Math.atan2(dy, dx) + spin;

        // Fold angle into mirrored kaleidoscope wedge [0, sector/2]
        a = ((a % sector) + sector) % sector;
        if (a > sector * 0.5) a = sector - a;

        // Map radial distance into spectrum32
        const specIdx = Math.min(31, Math.floor(clamp01(r * 0.85) * 31.99));
        const specVal = frame.spectrum32[specIdx] * react;

        // Petal & sacred lattice interference
        const petal = Math.cos(a * folds * 0.5 + r * (5.5 + bass * 3) - t * 1.8);
        const ring = Math.sin(r * (11 + mid * 4) - t * 2.4 + Math.cos(a * 4));
        const lattice = Math.abs(petal * 0.6 + ring * 0.4);

        const contour = Math.pow(clamp01(1 - Math.abs(Math.sin(r * 6 - specVal * 2.2 - t))), 3);
        const rimFade = clamp01(1.35 - r * 0.92);
        const core = Math.exp(-r * 6) * (0.55 + kick * 0.65);

        const sparkle =
          treble > 0.3 && Math.cos(a * 18 + r * 14 - t * 5) > 0.88
            ? treble * 0.45
            : 0;

        const intensity = clamp01(
          (lattice * 0.55 + contour * 0.5 + specVal * 0.45) * rimFade + core + sparkle,
        );
        const colorPos = clamp01(
          0.18 + r * 0.45 + specVal * 0.4 + Math.sin(a * 3 + t) * 0.15,
        );

        const idx = y * cols + x;
        grid.intensity[idx] = intensity;
        grid.colorPos[idx] = colorPos;
        grid.charOverride[idx] = -1;
      }
    }
  },
};
