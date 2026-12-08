import type { TransitionType } from '../visuals/grid.ts';

export type EnvironmentId =
  | 'sun-sky'
  | 'summit-stairs'
  | 'rain-bridge'
  | 'ocean-cliff'
  | 'star-void';

export type CharacterPoseId =
  | 'walk'
  | 'climb'
  | 'triumph'
  | 'fly-ascend'
  | 'reach-sun'
  | 'fall'
  | 'solitude'
  | 'drift';

export type CameraShotId =
  | 'establishing-wide'
  | 'side-tracking'
  | 'low-angle-heroic'
  | 'closeup-reach'
  | 'slowmo-fall'
  | 'pullback-solitude';

export type StoryPresetId =
  | 'icarus'
  | 'winner-takes-all'
  | 'midnight-walk'
  | 'ocean-farewell'
  | 'cosmic-odyssey'
  | 'custom';

export type WeatherId = 'none' | 'feathers' | 'embers' | 'rain' | 'stars';

export interface StoryAct {
  id: number;
  startTime: number;
  endTime: number;
  title: string;
  subtitle: string;
  environment: EnvironmentId;
  pose: CharacterPoseId;
  camera: CameraShotId;
  hasWings: boolean;
  hasCompanion: boolean;
  sunIntensity: number;
  weather: WeatherId;
  transition: TransitionType;
  transitionDuration: number;
}

export interface LyricLine {
  startTime: number;
  endTime: number;
  text: string;
}

export interface StoryScript {
  presetId: StoryPresetId;
  title: string;
  prompt: string;
  acts: StoryAct[];
  lyrics: LyricLine[];
}

export interface StoryPresetMeta {
  id: Exclude<StoryPresetId, 'custom'>;
  name: string;
  tagline: string;
}
