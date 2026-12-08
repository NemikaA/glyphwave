import * as THREE from 'three';
import type { EnvironmentId, WeatherId } from './types.ts';

function prng(seed: number): number {
  let h = (seed * 374761393 + 668265263) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

interface ParticleSpec {
  mesh: THREE.Mesh;
  bx: number;
  by: number;
  bz: number;
  speed: number;
  sway: number;
  phase: number;
}

export class CinemaEnvironments {
  public readonly group = new THREE.Group();

  private envGroups: Record<EnvironmentId, THREE.Group>;
  private weatherGroups: Record<WeatherId, THREE.Group>;

  private sunOrb!: THREE.Mesh;
  private sunHalo!: THREE.Mesh;
  private sunRays: THREE.Mesh[] = [];
  private clouds: THREE.Mesh[] = [];

  private oceanGeo!: THREE.PlaneGeometry;
  private oceanBaseZ!: Float32Array;
  private starObjects: THREE.Mesh[] = [];
  private starRing!: THREE.Mesh;

  private particles: Record<WeatherId, ParticleSpec[]> = {
    none: [],
    feathers: [],
    embers: [],
    rain: [],
    stars: [],
  };

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor() {
    this.envGroups = {
      'sun-sky': this.buildSunSky(),
      'summit-stairs': this.buildSummitStairs(),
      'rain-bridge': this.buildRainBridge(),
      'ocean-cliff': this.buildOceanCliff(),
      'star-void': this.buildStarVoid(),
    };

    for (const g of Object.values(this.envGroups)) {
      g.visible = false;
      this.group.add(g);
    }

    this.weatherGroups = {
      none: new THREE.Group(),
      feathers: this.buildFeathersWeather(),
      embers: this.buildEmbersWeather(),
      rain: this.buildRainWeather(),
      stars: this.buildStarsWeather(),
    };

    for (const g of Object.values(this.weatherGroups)) {
      g.visible = false;
      this.group.add(g);
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private buildSunSky(): THREE.Group {
    const g = new THREE.Group();

    const sunMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    this.sunOrb = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(2.65, 32, 24)),
      sunMat,
    );
    this.sunOrb.position.set(0, 5.2, 12.0);
    g.add(this.sunOrb);

    const haloMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xd8dee9,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      }),
    );
    this.sunHalo = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(2.85, 4.1, 48)),
      haloMat,
    );
    this.sunHalo.position.copy(this.sunOrb.position);
    g.add(this.sunHalo);

    // Radial god-ray beams emanating from sun
    const rayGeo = this.trackGeo(new THREE.PlaneGeometry(0.45, 11.0));
    const rayMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xb8c4d8,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
      }),
    );
    for (let r = 0; r < 10; r++) {
      const ray = new THREE.Mesh(rayGeo, rayMat);
      const ang = (r / 10) * Math.PI * 2;
      ray.position.set(
        this.sunOrb.position.x + Math.cos(ang) * 4.5,
        this.sunOrb.position.y + Math.sin(ang) * 4.5,
        this.sunOrb.position.z - 0.4,
      );
      ray.rotation.z = ang + Math.PI * 0.5;
      g.add(ray);
      this.sunRays.push(ray);
    }

    // Undulating sculptural cloud deck below Icarus
    const cloudMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.78,
        metalness: 0.05,
      }),
    );
    const cloudGeo = this.trackGeo(new THREE.SphereGeometry(1.4, 14, 10));
    for (let c = 0; c < 18; c++) {
      const cm = new THREE.Mesh(cloudGeo, cloudMat);
      cm.position.set(
        (prng(c * 7 + 1) - 0.5) * 18,
        -2.6 - prng(c * 7 + 2) * 1.4,
        -2.0 + prng(c * 7 + 3) * 14,
      );
      cm.scale.set(2.4 + prng(c * 7 + 4) * 1.8, 0.55, 1.4);
      g.add(cm);
      this.clouds.push(cm);
    }

    return g;
  }

  private buildSummitStairs(): THREE.Group {
    const g = new THREE.Group();

    const stepMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9ca3af,
        roughness: 0.48,
        metalness: 0.18,
      }),
    );
    const topMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        roughness: 0.32,
        metalness: 0.25,
        emissive: new THREE.Color(0x1f2937),
      }),
    );

    // 22 monumental steps ascending toward the apex at (0, 0, 0)
    const stepGeo = this.trackGeo(new THREE.BoxGeometry(5.6, 0.34, 0.9));
    for (let s = 0; s < 22; s++) {
      const offsetFromTop = s - 2; // steps extend behind/forward and downward
      const mesh = new THREE.Mesh(stepGeo, s <= 3 ? topMat : stepMat);
      mesh.position.set(0, -offsetFromTop * 0.34 - 0.18, -offsetFromTop * 0.78);
      g.add(mesh);
    }

    // Summit triumph pedestal / apex platform
    const summitPlat = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(6.4, 0.4, 4.4)),
      topMat,
    );
    summitPlat.position.set(0, -0.2, 2.0);
    g.add(summitPlat);

    // Flanking architectural monolith columns
    const colGeo = this.trackGeo(new THREE.BoxGeometry(0.68, 9.5, 0.68));
    for (let i = 0; i < 6; i++) {
      const z = -6.0 + i * 2.5;
      const y = -2.2 + i * 0.9;
      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(colGeo, stepMat);
        col.position.set(side * 3.6, y, z);
        g.add(col);
      }
    }

    // Radiant beacon orb & vertical spotlight shaft behind summit
    const beacon = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(1.55, 24, 18)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    );
    beacon.position.set(0, 3.8, 10.5);
    g.add(beacon);

    const beam = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.1, 2.4, 14.0, 20, 1, true)),
      this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xe2e8f0,
          transparent: true,
          opacity: 0.13,
          side: THREE.DoubleSide,
        }),
      ),
    );
    beam.position.set(0, 5.5, 1.5);
    g.add(beam);

    return g;
  }

  private buildRainBridge(): THREE.Group {
    const g = new THREE.Group();

    const deckMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b5563,
        roughness: 0.32,
        metalness: 0.45,
      }),
    );

    // Long bridge deck
    const deck = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(5.2, 0.35, 34)),
      deckMat,
    );
    deck.position.set(0, -0.18, 4.0);
    g.add(deck);

    // Side railings & posts
    const railGeo = this.trackGeo(new THREE.BoxGeometry(0.09, 0.09, 34));
    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.11, 1.0, 0.11));
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, deckMat);
      rail.position.set(side * 2.35, 0.92, 4.0);
      g.add(rail);
      for (let p = -8; p <= 14; p += 2) {
        const post = new THREE.Mesh(postGeo, deckMat);
        post.position.set(side * 2.35, 0.48, p);
        g.add(post);
      }
    }

    // Glowing arched streetlamps along bridge
    const poleGeo = this.trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 4.0, 8));
    const bulbGeo = this.trackGeo(new THREE.SphereGeometry(0.24, 12, 10));
    const bulbMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    for (let z = -4; z <= 14; z += 4.5) {
      const pole = new THREE.Mesh(poleGeo, deckMat);
      pole.position.set(-2.3, 1.9, z);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(-1.95, 3.85, z);
      g.add(pole, bulb);
    }

    // Distant silhouetted city skyline towers
    const bldgMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
    );
    for (let b = 0; b < 14; b++) {
      const w = 1.1 + prng(b * 11 + 1) * 1.4;
      const h = 4.5 + prng(b * 11 + 2) * 9.0;
      const tower = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(w, h, w)),
        bldgMat,
      );
      const side = b % 2 === 0 ? 1 : -1;
      tower.position.set(
        side * (4.5 + prng(b * 11 + 3) * 5.0),
        h * 0.35 - 2.0,
        10.0 + prng(b * 11 + 4) * 12.0,
      );
      g.add(tower);
    }

    return g;
  }

  private buildOceanCliff(): THREE.Group {
    const g = new THREE.Group();

    const rockMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.85,
        metalness: 0.1,
      }),
    );
    const cliff = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(6.8, 4.2, 8.5)),
      rockMat,
    );
    cliff.position.set(0, -2.1, -1.8);
    g.add(cliff);

    // Vertex-displaced rolling ocean grid
    this.oceanGeo = this.trackGeo(new THREE.PlaneGeometry(36, 28, 36, 28));
    this.oceanGeo.rotateX(-Math.PI * 0.5);
    const pos = this.oceanGeo.attributes.position;
    this.oceanBaseZ = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      this.oceanBaseZ[i] = pos.getZ(i);
    }
    const oceanMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.25,
        metalness: 0.55,
      }),
    );
    const ocean = new THREE.Mesh(this.oceanGeo, oceanMat);
    ocean.position.set(0, -1.65, 11.0);
    g.add(ocean);

    // Giant low moon / rising dawn orb over the water
    const moon = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(2.8, 32, 24)),
      this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc })),
    );
    moon.position.set(0, 2.5, 16.5);
    g.add(moon);

    return g;
  }

  private buildStarVoid(): THREE.Group {
    const g = new THREE.Group();

    const starMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const starOrb = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(2.3, 32, 24)),
      starMat,
    );
    starOrb.position.set(0, 2.2, 13.0);
    g.add(starOrb);

    this.starRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(4.1, 0.12, 12, 64)),
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          emissive: new THREE.Color(0x475569),
          roughness: 0.25,
        }),
      ),
    );
    this.starRing.position.copy(starOrb.position);
    this.starRing.rotation.set(1.15, 0.28, 0);
    g.add(this.starRing);

    const monoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.45,
        metalness: 0.35,
      }),
    );
    const monoGeo = this.trackGeo(new THREE.BoxGeometry(0.65, 2.2, 0.35));
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(monoGeo, monoMat);
      const ang = (i / 8) * Math.PI * 2;
      m.position.set(
        Math.cos(ang) * 4.5,
        (prng(i * 5 + 1) - 0.5) * 4.0 + 1.0,
        2.5 + Math.sin(ang) * 3.5,
      );
      g.add(m);
      this.starObjects.push(m);
    }

    return g;
  }

  private buildFeathersWeather(): THREE.Group {
    const g = new THREE.Group();
    const geo = this.trackGeo(new THREE.PlaneGeometry(0.14, 0.42));
    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }),
    );
    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(geo, mat);
      const spec: ParticleSpec = {
        mesh: m,
        bx: (prng(i * 13 + 1) - 0.5) * 11,
        by: prng(i * 13 + 2) * 8 - 1,
        bz: (prng(i * 13 + 3) - 0.5) * 8 + 1,
        speed: 0.5 + prng(i * 13 + 4) * 0.9,
        sway: 0.8 + prng(i * 13 + 5) * 1.2,
        phase: prng(i * 13 + 6) * Math.PI * 2,
      };
      g.add(m);
      this.particles.feathers.push(spec);
    }
    return g;
  }

  private buildEmbersWeather(): THREE.Group {
    const g = new THREE.Group();
    const geo = this.trackGeo(new THREE.SphereGeometry(0.055, 6, 6));
    const mat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
    for (let i = 0; i < 55; i++) {
      const m = new THREE.Mesh(geo, mat);
      const spec: ParticleSpec = {
        mesh: m,
        bx: (prng(i * 17 + 1) - 0.5) * 10,
        by: prng(i * 17 + 2) * 7 - 1.5,
        bz: (prng(i * 17 + 3) - 0.5) * 8 + 1,
        speed: 0.35 + prng(i * 17 + 4) * 0.7,
        sway: 0.6 + prng(i * 17 + 5) * 1.1,
        phase: prng(i * 17 + 6) * Math.PI * 2,
      };
      g.add(m);
      this.particles.embers.push(spec);
    }
    return g;
  }

  private buildRainWeather(): THREE.Group {
    const g = new THREE.Group();
    const geo = this.trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 4));
    const mat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
    for (let i = 0; i < 110; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.z = 0.14;
      const spec: ParticleSpec = {
        mesh: m,
        bx: (prng(i * 19 + 1) - 0.5) * 11,
        by: prng(i * 19 + 2) * 8 - 1,
        bz: (prng(i * 19 + 3) - 0.5) * 9 + 1,
        speed: 6.5 + prng(i * 19 + 4) * 3.5,
        sway: 0,
        phase: prng(i * 19 + 5) * 8,
      };
      g.add(m);
      this.particles.rain.push(spec);
    }
    return g;
  }

  private buildStarsWeather(): THREE.Group {
    const g = new THREE.Group();
    const geo = this.trackGeo(new THREE.SphereGeometry(0.06, 6, 6));
    const mat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    for (let i = 0; i < 75; i++) {
      const m = new THREE.Mesh(geo, mat);
      const spec: ParticleSpec = {
        mesh: m,
        bx: (prng(i * 23 + 1) - 0.5) * 14,
        by: (prng(i * 23 + 2) - 0.5) * 9 + 1.5,
        bz: 2.0 + prng(i * 23 + 3) * 12,
        speed: 0.2 + prng(i * 23 + 4) * 0.4,
        sway: 0,
        phase: prng(i * 23 + 5) * Math.PI * 2,
      };
      g.add(m);
      this.particles.stars.push(spec);
    }
    return g;
  }

  public update(
    env: EnvironmentId,
    weather: WeatherId,
    t: number,
    actProgress: number,
    sunIntensity: number,
  ): void {
    for (const [key, g] of Object.entries(this.envGroups) as Array<[EnvironmentId, THREE.Group]>) {
      g.visible = key === env;
    }
    for (const [key, g] of Object.entries(this.weatherGroups) as Array<[WeatherId, THREE.Group]>) {
      g.visible = key === weather;
    }

    if (env === 'sun-sky') {
      const scale = 0.85 + sunIntensity * 0.45 + actProgress * 0.14;
      this.sunOrb.scale.setScalar(scale);
      this.sunHalo.scale.setScalar(scale * (1.0 + 0.08 * Math.sin(t * 1.4)));
      for (let i = 0; i < this.sunRays.length; i++) {
        this.sunRays[i].rotation.z = (i / this.sunRays.length) * Math.PI * 2 + t * 0.08;
      }
      for (let i = 0; i < this.clouds.length; i++) {
        this.clouds[i].position.y =
          -2.6 - (i % 3) * 0.45 + Math.sin(t * 0.45 + i) * 0.14;
      }
    } else if (env === 'ocean-cliff') {
      const pos = this.oceanGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = this.oceanBaseZ[i];
        const y =
          Math.sin(x * 0.45 + t * 1.4) * 0.26 +
          Math.cos(z * 0.55 - t * 1.1) * 0.22;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
      this.oceanGeo.computeVertexNormals();
    } else if (env === 'star-void') {
      this.starRing.rotation.y = t * 0.22;
      for (let i = 0; i < this.starObjects.length; i++) {
        this.starObjects[i].rotation.y = t * 0.35 + i;
        this.starObjects[i].rotation.x = t * 0.2;
      }
    }

    // Deterministic particle animation
    const specs = this.particles[weather];
    if (weather === 'feathers') {
      for (const p of specs) {
        const y = ((p.by - t * p.speed + 100) % 8.5) - 1.8;
        p.mesh.position.set(
          p.bx + Math.sin(t * p.sway + p.phase) * 0.65,
          y,
          p.bz + Math.cos(t * 0.9 + p.phase) * 0.4,
        );
        p.mesh.rotation.set(t * 1.3 + p.phase, t * 0.9, Math.sin(t * 1.8 + p.phase) * 0.6);
      }
    } else if (weather === 'embers') {
      for (const p of specs) {
        const y = ((p.by + t * p.speed) % 7.5) - 1.4;
        p.mesh.position.set(
          p.bx + Math.sin(t * p.sway + p.phase) * 0.5,
          y,
          p.bz,
        );
      }
    } else if (weather === 'rain') {
      for (const p of specs) {
        const y = ((p.by - t * p.speed + 200) % 8.5) - 1.5;
        p.mesh.position.set(p.bx - (1 - (y + 1.5) / 8.5) * 0.7, y, p.bz);
      }
    } else if (weather === 'stars') {
      for (const p of specs) {
        const s = 0.6 + 0.5 * Math.sin(t * 2.2 + p.phase);
        p.mesh.position.set(p.bx, p.by, p.bz);
        p.mesh.scale.setScalar(s);
      }
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
