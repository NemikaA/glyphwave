import { sampleTrackAt } from '../audio/analyzer.ts';
import type { AnalyzedTrack, SectionType } from '../audio/types.ts';
import {
  blendGrids,
  createAsciiGrid,
  type AsciiGrid,
  type TransitionType,
} from './grid.ts';
import type { AsciiCanvasRenderer } from './renderer.ts';
import { SCENES, type SceneId } from './scenes/index.ts';
import type { CharsetId, ThemeId } from './themes.ts';

export interface SceneCue {
  id: number;
  startTime: number;
  endTime: number;
  sceneId: SceneId;
  sectionType: SectionType;
  transition: TransitionType;
  transitionDuration: number;
}

export type AspectRatioId = '16:9' | '1:1' | '9:16';

export interface StudioVisualConfig {
  mode: 'auto' | 'single';
  lockedSceneId: SceneId;
  themeId: ThemeId;
  charsetId: CharsetId;
  aspectRatio: AspectRatioId;
  densityCols: number;
  reactivity: number;
  speed: number;
  glow: number;
  scanlines: boolean;
  glitch: boolean;
  showHud: boolean;
}

const SECTION_POOLS: Record<SectionType, SceneId[]> = {
  intro: ['plasma', 'horizon', 'mandala'],
  verse: ['horizon', 'tunnel', 'matrix', 'mandala'],
  buildup: ['tunnel', 'matrix', 'reactor'],
  drop: ['raymarch', 'reactor', 'particles', 'tunnel'],
  breakdown: ['mandala', 'plasma', 'horizon'],
  outro: ['horizon', 'particles', 'plasma'],
};

const TRANSITION_ORDER: TransitionType[] = [
  'radial',
  'scanline',
  'dissolve',
  'crossfade',
];

function seededPick(seed: number, step: number): number {
  let h = (seed ^ (step * 2654435761)) >>> 0;
  h = ((h ^ (h >> 16)) * 0x45d9f3b) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

/**
 * Generates a continuous, gap-free storyboard of SceneCues spanning [0, track.duration].
 * Long sections (>10s) are subdivided on 4-bar boundaries for dynamic visual pacing.
 */
export function generateStoryboard(
  track: AnalyzedTrack,
  seed = track.seed,
): SceneCue[] {
  const cues: SceneCue[] = [];
  const barDur = Math.max(1.2, (60 / track.bpm) * 4);
  const splitDur = barDur * 4;

  let cueId = 0;
  let lastScene: SceneId | null = null;

  for (const sec of track.sections) {
    const secDur = sec.endTime - sec.startTime;
    if (secDur <= 0.01) continue;

    // Split long sections on ~4-bar chunks
    const subCount =
      secDur > Math.max(10, splitDur * 1.35)
        ? Math.max(2, Math.round(secDur / splitDur))
        : 1;
    const chunkDur = secDur / subCount;

    for (let s = 0; s < subCount; s++) {
      const startTime = sec.startTime + s * chunkDur;
      const endTime = s === subCount - 1 ? sec.endTime : sec.startTime + (s + 1) * chunkDur;
      const pool = SECTION_POOLS[sec.type] ?? SECTION_POOLS.verse;

      const offset = Math.floor(seededPick(seed, cueId + 1) * pool.length);
      let chosen = pool[offset % pool.length];
      if (chosen === lastScene && pool.length > 1) {
        chosen = pool[(offset + 1) % pool.length];
      }

      const transIdx = Math.floor(seededPick(seed + 77, cueId + 3) * TRANSITION_ORDER.length);
      const transition = cueId === 0 ? 'crossfade' : TRANSITION_ORDER[transIdx];
      const transitionDuration = Math.min(0.85, Math.max(0.25, (endTime - startTime) * 0.22));

      cues.push({
        id: cueId++,
        startTime,
        endTime,
        sceneId: chosen,
        sectionType: sec.type,
        transition,
        transitionDuration,
      });

      lastScene = chosen;
    }
  }

  if (cues.length === 0) {
    cues.push({
      id: 0,
      startTime: 0,
      endTime: Math.max(0.1, track.duration),
      sceneId: 'raymarch',
      sectionType: 'drop',
      transition: 'crossfade',
      transitionDuration: 0.4,
    });
  } else {
    cues[0].startTime = 0;
    cues[cues.length - 1].endTime = track.duration;
  }

  return cues;
}

export function computeGridDimensions(
  aspectRatio: AspectRatioId,
  densityCols: number,
): { cols: number; rows: number } {
  const cols = Math.max(32, Math.min(180, Math.round(densityCols)));
  // Character cells are roughly ~1:1.9 (width:height), so rows scale accordingly
  const ratioNum =
    aspectRatio === '16:9' ? 9 / 16 : aspectRatio === '1:1' ? 1 : 16 / 9;
  const rows = Math.max(18, Math.round((cols * ratioNum) / 1.9));
  return { cols, rows };
}

export class VideoFrameCompositor {
  private gridA: AsciiGrid | null = null;
  private gridB: AsciiGrid | null = null;
  private gridOut: AsciiGrid | null = null;

  private ensureGrids(cols: number, rows: number): void {
    if (!this.gridA || this.gridA.cols !== cols || this.gridA.rows !== rows) {
      this.gridA = createAsciiGrid(cols, rows);
      this.gridB = createAsciiGrid(cols, rows);
      this.gridOut = createAsciiGrid(cols, rows);
    }
  }

  public getCueAt(cues: SceneCue[], time: number): { cue: SceneCue; prevCue: SceneCue | null; index: number } {
    if (cues.length === 0) {
      return {
        cue: {
          id: 0,
          startTime: 0,
          endTime: 10,
          sceneId: 'plasma',
          sectionType: 'intro',
          transition: 'crossfade',
          transitionDuration: 0.4,
        },
        prevCue: null,
        index: 0,
      };
    }

    for (let i = 0; i < cues.length; i++) {
      const c = cues[i];
      if (time >= c.startTime && (time < c.endTime || i === cues.length - 1)) {
        return { cue: c, prevCue: i > 0 ? cues[i - 1] : null, index: i };
      }
    }
    const lastIdx = cues.length - 1;
    return { cue: cues[lastIdx], prevCue: lastIdx > 0 ? cues[lastIdx - 1] : null, index: lastIdx };
  }

  public renderFrame(params: {
    targetCtx: CanvasRenderingContext2D;
    width: number;
    height: number;
    track: AnalyzedTrack;
    cues: SceneCue[];
    time: number;
    config: StudioVisualConfig;
    renderer: AsciiCanvasRenderer;
  }): SceneCue {
    const { targetCtx, width, height, track, cues, time, config, renderer } = params;
    const { cols, rows } = computeGridDimensions(config.aspectRatio, config.densityCols);
    this.ensureGrids(cols, rows);

    const gridA = this.gridA!;
    const gridB = this.gridB!;
    const gridOut = this.gridOut!;

    const frame = sampleTrackAt(track, time);
    const { cue, prevCue } = this.getCueAt(cues, time);

    let activeSceneId: SceneId = cue.sceneId;
    let finalGrid = gridA;

    if (config.mode === 'single') {
      activeSceneId = config.lockedSceneId;
      SCENES[activeSceneId].render(gridA, {
        time,
        track,
        frame,
        seed: track.seed,
        reactivity: config.reactivity,
        speed: config.speed,
      });
    } else {
      const elapsedInCue = time - cue.startTime;
      const inTransition =
        prevCue !== null &&
        prevCue.sceneId !== cue.sceneId &&
        elapsedInCue >= 0 &&
        elapsedInCue < cue.transitionDuration;

      if (inTransition && prevCue) {
        const tNorm = elapsedInCue / Math.max(0.05, cue.transitionDuration);
        SCENES[prevCue.sceneId].render(gridA, {
          time,
          track,
          frame,
          seed: track.seed,
          reactivity: config.reactivity,
          speed: config.speed,
        });
        SCENES[cue.sceneId].render(gridB, {
          time,
          track,
          frame,
          seed: track.seed,
          reactivity: config.reactivity,
          speed: config.speed,
        });
        blendGrids(gridA, gridB, tNorm, cue.transition, gridOut);
        finalGrid = gridOut;
      } else {
        SCENES[cue.sceneId].render(gridA, {
          time,
          track,
          frame,
          seed: track.seed,
          reactivity: config.reactivity,
          speed: config.speed,
        });
      }
    }

    renderer.render(targetCtx, width, height, finalGrid, frame, {
      themeId: config.themeId,
      charsetId: config.charsetId,
      glow: config.glow,
      scanlines: config.scanlines,
      glitch: config.glitch,
      showHud: config.showHud,
      trackName: track.name,
      bpm: track.bpm,
      sceneName: SCENES[activeSceneId].name,
    });

    return cue;
  }
}
