import { sampleTrackAt } from '../../audio/analyzer.ts';
import { clearGrid, type AsciiGrid } from '../grid.ts';
import type { AsciiScene, SceneRenderContext } from './types.ts';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function hashStar(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export const horizonScene: AsciiScene = {
  id: 'horizon',
  name: 'Synthwave Horizon',
  tagline: '3D audio mountain terrain, retro sun & twinkling starfield',
  preferredSections: ['intro', 'verse', 'outro'],
  render(grid: AsciiGrid, ctx: SceneRenderContext) {
    clearGrid(grid);
    const { cols, rows } = grid;
    const { time, track, frame, seed, reactivity, speed } = ctx;
    const t = time * speed;
    const react = reactivity;

    const horizonY = Math.floor(rows * 0.43);
    const sunCenterX = cols * 0.5;
    const sunCenterY = horizonY - rows * 0.08;
    const sunRadius = Math.min(cols * 0.22, rows * 0.34) * (1 + frame.kickStrength * 0.14);

    // 1. Sky: twinkling starfield + retro striped synthwave sun
    for (let y = 0; y <= horizonY; y++) {
      const dy = (y - sunCenterY) * 1.9;
      for (let x = 0; x < cols; x++) {
        const dx = x - sunCenterX;
        const dist = Math.hypot(dx, dy);
        const idx = y * cols + x;

        if (dist < sunRadius) {
          // Retro sun horizontal cut bars in lower half
          const relY = (y - (sunCenterY - sunRadius * 0.5)) / Math.max(1, sunRadius);
          const stripePhase = (y + Math.floor(t * 2)) % 4;
          if (relY > 0.48 && stripePhase === 0) {
            continue;
          }
          const rim = 1 - dist / Math.max(1, sunRadius);
          grid.intensity[idx] = clamp01(0.55 + rim * 0.45 + frame.bass * 0.25);
          grid.colorPos[idx] = clamp01(0.92 - relY * 0.35);
        } else {
          // Starfield
          const starHash = hashStar(x, y, seed);
          if (starHash > 0.968) {
            const twinkle =
              0.5 + 0.5 * Math.sin(t * (3 + starHash * 6) + starHash * 40);
            grid.intensity[idx] = clamp01(
              (0.25 + twinkle * 0.5 + frame.treble * react * 0.45),
            );
            grid.colorPos[idx] = clamp01(0.15 + twinkle * 0.4);
          }
        }
      }
    }

    // 2. Perspective 3D audio terrain ridges (100% deterministic from track history)
    const numLayers = 14;
    const terrainRows = Math.max(1, rows - horizonY);
    const scrollOffset = t * 5.2;

    // Occlusion buffer per column from front-most to back-most layer
    const highestY = new Int16Array(cols);
    highestY.fill(rows);

    for (let layer = 0; layer < numLayers; layer++) {
      // Depth goes from near (0.05) to far (1.0)
      const zFrac = (layer + 0.5) / numLayers;
      const baseScreenY = Math.round(
        horizonY + Math.pow(1 - zFrac, 1.45) * terrainRows * 0.96,
      );
      const layerTime = Math.max(0, time - zFrac * 1.1);
      const layerFrame = sampleTrackAt(track, layerTime);
      const layerEnergy = (layerFrame.bass * 0.55 + layerFrame.mid * 0.45) * react;

      for (let x = 0; x < cols; x++) {
        const nx = (x / Math.max(1, cols - 1)) * 2 - 1; // -1..1
        // Central synthwave valley + side mountain peaks
        const valley = Math.pow(Math.abs(nx), 1.65);
        const specBin = Math.min(
          31,
          Math.floor(Math.abs(nx) * 31.99),
        );
        const spec = layerFrame.spectrum32[specBin];

        const ridgeNoise =
          Math.sin(nx * 5.5 + layer * 1.3 + scrollOffset * 0.35) * 0.5 +
          Math.cos(nx * 11 - layer * 2.1) * 0.3 +
          0.4;

        const elev =
          (valley * (0.35 + spec * 0.85 + layerEnergy * 0.45) * Math.max(0.25, ridgeNoise) +
            0.04 * Math.sin(nx * 18 + scrollOffset)) *
          rows *
          0.32 *
          (0.45 + (1 - zFrac) * 0.7);

        const peakY = Math.max(horizonY - Math.floor(rows * 0.16), Math.round(baseScreenY - elev));
        const drawBottom = Math.min(rows - 1, highestY[x] - 1);

        if (peakY <= drawBottom) {
          // Bright wireframe crest
          const crestInten = clamp01(0.42 + (1 - zFrac) * 0.55 + frame.kickStrength * 0.25);
          const crestColor = clamp01(0.25 + (1 - zFrac) * 0.65 + spec * 0.25);
          const crestIdx = peakY * cols + x;
          grid.intensity[crestIdx] = crestInten;
          grid.colorPos[crestIdx] = crestColor;

          // Perspective grid lines beneath crest
          const gridLineX = Math.abs(((nx * (1.2 + (1 - zFrac) * 5.0)) % 1 + 1) % 1 - 0.5) < 0.08;
          const gridLineZ = ((layer + Math.floor(scrollOffset)) % 2) === 0;

          for (let py = peakY + 1; py <= drawBottom; py++) {
            const pIdx = py * cols + x;
            const fillFade = Math.max(0.08, 0.36 - (py - peakY) * 0.03);
            if (gridLineX || (py === peakY + 1 && gridLineZ)) {
              grid.intensity[pIdx] = clamp01(crestInten * 0.62);
              grid.colorPos[pIdx] = clamp01(crestColor * 0.85);
            } else {
              grid.intensity[pIdx] = clamp01(fillFade * (1 - zFrac * 0.5));
              grid.colorPos[pIdx] = clamp01(0.15 + (1 - zFrac) * 0.35);
            }
          }
          highestY[x] = peakY;
        }
      }
    }
  },
};
