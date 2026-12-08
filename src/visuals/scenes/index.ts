import { horizonScene } from './horizon.ts';
import { mandalaScene } from './mandala.ts';
import { matrixScene } from './matrix.ts';
import { particlesScene } from './particles.ts';
import { plasmaScene } from './plasma.ts';
import { raymarchScene } from './raymarch.ts';
import { reactorScene } from './reactor.ts';
import { tunnelScene } from './tunnel.ts';
import type { AsciiScene, SceneId } from './types.ts';

export const SCENES: Record<SceneId, AsciiScene> = {
  tunnel: tunnelScene,
  raymarch: raymarchScene,
  plasma: plasmaScene,
  horizon: horizonScene,
  particles: particlesScene,
  mandala: mandalaScene,
  matrix: matrixScene,
  reactor: reactorScene,
};

export const SCENE_LIST: AsciiScene[] = [
  plasmaScene,
  horizonScene,
  tunnelScene,
  raymarchScene,
  reactorScene,
  particlesScene,
  mandalaScene,
  matrixScene,
];

export type { AsciiScene, SceneId, SceneRenderContext } from './types.ts';
