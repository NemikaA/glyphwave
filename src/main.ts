import { analyzeAudioBuffer } from './audio/analyzer.ts';
import { createDemoTrack, type DemoTrackId } from './audio/demoTrack.ts';
import type { AnalyzedTrack } from './audio/types.ts';
import { loadCustom3DModel, type LoadedCustomModel } from './cinema/customAssetLoader.ts';
import {
  FILIGREE_ARTWORKS,
  FILIGREE_ARTWORK_LIST,
  inferFiligreeArtworkFromPrompt,
} from './cinema/filigreeArtworks.ts';
import { MediaSourceController, type KenBurnsMotion } from './cinema/mediaEngine.ts';
import {
  STORY_PRESET_LIST,
  generateStoryScript,
  inferStoryPresetFromPrompt,
} from './cinema/storyDirector.ts';
import { ThreeStoryRenderer } from './cinema/storyRenderer.ts';
import type { StoryPresetId, StoryScript } from './cinema/types.ts';
import {
  WebGLAsciiEngine,
  type AsciiRenderMode,
  type LayerStyleId,
} from './engine/webglPipeline.ts';
import { CINEMA_SCENE_LIST } from './engine/shaders/scenes.ts';
import {
  exportAsciiVideo,
  isWebCodecsAvailable,
  triggerBlobDownload,
  type ExportFormat,
  type ExportResolution,
} from './export/videoExporter.ts';
import './styles.css';
import {
  POSE_CYCLE,
  drawWaveformTimeline,
  formatTimecode,
  renderStoryActBlocks,
  renderStoryboardBlocks,
} from './ui/timeline.ts';
import {
  VideoFrameCompositor,
  generateStoryboard,
  type AspectRatioId,
  type SceneCue,
  type StudioVisualConfig,
} from './visuals/choreographer.ts';
import {
  CHARSET_LIST,
  THEMES,
  THEME_LIST,
  type CharsetId,
  type ThemeId,
} from './visuals/themes.ts';

// DOM Elements
const asciiCanvas = document.getElementById('ascii-canvas') as HTMLCanvasElement;
const asciiCtx = asciiCanvas.getContext('2d', { alpha: false })!;
const waveformCanvas = document.getElementById('waveform-canvas') as HTMLCanvasElement;
const stageWrapper = document.getElementById('stage-wrapper') as HTMLElement;
const stageFrame = document.getElementById('stage-frame') as HTMLElement;
const dropPrompt = document.getElementById('drop-prompt') as HTMLElement;

const audioFileInput = document.getElementById('audio-file-input') as HTMLInputElement;
const btnUpload = document.getElementById('btn-upload') as HTMLButtonElement;
const btnDropUpload = document.getElementById('btn-drop-upload') as HTMLButtonElement;
const btnDemoIcarus = document.getElementById('btn-demo-icarus') as HTMLButtonElement;
const btnDemoRnb = document.getElementById('btn-demo-rnb') as HTMLButtonElement;
const btnDropIcarus = document.getElementById('btn-drop-icarus') as HTMLButtonElement;
const btnDropRnb = document.getElementById('btn-drop-rnb') as HTMLButtonElement;
const btnExport = document.getElementById('btn-export') as HTMLButtonElement;
const btnFullscreen = document.getElementById('btn-fullscreen') as HTMLButtonElement;

const trackStatusText = document.getElementById('track-status-text') as HTMLElement;
const pillDot = document.getElementById('pill-dot') as HTMLElement;
const hudSection = document.getElementById('hud-section') as HTMLElement;
const hudScene = document.getElementById('hud-scene') as HTMLElement;

const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
const timecodeEl = document.getElementById('timecode') as HTMLElement;
const beatLed = document.getElementById('beat-led') as HTMLElement;
const beatLabel = document.getElementById('beat-label') as HTMLElement;
const volumeSlider = document.getElementById('volume-slider') as HTMLInputElement;
const sbTitle = document.getElementById('sb-title') as HTMLElement;
const storyboardTrack = document.getElementById('storyboard-track') as HTMLElement;

const engineModeSegmented = document.getElementById('engine-mode-segmented') as HTMLElement;
const filigreePanel = document.getElementById('filigree-panel') as HTMLElement;
const filigreeGrid = document.getElementById('filigree-grid') as HTMLElement;
const filigreePromptInput = document.getElementById('filigree-prompt-input') as HTMLInputElement;
const btnApplyFiligree = document.getElementById('btn-apply-filigree') as HTMLButtonElement;
const filigreeLyricsInput = document.getElementById('filigree-lyrics-input') as HTMLTextAreaElement;
const storyPanel = document.getElementById('story-panel') as HTMLElement;
const mediaPanel = document.getElementById('media-panel') as HTMLElement;
const abstractPanel = document.getElementById('abstract-panel') as HTMLElement;

const storyPresetGrid = document.getElementById('story-preset-grid') as HTMLElement;
const heroFileInput = document.getElementById('hero-file-input') as HTMLInputElement;
const btnUploadHero = document.getElementById('btn-upload-hero') as HTMLButtonElement;
const btnResetHero = document.getElementById('btn-reset-hero') as HTMLButtonElement;
const heroModelLabel = document.getElementById('hero-model-label') as HTMLElement;

const storyPromptInput = document.getElementById('story-prompt-input') as HTMLInputElement;
const btnGenerateStory = document.getElementById('btn-generate-story') as HTMLButtonElement;
const lyricsInput = document.getElementById('lyrics-input') as HTMLTextAreaElement;
const toggleSubtitles = document.getElementById('toggle-subtitles') as HTMLInputElement;

const mediaFileInput = document.getElementById('media-file-input') as HTMLInputElement;
const btnUploadMedia = document.getElementById('btn-upload-media') as HTMLButtonElement;
const btnClearMedia = document.getElementById('btn-clear-media') as HTMLButtonElement;
const mediaStatusLabel = document.getElementById('media-status-label') as HTMLElement;
const kenburnsSelect = document.getElementById('kenburns-select') as HTMLSelectElement;

const btnRemix = document.getElementById('btn-remix') as HTMLButtonElement;
const modeSegmented = document.getElementById('mode-segmented') as HTMLElement;
const sceneGrid = document.getElementById('scene-grid') as HTMLElement;
const themeGrid = document.getElementById('theme-grid') as HTMLElement;
const layerStyleSelect = document.getElementById('layer-style-select') as HTMLSelectElement;
const asciiModeSegmented = document.getElementById('ascii-mode-segmented') as HTMLElement;
const ratioSegmented = document.getElementById('ratio-segmented') as HTMLElement;
const charsetSelect = document.getElementById('charset-select') as HTMLSelectElement;

const sliderStability = document.getElementById('slider-stability') as HTMLInputElement;
const valStability = document.getElementById('val-stability') as HTMLElement;
const sliderDualTone = document.getElementById('slider-dualtone') as HTMLInputElement;
const valDualTone = document.getElementById('val-dualtone') as HTMLElement;
const sliderDensity = document.getElementById('slider-density') as HTMLInputElement;
const valDensity = document.getElementById('val-density') as HTMLElement;
const sliderContrast = document.getElementById('slider-contrast') as HTMLInputElement;
const valContrast = document.getElementById('val-contrast') as HTMLElement;
const sliderEdge = document.getElementById('slider-edge') as HTMLInputElement;
const valEdge = document.getElementById('val-edge') as HTMLElement;
const sliderTrails = document.getElementById('slider-trails') as HTMLInputElement;
const valTrails = document.getElementById('val-trails') as HTMLElement;
const sliderSpeed = document.getElementById('slider-speed') as HTMLInputElement;
const valSpeed = document.getElementById('val-speed') as HTMLElement;
const sliderGlow = document.getElementById('slider-glow') as HTMLInputElement;
const valGlow = document.getElementById('val-glow') as HTMLElement;
const sliderGrain = document.getElementById('slider-grain') as HTMLInputElement;
const valGrain = document.getElementById('val-grain') as HTMLElement;

const toggleScanlines = document.getElementById('toggle-scanlines') as HTMLInputElement;
const toggleGlitch = document.getElementById('toggle-glitch') as HTMLInputElement;
const toggleHud = document.getElementById('toggle-hud') as HTMLInputElement;

// Export Modal Elements
const exportModal = document.getElementById('export-modal') as HTMLElement;
const btnCloseModal = document.getElementById('btn-close-modal') as HTMLButtonElement;
const btnCancelExport = document.getElementById('btn-cancel-export') as HTMLButtonElement;
const btnStartExport = document.getElementById('btn-start-export') as HTMLButtonElement;
const expResSeg = document.getElementById('exp-res-seg') as HTMLElement;
const expFpsSeg = document.getElementById('exp-fps-seg') as HTMLElement;
const expFmtSeg = document.getElementById('exp-fmt-seg') as HTMLElement;
const encoderNote = document.getElementById('encoder-note') as HTMLElement;
const exportProgressBox = document.getElementById('export-progress-box') as HTMLElement;
const exportProgressFill = document.getElementById('export-progress-fill') as HTMLElement;
const exportStatusMsg = document.getElementById('export-status-msg') as HTMLElement;
const exportEtaMsg = document.getElementById('export-eta-msg') as HTMLElement;
const exportErrorEl = document.getElementById('export-error') as HTMLElement;

// Engine & State
const engine = new WebGLAsciiEngine();
const storyRenderer = new ThreeStoryRenderer();
const mediaSource = new MediaSourceController();
const compositor = new VideoFrameCompositor();

const visualConfig: StudioVisualConfig = {
  engineMode: 'filigree',
  filigreeId: 'icarus-filigree',
  storyPreset: 'icarus',
  storyPrompt: '',
  lyricsText: '',
  showSubtitles: false,
  mode: 'auto',
  lockedSceneId: 'chrome',
  themeId: 'true-color',
  charsetId: 'filigree',
  asciiMode: 'pro-edge-shape',
  layerStyle: 'anime-split',
  stability: 0.65,
  dualTone: 0.0,
  aspectRatio: '4:5',
  densityCols: 148,
  contrast: 1.45,
  edgeDetail: 0.25,
  trails: 0.22,
  grain: 0.0,
  reactivity: 1.15,
  speed: 1.0,
  glow: 0.42,
  scanlines: false,
  glitch: false,
  showHud: false,
};

let audioCtx: AudioContext | null = null;
let gainNode: GainNode | null = null;
let sourceNode: AudioBufferSourceNode | null = null;

let currentTrack: AnalyzedTrack | null = null;
let cues: SceneCue[] = [];
let storyScript: StoryScript | null = null;
let customHeroModel: LoadedCustomModel | null = null;
let customHeroFile: File | null = null;
let remixSalt = 0;

let isPlaying = false;
let playOffset = 0;
let playStartedAtCtxTime = 0;
let activeBlockId: number | null = null;

// Export Modal state
let exportResolution: ExportResolution = '720p';
let exportFps: 30 | 60 = 60;
let exportFormat: ExportFormat = 'mp4';
let exportAbort: AbortController | null = null;
let isExporting = false;

function ensureAudioContext(): AudioContext {
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    audioCtx = new Ctx();
    gainNode = audioCtx.createGain();
    gainNode.gain.value = Number(volumeSlider.value);
    gainNode.connect(audioCtx.destination);
  }
  return audioCtx;
}

function getCurrentTime(): number {
  if (!currentTrack) return 0;
  if (!isPlaying || !audioCtx) return playOffset;
  const elapsed = audioCtx.currentTime - playStartedAtCtxTime;
  return Math.min(currentTrack.duration, Math.max(0, playOffset + elapsed));
}

function stopSourceNode(): void {
  if (sourceNode) {
    sourceNode.onended = null;
    try {
      sourceNode.stop();
    } catch {
      // ignore
    }
    try {
      sourceNode.disconnect();
    } catch {
      // ignore
    }
    sourceNode = null;
  }
}

async function startPlayback(): Promise<void> {
  if (!currentTrack) return;
  const ctx = ensureAudioContext();
  await ctx.resume();

  if (playOffset >= currentTrack.duration - 0.05) {
    playOffset = 0;
    engine.resetFeedback();
  }

  stopSourceNode();
  const src = ctx.createBufferSource();
  src.buffer = currentTrack.audioBuffer;
  src.connect(gainNode!);
  const startCtxTime = ctx.currentTime;
  const startOffset = playOffset;

  src.onended = () => {
    if (sourceNode === src && isPlaying) {
      isPlaying = false;
      playOffset = 0;
      btnPlay.textContent = '▶';
    }
  };

  src.start(startCtxTime, startOffset);
  sourceNode = src;
  playStartedAtCtxTime = startCtxTime;
  isPlaying = true;
  btnPlay.textContent = '❚❚';
}

function pausePlayback(): void {
  if (!isPlaying) return;
  playOffset = getCurrentTime();
  stopSourceNode();
  isPlaying = false;
  btnPlay.textContent = '▶';
}

function seekTo(time: number): void {
  if (!currentTrack) return;
  const clamped = Math.max(0, Math.min(currentTrack.duration, time));
  const wasPlaying = isPlaying;
  if (wasPlaying) {
    stopSourceNode();
    isPlaying = false;
  }
  playOffset = clamped;
  engine.resetFeedback();
  if (wasPlaying) {
    void startPlayback();
  } else {
    renderPreviewOnce();
  }
}

function rebuildStoryScript(): void {
  if (!currentTrack) return;
  storyScript = generateStoryScript(currentTrack, {
    presetId: visualConfig.storyPreset,
    prompt: visualConfig.storyPrompt,
    lyricsText: visualConfig.lyricsText,
  });
  syncPresetChips();
  syncStoryboardUI();
}

function syncStoryboardUI(): void {
  if (!currentTrack) {
    storyboardTrack.innerHTML = '';
    return;
  }

  if (visualConfig.engineMode === 'filigree') {
    const meta = FILIGREE_ARTWORKS[visualConfig.filigreeId];
    sbTitle.textContent = `FILIGREE SCULPTURE · ${meta.name.toUpperCase()}`;
    if (storyScript) {
      renderStoryActBlocks(
        storyboardTrack,
        storyScript.acts,
        currentTrack.duration,
        activeBlockId,
        (t) => seekTo(t),
        () => {
          const curIdx = FILIGREE_ARTWORK_LIST.findIndex((a) => a.id === visualConfig.filigreeId);
          const nextArt = FILIGREE_ARTWORK_LIST[(curIdx + 1) % FILIGREE_ARTWORK_LIST.length];
          visualConfig.filigreeId = nextArt.id;
          syncFiligreeChips();
          engine.resetFeedback();
          syncStoryboardUI();
          renderPreviewOnce();
        },
      );
    } else {
      storyboardTrack.innerHTML = '';
    }
  } else if (visualConfig.engineMode === 'story' && storyScript) {
    sbTitle.textContent = `STORY ACTS · ${storyScript.title.toUpperCase()}`;
    renderStoryActBlocks(
      storyboardTrack,
      storyScript.acts,
      currentTrack.duration,
      activeBlockId,
      (t) => seekTo(t),
      (actId) => {
        if (!storyScript) return;
        const act = storyScript.acts.find((a) => a.id === actId);
        if (!act) return;
        const curPos = POSE_CYCLE.indexOf(act.pose);
        act.pose = POSE_CYCLE[(curPos + 1) % POSE_CYCLE.length];
        syncStoryboardUI();
        renderPreviewOnce();
      },
    );
  } else if (visualConfig.engineMode === 'media') {
    sbTitle.textContent = 'MEDIA / CLIP FX TIMELINE';
    storyboardTrack.innerHTML = '';
  } else {
    sbTitle.textContent = 'ABSTRACT SHADER STORYBOARD';
    renderStoryboardBlocks(
      storyboardTrack,
      cues,
      currentTrack.duration,
      activeBlockId,
      (t) => seekTo(t),
      (cueId) => {
        const idx = cues.findIndex((c) => c.id === cueId);
        if (idx === -1) return;
        const curScene = cues[idx].sceneId;
        const curPos = CINEMA_SCENE_LIST.findIndex((s) => s.id === curScene);
        const nextScene = CINEMA_SCENE_LIST[(curPos + 1) % CINEMA_SCENE_LIST.length].id;
        cues[idx].sceneId = nextScene;
        syncStoryboardUI();
        renderPreviewOnce();
      },
    );
  }
}

function loadAnalyzedTrack(
  track: AnalyzedTrack,
  suggestedPreset?: StoryPresetId,
  autoPlay = true,
): void {
  pausePlayback();
  currentTrack = track;
  playOffset = 0;
  remixSalt = 0;
  engine.resetFeedback();

  if (suggestedPreset) {
    visualConfig.storyPreset = suggestedPreset;
    visualConfig.filigreeId =
      suggestedPreset === 'winner-takes-all' ? 'winner-filigree' : 'icarus-filigree';
  } else if (visualConfig.storyPrompt.trim().length > 0 || visualConfig.lyricsText.trim().length > 0) {
    visualConfig.storyPreset = inferStoryPresetFromPrompt(
      visualConfig.storyPrompt,
      visualConfig.lyricsText,
      track.name,
    );
    visualConfig.filigreeId = inferFiligreeArtworkFromPrompt(
      visualConfig.storyPrompt,
      visualConfig.lyricsText,
      track.name,
    );
  } else {
    visualConfig.storyPreset = inferStoryPresetFromPrompt('', '', track.name);
    visualConfig.filigreeId = inferFiligreeArtworkFromPrompt('', '', track.name);
  }

  cues = generateStoryboard(track, track.seed);
  storyScript = generateStoryScript(track, {
    presetId: visualConfig.storyPreset,
    prompt: visualConfig.storyPrompt,
    lyricsText: visualConfig.lyricsText,
  });
  activeBlockId =
    visualConfig.engineMode === 'story' || visualConfig.engineMode === 'filigree'
      ? storyScript.acts[0]?.id ?? 0
      : cues[0]?.id ?? 0;

  dropPrompt.hidden = true;
  btnPlay.disabled = false;
  btnExport.disabled = false;
  btnRemix.disabled = false;
  pillDot.classList.add('active');
  trackStatusText.textContent = `${track.name} · ${formatTimecode(track.duration)} · ${track.bpm} BPM · ${track.mood.toUpperCase()}`;

  syncFiligreeChips();
  syncPresetChips();
  syncStoryboardUI();
  renderPreviewOnce();
  if (autoPlay) {
    void startPlayback();
  }
}

async function handleUploadedFile(file: File): Promise<void> {
  trackStatusText.textContent = `Analyzing "${file.name}"...`;
  pillDot.classList.remove('active');
  try {
    const ctx = ensureAudioContext();
    await ctx.resume();
    const arrayBuf = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf);
    const analyzed = analyzeAudioBuffer(decoded, file.name);
    loadAnalyzedTrack(analyzed, undefined, true);
  } catch (err) {
    console.error(err);
    trackStatusText.textContent = `Failed to decode audio file (${err instanceof Error ? err.message : 'unsupported format'})`;
  }
}

function handleLoadDemo(demoId: DemoTrackId): void {
  const ctx = ensureAudioContext();
  ctx.resume().catch(() => {});
  const isIcarus = demoId === 'icarus-ascent';
  const label = isIcarus
    ? 'Icarus Ascent (Cinematic Demo)'
    : 'Winner Takes It All (96 BPM R&B Demo)';
  const preset: StoryPresetId = isIcarus ? 'icarus' : 'winner-takes-all';

  visualConfig.storyPrompt = '';
  storyPromptInput.value = '';
  filigreePromptInput.value = '';
  visualConfig.lyricsText = '';
  lyricsInput.value = '';
  filigreeLyricsInput.value = '';
  visualConfig.filigreeId = isIcarus ? 'icarus-filigree' : 'winner-filigree';

  trackStatusText.textContent = `Synthesizing ${label}...`;
  const buffer = createDemoTrack(ctx, demoId);
  const analyzed = analyzeAudioBuffer(buffer, label);
  loadAnalyzedTrack(analyzed, preset, true);
}

function syncCanvasResolution(): { width: number; height: number } {
  const rect = stageFrame.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(320, Math.round(rect.width * dpr));
  const h = Math.max(200, Math.round(rect.height * dpr));
  const ew = w & ~1;
  const eh = h & ~1;
  if (asciiCanvas.width !== ew || asciiCanvas.height !== eh) {
    asciiCanvas.width = ew;
    asciiCanvas.height = eh;
  }
  return { width: ew, height: eh };
}

function renderPreviewOnce(): void {
  const { width, height } = syncCanvasResolution();
  if (!currentTrack) {
    asciiCtx.fillStyle = THEMES[visualConfig.themeId].bgHex;
    asciiCtx.fillRect(0, 0, width, height);
    drawWaveformTimeline(waveformCanvas, null, 0, visualConfig.themeId);
    return;
  }

  const t = getCurrentTime();
  const meta = compositor.renderFrame({
    targetCtx: asciiCtx,
    width,
    height,
    track: currentTrack,
    cues,
    storyScript,
    storyRenderer,
    mediaSource,
    isPlaying,
    time: t,
    config: visualConfig,
    engine,
  });

  timecodeEl.textContent = `${formatTimecode(t)} / ${formatTimecode(currentTrack.duration)}`;
  hudSection.textContent = meta.sectionTag;
  hudScene.textContent = meta.label.toUpperCase();
  beatLabel.textContent = meta.label.toUpperCase();

  if (meta.activeId !== activeBlockId) {
    activeBlockId = meta.activeId;
    beatLed.classList.add('flash');
    setTimeout(() => beatLed.classList.remove('flash'), 120);

    const blocks = storyboardTrack.querySelectorAll('.cue-block');
    blocks.forEach((b) => {
      const el = b as HTMLElement;
      el.classList.toggle('active', Number(el.dataset.cueId) === activeBlockId);
    });
  }

  drawWaveformTimeline(waveformCanvas, currentTrack, t, visualConfig.themeId);
}

function animationLoop(): void {
  renderPreviewOnce();
  requestAnimationFrame(animationLoop);
}

function syncFiligreeChips(): void {
  filigreeGrid.querySelectorAll('.filigree-chip').forEach((el) => {
    const id = (el as HTMLElement).dataset.filigree;
    el.classList.toggle('active', id === visualConfig.filigreeId);
  });
}

function syncPresetChips(): void {
  storyPresetGrid.querySelectorAll('.preset-chip').forEach((el) => {
    const id = (el as HTMLElement).dataset.preset;
    el.classList.toggle('active', id === (storyScript?.presetId ?? visualConfig.storyPreset));
  });
}

function initSidebarControls(): void {
  filigreeGrid.innerHTML = '';
  for (const art of FILIGREE_ARTWORK_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filigree-chip${art.id === visualConfig.filigreeId ? ' active' : ''}`;
    btn.dataset.filigree = art.id;
    btn.title = art.tagline;

    const dots = document.createElement('span');
    dots.className = 'filigree-dots';
    for (const hex of art.palette) {
      const i = document.createElement('i');
      i.style.background = hex;
      dots.appendChild(i);
    }

    const title = document.createElement('strong');
    title.textContent = art.name;

    btn.append(dots, title);
    btn.addEventListener('click', () => {
      visualConfig.filigreeId = art.id;
      visualConfig.engineMode = 'filigree';
      syncFiligreeChips();
      syncEngineModeUI();
      engine.resetFeedback();
      syncStoryboardUI();
      renderPreviewOnce();
    });
    filigreeGrid.appendChild(btn);
  }

  storyPresetGrid.innerHTML = '';
  for (const preset of STORY_PRESET_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-chip${preset.id === visualConfig.storyPreset ? ' active' : ''}`;
    btn.dataset.preset = preset.id;
    const title = document.createElement('strong');
    title.textContent = preset.name;
    const tag = document.createElement('span');
    tag.textContent = preset.tagline;
    btn.append(title, tag);
    btn.addEventListener('click', () => {
      visualConfig.storyPreset = preset.id;
      visualConfig.storyPrompt = '';
      storyPromptInput.value = '';
      visualConfig.engineMode = 'story';
      syncEngineModeUI();
      engine.resetFeedback();
      rebuildStoryScript();
      renderPreviewOnce();
    });
    storyPresetGrid.appendChild(btn);
  }

  sceneGrid.innerHTML = '';
  for (const scene of CINEMA_SCENE_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `scene-chip${scene.id === visualConfig.lockedSceneId ? ' active' : ''}`;
    btn.dataset.scene = scene.id;
    btn.textContent = scene.name;
    btn.title = scene.tagline;
    btn.addEventListener('click', () => {
      visualConfig.lockedSceneId = scene.id;
      visualConfig.mode = 'single';
      syncModeButtons();
      syncSceneChips();
    });
    sceneGrid.appendChild(btn);
  }

  themeGrid.innerHTML = '';
  for (const theme of THEME_LIST) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `theme-btn${theme.id === visualConfig.themeId ? ' active' : ''}`;
    btn.dataset.theme = theme.id;

    const dots = document.createElement('span');
    dots.className = 'swatch-dots';
    for (const hex of theme.swatchColors) {
      const i = document.createElement('i');
      i.style.background = hex;
      dots.appendChild(i);
    }

    const name = document.createElement('span');
    name.textContent = theme.name;

    btn.append(dots, name);
    btn.addEventListener('click', () => {
      visualConfig.themeId = theme.id as ThemeId;
      visualConfig.scanlines = theme.defaultScanlines;
      visualConfig.glow = theme.defaultGlow;
      visualConfig.contrast = theme.defaultContrast;
      toggleScanlines.checked = visualConfig.scanlines;
      sliderGlow.value = String(visualConfig.glow);
      valGlow.textContent = `${Math.round(visualConfig.glow * 100)}%`;
      sliderContrast.value = String(visualConfig.contrast);
      valContrast.textContent = `${visualConfig.contrast.toFixed(2)}×`;

      themeGrid.querySelectorAll('.theme-btn').forEach((el) => {
        el.classList.toggle('active', (el as HTMLElement).dataset.theme === theme.id);
      });
    });
    themeGrid.appendChild(btn);
  }

  charsetSelect.innerHTML = '';
  for (const cs of CHARSET_LIST) {
    const opt = document.createElement('option');
    opt.value = cs.id;
    opt.textContent = cs.name;
    charsetSelect.appendChild(opt);
  }
  charsetSelect.value = visualConfig.charsetId;
  charsetSelect.addEventListener('change', () => {
    visualConfig.charsetId = charsetSelect.value as CharsetId;
  });
}

function syncEngineModeUI(): void {
  engineModeSegmented.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle(
      'active',
      (b as HTMLElement).dataset.engine === visualConfig.engineMode,
    );
  });
  filigreePanel.hidden = visualConfig.engineMode !== 'filigree';
  storyPanel.hidden = visualConfig.engineMode !== 'story';
  mediaPanel.hidden = visualConfig.engineMode !== 'media';
  abstractPanel.hidden = visualConfig.engineMode !== 'abstract';
}

function syncModeButtons(): void {
  modeSegmented.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle(
      'active',
      (b as HTMLElement).dataset.mode === visualConfig.mode,
    );
  });
}

function syncSceneChips(): void {
  sceneGrid.querySelectorAll('.scene-chip').forEach((b) => {
    b.classList.toggle(
      'active',
      visualConfig.mode === 'single' &&
        (b as HTMLElement).dataset.scene === visualConfig.lockedSceneId,
    );
  });
}

// Event Wiring
btnUpload.addEventListener('click', () => audioFileInput.click());
btnDropUpload.addEventListener('click', () => audioFileInput.click());
audioFileInput.addEventListener('change', () => {
  const file = audioFileInput.files?.[0];
  if (file) {
    void handleUploadedFile(file);
    audioFileInput.value = '';
  }
});

btnDemoIcarus.addEventListener('click', () => handleLoadDemo('icarus-ascent'));
btnDropIcarus.addEventListener('click', () => handleLoadDemo('icarus-ascent'));
btnDemoRnb.addEventListener('click', () => handleLoadDemo('midnight-rnb'));
btnDropRnb.addEventListener('click', () => handleLoadDemo('midnight-rnb'));

btnPlay.addEventListener('click', () => {
  if (!currentTrack) return;
  if (isPlaying) pausePlayback();
  else void startPlayback();
});

window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (
    e.code === 'Space' &&
    currentTrack &&
    exportModal.hidden &&
    tag !== 'INPUT' &&
    tag !== 'TEXTAREA' &&
    tag !== 'SELECT'
  ) {
    e.preventDefault();
    if (isPlaying) pausePlayback();
    else void startPlayback();
  }
});

volumeSlider.addEventListener('input', () => {
  if (gainNode && audioCtx) {
    gainNode.gain.setValueAtTime(Number(volumeSlider.value), audioCtx.currentTime);
  }
});

waveformCanvas.addEventListener('click', (e) => {
  if (!currentTrack) return;
  const rect = waveformCanvas.getBoundingClientRect();
  const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
  seekTo(frac * currentTrack.duration);
});

btnFullscreen.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    stageWrapper.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
});

stageWrapper.addEventListener('dragover', (e) => {
  e.preventDefault();
  stageWrapper.classList.add('drag-over');
});
stageWrapper.addEventListener('dragleave', () => {
  stageWrapper.classList.remove('drag-over');
});
stageWrapper.addEventListener('drop', (e) => {
  e.preventDefault();
  stageWrapper.classList.remove('drag-over');
  const file = e.dataTransfer?.files?.[0];
  if (file) void handleUploadedFile(file);
});

engineModeSegmented.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('.seg-btn') as HTMLElement | null;
  if (!btn?.dataset.engine) return;
  visualConfig.engineMode = btn.dataset.engine as 'filigree' | 'story' | 'media' | 'abstract';
  syncEngineModeUI();
  engine.resetFeedback();
  syncStoryboardUI();
  renderPreviewOnce();
});

// Custom 3D Hero (.glb / .obj)
btnUploadHero.addEventListener('click', () => heroFileInput.click());
heroFileInput.addEventListener('change', async () => {
  const file = heroFileInput.files?.[0];
  heroFileInput.value = '';
  if (!file) return;
  heroModelLabel.textContent = 'Loading...';
  try {
    const loaded = await loadCustom3DModel(file);
    customHeroModel?.dispose();
    customHeroModel = loaded;
    customHeroFile = file;
    storyRenderer.setCustomHero(loaded);
    heroModelLabel.textContent = file.name;
    btnResetHero.hidden = false;
    engine.resetFeedback();
    renderPreviewOnce();
  } catch (err) {
    heroModelLabel.textContent = err instanceof Error ? err.message : 'Load failed';
  }
});

btnResetHero.addEventListener('click', () => {
  storyRenderer.setCustomHero(null);
  customHeroModel?.dispose();
  customHeroModel = null;
  customHeroFile = null;
  heroModelLabel.textContent = 'Procedural Hero';
  btnResetHero.hidden = true;
  engine.resetFeedback();
  renderPreviewOnce();
});

// Media / Clip FX upload
btnUploadMedia.addEventListener('click', () => mediaFileInput.click());
mediaFileInput.addEventListener('change', async () => {
  const file = mediaFileInput.files?.[0];
  mediaFileInput.value = '';
  if (!file) return;
  mediaStatusLabel.textContent = 'Loading...';
  try {
    const info = await mediaSource.loadFile(file);
    mediaStatusLabel.textContent = info.name;
    btnClearMedia.hidden = false;
    visualConfig.engineMode = 'media';
    syncEngineModeUI();
    engine.resetFeedback();
    syncStoryboardUI();
    renderPreviewOnce();
  } catch (err) {
    mediaStatusLabel.textContent = err instanceof Error ? err.message : 'Load failed';
  }
});

btnClearMedia.addEventListener('click', () => {
  mediaSource.clearSource();
  mediaStatusLabel.textContent = 'Procedural Glow';
  btnClearMedia.hidden = true;
  engine.resetFeedback();
  renderPreviewOnce();
});

kenburnsSelect.addEventListener('change', () => {
  mediaSource.motion = kenburnsSelect.value as KenBurnsMotion;
});

function applyFiligreePrompt(): void {
  const prompt = filigreePromptInput.value;
  visualConfig.storyPrompt = prompt;
  storyPromptInput.value = prompt;
  visualConfig.lyricsText = filigreeLyricsInput.value;
  lyricsInput.value = visualConfig.lyricsText;
  visualConfig.filigreeId = inferFiligreeArtworkFromPrompt(
    prompt,
    visualConfig.lyricsText,
    currentTrack?.name ?? '',
  );
  visualConfig.engineMode = 'filigree';
  syncFiligreeChips();
  syncEngineModeUI();
  engine.resetFeedback();
  if (currentTrack) {
    rebuildStoryScript();
    renderPreviewOnce();
  }
}

btnApplyFiligree.addEventListener('click', applyFiligreePrompt);
filigreePromptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    applyFiligreePrompt();
  }
});
filigreeLyricsInput.addEventListener('input', () => {
  visualConfig.lyricsText = filigreeLyricsInput.value;
  lyricsInput.value = visualConfig.lyricsText;
  if (visualConfig.lyricsText.trim().length > 0 && !visualConfig.showSubtitles) {
    visualConfig.showSubtitles = true;
    toggleSubtitles.checked = true;
  }
  if (currentTrack) {
    rebuildStoryScript();
  }
});

function applyPromptAndLyrics(): void {
  visualConfig.storyPrompt = storyPromptInput.value;
  filigreePromptInput.value = visualConfig.storyPrompt;
  visualConfig.lyricsText = lyricsInput.value;
  filigreeLyricsInput.value = visualConfig.lyricsText;
  if (visualConfig.storyPrompt.trim().length > 0 || visualConfig.lyricsText.trim().length > 0) {
    visualConfig.storyPreset = 'custom';
  }
  if (currentTrack) {
    engine.resetFeedback();
    rebuildStoryScript();
    renderPreviewOnce();
  }
}

btnGenerateStory.addEventListener('click', applyPromptAndLyrics);
storyPromptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    applyPromptAndLyrics();
  }
});
lyricsInput.addEventListener('input', () => {
  visualConfig.lyricsText = lyricsInput.value;
  filigreeLyricsInput.value = visualConfig.lyricsText;
  if (visualConfig.lyricsText.trim().length > 0 && !visualConfig.showSubtitles) {
    visualConfig.showSubtitles = true;
    toggleSubtitles.checked = true;
  }
  if (currentTrack) {
    rebuildStoryScript();
  }
});
toggleSubtitles.addEventListener('change', () => {
  visualConfig.showSubtitles = toggleSubtitles.checked;
});

modeSegmented.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('.seg-btn') as HTMLElement | null;
  if (!btn?.dataset.mode) return;
  visualConfig.mode = btn.dataset.mode as 'auto' | 'single';
  syncModeButtons();
  syncSceneChips();
});

layerStyleSelect.addEventListener('change', () => {
  visualConfig.layerStyle = layerStyleSelect.value as LayerStyleId;
  engine.resetFeedback();
  renderPreviewOnce();
});

asciiModeSegmented.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('.seg-btn') as HTMLElement | null;
  if (!btn?.dataset.asciimode) return;
  const mode = btn.dataset.asciimode as AsciiRenderMode;
  visualConfig.asciiMode = mode;
  asciiModeSegmented.querySelectorAll('.seg-btn').forEach((el) => {
    el.classList.toggle('active', (el as HTMLElement).dataset.asciimode === mode);
  });
});

btnRemix.addEventListener('click', () => {
  if (!currentTrack) return;
  remixSalt += 137;
  cues = generateStoryboard(currentTrack, currentTrack.seed + remixSalt);
  syncStoryboardUI();
});

ratioSegmented.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('.seg-btn') as HTMLElement | null;
  if (!btn?.dataset.ratio) return;
  const ratio = btn.dataset.ratio as AspectRatioId;
  visualConfig.aspectRatio = ratio;
  ratioSegmented.querySelectorAll('.seg-btn').forEach((el) => {
    el.classList.toggle('active', (el as HTMLElement).dataset.ratio === ratio);
  });
  stageFrame.classList.remove('ratio-16-9', 'ratio-4-5', 'ratio-1-1', 'ratio-9-16');
  stageFrame.classList.add(
    ratio === '16:9'
      ? 'ratio-16-9'
      : ratio === '4:5'
        ? 'ratio-4-5'
        : ratio === '1:1'
          ? 'ratio-1-1'
          : 'ratio-9-16',
  );
  engine.resetFeedback();
});

sliderStability.addEventListener('input', () => {
  visualConfig.stability = Number(sliderStability.value);
  valStability.textContent = `${Math.round(visualConfig.stability * 100)}%`;
});

sliderDualTone.addEventListener('input', () => {
  visualConfig.dualTone = Number(sliderDualTone.value);
  valDualTone.textContent = `${Math.round(visualConfig.dualTone * 100)}%`;
});

sliderDensity.addEventListener('input', () => {
  visualConfig.densityCols = Number(sliderDensity.value);
  valDensity.textContent = `${visualConfig.densityCols} cols`;
});

sliderContrast.addEventListener('input', () => {
  visualConfig.contrast = Number(sliderContrast.value);
  valContrast.textContent = `${visualConfig.contrast.toFixed(2)}×`;
});

sliderEdge.addEventListener('input', () => {
  visualConfig.edgeDetail = Number(sliderEdge.value);
  valEdge.textContent = `${Math.round(visualConfig.edgeDetail * 100)}%`;
});

sliderTrails.addEventListener('input', () => {
  visualConfig.trails = Number(sliderTrails.value);
  valTrails.textContent = `${Math.round(visualConfig.trails * 100)}%`;
});

sliderSpeed.addEventListener('input', () => {
  visualConfig.speed = Number(sliderSpeed.value);
  valSpeed.textContent = `${visualConfig.speed.toFixed(2)}×`;
});

sliderGlow.addEventListener('input', () => {
  visualConfig.glow = Number(sliderGlow.value);
  valGlow.textContent = `${Math.round(visualConfig.glow * 100)}%`;
});

sliderGrain.addEventListener('input', () => {
  visualConfig.grain = Number(sliderGrain.value);
  valGrain.textContent = `${Math.round(visualConfig.grain * 100)}%`;
});

toggleScanlines.addEventListener('change', () => {
  visualConfig.scanlines = toggleScanlines.checked;
});
toggleGlitch.addEventListener('change', () => {
  visualConfig.glitch = toggleGlitch.checked;
});
toggleHud.addEventListener('change', () => {
  visualConfig.showHud = toggleHud.checked;
});

// Export Modal Logic
function openExportModal(): void {
  if (!currentTrack) return;
  pausePlayback();
  exportErrorEl.hidden = true;
  exportProgressBox.hidden = true;
  exportProgressFill.style.width = '0%';
  btnStartExport.disabled = false;
  encoderNote.textContent = isWebCodecsAvailable()
    ? 'WebCodecs detected: MP4 exports offline faster than real-time with high-bitrate H.264 + audio.'
    : 'WebCodecs unavailable: will fall back automatically to WebM live capture.';
  exportModal.hidden = false;
}

function closeExportModal(): void {
  if (isExporting && exportAbort) {
    exportAbort.abort();
  }
  exportModal.hidden = true;
}

btnExport.addEventListener('click', openExportModal);
btnCloseModal.addEventListener('click', closeExportModal);
btnCancelExport.addEventListener('click', closeExportModal);

expResSeg.addEventListener('click', (e) => {
  if (isExporting) return;
  const btn = (e.target as HTMLElement).closest('.seg-btn') as HTMLElement | null;
  if (!btn?.dataset.res) return;
  exportResolution = btn.dataset.res as ExportResolution;
  expResSeg.querySelectorAll('.seg-btn').forEach((el) => {
    el.classList.toggle('active', (el as HTMLElement).dataset.res === exportResolution);
  });
});

expFpsSeg.addEventListener('click', (e) => {
  if (isExporting) return;
  const btn = (e.target as HTMLElement).closest('.seg-btn') as HTMLElement | null;
  if (!btn?.dataset.fps) return;
  exportFps = Number(btn.dataset.fps) === 30 ? 30 : 60;
  expFpsSeg.querySelectorAll('.seg-btn').forEach((el) => {
    el.classList.toggle('active', Number((el as HTMLElement).dataset.fps) === exportFps);
  });
});

expFmtSeg.addEventListener('click', (e) => {
  if (isExporting) return;
  const btn = (e.target as HTMLElement).closest('.seg-btn') as HTMLElement | null;
  if (!btn?.dataset.fmt) return;
  exportFormat = btn.dataset.fmt as ExportFormat;
  expFmtSeg.querySelectorAll('.seg-btn').forEach((el) => {
    el.classList.toggle('active', (el as HTMLElement).dataset.fmt === exportFormat);
  });
});

btnStartExport.addEventListener('click', async () => {
  if (!currentTrack || isExporting) return;
  isExporting = true;
  btnStartExport.disabled = true;
  exportErrorEl.hidden = true;
  exportProgressBox.hidden = false;
  exportProgressFill.style.width = '2%';
  exportAbort = new AbortController();

  try {
    const result = await exportAsciiVideo(
      currentTrack,
      cues,
      storyScript,
      customHeroFile,
      mediaSource,
      visualConfig,
      {
        resolution: exportResolution,
        fps: exportFps,
        format: exportFormat,
      },
      (p) => {
        const pct = Math.round(p.progress * 100);
        exportProgressFill.style.width = `${pct}%`;
        exportStatusMsg.textContent = p.message;
        exportEtaMsg.textContent =
          p.etaSeconds > 0.5 ? `${pct}% · ~${Math.ceil(p.etaSeconds)}s left` : `${pct}%`;
      },
      exportAbort.signal,
    );

    exportProgressFill.style.width = '100%';
    exportStatusMsg.textContent = `Ready! Downloading ${result.filename}`;
    exportEtaMsg.textContent = '100%';
    triggerBlobDownload(result.blob, result.filename);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      exportStatusMsg.textContent = 'Export cancelled.';
    } else {
      exportErrorEl.hidden = false;
      exportErrorEl.textContent = `Export failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  } finally {
    isExporting = false;
    exportAbort = null;
    btnStartExport.disabled = false;
  }
});

// Boot
initSidebarControls();
syncEngineModeUI();
syncModeButtons();
syncSceneChips();
requestAnimationFrame(animationLoop);
