import type { AnalyzedTrack } from '../audio/types.ts';
import type { CharacterPoseId, StoryAct } from '../cinema/types.ts';
import { CINEMA_SCENES, CINEMA_SCENE_LIST } from '../engine/shaders/scenes.ts';
import type { SceneCue } from '../visuals/choreographer.ts';
import { THEMES, type ThemeId } from '../visuals/themes.ts';

export const POSE_CYCLE: CharacterPoseId[] = [
  'solitude',
  'walk',
  'climb',
  'triumph',
  'fly-ascend',
  'reach-sun',
  'fall',
  'drift',
];

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function drawWaveformTimeline(
  canvas: HTMLCanvasElement,
  track: AnalyzedTrack | null,
  currentTime: number,
  themeId: ThemeId,
): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(10, Math.round(rect.width * dpr));
  const h = Math.max(10, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#070a13';
  ctx.fillRect(0, 0, w, h);

  const theme = THEMES[themeId];
  const [ar, ag, ab] = theme.accentRgb;

  if (!track) {
    ctx.strokeStyle = 'rgba(139, 152, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();
    return;
  }

  const peaks = track.waveformPeaks;
  const progress = Math.max(0, Math.min(1, currentTime / Math.max(0.01, track.duration)));
  const playX = progress * w;

  const barCount = peaks.length;
  const barW = w / barCount;
  const midY = h * 0.5;

  for (let i = 0; i < barCount; i++) {
    const x = i * barW;
    const amp = Math.max(0.04, peaks[i]) * (h * 0.44);
    const played = x <= playX;
    ctx.fillStyle = played
      ? `rgba(${ar}, ${ag}, ${ab}, 0.92)`
      : 'rgba(139, 152, 184, 0.34)';
    ctx.fillRect(x, midY - amp, Math.max(1, barW - 0.6), amp * 2);
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(Math.max(0, playX - 1), 0, 2, h);
}

export function renderStoryActBlocks(
  container: HTMLElement,
  acts: StoryAct[],
  duration: number,
  activeActId: number | null,
  onSeek: (time: number) => void,
  onCycleActPose: (actId: number) => void,
): void {
  container.innerHTML = '';
  if (acts.length === 0 || duration <= 0) return;

  for (const act of acts) {
    const frac = Math.max(0.08, (act.endTime - act.startTime) / duration);
    const el = document.createElement('div');
    el.className = `cue-block${act.id === activeActId ? ' active' : ''}`;
    el.dataset.cueId = String(act.id);
    el.style.flex = `${frac} 1 0%`;
    el.title = `${act.title}: ${act.subtitle} (${formatTimecode(act.startTime)} - ${formatTimecode(act.endTime)})`;

    const info = document.createElement('div');
    info.className = 'cue-info';

    const secSpan = document.createElement('span');
    secSpan.className = 'cue-sec';
    secSpan.textContent = act.title;

    const sceneSpan = document.createElement('span');
    sceneSpan.className = 'cue-scene';
    sceneSpan.textContent = `${act.pose} · ${act.environment}`;

    info.append(secSpan, sceneSpan);

    const swapBtn = document.createElement('button');
    swapBtn.type = 'button';
    swapBtn.className = 'cue-swap';
    swapBtn.textContent = '↻';
    swapBtn.title = 'Cycle character pose for this act';
    swapBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onCycleActPose(act.id);
    });

    el.append(info, swapBtn);
    el.addEventListener('click', () => onSeek(act.startTime));
    container.appendChild(el);
  }
}

export function renderStoryboardBlocks(
  container: HTMLElement,
  cues: SceneCue[],
  duration: number,
  activeCueId: number | null,
  onSeek: (time: number) => void,
  onCycleCueScene: (cueId: number) => void,
): void {
  container.innerHTML = '';
  if (cues.length === 0 || duration <= 0) return;

  for (const cue of cues) {
    const frac = Math.max(0.06, (cue.endTime - cue.startTime) / duration);
    const el = document.createElement('div');
    el.className = `cue-block${cue.id === activeCueId ? ' active' : ''}`;
    el.dataset.cueId = String(cue.id);
    el.style.flex = `${frac} 1 0%`;
    el.title = `${cue.sectionType.toUpperCase()} (${formatTimecode(cue.startTime)} - ${formatTimecode(cue.endTime)})`;

    const info = document.createElement('div');
    info.className = 'cue-info';

    const secSpan = document.createElement('span');
    secSpan.className = 'cue-sec';
    secSpan.textContent = cue.sectionType;

    const sceneSpan = document.createElement('span');
    sceneSpan.className = 'cue-scene';
    sceneSpan.textContent = CINEMA_SCENES[cue.sceneId]?.name ?? cue.sceneId;

    info.append(secSpan, sceneSpan);

    const swapBtn = document.createElement('button');
    swapBtn.type = 'button';
    swapBtn.className = 'cue-swap';
    swapBtn.textContent = '↻';
    swapBtn.title = `Swap scene (${CINEMA_SCENE_LIST.length} available)`;
    swapBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onCycleCueScene(cue.id);
    });

    el.append(info, swapBtn);
    el.addEventListener('click', () => onSeek(cue.startTime));
    container.appendChild(el);
  }
}
