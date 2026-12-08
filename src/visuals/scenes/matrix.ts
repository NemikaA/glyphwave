import { EXTRA_GLYPHS } from '../themes.ts';
import type { AsciiGrid } from '../grid.ts';
import type { AsciiScene, SceneRenderContext } from './types.ts';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function colHash(c: number, seed: number): number {
  let h = (c * 374761393 + seed * 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

const GLYPH_COUNT = EXTRA_GLYPHS.length;

export const matrixScene: AsciiScene = {
  id: 'matrix',
  name: 'Digital Rain Core',
  tagline: 'Cascading glyph rain streams around a reactive energy core',
  preferredSections: ['buildup', 'verse', 'drop'],
  render(grid: AsciiGrid, ctx: SceneRenderContext) {
    const { cols, rows } = grid;
    const { time, frame, seed, reactivity, speed } = ctx;
    const t = time * speed;
    const react = reactivity;

    const cx = cols * 0.5;
    const cy = rows * 0.5;
    const aspect = 1.9;
    const norm = Math.max(1, Math.min(cols, rows * aspect) * 0.5);

    const energy = frame.energySmooth * react;
    const kick = frame.kickStrength * react;
    const treble = frame.treble * react;
    const coreR = 0.28 + frame.bass * react * 0.18 + kick * 0.16;

    for (let x = 0; x < cols; x++) {
      const h1 = colHash(x, seed);
      const h2 = colHash(x + 997, seed);
      const specBin = Math.min(31, Math.floor((x / Math.max(1, cols)) * 32));
      const spec = frame.spectrum32[specBin] * react;

      // Stream velocity accelerated by energy & treble
      const streamSpeed = (7.5 + h1 * 12.0) * (0.7 + energy * 0.75 + treble * 0.35);
      const streamLen = 6 + Math.floor(h2 * 12 + spec * 8);
      const headY = ((t * streamSpeed + h1 * rows * 2.5) % (rows + streamLen)) - 1;

      for (let y = 0; y < rows; y++) {
        const dy = ((y - cy) * aspect) / norm;
        const dx = (x - cx) / norm;
        const dist = Math.hypot(dx, dy);

        // Distance behind stream head
        const dHead = headY - y;
        let rainInten = 0;
        let rainColor = 0.25;
        let override = -1;

        if (dHead >= 0 && dHead < streamLen) {
          const tail = 1 - dHead / streamLen;
          rainInten = Math.pow(tail, 1.45) * (0.55 + spec * 0.55);
          if (dHead < 1.2) {
            rainInten = clamp01(0.88 + treble * 0.2);
            rainColor = 0.96;
          } else {
            rainColor = clamp01(0.2 + tail * 0.55 + spec * 0.25);
          }
          // Deterministic flipping digital glyph
          const glyphTick = Math.floor(t * 9 + x * 3 + y * 7);
          override = ((glyphTick ^ (x * 13 + y * 5)) >>> 0) % GLYPH_COUNT;
        }

        // Central pulsing energy orb + concentric audio wave
        const orbDist = dist / Math.max(0.08, coreR);
        let orbInten = 0;
        let orbColor = 0.8;
        if (orbDist < 1.45) {
          const wave = Math.sin(dist * 18 - t * 6 + spec * 3) * 0.2 + 0.8;
          orbInten = clamp01(Math.exp(-orbDist * orbDist * 1.4) * (0.65 + kick * 0.55) * wave);
          orbColor = clamp01(0.95 - orbDist * 0.35);
        }

        const idx = y * cols + x;
        if (orbInten > rainInten) {
          grid.intensity[idx] = orbInten;
          grid.colorPos[idx] = orbColor;
          grid.charOverride[idx] = -1;
        } else {
          grid.intensity[idx] = clamp01(rainInten);
          grid.colorPos[idx] = rainColor;
          grid.charOverride[idx] = rainInten > 0.08 ? override : -1;
        }
      }
    }
  },
};
