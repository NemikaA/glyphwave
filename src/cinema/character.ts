import * as THREE from 'three';
import type { CharacterPoseId } from './types.ts';

interface WingRig {
  root: THREE.Group;
  outer: THREE.Group;
  feathers: THREE.Mesh[];
  side: 1 | -1;
}

interface LimbRig {
  upper: THREE.Group;
  lower: THREE.Group;
}

/**
 * Injects deterministic 3D object-space anchored stipple shading into MeshStandardMaterial
 * so mid-tone dot texture moves rigidly with the character's limbs (IFAKA/Garcia et al.)
 * instead of swimming across screen pixels.
 */
function createStippledHeroMaterial(
  colorHex: number,
  roughness: number,
  metalness: number,
  emissiveHex = 0x000000,
  doubleSide = false,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness,
    metalness,
    emissive: new THREE.Color(emissiveHex),
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vObjPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vObjPos = position;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vObjPos;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
float lumStipple = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
if (lumStipple > 0.12 && lumStipple < 0.72) {
  vec3 cell3 = floor(vObjPos * 14.0);
  float h3 = fract(sin(dot(cell3, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float stippleMask = smoothstep(0.35, 0.85, h3);
  gl_FragColor.rgb *= mix(0.76, 1.12, stippleMask);
}
#include <dithering_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `stipple-${colorHex}-${doubleSide ? '2s' : '1s'}`;
  return mat;
}

export class ArticulatedFigure {
  public readonly root: THREE.Group;
  private pelvis: THREE.Group;
  private torso: THREE.Group;
  private headGroup: THREE.Group;
  private capePanels: THREE.Mesh[] = [];

  private leftArm: LimbRig;
  private rightArm: LimbRig;
  private leftLeg: LimbRig;
  private rightLeg: LimbRig;

  private wingsGroup: THREE.Group;
  private leftWing: WingRig;
  private rightWing: WingRig;

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor(isCompanion = false) {
    this.root = new THREE.Group();

    const bodyMat = createStippledHeroMaterial(
      isCompanion ? 0x6b7280 : 0xe4e8f0,
      isCompanion ? 0.65 : 0.36,
      isCompanion ? 0.1 : 0.25,
    );
    const wingMat = createStippledHeroMaterial(0xf4f5f8, 0.42, 0.15, 0x141820);
    const capeMat = createStippledHeroMaterial(
      isCompanion ? 0x4b5563 : 0xcbd5e1,
      0.55,
      0.12,
      0x000000,
      true,
    );
    this.materials.push(bodyMat, wingMat, capeMat);

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geometries.push(g);
      return g;
    };

    this.pelvis = new THREE.Group();
    this.pelvis.position.set(0, 1.02, 0);
    this.root.add(this.pelvis);

    const pelvisMesh = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.155, 16, 12)),
      bodyMat,
    );
    pelvisMesh.scale.set(1.15, 0.85, 0.82);
    this.pelvis.add(pelvisMesh);

    this.torso = new THREE.Group();
    this.torso.position.set(0, 0.08, 0);
    this.pelvis.add(this.torso);

    const torsoPts = [
      new THREE.Vector2(0.13, 0.0),
      new THREE.Vector2(0.145, 0.16),
      new THREE.Vector2(0.21, 0.42),
      new THREE.Vector2(0.245, 0.58),
      new THREE.Vector2(0.11, 0.66),
      new THREE.Vector2(0.0, 0.67),
    ];
    const torsoGeo = trackGeo(new THREE.LatheGeometry(torsoPts, 18));
    const torsoMesh = new THREE.Mesh(torsoGeo, bodyMat);
    torsoMesh.scale.set(1.12, 1.0, 0.72);
    this.torso.add(torsoMesh);

    const shoulderGeo = trackGeo(new THREE.SphereGeometry(0.105, 12, 10));
    const lShPad = new THREE.Mesh(shoulderGeo, bodyMat);
    lShPad.position.set(-0.24, 0.56, 0);
    const rShPad = new THREE.Mesh(shoulderGeo, bodyMat);
    rShPad.position.set(0.24, 0.56, 0);
    this.torso.add(lShPad, rShPad);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.69, 0);
    this.torso.add(this.headGroup);

    const neckMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.068, 0.082, 0.13, 12)),
      bodyMat,
    );
    neckMesh.position.set(0, 0.05, 0);
    this.headGroup.add(neckMesh);

    const headMesh = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.145, 18, 14)),
      bodyMat,
    );
    headMesh.scale.set(0.88, 1.12, 0.96);
    headMesh.position.set(0, 0.22, 0.015);
    this.headGroup.add(headMesh);

    const stripGeo = trackGeo(new THREE.PlaneGeometry(0.46, 0.92, 2, 6));
    stripGeo.translate(0, -0.46, 0);
    for (let s = 0; s < 3; s++) {
      const strip = new THREE.Mesh(stripGeo, capeMat);
      strip.position.set((s - 1) * 0.14, 0.57, -0.13);
      strip.rotation.x = 0.14;
      this.torso.add(strip);
      this.capePanels.push(strip);
    }

    this.leftArm = this.createLimb(0.36, 0.34, 0.068, 0.054, bodyMat, trackGeo, true);
    this.leftArm.upper.position.set(-0.26, 0.56, 0);
    this.torso.add(this.leftArm.upper);

    this.rightArm = this.createLimb(0.36, 0.34, 0.068, 0.054, bodyMat, trackGeo, true);
    this.rightArm.upper.position.set(0.26, 0.56, 0);
    this.torso.add(this.rightArm.upper);

    this.leftLeg = this.createLimb(0.47, 0.47, 0.095, 0.072, bodyMat, trackGeo, false);
    this.leftLeg.upper.position.set(-0.12, -0.04, 0);
    this.pelvis.add(this.leftLeg.upper);

    this.rightLeg = this.createLimb(0.47, 0.47, 0.095, 0.072, bodyMat, trackGeo, false);
    this.rightLeg.upper.position.set(0.12, -0.04, 0);
    this.pelvis.add(this.rightLeg.upper);

    this.wingsGroup = new THREE.Group();
    this.wingsGroup.position.set(0, 0.5, -0.14);
    this.torso.add(this.wingsGroup);

    this.leftWing = this.createWing(-1, wingMat, trackGeo);
    this.rightWing = this.createWing(1, wingMat, trackGeo);
    this.wingsGroup.add(this.leftWing.root, this.rightWing.root);
    this.wingsGroup.visible = false;

    // Tag every mesh for G-Buffer foreground/hero separation
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.userData.isHero = true;
      }
    });
  }

  private createLimb(
    upperLen: number,
    lowerLen: number,
    upperRad: number,
    lowerRad: number,
    mat: THREE.Material,
    trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
    isArm: boolean,
  ): LimbRig {
    const upper = new THREE.Group();
    const uMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(upperRad, upperRad * 0.85, upperLen, 12)),
      mat,
    );
    uMesh.position.y = -upperLen * 0.5;
    upper.add(uMesh);

    const joint = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(upperRad * 0.9, 10, 8)),
      mat,
    );
    joint.position.y = -upperLen;
    upper.add(joint);

    const lower = new THREE.Group();
    lower.position.y = -upperLen;
    upper.add(lower);

    const lMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(lowerRad, lowerRad * 0.72, lowerLen, 12)),
      mat,
    );
    lMesh.position.y = -lowerLen * 0.5;
    lower.add(lMesh);

    if (isArm) {
      const hand = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(lowerRad * 1.1, 10, 8)),
        mat,
      );
      hand.scale.set(0.85, 1.35, 0.55);
      hand.position.y = -lowerLen - 0.04;
      lower.add(hand);
    } else {
      const foot = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.11, 0.075, 0.24)),
        mat,
      );
      foot.position.set(0, -lowerLen - 0.025, 0.055);
      lower.add(foot);
    }

    return { upper, lower };
  }

  private createWing(
    side: 1 | -1,
    mat: THREE.Material,
    trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  ): WingRig {
    const root = new THREE.Group();
    root.position.set(side * 0.14, 0, 0);

    const innerSpar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.85, 0.07, 0.07)),
      mat,
    );
    innerSpar.position.set(side * 0.42, 0.05, 0);
    innerSpar.rotation.z = side * 0.15;
    root.add(innerSpar);

    const outer = new THREE.Group();
    outer.position.set(side * 0.82, 0.12, 0);
    root.add(outer);

    const outerSpar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.95, 0.055, 0.055)),
      mat,
    );
    outerSpar.position.set(side * 0.46, -0.02, 0);
    outerSpar.rotation.z = -side * 0.08;
    outer.add(outerSpar);

    const feathers: THREE.Mesh[] = [];
    const featherGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.88, 6));
    featherGeo.scale(1.0, 1.0, 0.25);
    featherGeo.rotateZ(Math.PI);
    featherGeo.translate(0, -0.44, 0);

    for (let i = 0; i < 6; i++) {
      const f = new THREE.Mesh(featherGeo, mat);
      const frac = i / 5;
      f.position.set(side * (0.12 + frac * 0.68), 0.03 + frac * 0.08, -0.01);
      f.rotation.z = -side * (0.08 + frac * 0.25);
      f.scale.setScalar(0.88 + frac * 0.26);
      root.add(f);
      feathers.push(f);
    }

    for (let i = 0; i < 6; i++) {
      const f = new THREE.Mesh(featherGeo, mat);
      const frac = i / 5;
      f.position.set(side * (0.08 + frac * 0.86), 0.0 - frac * 0.06, -0.01);
      f.rotation.z = -side * (0.35 + frac * 0.68);
      f.scale.setScalar(1.15 - frac * 0.22);
      outer.add(f);
      feathers.push(f);
    }

    return { root, outer, feathers, side };
  }

  public setWingsVisible(visible: boolean): void {
    this.wingsGroup.visible = visible;
  }

  public resetPose(): void {
    this.pelvis.position.set(0, 1.02, 0);
    this.pelvis.rotation.set(0, 0, 0);
    this.torso.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);
    this.leftArm.upper.rotation.set(0, 0, 0.12);
    this.leftArm.lower.rotation.set(-0.15, 0, 0);
    this.rightArm.upper.rotation.set(0, 0, -0.12);
    this.rightArm.lower.rotation.set(-0.15, 0, 0);
    this.leftLeg.upper.rotation.set(0, 0, 0);
    this.leftLeg.lower.rotation.set(0, 0, 0);
    this.rightLeg.upper.rotation.set(0, 0, 0);
    this.rightLeg.lower.rotation.set(0, 0, 0);
  }

  public updatePose(
    pose: CharacterPoseId,
    t: number,
    actProgress: number,
    emotionalLift: number,
  ): void {
    this.resetPose();
    const p = Math.max(0, Math.min(1, actProgress));

    for (let i = 0; i < this.capePanels.length; i++) {
      const cp = this.capePanels[i];
      cp.rotation.x =
        0.16 +
        emotionalLift * 0.28 +
        Math.sin(t * 2.6 + i * 0.9) * (0.1 + emotionalLift * 0.14);
      cp.rotation.z = Math.sin(t * 1.9 + i * 1.3) * 0.08;
    }

    switch (pose) {
      case 'walk': {
        const stride = t * 3.4;
        const s = Math.sin(stride);
        const c = Math.cos(stride);
        this.pelvis.position.y = 1.02 + Math.abs(c) * 0.055;
        this.pelvis.rotation.y = s * 0.08;
        this.torso.rotation.x = 0.08;
        this.torso.rotation.y = -s * 0.12;
        this.headGroup.rotation.x = -0.05;

        this.leftLeg.upper.rotation.x = s * 0.58;
        this.leftLeg.lower.rotation.x = Math.max(0, -c * 0.65);
        this.rightLeg.upper.rotation.x = -s * 0.58;
        this.rightLeg.lower.rotation.x = Math.max(0, c * 0.65);

        this.leftArm.upper.rotation.set(-s * 0.45, 0, 0.14);
        this.leftArm.lower.rotation.x = -0.35 - Math.max(0, s * 0.25);
        this.rightArm.upper.rotation.set(s * 0.45, 0, -0.14);
        this.rightArm.lower.rotation.x = -0.35 - Math.max(0, -s * 0.25);
        break;
      }

      case 'climb': {
        const step = t * 3.1;
        const s = Math.sin(step);
        const c = Math.cos(step);
        this.pelvis.position.y = 1.04 + Math.abs(c) * 0.09;
        this.torso.rotation.x = 0.24;
        this.torso.rotation.y = -s * 0.14;
        this.headGroup.rotation.x = -0.22;

        this.leftLeg.upper.rotation.x = -0.35 + s * 0.68;
        this.leftLeg.lower.rotation.x = 0.35 + Math.max(0, -s * 0.7);
        this.rightLeg.upper.rotation.x = -0.35 - s * 0.68;
        this.rightLeg.lower.rotation.x = 0.35 + Math.max(0, s * 0.7);

        this.leftArm.upper.rotation.set(-0.2 - s * 0.55, 0, 0.18);
        this.leftArm.lower.rotation.x = -0.65;
        this.rightArm.upper.rotation.set(-0.2 + s * 0.55, 0, -0.18);
        this.rightArm.lower.rotation.x = -0.65;
        break;
      }

      case 'triumph': {
        const rise = Math.min(1, p * 1.4);
        const breathe = Math.sin(t * 1.8) * 0.03;
        this.torso.rotation.x = -0.1 * rise;
        this.headGroup.rotation.x = -0.26 * rise + breathe;

        this.leftArm.upper.rotation.set(-0.4 - rise * 2.15, 0, 0.35 + rise * 0.25);
        this.leftArm.lower.rotation.x = -0.25 + rise * 0.15;
        this.rightArm.upper.rotation.set(-0.4 - rise * 2.15, 0, -0.35 - rise * 0.25);
        this.rightArm.lower.rotation.x = -0.25 + rise * 0.15;
        break;
      }

      case 'fly-ascend': {
        const flap = Math.sin(t * 2.35);
        this.pelvis.position.y = 1.15 + Math.sin(t * 2.35 - 0.5) * 0.14;
        this.torso.rotation.x = 0.28 + emotionalLift * 0.12;
        this.headGroup.rotation.x = -0.34;

        this.leftLeg.upper.rotation.x = 0.25 + Math.sin(t * 1.8) * 0.1;
        this.leftLeg.lower.rotation.x = 0.22;
        this.rightLeg.upper.rotation.x = 0.35 - Math.sin(t * 1.8) * 0.1;
        this.rightLeg.lower.rotation.x = 0.28;

        this.leftArm.upper.rotation.set(0.35, 0, 0.42 + flap * 0.18);
        this.rightArm.upper.rotation.set(0.35, 0, -0.42 - flap * 0.18);

        this.updateWings(flap, 0.85, false);
        break;
      }

      case 'reach-sun': {
        const strain = Math.sin(t * 4.4);
        const reachAmt = 0.72 + p * 0.28;
        this.pelvis.position.y = 1.18 + Math.sin(t * 2.2) * 0.08;
        this.torso.rotation.x = 0.18;
        this.torso.rotation.y = -0.22;
        this.headGroup.rotation.x = -0.48;

        this.rightArm.upper.rotation.set(-2.55 * reachAmt, 0, -0.18);
        this.rightArm.lower.rotation.x = -0.06;
        this.leftArm.upper.rotation.set(0.55, 0, 0.48);
        this.leftArm.lower.rotation.x = -0.35;

        this.leftLeg.upper.rotation.x = 0.22;
        this.leftLeg.lower.rotation.x = 0.3;
        this.rightLeg.upper.rotation.x = 0.42;
        this.rightLeg.lower.rotation.x = 0.18;

        this.updateWings(strain, 0.65 + p * 0.35, false);
        break;
      }

      case 'fall': {
        const tumble = Math.sin(t * 1.1) * 0.14;
        this.pelvis.position.y = 1.05;
        this.pelvis.rotation.x = -0.78 - p * 0.32 + tumble;
        this.torso.rotation.x = -0.24;
        this.headGroup.rotation.x = -0.42;

        this.leftArm.upper.rotation.set(-2.1 + Math.sin(t * 2.8) * 0.2, 0, 0.45);
        this.leftArm.lower.rotation.x = -0.35;
        this.rightArm.upper.rotation.set(-2.35 + Math.cos(t * 2.6) * 0.2, 0, -0.38);
        this.rightArm.lower.rotation.x = -0.25;

        this.leftLeg.upper.rotation.x = -0.35 + Math.sin(t * 2.1) * 0.16;
        this.leftLeg.lower.rotation.x = 0.55;
        this.rightLeg.upper.rotation.x = -0.15 - Math.sin(t * 2.1) * 0.16;
        this.rightLeg.lower.rotation.x = 0.42;

        this.updateWings(Math.sin(t * 5.2), 0.4, true);
        break;
      }

      case 'drift': {
        this.pelvis.position.y = 1.12 + Math.sin(t * 1.2) * 0.12;
        this.pelvis.rotation.x = -0.22 + Math.sin(t * 0.7) * 0.12;
        this.pelvis.rotation.z = Math.cos(t * 0.6) * 0.1;
        this.headGroup.rotation.x = -0.2;
        this.leftArm.upper.rotation.set(-0.7 + Math.sin(t * 1.1) * 0.18, 0, 0.55);
        this.rightArm.upper.rotation.set(-0.9 + Math.cos(t * 1.0) * 0.18, 0, -0.55);
        this.leftLeg.upper.rotation.x = 0.22;
        this.leftLeg.lower.rotation.x = 0.28;
        this.rightLeg.upper.rotation.x = -0.12;
        this.rightLeg.lower.rotation.x = 0.32;
        break;
      }

      case 'solitude':
      default: {
        const breathe = Math.sin(t * 1.6) * 0.025;
        this.torso.rotation.x = breathe;
        this.headGroup.rotation.x = -0.08 + breathe * 0.5;
        this.headGroup.rotation.y = Math.sin(t * 0.55) * 0.12;
        this.leftArm.upper.rotation.set(0.06, 0, 0.14);
        this.rightArm.upper.rotation.set(0.06, 0, -0.14);
        this.updateWings(Math.sin(t * 1.1) * 0.25, 0.35, false);
        break;
      }
    }
  }

  private updateWings(flap: number, spanScale: number, broken: boolean): void {
    const wings = [this.leftWing, this.rightWing];
    for (const w of wings) {
      if (broken) {
        w.root.rotation.set(-0.35, -w.side * 0.45, w.side * (0.72 + flap * 0.24));
        w.outer.rotation.z = -w.side * (0.58 + flap * 0.35);
      } else {
        const ySweep = -w.side * (0.28 + (1 - spanScale) * 0.25);
        const zFlap = w.side * (0.18 + flap * 0.42 * spanScale);
        w.root.rotation.set(0.1, ySweep, zFlap);
        w.outer.rotation.z = w.side * (flap * 0.38 - 0.12);
      }
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
