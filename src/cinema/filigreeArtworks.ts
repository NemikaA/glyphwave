import * as THREE from 'three';
import type { AudioFrame } from '../audio/types.ts';

export type FiligreeArtworkId =
  | 'icarus-filigree'
  | 'winner-filigree'
  | 'rose'
  | 'jellyfish'
  | 'koi-silk'
  | 'heart'
  | 'galaxy'
  | 'tower';

export interface FiligreeArtworkMeta {
  id: FiligreeArtworkId;
  name: string;
  tagline: string;
  palette: [string, string, string];
}

export const FILIGREE_ARTWORKS: Record<FiligreeArtworkId, FiligreeArtworkMeta> = {
  'icarus-filigree': {
    id: 'icarus-filigree',
    name: 'Icarus & Sun',
    tagline: 'Luminous feathered wings ascending toward the solar corona',
    palette: ['#ffd166', '#ff5938', '#4ea8ff'],
  },
  'winner-filigree': {
    id: 'winner-filigree',
    name: 'Winner Ascent',
    tagline: 'Striding silhouette climbing a helical ribbon toward the crown',
    palette: ['#52e5ff', '#a855f7', '#ffd166'],
  },
  rose: {
    id: 'rose',
    name: 'Velvet Rose',
    tagline: 'Layered Fibonacci crimson petals blooming over an emerald stem',
    palette: ['#ff2a6d', '#ff9ebb', '#2ee59d'],
  },
  jellyfish: {
    id: 'jellyfish',
    name: 'Jellyfish',
    tagline: 'Bioluminescent bell dome with undulating cyan and violet tentacles',
    palette: ['#a855f7', '#ff3b9a', '#22d3ee'],
  },
  'koi-silk': {
    id: 'koi-silk',
    name: 'Silk Koi Fish',
    tagline: 'Flowing calico koi swimming along an S-curve with silk fins',
    palette: ['#ff6b1a', '#fff5eb', '#ef233c'],
  },
  heart: {
    id: 'heart',
    name: 'Pulse Heart',
    tagline: 'Double-ribbon anatomical filigree heart beating in true color',
    palette: ['#ff1e56', '#ff99ac', '#d946ef'],
  },
  galaxy: {
    id: 'galaxy',
    name: 'Spiral Galaxy',
    tagline: 'Golden galactic core feeding logarithmic cyan and magenta arms',
    palette: ['#ffe082', '#38bdf8', '#f43f5e'],
  },
  tower: {
    id: 'tower',
    name: 'Eiffel Fireworks',
    tagline: 'Champagne-gold lattice spire framed by beat-synced sky bursts',
    palette: ['#fde047', '#ff3b7f', '#22d3ee'],
  },
};

export const FILIGREE_ARTWORK_LIST: FiligreeArtworkMeta[] = Object.values(FILIGREE_ARTWORKS);

export function inferFiligreeArtworkFromPrompt(
  prompt: string,
  lyrics = '',
  trackName = '',
): FiligreeArtworkId {
  const text = `${prompt} ${lyrics} ${trackName}`.toLowerCase();
  if (/(rose|flower|petal|bloom|blossom|floral|botanical|garden)/.test(text)) {
    return 'rose';
  }
  if (/(jelly|jellyfish|medusa|ocean|abyss|coral|biolumin|deep\s*sea|underwater)/.test(text)) {
    return 'jellyfish';
  }
  if (/(koi|fish|swim|river|pond|silk|carp|lotus|water)/.test(text)) {
    return 'koi-silk';
  }
  if (/(heart|love|romance|valentine|pulse|passion|soulmate|breakup)/.test(text)) {
    return 'heart';
  }
  if (/(galaxy|cosmos|nebula|universe|planet|starlight|orbit|spiral|synthwave|cosmic)/.test(text)) {
    return 'galaxy';
  }
  if (/(tower|eiffel|paris|firework|city|skyline|spire|midnight|celebrat)/.test(text)) {
    return 'tower';
  }
  if (/(winner|trophy|champion|victory|crown|summit|climb|mountain|podium|glory)/.test(text)) {
    return 'winner-filigree';
  }
  if (/(icarus|sun|wing|feather|angel|wax|soar|phoenix|flight|heaven)/.test(text)) {
    return 'icarus-filigree';
  }
  return 'icarus-filigree';
}

function deterministicHash(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function createSoftGlowSprite(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    0,
    size * 0.5,
    size * 0.5,
    size * 0.5,
  );
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.38)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function setRgb(
  colors: Float32Array,
  idx: number,
  r: number,
  g: number,
  b: number,
): void {
  const o = idx * 3;
  colors[o] = r;
  colors[o + 1] = g;
  colors[o + 2] = b;
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

interface ArtworkBuild {
  root: THREE.Group;
  update: (
    time: number,
    progress01: number,
    frame: AudioFrame,
    speed: number,
  ) => void;
  cameraPos: [number, number, number];
  lookAt: [number, number, number];
}

export class FiligreeArtworkStage {
  private readonly spriteTex: THREE.CanvasTexture;
  private currentId: FiligreeArtworkId | null = null;
  private currentBuild: ArtworkBuild | null = null;
  private readonly hostGroup = new THREE.Group();

  constructor() {
    this.spriteTex = createSoftGlowSprite();
  }

  public getGroup(): THREE.Group {
    return this.hostGroup;
  }

  private createPointsLayer(
    count: number,
    size: number,
    additive = false,
    opacity = 0.96,
  ): {
    points: THREE.Points;
    pos: Float32Array;
    col: Float32Array;
    posAttr: THREE.BufferAttribute;
    colAttr: THREE.BufferAttribute;
  } {
    const geom = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const posAttr = new THREE.BufferAttribute(pos, 3);
    const colAttr = new THREE.BufferAttribute(col, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute('position', posAttr);
    geom.setAttribute('color', colAttr);

    const mat = new THREE.PointsMaterial({
      size,
      map: this.spriteTex,
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      sizeAttenuation: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    return { points, pos, col, posAttr, colAttr };
  }

  private createLineLayer(
    vertexCount: number,
    segments: boolean,
    opacity = 0.72,
    additive = true,
  ): {
    line: THREE.Line;
    pos: Float32Array;
    col: Float32Array;
    posAttr: THREE.BufferAttribute;
    colAttr: THREE.BufferAttribute;
  } {
    const geom = new THREE.BufferGeometry();
    const pos = new Float32Array(vertexCount * 3);
    const col = new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3);
    const posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    col.setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute('position', posAttr);
    geom.setAttribute('color', col);

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const line = segments ? new THREE.LineSegments(geom, mat) : new THREE.Line(geom, mat);
    line.frustumCulled = false;
    return { line, pos, col: col.array as Float32Array, posAttr, colAttr: col };
  }

  private disposeCurrent(): void {
    if (!this.currentBuild) return;
    this.hostGroup.remove(this.currentBuild.root);
    this.currentBuild.root.traverse((obj) => {
      const anyObj = obj as {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (anyObj.geometry) {
        anyObj.geometry.dispose();
      }
      if (anyObj.material) {
        const mats = Array.isArray(anyObj.material) ? anyObj.material : [anyObj.material];
        for (const m of mats) m.dispose();
      }
    });
    this.currentBuild = null;
  }

  public ensureArtwork(id: FiligreeArtworkId): void {
    if (this.currentId === id && this.currentBuild) return;
    this.disposeCurrent();
    this.currentId = id;
    switch (id) {
      case 'icarus-filigree':
        this.currentBuild = this.buildIcarus();
        break;
      case 'winner-filigree':
        this.currentBuild = this.buildWinner();
        break;
      case 'rose':
        this.currentBuild = this.buildRose();
        break;
      case 'jellyfish':
        this.currentBuild = this.buildJellyfish();
        break;
      case 'koi-silk':
        this.currentBuild = this.buildKoi();
        break;
      case 'heart':
        this.currentBuild = this.buildHeart();
        break;
      case 'galaxy':
        this.currentBuild = this.buildGalaxy();
        break;
      case 'tower':
        this.currentBuild = this.buildTower();
        break;
    }
    this.hostGroup.add(this.currentBuild.root);
  }

  public updateFrame(
    id: FiligreeArtworkId,
    camera: THREE.PerspectiveCamera,
    aspect: number,
    time: number,
    progress01: number,
    frame: AudioFrame,
    speed: number,
  ): void {
    this.ensureArtwork(id);
    const build = this.currentBuild!;
    build.update(time, progress01, frame, speed);

    // Pull back slightly on portrait aspect ratios (4:5 / 9:16) so horizontal wings/petals never clip
    const pull =
      aspect < 1.0 ? Math.min(1.58, Math.max(1.0, 0.94 / Math.max(0.56, aspect))) : 1.0;
    const [cx, cy, cz] = build.cameraPos;
    const [lx, ly, lz] = build.lookAt;
    const dx = cx - lx;
    const dy = cy - ly;
    const dz = cz - lz;
    camera.position.set(lx + dx * pull, ly + dy * pull, lz + dz * pull);
    camera.lookAt(lx, ly, lz);
  }

  // ---------------------------------------------------------------------------
  // 1. Icarus & Sun — Ascending feathered silhouette toward solar corona
  // ---------------------------------------------------------------------------
  private buildIcarus(): ArtworkBuild {
    const root = new THREE.Group();
    const sunCount = 2200;
    const rayCount = 48; // 24 segments
    const wingCount = 4200;
    const bodyCount = 900;
    const emberCount = 1100;

    const sunPts = this.createPointsLayer(sunCount, 0.14, true, 0.95);
    const raySegs = this.createLineLayer(rayCount, true, 0.38, true);
    const wingPts = this.createPointsLayer(wingCount, 0.098, false, 0.96);
    const bodyPts = this.createPointsLayer(bodyCount, 0.115, false, 0.98);
    const emberPts = this.createPointsLayer(emberCount, 0.095, true, 0.9);

    root.add(sunPts.points, raySegs.line, wingPts.points, bodyPts.points, emberPts.points);

    // Precompute deterministic Fibonacci sphere/disk coordinates for sun
    const sunMeta: Array<{ r: number; theta: number; phase: number; tier: number }> = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < sunCount; i++) {
      const t = (i + 0.5) / sunCount;
      const tier = i % 10 === 0 ? 1 : 0;
      const r = tier === 1 ? 0.85 + Math.pow(t, 0.7) * 1.15 : Math.sqrt(t) * 0.92;
      sunMeta.push({
        r,
        theta: i * golden,
        phase: deterministicHash(i + 11) * Math.PI * 2,
        tier,
      });
    }

    return {
      root,
      cameraPos: [0, 0.35, 6.4],
      lookAt: [0, 0.45, 0],
      update: (time, p01, frame, speed) => {
        const t = time * speed;
        const kick = frame.kickStrength;
        const energy = frame.energySmooth;
        const vocal = frame.vocal;

        // Story arc height & heat: rise -> climax near sun -> amber descent
        const climb =
          p01 < 0.62
            ? Math.sin((p01 / 0.62) * (Math.PI * 0.5))
            : 1.0 - Math.pow((p01 - 0.62) / 0.38, 1.45) * 1.05;
        const heat = Math.max(0, Math.min(1, Math.sin(Math.min(1, p01 / 0.78) * Math.PI)));

        const sunY = 2.05 - climb * 0.18 + Math.sin(t * 0.7) * 0.05;
        const sunPulse = 1.0 + kick * 0.14 + energy * 0.16;

        for (let i = 0; i < sunCount; i++) {
          const m = sunMeta[i];
          const swirl = m.theta + t * (m.tier === 1 ? -0.35 : 0.22);
          const rad = m.r * sunPulse * (m.tier === 1 ? 1.0 + 0.18 * Math.sin(t * 2.1 + m.phase) : 1.0);
          const x = Math.cos(swirl) * rad;
          const y = sunY + Math.sin(swirl) * rad;
          const z = -1.2 + Math.cos(m.theta * 3.0 + t) * 0.16;
          sunPts.pos[i * 3] = x;
          sunPts.pos[i * 3 + 1] = y;
          sunPts.pos[i * 3 + 2] = z;

          const coreBlend = Math.max(0, 1 - m.r * 0.85);
          const c = lerpRgb([1.0, 0.24, 0.06], [1.0, 0.96, 0.72], coreBlend);
          setRgb(sunPts.col, i, c[0], c[1], c[2]);
        }
        sunPts.posAttr.needsUpdate = true;
        sunPts.colAttr.needsUpdate = true;

        // Sunbeams
        for (let r = 0; r < rayCount / 2; r++) {
          const ang = -Math.PI * 0.88 + (r / (rayCount / 2 - 1)) * Math.PI * 0.76;
          const sway = Math.sin(t * 0.9 + r * 0.7) * 0.05;
          const len = 1.4 + (r % 3) * 0.45 + energy * 0.55;
          const idx0 = r * 2;
          const idx1 = idx0 + 1;
          raySegs.pos[idx0 * 3] = Math.cos(ang + sway) * 0.65;
          raySegs.pos[idx0 * 3 + 1] = sunY + Math.sin(ang + sway) * 0.65;
          raySegs.pos[idx0 * 3 + 2] = -1.15;
          raySegs.pos[idx1 * 3] = Math.cos(ang + sway) * (0.65 + len);
          raySegs.pos[idx1 * 3 + 1] = sunY + Math.sin(ang + sway) * (0.65 + len);
          raySegs.pos[idx1 * 3 + 2] = -1.15;
          setRgb(raySegs.col, idx0, 1.0, 0.88, 0.5);
          setRgb(raySegs.col, idx1, 1.0, 0.32, 0.08);
        }
        raySegs.posAttr.needsUpdate = true;
        raySegs.colAttr.needsUpdate = true;

        // Figure base position + gentle sway + wing flap
        const figY = -1.15 + climb * 1.55 + Math.sin(t * 1.5) * 0.08;
        const figTilt = Math.sin(t * 0.9) * 0.08 + (p01 > 0.66 ? (p01 - 0.66) * 0.5 : 0);
        const flap =
          0.32 * Math.sin(t * (2.2 + energy * 1.4)) + vocal * 0.22 - (p01 > 0.68 ? 0.25 : 0);

        // Build feathered bilateral wings (3 rows of feather barbs x left/right)
        let wi = 0;
        const perSide = Math.floor(wingCount / 2);
        const feathersPerSide = 28;
        const ptsPerFeather = Math.floor(perSide / feathersPerSide);

        for (let side = -1; side <= 1; side += 2) {
          for (let f = 0; f < feathersPerSide; f++) {
            const uf = f / (feathersPerSide - 1); // 0 inner/high -> 1 outer/lower
            const tier = f % 2 === 0 ? 1.0 : 0.72;
            const span = (1.1 + (1.0 - Math.abs(uf - 0.35)) * 1.45) * tier;
            const baseAngle = 0.68 - uf * 1.32 + flap * (0.55 + uf * 0.65);

            for (let p = 0; p < ptsPerFeather && wi < wingCount; p++) {
              const up = p / (ptsPerFeather - 1);
              const reach = up * span;
              const arch = Math.sin(up * Math.PI * 0.92) * (0.28 + uf * 0.14);
              const barbWave = Math.sin(up * 8.0 + uf * 4.0) * 0.025;

              const lx = side * (0.2 + Math.cos(baseAngle) * reach);
              const ly = figY + 0.38 + Math.sin(baseAngle) * reach + arch + barbWave;
              const lz =
                -0.15 -
                Math.sin(up * Math.PI * 0.5) * (0.22 + flap * 0.35) +
                (f % 3 - 1) * 0.04;

              // Rotate slightly by figTilt
              const rx = lx * Math.cos(figTilt * 0.35) - (ly - figY) * Math.sin(figTilt * 0.35);
              wingPts.pos[wi * 3] = rx;
              wingPts.pos[wi * 3 + 1] = ly;
              wingPts.pos[wi * 3 + 2] = lz;

              // Luminous sapphire-white cooling wings near shoulders -> blazing gold-crimson tips
              const coolColor = lerpRgb([0.36, 0.68, 1.0], [0.95, 0.97, 1.0], up);
              const warmColor = lerpRgb([1.0, 0.45, 0.18], [1.0, 0.94, 0.58], 1.0 - up * 0.35);
              const tipBlend = Math.min(1, up * 0.75 + heat * 0.48);
              const col = lerpRgb(coolColor, warmColor, tipBlend);
              setRgb(wingPts.col, wi, col[0], col[1], col[2]);
              wi++;
            }
          }
        }
        for (; wi < wingCount; wi++) {
          wingPts.pos[wi * 3] = 0;
          wingPts.pos[wi * 3 + 1] = -9;
          wingPts.pos[wi * 3 + 2] = 0;
          setRgb(wingPts.col, wi, 0, 0, 0);
        }
        wingPts.posAttr.needsUpdate = true;
        wingPts.colAttr.needsUpdate = true;

        // Articulated Human Silhouette + Reaching Arms + Cloak
        for (let i = 0; i < bodyCount; i++) {
          const u = i / bodyCount;
          let x = 0;
          let y = figY;
          let z = 0;
          if (u < 0.14) {
            // Head
            const a = (u / 0.14) * Math.PI * 2;
            const r = 0.135 * Math.sqrt(deterministicHash(i + 3));
            x = Math.cos(a) * r;
            y = figY + 0.66 + Math.sin(a) * r * 1.15;
            z = 0.04 * Math.sin(a * 2);
          } else if (u < 0.44) {
            // Torso & Tapered Waist
            const v = (u - 0.14) / 0.3;
            const halfW = 0.08 + (1 - Math.abs(v - 0.25)) * 0.12;
            const ang = (i * 1.7) % (Math.PI * 2);
            x = Math.cos(ang) * halfW;
            y = figY + 0.5 - v * 0.58;
            z = Math.sin(ang) * 0.08;
          } else if (u < 0.68) {
            // Two arms reaching skyward toward the sun
            const v = (u - 0.44) / 0.24;
            const side = i % 2 === 0 ? -1 : 1;
            const s = v;
            x = side * (0.14 + Math.sin(s * Math.PI * 0.65) * 0.24);
            y = figY + 0.45 + s * 0.52;
            z = 0.08 * s;
          } else {
            // Trailing legs + flowing cloak ribbons
            const v = (u - 0.68) / 0.32;
            const leg = i % 2 === 0 ? -1 : 1;
            const wave = Math.sin(v * 5.0 - t * 3.0) * 0.06 * v;
            x = leg * (0.06 + v * 0.11) + wave;
            y = figY - 0.08 - v * 0.72;
            z = -0.06 * v;
          }
          bodyPts.pos[i * 3] = x + figTilt * 0.12 * (y - figY);
          bodyPts.pos[i * 3 + 1] = y;
          bodyPts.pos[i * 3 + 2] = z;

          const bodyCol = lerpRgb([0.52, 0.78, 1.0], [1.0, 0.92, 0.76], Math.min(1, (y - figY + 0.8) * 0.6));
          setRgb(bodyPts.col, i, bodyCol[0], bodyCol[1], bodyCol[2]);
        }
        bodyPts.posAttr.needsUpdate = true;
        bodyPts.colAttr.needsUpdate = true;

        // Rising burning wax/feather embers
        for (let i = 0; i < emberCount; i++) {
          const h0 = deterministicHash(i * 3.1 + 7);
          const h1 = deterministicHash(i * 5.7 + 19);
          const life = (h0 + t * (0.16 + h1 * 0.14)) % 1.0;
          const spread = (h1 - 0.5) * 3.2;
          const drift = Math.sin(t * 1.4 + i) * 0.18;
          emberPts.pos[i * 3] = spread + drift;
          emberPts.pos[i * 3 + 1] = figY - 0.9 + life * 3.6;
          emberPts.pos[i * 3 + 2] = (deterministicHash(i + 91) - 0.5) * 1.6;
          const fade = Math.sin(life * Math.PI) * (0.45 + 0.55 * heat);
          const ec = lerpRgb([1.0, 0.32, 0.14], [1.0, 0.88, 0.45], h1);
          setRgb(emberPts.col, i, ec[0] * fade, ec[1] * fade, ec[2] * fade);
        }
        emberPts.posAttr.needsUpdate = true;
        emberPts.colAttr.needsUpdate = true;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 2. Winner Ascent — Striding silhouette climbing a cosmic helical ribbon
  // ---------------------------------------------------------------------------
  private buildWinner(): ArtworkBuild {
    const root = new THREE.Group();
    const bridgeCount = 3400;
    const runnerCount = 1500;
    const crownCount = 1200;
    const burstCount = 900;

    const bridgePts = this.createPointsLayer(bridgeCount, 0.11, true, 0.94);
    const runnerPts = this.createPointsLayer(runnerCount, 0.12, false, 0.98);
    const crownPts = this.createPointsLayer(crownCount, 0.13, true, 0.95);
    const burstPts = this.createPointsLayer(burstCount, 0.095, true, 0.92);

    root.add(bridgePts.points, runnerPts.points, crownPts.points, burstPts.points);

    return {
      root,
      cameraPos: [0.35, 0.35, 6.2],
      lookAt: [0, 0.25, 0],
      update: (time, p01, frame, speed) => {
        const t = time * speed;
        const energy = frame.energySmooth;
        const kick = frame.kickStrength;

        // Sweeping double-helix ascending stardust staircase
        for (let i = 0; i < bridgeCount; i++) {
          const u = i / bridgeCount; // 0 bottom-left -> 1 top-right
          const lane = (i % 5) - 2;
          const arch = Math.pow(u, 1.15);
          const ribbonWave = Math.sin(u * 10.0 - t * 1.8) * 0.16;
          const x = -2.2 + u * 4.2 + Math.sin(u * 4.5 + lane * 0.4) * 0.22;
          const y = -1.75 + arch * 3.15 + lane * 0.045 + ribbonWave * 0.35;
          const z = (lane * 0.22) + Math.cos(u * 8.0 - t * 1.4) * 0.24;

          bridgePts.pos[i * 3] = x;
          bridgePts.pos[i * 3 + 1] = y;
          bridgePts.pos[i * 3 + 2] = z;

          const baseCol =
            u < 0.5
              ? lerpRgb([0.22, 0.72, 1.0], [0.68, 0.32, 1.0], u * 2.0)
              : lerpRgb([0.68, 0.32, 1.0], [1.0, 0.78, 0.32], (u - 0.5) * 2.0);
          const pulse = 0.72 + 0.28 * Math.sin(u * 18.0 - t * 4.0) + kick * 0.2;
          setRgb(
            bridgePts.col,
            i,
            Math.min(1, baseCol[0] * pulse),
            Math.min(1, baseCol[1] * pulse),
            Math.min(1, baseCol[2] * pulse),
          );
        }
        bridgePts.posAttr.needsUpdate = true;
        bridgePts.colAttr.needsUpdate = true;

        // Ascending striding hero + flowing victory cape
        const heroU = 0.22 + p01 * 0.58;
        const heroX = -2.2 + heroU * 4.2;
        const heroY = -1.75 + Math.pow(heroU, 1.15) * 3.15 + 0.62;
        const stride = Math.sin(t * 4.4);

        for (let i = 0; i < runnerCount; i++) {
          const u = i / runnerCount;
          let x = heroX;
          let y = heroY;
          let z = 0;
          if (u < 0.12) {
            const a = (u / 0.12) * Math.PI * 2;
            const r = 0.13 * Math.sqrt(deterministicHash(i + 5));
            x = heroX + 0.06 + Math.cos(a) * r;
            y = heroY + 0.56 + Math.sin(a) * r;
            z = 0.04 * Math.sin(a * 2);
          } else if (u < 0.36) {
            const v = (u - 0.12) / 0.24;
            const ang = i * 1.9;
            x = heroX - 0.02 + Math.cos(ang) * 0.12 + v * -0.05;
            y = heroY + 0.42 - v * 0.52;
            z = Math.sin(ang) * 0.09;
          } else if (u < 0.56) {
            // Forward-pumping & triumphant raised arm
            const v = (u - 0.36) / 0.2;
            const arm = i % 2;
            if (arm === 0) {
              // Raised victorious arm
              x = heroX + 0.08 + v * 0.24;
              y = heroY + 0.36 + v * 0.48;
            } else {
              // Swinging back arm
              x = heroX - 0.04 - v * (0.24 + stride * 0.12);
              y = heroY + 0.32 - v * 0.22;
            }
          } else if (u < 0.78) {
            // Dynamic legs
            const v = (u - 0.56) / 0.22;
            const leg = i % 2 === 0 ? 1 : -1;
            const swing = stride * 0.28 * leg;
            x = heroX + v * (0.1 + swing);
            y = heroY - 0.08 - v * 0.54;
            z = leg * 0.05;
          } else {
            // Flowing luminous victory cape ribbons
            const v = (u - 0.78) / 0.22;
            const strand = (i % 4) - 1.5;
            x = heroX - 0.08 - v * 1.15;
            y =
              heroY +
              0.38 -
              v * 0.38 +
              Math.sin(v * 7.0 - t * 5.2 + strand) * (0.08 + energy * 0.08);
            z = strand * 0.08 + Math.cos(v * 5.0 - t * 4.0) * 0.06;
          }
          runnerPts.pos[i * 3] = x;
          runnerPts.pos[i * 3 + 1] = y;
          runnerPts.pos[i * 3 + 2] = z;

          const rc =
            u >= 0.78
              ? lerpRgb([1.0, 0.28, 0.52], [1.0, 0.85, 0.36], (u - 0.78) / 0.22)
              : lerpRgb([0.85, 0.94, 1.0], [1.0, 0.92, 0.62], Math.min(1, p01 * 0.8));
          setRgb(runnerPts.col, i, rc[0], rc[1], rc[2]);
        }
        runnerPts.posAttr.needsUpdate = true;
        runnerPts.colAttr.needsUpdate = true;

        // Golden Summit Laurel Crown above destination
        const crownX = 1.68;
        const crownY = 1.58 + Math.sin(t * 1.4) * 0.06;
        for (let i = 0; i < crownCount; i++) {
          const u = i / crownCount;
          const ang = u * Math.PI * 2 + t * 0.35;
          const ring = i % 3;
          const rad = (0.42 + ring * 0.16) * (1.0 + kick * 0.12);
          const wave = Math.sin(ang * 7.0 + t * 2.2) * 0.07;
          crownPts.pos[i * 3] = crownX + Math.cos(ang) * rad;
          crownPts.pos[i * 3 + 1] = crownY + Math.sin(ang) * (rad * 0.55) + wave;
          crownPts.pos[i * 3 + 2] = -0.35 + Math.sin(ang * 2.0) * 0.22;

          const cc = lerpRgb([1.0, 0.82, 0.24], [1.0, 0.98, 0.82], ring / 2);
          setRgb(crownPts.col, i, cc[0], cc[1], cc[2]);
        }
        crownPts.posAttr.needsUpdate = true;
        crownPts.colAttr.needsUpdate = true;

        // Celebratory rising gold & rose sparks
        for (let i = 0; i < burstCount; i++) {
          const h0 = deterministicHash(i * 4.3 + 13);
          const h1 = deterministicHash(i * 7.1 + 29);
          const life = (h0 + t * (0.2 + h1 * 0.16)) % 1.0;
          const ang = h1 * Math.PI * 2 + t * 0.5;
          const r = 0.4 + life * 2.1;
          burstPts.pos[i * 3] = heroX + Math.cos(ang) * r * 0.8;
          burstPts.pos[i * 3 + 1] = -1.2 + life * 3.8;
          burstPts.pos[i * 3 + 2] = Math.sin(ang) * r * 0.5;
          const fade = Math.sin(life * Math.PI) * (0.4 + energy * 0.6 + p01 * 0.3);
          const bc =
            i % 3 === 0
              ? [1.0, 0.84, 0.28]
              : i % 3 === 1
                ? [1.0, 0.35, 0.62]
                : [0.35, 0.9, 1.0];
          setRgb(burstPts.col, i, bc[0] * fade, bc[1] * fade, bc[2] * fade);
        }
        burstPts.posAttr.needsUpdate = true;
        burstPts.colAttr.needsUpdate = true;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Velvet Rose — Mathematical Fibonacci / layered rose petals + emerald stem
  // ---------------------------------------------------------------------------
  private buildRose(): ArtworkBuild {
    const root = new THREE.Group();
    const petalCount = 8400;
    const stemCount = 1600;
    const dewCount = 600;

    const petalPts = this.createPointsLayer(petalCount, 0.092, false, 0.96);
    const stemPts = this.createPointsLayer(stemCount, 0.105, false, 0.95);
    const dewPts = this.createPointsLayer(dewCount, 0.088, true, 0.9);
    root.add(petalPts.points, stemPts.points, dewPts.points);

    return {
      root,
      cameraPos: [0, 0.42, 5.6],
      lookAt: [0, 0.0, 0],
      update: (time, p01, frame, speed) => {
        const t = time * speed;
        const breath = 1.0 + frame.bass * 0.09 + Math.sin(t * 1.1) * 0.035;
        const bloom = 0.72 + Math.sin(p01 * Math.PI * 0.85) * 0.34;
        const spin = t * 0.38;
        const cosS = Math.cos(spin);
        const sinS = Math.sin(spin);
        const cosT = 0.83; // ~34 deg forward tilt toward camera
        const sinT = 0.56;

        // Parametric 3D Spiral Rose Equation (240 angular steps x 35 radial steps)
        const angSteps = 240;
        const radSteps = 35;
        let pi = 0;

        for (let ia = 0; ia < angSteps && pi < petalCount; ia++) {
          const theta = (ia / (angSteps - 1)) * 10.0 * Math.PI;
          const modTheta = ((3.6 * theta) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
          const x1 = 1.0 - 0.5 * Math.pow(1.25 * Math.pow(1.0 - modTheta / Math.PI, 2) - 0.25, 2);
          const phi =
            Math.PI * 0.5 * Math.exp(-theta / (8.5 * Math.PI)) * (0.82 + 0.24 * bloom);

          for (let ir = 0; ir < radSteps && pi < petalCount; ir++) {
            const r = 0.06 + (ir / (radSteps - 1)) * 0.94;
            const yCup = 1.95653 * r * r * Math.pow(1.27689 * r - 1.0, 2) * Math.sin(phi);
            const rad = x1 * (r * Math.sin(phi) + yCup * Math.cos(phi)) * 1.48 * breath;
            const lx = rad * Math.sin(theta);
            const lz = rad * Math.cos(theta);
            const ly =
              0.45 + x1 * (r * Math.cos(phi) - yCup * Math.sin(phi)) * 1.48 * breath;

            const rx = lx * cosS - lz * sinS;
            const rz0 = lx * sinS + lz * cosS;
            const ry = ly * cosT - rz0 * sinT;
            const rz = ly * sinT + rz0 * cosT;

            petalPts.pos[pi * 3] = rx;
            petalPts.pos[pi * 3 + 1] = ry;
            petalPts.pos[pi * 3 + 2] = rz;

            // Rich velvety ruby -> glowing scarlet -> rose-pink petal rims
            const baseToMid = lerpRgb([0.78, 0.05, 0.22], [1.0, 0.14, 0.36], Math.min(1, r / 0.84));
            const col =
              r > 0.84
                ? lerpRgb([1.0, 0.14, 0.36], [1.0, 0.56, 0.72], (r - 0.84) / 0.16)
                : baseToMid;
            setRgb(petalPts.col, pi, col[0], col[1], col[2]);
            pi++;
          }
        }
        for (; pi < petalCount; pi++) {
          petalPts.pos[pi * 3] = 0;
          petalPts.pos[pi * 3 + 1] = -9;
          petalPts.pos[pi * 3 + 2] = 0;
          setRgb(petalPts.col, pi, 0, 0, 0);
        }
        petalPts.posAttr.needsUpdate = true;
        petalPts.colAttr.needsUpdate = true;

        // Sinuous emerald stem + 2 veined rose leaves aligned to tilted calyx base
        for (let i = 0; i < stemCount; i++) {
          const u = i / stemCount;
          let lx = 0;
          let ly = 0;
          let lz = 0;
          if (u < 0.55) {
            const v = u / 0.55;
            const ang = (i * 2.1) % (Math.PI * 2);
            const curve = Math.sin(v * Math.PI * 0.85) * 0.18;
            lx = curve + Math.cos(ang) * (0.055 - v * 0.015);
            ly = 0.45 - v * 2.4;
            lz = Math.sin(ang) * 0.055;
          } else {
            const v = (u - 0.55) / 0.45;
            const side = i % 2 === 0 ? -1 : 1;
            const s = (Math.floor(i / 2) % 60) / 60;
            const width = Math.sin(s * Math.PI) * 0.42;
            const lateral = ((i % 13) / 12 - 0.5) * 2.0 * width;
            lx = side * (0.1 + s * 0.92) + lateral * 0.35;
            ly =
              (side > 0 ? -0.36 : -0.78) -
              s * 0.24 +
              lateral * 0.28 +
              Math.sin(t + s * 3) * 0.03;
            lz = Math.sin(s * Math.PI) * 0.14 * side + v * 0.02;
          }
          const rx = lx * cosS - lz * sinS;
          const rz0 = lx * sinS + lz * cosS;
          stemPts.pos[i * 3] = rx;
          stemPts.pos[i * 3 + 1] = ly * cosT - rz0 * sinT;
          stemPts.pos[i * 3 + 2] = ly * sinT + rz0 * cosT;

          const ec = lerpRgb([0.08, 0.52, 0.34], [0.28, 0.95, 0.62], (i % 7) / 6);
          setRgb(stemPts.col, i, ec[0], ec[1], ec[2]);
        }
        stemPts.posAttr.needsUpdate = true;
        stemPts.colAttr.needsUpdate = true;

        // Floating luminous pollen / dew sparkles
        for (let i = 0; i < dewCount; i++) {
          const h0 = deterministicHash(i * 3.7 + 1);
          const h1 = deterministicHash(i * 6.1 + 5);
          const life = (h0 + t * (0.11 + h1 * 0.09)) % 1.0;
          const ang = h1 * Math.PI * 2 + t * 0.4;
          const r = 0.65 + h1 * 1.25;
          dewPts.pos[i * 3] = Math.cos(ang) * r;
          dewPts.pos[i * 3 + 1] = -1.35 + life * 3.2;
          dewPts.pos[i * 3 + 2] = Math.sin(ang) * r;
          const glow = Math.sin(life * Math.PI) * (0.45 + frame.energySmooth * 0.55);
          const dc = i % 2 === 0 ? [1.0, 0.55, 0.78] : [1.0, 0.88, 0.52];
          setRgb(dewPts.col, i, dc[0] * glow, dc[1] * glow, dc[2] * glow);
        }
        dewPts.posAttr.needsUpdate = true;
        dewPts.colAttr.needsUpdate = true;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 4. Bioluminescent Jellyfish — Translucent pulsing bell + sinuous tentacles
  // ---------------------------------------------------------------------------
  private buildJellyfish(): ArtworkBuild {
    const root = new THREE.Group();
    const bellCount = 3400;
    const tentacleCount = 4400;
    const sporeCount = 700;

    const bellPts = this.createPointsLayer(bellCount, 0.098, false, 0.94);
    const tentPts = this.createPointsLayer(tentacleCount, 0.095, true, 0.9);
    const sporePts = this.createPointsLayer(sporeCount, 0.088, true, 0.85);
    root.add(bellPts.points, tentPts.points, sporePts.points);

    return {
      root,
      cameraPos: [0, -0.1, 5.8],
      lookAt: [0, -0.15, 0],
      update: (time, _p01, frame, speed) => {
        const t = time * speed;
        const swim = Math.sin(t * 1.9 + frame.bass * 0.5);
        const pulse = 1.0 + swim * 0.14 + frame.kickStrength * 0.08;
        const driftY = 0.65 + Math.sin(t * 1.9 - 0.7) * 0.22;
        const tilt = Math.sin(t * 0.7) * 0.14;

        // Scalloped Translucent Dome Bell (Fibonacci hemisphere + radial ribs)
        const ribs = 16;
        for (let i = 0; i < bellCount; i++) {
          const u = (i + 0.5) / bellCount; // 0 apex -> 1 scalloped skirt rim
          const ringAngle = i * 2.3999632 + t * 0.18;
          const scallop = 0.08 * Math.sin(ringAngle * ribs) * Math.pow(u, 1.5);
          const phi = u * (Math.PI * 0.56);
          const rad = Math.sin(phi) * (1.28 * pulse) * (1.0 + scallop);
          const h = Math.cos(phi) * (0.98 / Math.sqrt(pulse)) - scallop * 0.65;

          const x0 = Math.cos(ringAngle) * rad;
          const y0 = driftY + h * 0.95;
          const z0 = Math.sin(ringAngle) * rad;

          bellPts.pos[i * 3] = x0 * Math.cos(tilt) - (y0 - driftY) * Math.sin(tilt);
          bellPts.pos[i * 3 + 1] = x0 * Math.sin(tilt) + y0;
          bellPts.pos[i * 3 + 2] = z0;

          // Deep indigo/violet crown -> electric magenta -> neon cyan scalloped rim
          const col =
            u < 0.55
              ? lerpRgb([0.52, 0.22, 1.0], [1.0, 0.24, 0.68], u / 0.55)
              : lerpRgb([1.0, 0.24, 0.68], [0.16, 0.92, 1.0], (u - 0.55) / 0.45);
          const ribGlow = 0.72 + 0.28 * Math.pow(Math.abs(Math.cos(ringAngle * (ribs * 0.5))), 2);
          setRgb(bellPts.col, i, col[0] * ribGlow, col[1] * ribGlow, col[2] * ribGlow);
        }
        bellPts.posAttr.needsUpdate = true;
        bellPts.colAttr.needsUpdate = true;

        // 28 flowing bioluminescent oral arms + trailing outer tentacles
        const strands = 28;
        const ptsPerStrand = Math.floor(tentacleCount / strands);
        let ti = 0;
        for (let s = 0; s < strands; s++) {
          const isInnerRibbon = s < 8;
          const baseAng = (s / strands) * Math.PI * 2 + t * 0.18;
          const rAnchor = isInnerRibbon ? 0.34 : 0.96 * pulse;
          const length = isInnerRibbon ? 2.45 : 2.95 + (s % 3) * 0.35;

          for (let j = 0; j < ptsPerStrand && ti < tentacleCount; j++) {
            const v = j / (ptsPerStrand - 1);
            const wavePhase = v * (isInnerRibbon ? 7.5 : 5.2) - t * 2.4 + s * 0.9;
            const amp = (0.08 + v * (isInnerRibbon ? 0.34 : 0.26)) * (1.0 + frame.energySmooth * 0.35);
            const spiral = baseAng + Math.sin(wavePhase) * 0.28;
            const x =
              Math.cos(baseAng) * rAnchor * (1.0 - v * 0.28) +
              Math.sin(wavePhase) * amp +
              (isInnerRibbon ? Math.cos(v * 14.0 - t * 3.0) * 0.08 : 0);
            const y = driftY + 0.1 - v * length;
            const z =
              Math.sin(spiral) * rAnchor * (1.0 - v * 0.28) + Math.cos(wavePhase * 0.8) * amp * 0.7;

            tentPts.pos[ti * 3] = x;
            tentPts.pos[ti * 3 + 1] = y;
            tentPts.pos[ti * 3 + 2] = z;

            const tc = isInnerRibbon
              ? lerpRgb([1.0, 0.32, 0.85], [0.58, 0.38, 1.0], v)
              : lerpRgb([0.18, 0.95, 1.0], [0.22, 0.38, 1.0], v);
            const fade = (1.0 - Math.pow(v, 1.8) * 0.72) * (0.75 + 0.25 * Math.sin(v * 8.0 - t * 3.5));
            setRgb(tentPts.col, ti, tc[0] * fade, tc[1] * fade, tc[2] * fade);
            ti++;
          }
        }
        for (; ti < tentacleCount; ti++) {
          tentPts.pos[ti * 3] = 0;
          tentPts.pos[ti * 3 + 1] = -9;
          tentPts.pos[ti * 3 + 2] = 0;
          setRgb(tentPts.col, ti, 0, 0, 0);
        }
        tentPts.posAttr.needsUpdate = true;
        tentPts.colAttr.needsUpdate = true;

        // Ambient ocean plankton motes
        for (let i = 0; i < sporeCount; i++) {
          const h0 = deterministicHash(i * 4.1 + 3);
          const h1 = deterministicHash(i * 9.3 + 17);
          const life = (h0 + t * (0.08 + h1 * 0.08)) % 1.0;
          sporePts.pos[i * 3] = (h1 - 0.5) * 4.2 + Math.sin(t + i) * 0.18;
          sporePts.pos[i * 3 + 1] = -2.4 + life * 4.8;
          sporePts.pos[i * 3 + 2] = (deterministicHash(i + 71) - 0.5) * 2.4;
          const g = Math.sin(life * Math.PI) * 0.7;
          const sc = i % 2 === 0 ? [0.2, 0.95, 1.0] : [0.95, 0.35, 1.0];
          setRgb(sporePts.col, i, sc[0] * g, sc[1] * g, sc[2] * g);
        }
        sporePts.posAttr.needsUpdate = true;
        sporePts.colAttr.needsUpdate = true;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 5. Silk Koi Fish — Swimming S-curve calico koi + translucent chiffon fins
  // ---------------------------------------------------------------------------
  private buildKoi(): ArtworkBuild {
    const root = new THREE.Group();
    const bodyCount = 3200;
    const finCount = 3400;
    const rippleCount = 1200;

    const bodyPts = this.createPointsLayer(bodyCount, 0.11, false, 0.97);
    const finPts = this.createPointsLayer(finCount, 0.1, true, 0.92);
    const ripplePts = this.createPointsLayer(rippleCount, 0.095, true, 0.85);
    root.add(bodyPts.points, finPts.points, ripplePts.points);

    return {
      root,
      cameraPos: [0.4, 2.35, 5.2],
      lookAt: [0, -0.05, 0],
      update: (time, p01, frame, speed) => {
        const t = time * speed;
        const swimPhase = t * (2.6 + frame.energySmooth * 1.2);
        const glideAngle = t * 0.25;

        const spinePoint = (s: number): [number, number, number] => {
          // s in [0..1] from nose to tail
          const env = Math.pow(s, 1.15);
          const sway = Math.sin(swimPhase - s * 4.8) * (0.14 + env * 0.56);
          const lx = sway;
          const lz = -1.65 + s * 3.35;
          const ly = Math.sin(s * Math.PI) * 0.18 + Math.cos(t * 1.4 - s * 2.0) * 0.06;
          return [
            lx * Math.cos(glideAngle) - lz * Math.sin(glideAngle),
            ly,
            lx * Math.sin(glideAngle) + lz * Math.cos(glideAngle),
          ];
        };

        // Volumetric Ellipsoid Cross-Section Koi Body
        for (let i = 0; i < bodyCount; i++) {
          const s = (i + 0.5) / bodyCount; // 0 head -> 1 tail stem
          const ringAng = i * 2.3999632;
          // Realistic fusiform fish profile peaking around s = 0.26
          const profile =
            s < 0.28
              ? Math.sin((s / 0.28) * (Math.PI * 0.5))
              : Math.max(0.08, Math.cos(((s - 0.28) / 0.72) * (Math.PI * 0.48)));
          const rx = profile * 0.42;
          const ry = profile * 0.34;
          const [cx, cy, cz] = spinePoint(s);

          const ox = Math.cos(ringAng) * rx;
          const oy = Math.sin(ringAng) * ry;
          bodyPts.pos[i * 3] = cx + ox * Math.cos(glideAngle);
          bodyPts.pos[i * 3 + 1] = cy + oy;
          bodyPts.pos[i * 3 + 2] = cz + ox * Math.sin(glideAngle);

          // Calico Koi Spots: pearl white, vivid vermilion-orange, and midnight ink accents
          const spotWave = Math.sin(s * 14.0 + Math.cos(ringAng) * 2.4);
          let col: [number, number, number] = [0.98, 0.97, 0.94];
          if (spotWave > 0.15) {
            col = lerpRgb([1.0, 0.42, 0.08], [0.95, 0.12, 0.22], Math.sin(s * 7.0) * 0.5 + 0.5);
          } else if (spotWave < -0.78) {
            col = [0.22, 0.32, 0.48];
          }
          setRgb(bodyPts.col, i, col[0], col[1], col[2]);
        }
        bodyPts.posAttr.needsUpdate = true;
        bodyPts.colAttr.needsUpdate = true;

        // Flowing Silk Tail & Bilateral Pectoral Fins
        const third = Math.floor(finCount / 3);
        for (let i = 0; i < finCount; i++) {
          let x = 0;
          let y = 0;
          let z = 0;
          let fc: [number, number, number] = [1.0, 0.58, 0.22];

          if (i < third) {
            // Left & right pectoral silk fins near s = 0.28
            const side = i % 2 === 0 ? -1 : 1;
            const u = (i / third);
            const fan = (Math.floor(i / 2) % 24) / 23;
            const [cx, cy, cz] = spinePoint(0.28 + fan * 0.1);
            const sweep = Math.sin(swimPhase - 0.9 + side) * 0.12;
            const lx = side * (0.28 + u * 0.85);
            const lz = u * 0.52 + (fan - 0.5) * 0.36;
            x = cx + lx * Math.cos(glideAngle) - lz * Math.sin(glideAngle);
            y = cy - 0.06 + sweep * u + Math.sin(u * Math.PI) * 0.14;
            z = cz + lx * Math.sin(glideAngle) + lz * Math.cos(glideAngle);
            fc = lerpRgb([1.0, 0.65, 0.28], [1.0, 0.96, 0.9], u);
          } else {
            // Long twin butterfly tail ribbons streaming from s = 0.95
            const u = (i - third) / (finCount - third);
            const lobe = i % 2 === 0 ? -1 : 1;
            const ribbon = (i % 18) / 17 - 0.5;
            const [tx, ty, tz] = spinePoint(0.95);
            const trailWave = Math.sin(swimPhase - 3.6 - u * 4.5 + lobe * 0.5) * (0.18 + u * 0.48);
            const spread = lobe * (0.08 + u * 0.62) + ribbon * (0.12 + u * 0.35);
            const lx = trailWave + spread * 0.65;
            const lz = u * 1.45;
            x = tx + lx * Math.cos(glideAngle) - lz * Math.sin(glideAngle);
            y = ty + ribbon * 0.45 + Math.cos(swimPhase - u * 3.0) * 0.14;
            z = tz + lx * Math.sin(glideAngle) + lz * Math.cos(glideAngle);
            fc = lerpRgb([1.0, 0.25, 0.28], [1.0, 0.84, 0.58], u);
          }
          finPts.pos[i * 3] = x;
          finPts.pos[i * 3 + 1] = y;
          finPts.pos[i * 3 + 2] = z;
          setRgb(finPts.col, i, fc[0], fc[1], fc[2]);
        }
        finPts.posAttr.needsUpdate = true;
        finPts.colAttr.needsUpdate = true;

        // Concentric cyan-blue water ripples below the koi
        for (let i = 0; i < rippleCount; i++) {
          const ring = i % 4;
          const phase = (p01 * 2.0 + t * 0.22 + ring * 0.25) % 1.0;
          const r = 0.4 + phase * 2.6;
          const ang = (i / rippleCount) * Math.PI * 2 * 4.0 + t * 0.2;
          ripplePts.pos[i * 3] = Math.cos(ang) * r;
          ripplePts.pos[i * 3 + 1] = -0.82 + Math.sin(ang * 4.0 + t) * 0.03;
          ripplePts.pos[i * 3 + 2] = Math.sin(ang) * r;
          const alpha = (1.0 - phase) * 0.72;
          setRgb(ripplePts.col, i, 0.18 * alpha, 0.82 * alpha, 1.0 * alpha);
        }
        ripplePts.posAttr.needsUpdate = true;
        ripplePts.colAttr.needsUpdate = true;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 6. Pulse Heart — Filigree 3D parametric heart + arterial orbit ribbons
  // ---------------------------------------------------------------------------
  private buildHeart(): ArtworkBuild {
    const root = new THREE.Group();
    const shellCount = 5200;
    const ribbonCount = 1800;

    const shellPts = this.createPointsLayer(shellCount, 0.105, true, 0.95);
    const ribbonPts = this.createPointsLayer(ribbonCount, 0.095, true, 0.9);
    root.add(shellPts.points, ribbonPts.points);

    return {
      root,
      cameraPos: [0, 0.1, 5.4],
      lookAt: [0, 0.0, 0],
      update: (time, _p01, frame, speed) => {
        const t = time * speed;
        // Characteristic cardiac double-thump ("lub-dub") layered with audio kick
        const beatCycle = (t * 1.15) % 1.0;
        const lub = Math.exp(-Math.pow((beatCycle - 0.12) * 14.0, 2));
        const dub = 0.6 * Math.exp(-Math.pow((beatCycle - 0.28) * 16.0, 2));
        const pulse = 1.0 + (lub + dub) * 0.11 + frame.kickStrength * 0.12;
        const spin = t * 0.42;
        const cosS = Math.cos(spin);
        const sinS = Math.sin(spin);

        // Parametric 3D heart surface via meridian curves
        for (let i = 0; i < shellCount; i++) {
          const u = ((i % 160) / 160) * Math.PI * 2;
          const slice = (Math.floor(i / 160) / Math.max(1, Math.floor(shellCount / 160))) * 2 - 1;
          const depthScale = Math.sqrt(Math.max(0.02, 1.0 - slice * slice));

          const hx = (16 * Math.pow(Math.sin(u), 3)) * 0.095 * depthScale * pulse;
          const hy =
            (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)) *
            0.095 *
            depthScale *
            pulse;
          const hz = slice * 0.65 * Math.pow(Math.abs(Math.sin(u * 0.5)), 0.45) * pulse;

          shellPts.pos[i * 3] = hx * cosS - hz * sinS;
          shellPts.pos[i * 3 + 1] = hy + 0.15;
          shellPts.pos[i * 3 + 2] = hx * sinS + hz * cosS;

          const edge = Math.abs(slice) > 0.72 || Math.sin(u * 8.0 + t * 2.0) > 0.75;
          const hc = edge
            ? lerpRgb([1.0, 0.25, 0.55], [1.0, 0.85, 0.92], Math.abs(slice))
            : lerpRgb([0.85, 0.06, 0.24], [1.0, 0.34, 0.52], (hy + 1.4) / 2.8);
          setRgb(shellPts.col, i, hc[0], hc[1], hc[2]);
        }
        shellPts.posAttr.needsUpdate = true;
        shellPts.colAttr.needsUpdate = true;

        // Orbiting rose-gold / magenta DNA-like energy ribbons
        for (let i = 0; i < ribbonCount; i++) {
          const strand = i % 3;
          const u = (i / ribbonCount) * Math.PI * 4.0 + t * 0.9 + (strand * Math.PI * 2) / 3;
          const r = 1.65 + Math.sin(u * 3.0 + t) * 0.24 + frame.energySmooth * 0.2;
          ribbonPts.pos[i * 3] = Math.cos(u) * r;
          ribbonPts.pos[i * 3 + 1] = Math.sin(u * 1.5) * 0.85 + Math.sin(t + strand) * 0.2;
          ribbonPts.pos[i * 3 + 2] = Math.sin(u) * r * 0.7;
          const rc =
            strand === 0
              ? [1.0, 0.4, 0.72]
              : strand === 1
                ? [0.85, 0.32, 1.0]
                : [1.0, 0.78, 0.62];
          setRgb(ribbonPts.col, i, rc[0] * 0.88, rc[1] * 0.88, rc[2] * 0.88);
        }
        ribbonPts.posAttr.needsUpdate = true;
        ribbonPts.colAttr.needsUpdate = true;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 7. Spiral Galaxy — Tilted 3-arm logarithmic spiral + glowing core
  // ---------------------------------------------------------------------------
  private buildGalaxy(): ArtworkBuild {
    const root = new THREE.Group();
    const starCount = 7200;
    const starPts = this.createPointsLayer(starCount, 0.1, true, 0.95);
    root.add(starPts.points);

    const starMeta: Array<{
      radius: number;
      arm: number;
      scatterAngle: number;
      scatterY: number;
      isCore: boolean;
      hueShift: number;
    }> = [];
    for (let i = 0; i < starCount; i++) {
      const h0 = deterministicHash(i * 2.7 + 3);
      const h1 = deterministicHash(i * 5.3 + 11);
      const h2 = deterministicHash(i * 8.9 + 19);
      const isCore = i < starCount * 0.22;
      const radius = isCore ? Math.pow(h0, 1.4) * 0.72 : 0.35 + Math.pow(h0, 0.88) * 2.55;
      starMeta.push({
        radius,
        arm: i % 3,
        scatterAngle: (h1 - 0.5) * (isCore ? Math.PI * 2 : 0.45 + radius * 0.12),
        scatterY: (h2 - 0.5) * (isCore ? 0.45 : 0.22 * Math.exp(-radius * 0.55)),
        isCore,
        hueShift: deterministicHash(i + 131),
      });
    }

    return {
      root,
      cameraPos: [0, 1.85, 5.2],
      lookAt: [0, 0.0, 0],
      update: (time, _p01, frame, speed) => {
        const t = time * speed;
        const spin = t * 0.28;
        const breathe = 1.0 + frame.bass * 0.08 + frame.kickStrength * 0.06;

        for (let i = 0; i < starCount; i++) {
          const m = starMeta[i];
          const r = m.radius * breathe;
          const armBase = (m.arm * Math.PI * 2) / 3;
          const twist = r * 1.48 - spin * (1.2 - Math.min(0.6, r * 0.18));
          const ang = armBase + twist + m.scatterAngle;
          const lx = Math.cos(ang) * r;
          const lz = Math.sin(ang) * r;
          const ly = m.scatterY;

          // Tilt slightly forward toward viewer
          starPts.pos[i * 3] = lx;
          starPts.pos[i * 3 + 1] = ly * 0.92 - lz * 0.38;
          starPts.pos[i * 3 + 2] = ly * 0.38 + lz * 0.92;

          let c: [number, number, number];
          if (m.isCore) {
            c = lerpRgb([1.0, 0.96, 0.82], [1.0, 0.62, 0.24], r / 0.72);
          } else {
            const outerT = Math.min(1, (m.radius - 0.35) / 2.55);
            c =
              m.hueShift > 0.74
                ? lerpRgb([1.0, 0.26, 0.58], [0.76, 0.34, 1.0], outerT)
                : lerpRgb([0.52, 0.82, 1.0], [0.18, 0.55, 1.0], outerT);
          }
          const twinkle = 0.75 + 0.25 * Math.sin(t * 2.5 + i * 0.3);
          setRgb(starPts.col, i, c[0] * twinkle, c[1] * twinkle, c[2] * twinkle);
        }
        starPts.posAttr.needsUpdate = true;
        starPts.colAttr.needsUpdate = true;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 8. Eiffel Spire & Fireworks — Illuminated gold lattice + rhythmic bursts
  // ---------------------------------------------------------------------------
  private buildTower(): ArtworkBuild {
    const root = new THREE.Group();
    const towerCount = 3200;
    const fireworkCount = 3200;

    const towerPts = this.createPointsLayer(towerCount, 0.1, true, 0.96);
    const fireworkPts = this.createPointsLayer(fireworkCount, 0.105, true, 0.94);
    root.add(towerPts.points, fireworkPts.points);

    const fireworkMeta: Array<{
      burstId: number;
      dirX: number;
      dirY: number;
      dirZ: number;
      speed: number;
    }> = [];
    for (let i = 0; i < fireworkCount; i++) {
      const burstId = i % 4;
      const theta = deterministicHash(i * 3.1 + 7) * Math.PI * 2;
      const cosPhi = deterministicHash(i * 7.7 + 13) * 2 - 1;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      fireworkMeta.push({
        burstId,
        dirX: sinPhi * Math.cos(theta),
        dirY: cosPhi,
        dirZ: sinPhi * Math.sin(theta),
        speed: 0.7 + deterministicHash(i + 41) * 0.45,
      });
    }

    return {
      root,
      cameraPos: [0, 0.25, 5.8],
      lookAt: [0, 0.2, 0],
      update: (time, _p01, frame, speed) => {
        const t = time * speed;
        const yaw = Math.sin(t * 0.35) * 0.28;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);

        // Sweeping hyperbolic Eiffel silhouette (-2.1 bottom -> +2.15 needle tip)
        for (let i = 0; i < towerCount; i++) {
          const u = i / towerCount; // 0 base -> 1 needle tip
          const y = -2.1 + u * 4.25;
          const spread = 0.04 + Math.pow(1 - u, 2.2) * 1.15;
          let x = 0;
          let z = 0;

          if (i % 7 === 0) {
            // 3 Observation Decks + Base Arch
            const deck = u < 0.28 ? 0.26 : u < 0.56 ? 0.5 : 0.8;
            const dy = -2.1 + deck * 4.25;
            const ds = 0.04 + Math.pow(1 - deck, 2.2) * 1.15;
            const sidePos = ((i * 19) % 100) / 50 - 1;
            const face = i % 2 === 0 ? 1 : -1;
            x = sidePos * ds;
            z = face * ds * 0.7;
            towerPts.pos[i * 3] = x * cosY - z * sinY;
            towerPts.pos[i * 3 + 1] = dy;
            towerPts.pos[i * 3 + 2] = x * sinY + z * cosY;
            setRgb(towerPts.col, i, 1.0, 0.92, 0.55);
            continue;
          }

          // 4 Tapered Lattice Legs with criss-cross bracing
          const leg = i % 4;
          const sx = leg < 2 ? -1 : 1;
          const sz = leg % 2 === 0 ? -1 : 1;
          const brace = Math.sin(u * 52.0) * spread * 0.14;
          x = sx * spread + brace;
          z = sz * spread * 0.72;

          towerPts.pos[i * 3] = x * cosY - z * sinY;
          towerPts.pos[i * 3 + 1] = y;
          towerPts.pos[i * 3 + 2] = x * sinY + z * cosY;

          const shimmer = 0.76 + 0.24 * Math.sin(t * 7.5 + i * 1.3);
          const gold = lerpRgb([1.0, 0.62, 0.18], [1.0, 0.94, 0.64], u);
          setRgb(towerPts.col, i, gold[0] * shimmer, gold[1] * shimmer, gold[2] * shimmer);
        }
        towerPts.posAttr.needsUpdate = true;
        towerPts.colAttr.needsUpdate = true;

        // 4 Staggered Spherical Sky Firework Bursts behind the Eiffel Tower
        const centers: Array<[number, number, number]> = [
          [-1.35, 1.15, -1.2],
          [1.42, 0.85, -1.3],
          [-0.95, 0.15, -1.1],
          [1.05, 1.65, -1.4],
        ];
        const palettes: Array<[number, number, number]> = [
          [1.0, 0.24, 0.56],
          [0.18, 0.92, 1.0],
          [0.72, 0.36, 1.0],
          [1.0, 0.88, 0.28],
        ];

        for (let i = 0; i < fireworkCount; i++) {
          const m = fireworkMeta[i];
          const age = (t * 0.52 + m.burstId * 0.25) % 1.0;
          const rad = Math.pow(age, 0.55) * 1.35 * m.speed * (1.0 + frame.kickStrength * 0.15);
          const gravity = age * age * 0.55;
          const [cx, cy, cz] = centers[m.burstId];

          fireworkPts.pos[i * 3] = cx + m.dirX * rad;
          fireworkPts.pos[i * 3 + 1] = cy + m.dirY * rad - gravity;
          fireworkPts.pos[i * 3 + 2] = cz + m.dirZ * rad;

          const fade = Math.max(0, 1.0 - Math.pow(age, 1.4)) * (0.4 + Math.min(0.6, age * 4.0));
          const fc = palettes[m.burstId];
          setRgb(fireworkPts.col, i, fc[0] * fade, fc[1] * fade, fc[2] * fade);
        }
        fireworkPts.posAttr.needsUpdate = true;
        fireworkPts.colAttr.needsUpdate = true;
      },
    };
  }

  public dispose(): void {
    this.disposeCurrent();
    this.spriteTex.dispose();
  }
}
