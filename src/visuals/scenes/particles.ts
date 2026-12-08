import { clearGrid, maxCell, type AsciiGrid } from '../grid.ts';
import type { AsciiScene, SceneRenderContext } from './types.ts';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function prng(i: number, seed: number): number {
  let h = (i * 374761393 + seed * 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export const particlesScene: AsciiScene = {
  id: 'particles',
  name: 'Particle Supernova',
  tagline: '3D orbital particle swarm with radial kick starbursts & trails',
  preferredSections: ['drop', 'buildup', 'outro'],
  render(grid: AsciiGrid, ctx: SceneRenderContext) {
    clearGrid(grid);
    const { cols, rows } = grid;
    const { time, frame, seed, reactivity, speed } = ctx;
    const t = time * speed;
    const react = reactivity;

    const cx = cols * 0.5;
    const cy = rows * 0.5;
    const scale = Math.min(cols * 0.44, rows * 0.84);

    const bass = frame.bass * react;
    const mid = frame.mid * react;
    const treble = frame.treble * react;
    const kick = frame.kickStrength * react;
    const energy = frame.energySmooth * react;

    // 1. Glowing supernova core
    const coreRadius = 0.14 + kick * 0.14 + bass * 0.08;
    const aspect = 1.9;
    for (let y = 0; y < rows; y++) {
      const dy = ((y - cy) * aspect) / Math.max(1, scale);
      for (let x = 0; x < cols; x++) {
        const dx = (x - cx) / Math.max(1, scale);
        const r = Math.hypot(dx, dy);
        if (r < coreRadius * 2.2) {
          const glow = Math.exp(-r / Math.max(0.05, coreRadius * 0.65)) * (0.65 + kick * 0.5);
          if (glow > 0.06) {
            const idx = y * cols + x;
            grid.intensity[idx] = clamp01(glow);
            grid.colorPos[idx] = clamp01(0.85 - r * 1.4);
          }
        }
      }
    }

    // 2. 3D orbital particles + trails
    const numParticles = 240;
    const trailSteps = 4;
    const beatPulse = Math.pow(1 - frame.beatPhase, 2.2) * (0.35 + kick * 0.65);

    for (let p = 0; p < numParticles; p++) {
      const r1 = prng(p * 3 + 1, seed);
      const r2 = prng(p * 3 + 2, seed);
      const r3 = prng(p * 3 + 3, seed);

      const baseOrbit = 0.25 + r1 * 0.85;
      const orbitSpeed = (0.45 + (1 - r1) * 1.15) * (p % 2 === 0 ? 1 : -1);
      const inclination = (r2 - 0.5) * Math.PI * 0.9;
      const specBin = p % 32;
      const specBoost = frame.spectrum32[specBin] * react * 0.45;

      for (let tr = 0; tr < trailSteps; tr++) {
        const pt = t - tr * 0.032;
        const theta = r3 * Math.PI * 2 + pt * orbitSpeed;
        const phi = inclination + Math.sin(pt * 0.9 + r2 * 6) * 0.35;

        const rad = baseOrbit * (1 + beatPulse * 0.35 + specBoost * 0.38);
        const px3 = Math.cos(theta) * Math.cos(phi) * rad;
        const py3 = Math.sin(phi) * rad;
        const pz3 = Math.sin(theta) * Math.cos(phi) * rad;

        // Global camera tilt
        const rotY = t * 0.35;
        const rx = px3 * Math.cos(rotY) - pz3 * Math.sin(rotY);
        const rz = px3 * Math.sin(rotY) + pz3 * Math.cos(rotY);

        const persp = 2.2 / Math.max(0.45, 2.4 + rz);
        const sx = Math.round(cx + rx * scale * persp);
        const sy = Math.round(cy + (py3 * scale * persp) / aspect);

        const trailFade = 1 - tr / trailSteps;
        const depthFade = clamp01((2.4 - rz) * 0.45);
        const inten = clamp01(
          (0.45 + specBoost * 0.7 + energy * 0.3 + treble * 0.2) *
            trailFade *
            depthFade,
        );
        const cPos = clamp01(0.2 + r1 * 0.5 + specBoost * 0.5);

        maxCell(grid, sx, sy, inten, cPos);
      }
    }

    // 3. Radial beat-burst rays on kicks & snares
    if (kick > 0.2 || frame.snareStrength > 0.25) {
      const burstAmp = Math.max(kick, frame.snareStrength * 0.85);
      const numRays = 16;
      const raySpread = 0.2 + (1 - frame.beatPhase) * 0.85;
      for (let r = 0; r < numRays; r++) {
        const angle = (r / numRays) * Math.PI * 2 + frame.beatIndex * 0.37;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        for (let s = 2; s <= 10; s++) {
          const dist = raySpread * (s / 10) * (0.7 + mid * 0.4);
          const sx = Math.round(cx + cosA * dist * scale);
          const sy = Math.round(cy + (sinA * dist * scale) / aspect);
          const inten = clamp01(burstAmp * (1 - s / 12));
          maxCell(grid, sx, sy, inten, 0.92);
        }
      }
    }
  },
};
