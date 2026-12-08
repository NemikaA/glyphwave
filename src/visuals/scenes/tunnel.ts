import type { AsciiGrid } from '../grid.ts';
import type { AsciiScene, SceneRenderContext } from './types.ts';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export const tunnelScene: AsciiScene = {
  id: 'tunnel',
  name: 'Hyper-Tunnel',
  tagline: 'Polar wormhole with bass-propelled rings & kick shockwaves',
  preferredSections: ['buildup', 'drop', 'verse'],
  render(grid: AsciiGrid, ctx: SceneRenderContext) {
    const { cols, rows } = grid;
    const { time, frame, seed, reactivity, speed } = ctx;
    const react = reactivity;
    const t = time * speed;

    const bass = frame.bass * react;
    const mid = frame.mid * react;
    const treble = frame.treble * react;
    const kick = frame.kickStrength * react;

    // Gentle orbital camera sway
    const cx = cols * 0.5 + Math.sin(t * 0.9 + seed) * cols * 0.08 * (0.5 + mid * 0.6);
    const cy = rows * 0.5 + Math.cos(t * 0.7 + seed * 0.5) * rows * 0.08 * (0.5 + bass * 0.5);
    const aspect = 1.95; // Terminal character aspect ratio
    const normScale = Math.max(1, Math.min(cols, rows * aspect) * 0.5);

    const depthTravel = t * (2.6 + frame.energySmooth * 2.4) + frame.beatIndex * 0.15;
    const twist = t * 0.55 + Math.sin(t * 0.4) * 0.6;
    const shockRadius = ((frame.beatPhase * 1.15) % 1) * 1.4;

    for (let y = 0; y < rows; y++) {
      const dy = ((y - cy) * aspect) / normScale;
      for (let x = 0; x < cols; x++) {
        const dx = (x - cx) / normScale;
        const r = Math.sqrt(dx * dx + dy * dy) + 0.04;
        const angle = Math.atan2(dy, dx);

        // Polar warp into Z depth
        const invR = 1.25 / r;
        const z = invR + depthTravel;
        const warpedAngle = angle + twist + 0.35 * Math.sin(z * 0.65);

        // Sample audio spectrum along angular slices
        const specIdx = Math.floor(
          (((angle + Math.PI) / (2 * Math.PI)) * 31.99 + t * 4) % 32,
        );
        const specVal = frame.spectrum32[specIdx < 0 ? 0 : specIdx] * react;

        // Tunnel rings & ribs
        const ring = Math.cos(z * 3.2 - specVal * 1.6);
        const rib = Math.cos(warpedAngle * 8 + Math.sin(z * 0.8));
        const lattice = Math.max(ring * 0.6 + 0.4, rib * 0.55 + 0.45);

        // Depth fog & bright outer edges
        const depthFade = clamp01(r * 1.45);
        const centerCore = Math.exp(-r * 7.5) * (0.5 + kick * 0.8);

        // Kick shockwave ring expanding from core
        const shockDist = Math.abs(r - shockRadius);
        const shockwave =
          kick > 0.12
            ? Math.exp(-shockDist * 14) * kick * 0.9
            : 0;

        // Sparkle on high frequencies
        const spark =
          treble > 0.35 && Math.sin(x * 12.9898 + y * 78.233 + Math.floor(t * 24)) > 0.96
            ? treble * 0.45
            : 0;

        const intensity = clamp01(
          (lattice * 0.7 + specVal * 0.35) * depthFade + centerCore + shockwave + spark,
        );
        const colorPos = clamp01(
          0.25 +
            0.45 * Math.sin(z * 0.35 + t * 0.5) * 0.5 +
            0.35 * specVal +
            shockwave * 0.6,
        );

        const idx = y * cols + x;
        grid.intensity[idx] = intensity;
        grid.colorPos[idx] = colorPos;
        grid.charOverride[idx] = -1;
      }
    }
  },
};
