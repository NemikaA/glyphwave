import * as THREE from 'three';
import type { AudioFrame } from '../audio/types.ts';
import { ArticulatedFigure } from './character.ts';
import { CinemaEnvironments } from './environments.ts';
import type { StoryAct } from './types.ts';

function easeInOut(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export class ThreeStoryRenderer {
  public readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private hero: ArticulatedFigure;
  private companion: ArticulatedFigure;
  private environments: CinemaEnvironments;

  private rimLight: THREE.DirectionalLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;

  private disposed = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 720;
    this.canvas.height = 406;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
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

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 80);

    // 3-Point Studio Backlight + Rim + Fill for strong Acerola ASCII contours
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
  }

  public renderStoryFrame(
    width: number,
    height: number,
    act: StoryAct,
    time: number,
    actProgress: number,
    frame: AudioFrame,
    speed = 1.0,
  ): HTMLCanvasElement {
    if (this.disposed) return this.canvas;

    const rw = Math.max(160, Math.min(720, width & ~1));
    const rh = Math.max(120, Math.min(720, height & ~1));
    if (this.canvas.width !== rw || this.canvas.height !== rh) {
      this.renderer.setSize(rw, rh, false);
    }

    const aspect = rw / Math.max(1, rh);
    // Widen vertical FOV slightly in portrait 9:16 mode so wide wings/arms stay framed
    this.camera.fov = aspect < 0.8 ? 56 : aspect < 1.2 ? 48 : 42;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const t = time * speed;
    const p = easeInOut(actProgress);
    const emotionalLift = Math.max(0, Math.min(1, frame.vocal * 0.55 + frame.energySmooth * 0.45));

    // Subtle emotional light breathing (NOT beat strobe!)
    this.rimLight.intensity = (2.4 + act.sunIntensity * 1.4) * (0.9 + emotionalLift * 0.35);
    this.keyLight.intensity = (1.35 + act.sunIntensity * 0.7) * (0.9 + emotionalLift * 0.25);

    this.environments.update(act.environment, act.weather, t, p, act.sunIntensity);

    // Position Hero & Companion thoughtfully inside each story world
    this.hero.setWingsVisible(act.hasWings);
    this.hero.root.rotation.set(0, 0, 0);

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
        // triumph / solitude at summit apex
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

    this.hero.root.position.set(heroX, heroY, heroZ);
    this.hero.updatePose(act.pose, t, actProgress, emotionalLift);

    // Companion positioning (e.g. rival/past figure left behind on steps or parting on cliff)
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

    // Cinema Camera Shots framing Hero + Environment Landmark
    const lookTarget = new THREE.Vector3(heroX, heroY + 1.25, heroZ + 0.8);
    const camPos = new THREE.Vector3();

    switch (act.camera) {
      case 'side-tracking': {
        camPos.set(heroX + 3.6 - p * 0.5, heroY + 1.45, heroZ - 1.5);
        lookTarget.set(heroX, heroY + 1.15, heroZ + 0.6);
        break;
      }
      case 'low-angle-heroic': {
        // Dramatic low angle looking upward past hero toward sun/summit
        camPos.set(heroX + 1.1 - p * 0.6, heroY + 0.35, heroZ - 3.35 + p * 0.4);
        lookTarget.set(heroX, heroY + 1.75, heroZ + 2.5);
        break;
      }
      case 'closeup-reach': {
        // Framing outstretched hand/head silhouette right against the radiant sun!
        camPos.set(heroX - 1.35 + p * 0.45, heroY + 1.25, heroZ - 2.35 + p * 0.35);
        lookTarget.set(heroX + 0.15, heroY + 1.85, heroZ + 2.0);
        break;
      }
      case 'slowmo-fall': {
        camPos.set(heroX + 1.8, heroY + 2.1, heroZ - 3.2 - p * 1.2);
        lookTarget.set(heroX, heroY + 1.0, heroZ + 0.5);
        break;
      }
      case 'pullback-solitude': {
        camPos.set(heroX - 0.6 * p, heroY + 1.65 + p * 1.4, heroZ - 3.2 - p * 4.2);
        lookTarget.set(heroX, heroY + 1.25, heroZ + 1.5);
        break;
      }
      case 'establishing-wide':
      default: {
        camPos.set(heroX + 1.4 - p * 1.2, heroY + 1.6, heroZ - 4.5 + p * 0.7);
        lookTarget.set(heroX, heroY + 1.4, heroZ + 2.2);
        break;
      }
    }

    this.camera.position.copy(camPos);
    this.camera.lookAt(lookTarget);

    this.renderer.render(this.scene, this.camera);
    return this.canvas;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.hero.dispose();
    this.companion.dispose();
    this.environments.dispose();
    this.renderer.dispose();
    const gl = this.renderer.getContext();
    const ext = gl.getExtension('WEBGL_lose_context');
    ext?.loseContext();
  }
}
