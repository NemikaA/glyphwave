import type { AnalyzedTrack, AudioFrame, SectionType } from '../../audio/types.ts';
import type { AsciiGrid } from '../grid.ts';

export type SceneId =
  | 'tunnel'
  | 'raymarch'
  | 'plasma'
  | 'horizon'
  | 'particles'
  | 'mandala'
  | 'matrix'
  | 'reactor';

export interface SceneRenderContext {
  time: number;
  track: AnalyzedTrack;
  frame: AudioFrame;
  seed: number;
  reactivity: number; // 0.4 .. 2.0
  speed: number; // 0.4 .. 2.0
}

export interface AsciiScene {
  id: SceneId;
  name: string;
  tagline: string;
  preferredSections: SectionType[];
  render(grid: AsciiGrid, ctx: SceneRenderContext): void;
}
