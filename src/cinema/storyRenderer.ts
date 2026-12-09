import * as THREE from 'three';
import type { AudioFrame } from '../audio/types.ts';
import { ArticulatedFigure } from './character.ts';
import type { LoadedCustomModel } from './customAssetLoader.ts';
import { CinemaEnvironments } from './environments.ts';
import { FiligreeArtworkStage, type FiligreeArtworkId } from './filigreeArtworks.ts';
import type { StoryAct } from './types.ts';

function easeInOut(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

const GBUFFER_VERT = `
varying vec3 vViewNormal;
varying float vViewDepth;
void main() {
  vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
  vViewNormal = normalize(normalMatrix * normal);
  vViewDepth = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const GBUFFER_FRAG = `
uniform float uIsHero;
uniform float uMaxDepth;
varying vec3 vViewNormal;
varying float vViewDepth;
void main() {
  vec3 n = normalize(vViewNormal) * 0.5 + 0.5;
  float normDepth = clamp(vViewDepth / max(1.0, uMaxDepth), 0.0, 1.0);
  // Layer-encoded depth:
  // Background meshes -> [0.04, 0.46], Foreground Hero/Companion -> [0.56, 0.98]
  // Guarantees a sharp depth step wherever the hero overlaps bright sky or sun!
  float packedDepth = uIsHero > 0.5
    ? mix(0.98, 0.56, normDepth)
    : mix(0.46, 0.04, normDepth);
  gl_FragColor = vec4(n.x, n.y, packedDepth, 1.0);
}
`;

export interface StoryRenderOutput {
  beautyCanvas: HTMLCanvasElement;
  gbufferCanvas: HTMLCanvasElement | null;
}

export class ThreeStoryRenderer {
  public readonly canvas: HTMLCanvasElement;
  public readonly gbufferCanvas: HTMLCanvasElement;
  private beautyCtx: CanvasRenderingContext2D;
  private gbufferCtx: CanvasRenderingContext2D;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private filigreeScene: THREE.Scene;
  private filigreeStage: FiligreeArtworkStage;
  private camera: THREE.PerspectiveCamera;

  private hero: ArticulatedFigure;
  private companion: ArticulatedFigure;
  private customHero: LoadedCustomModel | null = null;
  private environments: CinemaEnvironments;

  private rimLight: THREE.DirectionalLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;

  private gbufferHeroMat: THREE.ShaderMaterial;
  private gbufferBgMat: THREE.ShaderMaterial;

  private disposed = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 720;
    this.canvas.height = 406;
    this.beautyCtx = this.canvas.getContext('2d', { alpha: false })!;

    this.gbufferCanvas = document.createElement('canvas');
    this.gbufferCanvas.width = 720;
    this.gbufferCanvas.height = 406;
    this.gbufferCtx = this.gbufferCanvas.getContext('2d', { alpha: false })!;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(720, 406, false);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.fog = new THREE.FogExp2(0x000000, 0.042);
    this.scene.fog = this.fog;

    this.filigreeScene = new THREE.Scene();
    this.filigreeScene.background = new THREE.Color(0x000000);
    this.filigreeStage = new FiligreeArtworkStage();
    this.filigreeScene.add(this.filigreeStage.getGroup());

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 80);

    this.rimLight = new THREE.DirectionalLight(0xffffff, 3.1);
    this.rimLight.position.set(0.5, 5.5, 8.0);
    this.scene.add(this.rimLight);

    this.keyLight = new THREE.DirectionalLight(0xeef2ff, 1.85);
    this.keyLight.position.set(-4.2, 4.0, -3.5);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.HemisphereLight(0x94a3b8, 0x090d16, 0.65);
    this.scene.add(this.fillLight);

    this.environments = new CinemaEnvironments();
    this.scene.add(this.environments.group);

    this.hero = new ArticulatedFigure(false);
    this.scene.add(this.hero.root);

    this.companion = new ArticulatedFigure(true);
    this.companion.root.visible = false;
    this.scene.add(this.companion.root);

    this.gbufferHeroMat = new THREE.ShaderMaterial({
      vertexShader: GBUFFER_VERT,
      fragmentShader: GBUFFER_FRAG,
      uniforms: {
        uIsHero: { value: 1.0 },
        uMaxDepth: { value: 24.0 },
      },
      side: THREE.DoubleSide,
    });

    this.gbufferBgMat = new THREE.ShaderMaterial({
      vertexShader: GBUFFER_VERT,
      fragmentShader: GBUFFER_FRAG,
      uniforms: {
        uIsHero: { value: 0.0 },
        uMaxDepth: { value: 24.0 },
      },
      side: THREE.DoubleSide,
    });
  }

  public setCustomHero(model: LoadedCustomModel | null): void {
    if (this.customHero) {
      this.scene.remove(this.customHero.root);
    }
    this.customHero = model;
    if (model) {
      this.hero.root.visible = false;
      this.scene.add(model.root);
    } else {
      this.hero.root.visible = true;
    }
  }

  public renderStoryFrame(
    width: number,
    height: number,
    act: StoryAct,
    time: number,
    actProgress: number,
    frame: AudioFrame,
    speed = 1.0,
  ): StoryRenderOutput {
    if (this.disposed) {
      return { beautyCanvas: this.canvas, gbufferCanvas: this.gbufferCanvas };
    }

    const rw = Math.max(160, Math.min(720, width & ~1));
    const rh = Math.max(120, Math.min(720, height & ~1));
    const dom = this.renderer.domElement;
    if (dom.width !== rw || dom.height !== rh) {
      this.renderer.setSize(rw, rh, false);
    }
    if (this.canvas.width !== rw || this.canvas.height !== rh) {
      this.canvas.width = rw;
      this.canvas.height = rh;
      this.gbufferCanvas.width = rw;
      this.gbufferCanvas.height = rh;
    }

    const aspect = rw / Math.max(1, rh);
    this.camera.fov = aspect < 0.8 ? 56 : aspect < 1.2 ? 48 : 42;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const t = time * speed;
    const p = easeInOut(actProgress);
    const emotionalLift = Math.max(0, Math.min(1, frame.vocal * 0.55 + frame.energySmooth * 0.45));

    this.rimLight.intensity = (2.4 + act.sunIntensity * 1.4) * (0.9 + emotionalLift * 0.35);
    this.keyLight.intensity = (1.35 + act.sunIntensity * 0.7) * (0.9 + emotionalLift * 0.25);

    this.environments.update(act.environment, act.weather, t, p, act.sunIntensity);

    let heroX = 0;
    let heroY = 0;
    let heroZ = 0;

    if (act.environment === 'sun-sky') {
      if (act.pose === 'fly-ascend') {
        heroY = -0.3 + p * 0.85;
        heroZ = 0.2 + p * 1.1;
      } else if (act.pose === 'reach-sun') {
        heroY = 0.45 + p * 0.35;
        heroZ = 0.8;
      } else if (act.pose === 'fall') {
        heroY = 0.65 - p * 1.35;
        heroZ = 0.4;
      }
    } else if (act.environment === 'summit-stairs') {
      if (act.pose === 'walk') {
        heroY = -1.35 + p * 0.7;
        heroZ = -3.1 + p * 1.6;
      } else if (act.pose === 'climb') {
        heroY = -0.65 + p * 0.65;
        heroZ = -1.5 + p * 1.5;
      } else {
        heroY = 0.0;
        heroZ = 0.2;
      }
    } else if (act.environment === 'rain-bridge') {
      heroY = 0.0;
      heroZ = -1.0 + p * 2.2;
    } else if (act.environment === 'ocean-cliff') {
      heroY = 0.0;
      heroZ = 0.4;
    } else if (act.environment === 'star-void') {
      heroY = 0.1 + Math.sin(t * 0.7) * 0.18;
      heroZ = p * 0.8;
    }

    if (this.customHero) {
      this.hero.root.visible = false;
      this.customHero.root.position.set(heroX, heroY, heroZ);
      this.customHero.root.rotation.set(
        act.pose === 'fall' ? -0.65 : act.pose === 'fly-ascend' ? 0.2 : 0,
        0,
        0,
      );
      if (this.customHero.mixer) {
        const clipDur = this.customHero.clips[0]?.duration || 2.0;
        this.customHero.mixer.setTime((t % clipDur) || 0);
      }
    } else {
      this.hero.root.visible = true;
      this.hero.setWingsVisible(act.hasWings);
      this.hero.root.rotation.set(0, 0, 0);
      this.hero.root.position.set(heroX, heroY, heroZ);
      this.hero.updatePose(act.pose, t, actProgress, emotionalLift);
    }

    this.companion.root.visible = act.hasCompanion;
    if (act.hasCompanion) {
      this.companion.setWingsVisible(false);
      if (act.environment === 'summit-stairs') {
        this.companion.root.position.set(-1.35, heroY - 1.02, heroZ - 2.35);
        this.companion.updatePose('solitude', t * 0.8, actProgress, 0.2);
      } else if (act.environment === 'ocean-cliff') {
        this.companion.root.position.set(1.05 + p * 0.85, 0, -0.4 - p * 1.4);
        this.companion.root.rotation.y = Math.PI * 0.85;
        this.companion.updatePose('walk', t * 0.85, actProgress, 0.2);
      } else {
        this.companion.root.position.set(1.25, 0, heroZ - 1.8 - p * 1.5);
        this.companion.updatePose('solitude', t * 0.8, actProgress, 0.2);
      }
    }

    const lookTarget = new THREE.Vector3(heroX, heroY + 1.25, heroZ + 0.8);
    const camPos = new THREE.Vector3();

    switch (act.camera) {
      case 'side-tracking':
        camPos.set(heroX + 3.6 - p * 0.5, heroY + 1.45, heroZ - 1.5);
        lookTarget.set(heroX, heroY + 1.15, heroZ + 0.6);
        break;
      case 'low-angle-heroic':
        camPos.set(heroX + 1.1 - p * 0.6, heroY + 0.35, heroZ - 3.35 + p * 0.4);
        lookTarget.set(heroX, heroY + 1.75, heroZ + 2.5);
        break;
      case 'closeup-reach':
        camPos.set(heroX - 1.35 + p * 0.45, heroY + 1.25, heroZ - 2.35 + p * 0.35);
        lookTarget.set(heroX + 0.15, heroY + 1.85, heroZ + 2.0);
        break;
      case 'slowmo-fall':
        camPos.set(heroX + 1.8, heroY + 2.1, heroZ - 3.2 - p * 1.2);
        lookTarget.set(heroX, heroY + 1.0, heroZ + 0.5);
        break;
      case 'pullback-solitude':
        camPos.set(heroX - 0.6 * p, heroY + 1.65 + p * 1.4, heroZ - 3.2 - p * 4.2);
        lookTarget.set(heroX, heroY + 1.25, heroZ + 1.5);
        break;
      case 'establishing-wide':
      default:
        camPos.set(heroX + 1.4 - p * 1.2, heroY + 1.6, heroZ - 4.5 + p * 0.7);
        lookTarget.set(heroX, heroY + 1.4, heroZ + 2.2);
        break;
    }

    this.camera.position.copy(camPos);
    this.camera.lookAt(lookTarget);

    // Pass 1: Beauty Render
    this.renderer.render(this.scene, this.camera);
    this.beautyCtx.drawImage(dom, 0, 0, rw, rh);

    // Pass 2: G-Buffer Render (View Normals + Layer-separated Depth)
    const savedBg = this.scene.background;
    const savedFog = this.scene.fog;
    const savedMats: Array<{ mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }> = [];

    try {
      this.scene.background = new THREE.Color(0x000000);
      this.scene.fog = null;
      this.scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh && mesh.visible) {
          savedMats.push({ mesh, mat: mesh.material });
          mesh.material = mesh.userData.isHero ? this.gbufferHeroMat : this.gbufferBgMat;
        }
      });
      this.renderer.render(this.scene, this.camera);
      this.gbufferCtx.drawImage(dom, 0, 0, rw, rh);
    } finally {
      for (const entry of savedMats) {
        entry.mesh.material = entry.mat;
      }
      this.scene.background = savedBg;
      this.scene.fog = savedFog;
    }

    return {
      beautyCanvas: this.canvas,
      gbufferCanvas: this.gbufferCanvas,
    };
  }

  public renderFiligreeFrame(
    width: number,
    height: number,
    artworkId: FiligreeArtworkId,
    time: number,
    progress01: number,
    frame: AudioFrame,
    speed: number,
  ): StoryRenderOutput {
    if (this.disposed) {
      return { beautyCanvas: this.canvas, gbufferCanvas: null };
    }
    const rw = Math.max(320, Math.min(960, Math.round(width * 0.72)));
    const rh = Math.max(200, Math.min(960, Math.round(height * 0.72)));
    if (this.canvas.width !== rw || this.canvas.height !== rh) {
      this.canvas.width = rw;
      this.canvas.height = rh;
    }
    const dom = this.renderer.domElement;
    if (dom.width !== rw || dom.height !== rh) {
      this.renderer.setSize(rw, rh, false);
    }

    const aspect = rw / Math.max(1, rh);
    this.camera.fov = 44;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    this.filigreeStage.updateFrame(
      artworkId,
      this.camera,
      aspect,
      time,
      progress01,
      frame,
      speed,
    );
    this.renderer.render(this.filigreeScene, this.camera);
    this.beautyCtx.drawImage(dom, 0, 0, rw, rh);

    return {
      beautyCanvas: this.canvas,
      gbufferCanvas: null,
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.filigreeStage.dispose();
    this.hero.dispose();
    this.companion.dispose();
    this.environments.dispose();
    this.gbufferHeroMat.dispose();
    this.gbufferBgMat.dispose();
    this.renderer.dispose();
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_lose_context');
    ext?.loseContext();
  }
}
