import { sampleTrackAt } from '../audio/analyzer.ts';
import type { AnalyzedTrack, MoodProfile, SectionType } from '../audio/types.ts';
import type { MediaSourceController } from '../cinema/mediaEngine.ts';
import { FILIGREE_ARTWORKS, type FiligreeArtworkId } from '../cinema/filigreeArtworks.ts';
import type { ThreeStoryRenderer } from '../cinema/storyRenderer.ts';
import type { StoryAct, StoryPresetId, StoryScript } from '../cinema/types.ts';
import { CINEMA_SCENES, type CinemaSceneId } from '../engine/shaders/scenes.ts';
import type {
  AsciiRenderMode,
  LayerStyleId,
  WebGLAsciiEngine,
} from '../engine/webglPipeline.ts';
import type { TransitionType } from './grid.ts';
import type { CharsetId, ThemeId } from './themes.ts';

export type SceneId = CinemaSceneId;

export interface SceneCue {
  id: number;
  startTime: number;
  endTime: number;
  sceneId: SceneId;
  sectionType: SectionType;
  transition: TransitionType;
  transitionDuration: number;
}

export type AspectRatioId = '16:9' | '4:5' | '1:1' | '9:16';

export interface StudioVisualConfig {
  engineMode: 'filigree' | 'story' | 'media' | 'abstract';
  filigreeId: FiligreeArtworkId;
  storyPreset: StoryPresetId;
  storyPrompt: string;
  lyricsText: string;
  showSubtitles: boolean;
  mode: 'auto' | 'single';
  lockedSceneId: SceneId;
  themeId: ThemeId;
  charsetId: CharsetId;
  asciiMode: AsciiRenderMode;
  layerStyle: LayerStyleId;
  stability: number;
  dualTone: number;
  aspectRatio: AspectRatioId;
  densityCols: number;
  contrast: number;
  edgeDetail: number;
  trails: number;
  grain: number;
  reactivity: number;
  speed: number;
  glow: number;
  scanlines: boolean;
  glitch: boolean;
  showHud: boolean;
}

const SECTION_POOLS_BY_MOOD: Record<
  MoodProfile,
  Record<SectionType, SceneId[]>
> = {
  atmospheric: {
    intro: ['ribbon', 'bloom', 'topography'],
    verse: ['ribbon', 'chrome', 'topography', 'bloom'],
    buildup: ['monolith', 'singularity', 'ribbon'],
    drop: ['chrome', 'singularity', 'bloom', 'cathedral'],
    breakdown: ['ribbon', 'bloom', 'topography'],
    outro: ['ribbon', 'topography', 'bloom'],
  },
  groove: {
    intro: ['topography', 'ribbon', 'chrome'],
    verse: ['chrome', 'ribbon', 'topography', 'monolith'],
    buildup: ['monolith', 'origami', 'singularity'],
    drop: ['chrome', 'origami', 'singularity', 'monolith'],
    breakdown: ['ribbon', 'bloom', 'topography'],
    outro: ['topography', 'ribbon', 'bloom'],
  },
  cinematic: {
    intro: ['topography', 'monolith', 'ribbon'],
    verse: ['monolith', 'chrome', 'topography'],
    buildup: ['cathedral', 'singularity', 'monolith'],
    drop: ['cathedral', 'singularity', 'origami', 'chrome'],
    breakdown: ['bloom', 'ribbon', 'topography'],
    outro: ['topography', 'singularity', 'ribbon'],
  },
  energetic: {
    intro: ['topography', 'monolith', 'origami'],
    verse: ['monolith', 'chrome', 'origami', 'cathedral'],
    buildup: ['cathedral', 'origami', 'singularity'],
    drop: ['cathedral', 'origami', 'singularity', 'chrome'],
    breakdown: ['ribbon', 'bloom', 'chrome'],
    outro: ['topography', 'ribbon', 'singularity'],
  },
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

export function generateStoryboard(
  track: AnalyzedTrack,
  seed = track.seed,
): SceneCue[] {
  const cues: SceneCue[] = [];
  const barDur = Math.max(1.2, (60 / track.bpm) * 4);
  const splitDur = barDur * 4;
  const moodPools = SECTION_POOLS_BY_MOOD[track.mood] ?? SECTION_POOLS_BY_MOOD.groove;

  let cueId = 0;
  let lastScene: SceneId | null = null;

  for (const sec of track.sections) {
    const secDur = sec.endTime - sec.startTime;
    if (secDur <= 0.01) continue;

    const subCount =
      secDur > Math.max(10, splitDur * 1.35)
        ? Math.max(2, Math.round(secDur / splitDur))
        : 1;
    const chunkDur = secDur / subCount;

    for (let s = 0; s < subCount; s++) {
      const startTime = sec.startTime + s * chunkDur;
      const endTime = s === subCount - 1 ? sec.endTime : sec.startTime + (s + 1) * chunkDur;
      const pool = moodPools[sec.type] ?? moodPools.verse;

      const offset = Math.floor(seededPick(seed, cueId + 1) * pool.length);
      let chosen = pool[offset % pool.length];
      if (chosen === lastScene && pool.length > 1) {
        chosen = pool[(offset + 1) % pool.length];
      }

      const transIdx = Math.floor(seededPick(seed + 77, cueId + 3) * TRANSITION_ORDER.length);
      const transition = cueId === 0 ? 'crossfade' : TRANSITION_ORDER[transIdx];
      const transitionDuration = Math.min(0.95, Math.max(0.3, (endTime - startTime) * 0.22));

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
      sceneId: 'chrome',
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
  width?: number,
  height?: number,
): { cols: number; rows: number } {
  const cols = Math.max(40, Math.min(220, Math.round(densityCols)));
  const frameRatio =
    width && height && width > 0
      ? height / width
      : aspectRatio === '16:9'
        ? 9 / 16
        : aspectRatio === '4:5'
          ? 5 / 4
          : aspectRatio === '1:1'
            ? 1
            : 16 / 9;
  const rows = Math.max(20, Math.round(cols * frameRatio * 0.6));
  return { cols, rows };
}

export interface RenderedFrameMeta {
  activeId: number;
  label: string;
  sectionTag: string;
}

export class VideoFrameCompositor {
  private holdCanvas: HTMLCanvasElement | null = null;
  private holdCtx: CanvasRenderingContext2D | null = null;

  public getCueAt(
    cues: SceneCue[],
    time: number,
  ): { cue: SceneCue; prevCue: SceneCue | null; index: number } {
    if (cues.length === 0) {
      return {
        cue: {
          id: 0,
          startTime: 0,
          endTime: 10,
          sceneId: 'chrome',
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

  public getActAt(
    acts: StoryAct[],
    time: number,
  ): { act: StoryAct; prevAct: StoryAct | null } {
    if (acts.length === 0) {
      return {
        act: {
          id: 0,
          startTime: 0,
          endTime: 10,
          title: 'ACT I',
          subtitle: '',
          environment: 'sun-sky',
          pose: 'fly-ascend',
          camera: 'low-angle-heroic',
          hasWings: true,
          hasCompanion: false,
          sunIntensity: 0.85,
          weather: 'feathers',
          transition: 'crossfade',
          transitionDuration: 0.5,
        },
        prevAct: null,
      };
    }
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      if (time >= a.startTime && (time < a.endTime || i === acts.length - 1)) {
        return { act: a, prevAct: i > 0 ? acts[i - 1] : null };
      }
    }
    const lastIdx = acts.length - 1;
    return { act: acts[lastIdx], prevAct: lastIdx > 0 ? acts[lastIdx - 1] : null };
  }

  private getActiveSubtitle(
    script: StoryScript | null | undefined,
    actSubtitle: string | null,
    time: number,
  ): string | null {
    if (script && script.lyrics.length > 0) {
      for (const line of script.lyrics) {
        if (time >= line.startTime && time <= line.endTime) {
          return line.text;
        }
      }
      return null;
    }
    return actSubtitle || null;
  }

  private copyToHoldCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
    if (!this.holdCanvas) {
      this.holdCanvas = document.createElement('canvas');
      this.holdCtx = this.holdCanvas.getContext('2d', { alpha: false })!;
    }
    if (this.holdCanvas.width !== src.width || this.holdCanvas.height !== src.height) {
      this.holdCanvas.width = src.width;
      this.holdCanvas.height = src.height;
    }
    this.holdCtx!.drawImage(src, 0, 0);
    return this.holdCanvas;
  }

  public renderFrame(params: {
    targetCtx: CanvasRenderingContext2D;
    width: number;
    height: number;
    track: AnalyzedTrack;
    cues: SceneCue[];
    storyScript?: StoryScript | null;
    storyRenderer?: ThreeStoryRenderer | null;
    mediaSource?: MediaSourceController | null;
    isPlaying?: boolean;
    time: number;
    config: StudioVisualConfig;
    engine: WebGLAsciiEngine;
  }): RenderedFrameMeta {
    const {
      targetCtx,
      width,
      height,
      track,
      cues,
      storyScript,
      storyRenderer,
      mediaSource,
      isPlaying,
      time,
      config,
      engine,
    } = params;
    const { cols, rows } = computeGridDimensions(
      config.aspectRatio,
      config.densityCols,
      width,
      height,
    );

    const frame = sampleTrackAt(track, time);
    const sceneW = Math.max(200, Math.min(960, cols * 4));
    const sceneH = Math.max(120, Math.min(960, rows * 6));

    // Mode 0: True-Color Filigree Artwork Engine (@heidi.ascii / @dwcminh.ascii aesthetic)
    if (config.engineMode === 'filigree' && storyRenderer) {
      const progress01 = time / Math.max(0.01, track.duration);
      const filigreeOut = storyRenderer.renderFiligreeFrame(
        sceneW,
        sceneH,
        config.filigreeId,
        time,
        progress01,
        frame,
        config.speed,
      );

      engine.renderFromExternalCanvas({
        width,
        height,
        cols,
        rows,
        time,
        frame,
        sourceCanvasA: filigreeOut.beautyCanvas,
        gbufferCanvas: filigreeOut.gbufferCanvas,
        themeId: config.themeId,
        charsetId: config.charsetId,
        asciiMode: config.asciiMode,
        layerStyle: config.layerStyle,
        stability: config.stability,
        dualTone: config.dualTone,
        contrast: config.contrast,
        edgeDetail: config.edgeDetail,
        trails: config.trails,
        glow: config.glow,
        grain: config.grain,
        scanlines: config.scanlines,
        glitch: config.glitch,
      });

      const meta = FILIGREE_ARTWORKS[config.filigreeId];
      const subtitle = config.showSubtitles
        ? this.getActiveSubtitle(storyScript, null, time)
        : null;

      engine.drawCompositeTo2D(targetCtx, width, height, {
        showHud: config.showHud,
        themeId: config.themeId,
        trackName: track.name,
        bpm: track.bpm,
        mood: track.mood,
        sceneName: meta.name,
        progress01,
        subtitle,
      });

      return {
        activeId: 0,
        label: meta.name,
        sectionTag: 'FILIGREE',
      };
    }

    // Mode 1: 3D Narrative Story Cinema (with G-Buffer Depth/Normal Layering!)
    if (config.engineMode === 'story' && storyRenderer && storyScript) {
      const { act, prevAct } = this.getActAt(storyScript.acts, time);
      const actDur = Math.max(0.1, act.endTime - act.startTime);
      const actProgress = Math.max(0, Math.min(1, (time - act.startTime) / actDur));
      const elapsedInAct = time - act.startTime;

      const inTransition =
        prevAct !== null &&
        elapsedInAct >= 0 &&
        elapsedInAct < act.transitionDuration;

      let sourceCanvasA: HTMLCanvasElement;
      let sourceCanvasB: HTMLCanvasElement | null = null;
      let gbufferCanvas: HTMLCanvasElement | null = null;
      let transProgress = 1;

      if (inTransition && prevAct) {
        const prevDur = Math.max(0.1, prevAct.endTime - prevAct.startTime);
        const prevOut = storyRenderer.renderStoryFrame(
          sceneW,
          sceneH,
          prevAct,
          time,
          Math.max(0, Math.min(1, (time - prevAct.startTime) / prevDur)),
          frame,
          config.speed,
        );
        sourceCanvasA = this.copyToHoldCanvas(prevOut.beautyCanvas);
        const curOut = storyRenderer.renderStoryFrame(
          sceneW,
          sceneH,
          act,
          time,
          actProgress,
          frame,
          config.speed,
        );
        sourceCanvasB = curOut.beautyCanvas;
        gbufferCanvas = curOut.gbufferCanvas;
        transProgress = elapsedInAct / Math.max(0.05, act.transitionDuration);
      } else {
        const curOut = storyRenderer.renderStoryFrame(
          sceneW,
          sceneH,
          act,
          time,
          actProgress,
          frame,
          config.speed,
        );
        sourceCanvasA = curOut.beautyCanvas;
        gbufferCanvas = curOut.gbufferCanvas;
      }

      engine.renderFromExternalCanvas({
        width,
        height,
        cols,
        rows,
        time,
        frame,
        sourceCanvasA,
        sourceCanvasB,
        gbufferCanvas,
        transitionProgress: transProgress,
        transitionType: act.transition,
        themeId: config.themeId,
        charsetId: config.charsetId,
        asciiMode: config.asciiMode,
        layerStyle: config.layerStyle,
        stability: config.stability,
        dualTone: config.dualTone,
        contrast: config.contrast,
        edgeDetail: config.edgeDetail,
        trails: config.trails,
        glow: config.glow,
        grain: config.grain,
        scanlines: config.scanlines,
        glitch: config.glitch,
      });

      const subtitle = config.showSubtitles
        ? this.getActiveSubtitle(storyScript, act.subtitle, time)
        : null;

      engine.drawCompositeTo2D(targetCtx, width, height, {
        showHud: config.showHud,
        themeId: config.themeId,
        trackName: storyScript.title || track.name,
        bpm: track.bpm,
        mood: track.mood,
        sceneName: act.title,
        progress01: time / Math.max(0.01, track.duration),
        subtitle,
      });

      return {
        activeId: act.id,
        label: act.title,
        sectionTag: act.pose.toUpperCase(),
      };
    }

    // Mode 2: Media / Video Clip FX Mode (ecoay/ascii-music-video + tplay)
    if (config.engineMode === 'media' && mediaSource) {
      const progress01 = time / Math.max(0.01, track.duration);
      const mediaCanvas = mediaSource.renderFrame(
        sceneW,
        sceneH,
        time,
        progress01,
        frame.energySmooth,
        Boolean(isPlaying),
      );

      engine.renderFromExternalCanvas({
        width,
        height,
        cols,
        rows,
        time,
        frame,
        sourceCanvasA: mediaCanvas,
        gbufferCanvas: null,
        themeId: config.themeId,
        charsetId: config.charsetId,
        asciiMode: config.asciiMode,
        layerStyle: config.layerStyle,
        stability: config.stability,
        dualTone: config.dualTone,
        contrast: config.contrast,
        edgeDetail: config.edgeDetail,
        trails: config.trails,
        glow: config.glow,
        grain: config.grain,
        scanlines: config.scanlines,
        glitch: config.glitch,
      });

      const subtitle =
        config.showSubtitles && storyScript && storyScript.lyrics.length > 0
          ? this.getActiveSubtitle(storyScript, null, time)
          : null;

      const mediaStatus = mediaSource.getStatus();
      const label = mediaStatus.name ? mediaStatus.name : 'MEDIA CLIP FX';

      engine.drawCompositeTo2D(targetCtx, width, height, {
        showHud: config.showHud,
        themeId: config.themeId,
        trackName: track.name,
        bpm: track.bpm,
        mood: track.mood,
        sceneName: label,
        progress01,
        subtitle,
      });

      return {
        activeId: 0,
        label,
        sectionTag: mediaStatus.kind === 'none' ? 'CLIP FX' : mediaStatus.kind.toUpperCase(),
      };
    }

    // Mode 3: Abstract 3D Shaders Mode
    const { cue, prevCue } = this.getCueAt(cues, time);
    let activeSceneId: SceneId = cue.sceneId;
    let prevSceneId: SceneId | null = null;
    let transProgress = 1;

    if (config.mode === 'single') {
      activeSceneId = config.lockedSceneId;
    } else {
      const elapsedInCue = time - cue.startTime;
      if (
        prevCue &&
        prevCue.sceneId !== cue.sceneId &&
        elapsedInCue >= 0 &&
        elapsedInCue < cue.transitionDuration
      ) {
        prevSceneId = prevCue.sceneId;
        transProgress = elapsedInCue / Math.max(0.05, cue.transitionDuration);
      }
    }

    engine.render({
      width,
      height,
      cols,
      rows,
      time,
      track,
      frame,
      sceneId: activeSceneId,
      prevSceneId,
      transitionProgress: transProgress,
      transitionType: cue.transition,
      themeId: config.themeId,
      charsetId: config.charsetId,
      asciiMode: config.asciiMode,
      layerStyle: config.layerStyle,
      stability: config.stability,
      dualTone: config.dualTone,
      contrast: config.contrast,
      edgeDetail: config.edgeDetail,
      trails: config.trails,
      glow: config.glow,
      grain: config.grain,
      scanlines: config.scanlines,
      glitch: config.glitch,
      reactivity: config.reactivity,
      speed: config.speed,
    });

    const subtitle =
      config.showSubtitles && storyScript && storyScript.lyrics.length > 0
        ? this.getActiveSubtitle(storyScript, null, time)
        : null;

    engine.drawCompositeTo2D(targetCtx, width, height, {
      showHud: config.showHud,
      themeId: config.themeId,
      trackName: track.name,
      bpm: track.bpm,
      mood: track.mood,
      sceneName: CINEMA_SCENES[activeSceneId].name,
      progress01: time / Math.max(0.01, track.duration),
      subtitle,
    });

    return {
      activeId: cue.id,
      label: CINEMA_SCENES[activeSceneId].name,
      sectionTag: cue.sectionType.toUpperCase(),
    };
  }
}
