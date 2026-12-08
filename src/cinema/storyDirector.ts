import type { AnalyzedTrack } from '../audio/types.ts';
import type {
  CameraShotId,
  CharacterPoseId,
  EnvironmentId,
  LyricLine,
  StoryAct,
  StoryPresetId,
  StoryPresetMeta,
  StoryScript,
  WeatherId,
} from './types.ts';

export const STORY_PRESET_LIST: StoryPresetMeta[] = [
  {
    id: 'icarus',
    name: 'Icarus (Sun & Fall)',
    tagline: 'Winged ascent toward the blazing sun, reaching, and slow-motion fall',
  },
  {
    id: 'winner-takes-all',
    name: 'Winner Takes It All',
    tagline: 'Walking past others, climbing monumental steps, standing alone at the top',
  },
  {
    id: 'midnight-walk',
    name: 'Midnight Rain Walk',
    tagline: 'Solitary walk across a rain-swept city bridge under glowing streetlamps',
  },
  {
    id: 'ocean-farewell',
    name: 'Ocean Farewell',
    tagline: 'Two figures parting on a moonlit cliff overlooking rolling waves',
  },
  {
    id: 'cosmic-odyssey',
    name: 'Cosmic Odyssey',
    tagline: 'Weightless drift through monoliths toward a radiant dying star',
  },
];

interface ActTemplate {
  title: string;
  subtitle: string;
  environment: EnvironmentId;
  pose: CharacterPoseId;
  camera: CameraShotId;
  hasWings: boolean;
  hasCompanion: boolean;
  sunIntensity: number;
  weather: WeatherId;
}

const ARCHETYPES: Record<Exclude<StoryPresetId, 'custom'>, { title: string; acts: ActTemplate[] }> = {
  icarus: {
    title: 'Icarus — Too Close to the Sun',
    acts: [
      {
        title: 'ACT I · WINGS OF WAX',
        subtitle: 'Wings unfurl above the quiet dawn horizon',
        environment: 'ocean-cliff',
        pose: 'solitude',
        camera: 'establishing-wide',
        hasWings: true,
        hasCompanion: false,
        sunIntensity: 0.58,
        weather: 'embers',
      },
      {
        title: 'ACT II · THE ASCENT',
        subtitle: 'Rising through the clouds toward the gold',
        environment: 'sun-sky',
        pose: 'fly-ascend',
        camera: 'low-angle-heroic',
        hasWings: true,
        hasCompanion: false,
        sunIntensity: 0.82,
        weather: 'feathers',
      },
      {
        title: 'ACT III · TOO CLOSE TO THE SUN',
        subtitle: 'Fingertips inches from the blinding sun',
        environment: 'sun-sky',
        pose: 'reach-sun',
        camera: 'closeup-reach',
        hasWings: true,
        hasCompanion: false,
        sunIntensity: 1.0,
        weather: 'feathers',
      },
      {
        title: 'ACT IV · THE FALL',
        subtitle: 'Feathers drifting as the sky lets go',
        environment: 'sun-sky',
        pose: 'fall',
        camera: 'slowmo-fall',
        hasWings: true,
        hasCompanion: false,
        sunIntensity: 0.52,
        weather: 'feathers',
      },
    ],
  },
  'winner-takes-all': {
    title: 'The Winner Takes It All',
    acts: [
      {
        title: 'ACT I · THE LONG WALK',
        subtitle: 'Walking steady while the past falls behind',
        environment: 'summit-stairs',
        pose: 'walk',
        camera: 'side-tracking',
        hasWings: false,
        hasCompanion: true,
        sunIntensity: 0.65,
        weather: 'embers',
      },
      {
        title: 'ACT II · CLIMBING HIGHER',
        subtitle: 'Step by step toward the spotlight summit',
        environment: 'summit-stairs',
        pose: 'climb',
        camera: 'low-angle-heroic',
        hasWings: false,
        hasCompanion: true,
        sunIntensity: 0.85,
        weather: 'embers',
      },
      {
        title: 'ACT III · THE CROWN',
        subtitle: 'At the apex — the winner takes it all',
        environment: 'summit-stairs',
        pose: 'triumph',
        camera: 'establishing-wide',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 1.0,
        weather: 'embers',
      },
      {
        title: 'ACT IV · STANDING ALONE',
        subtitle: 'Tall at the summit, completely alone',
        environment: 'summit-stairs',
        pose: 'solitude',
        camera: 'pullback-solitude',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 0.62,
        weather: 'embers',
      },
    ],
  },
  'midnight-walk': {
    title: 'Midnight Rain Walk',
    acts: [
      {
        title: 'ACT I · STREETLIGHTS',
        subtitle: 'Footsteps echoing under cold sodium lamps',
        environment: 'rain-bridge',
        pose: 'walk',
        camera: 'side-tracking',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 0.55,
        weather: 'rain',
      },
      {
        title: 'ACT II · THROUGH THE RAIN',
        subtitle: 'City towers watching through silver rain',
        environment: 'rain-bridge',
        pose: 'walk',
        camera: 'establishing-wide',
        hasWings: false,
        hasCompanion: true,
        sunIntensity: 0.72,
        weather: 'rain',
      },
      {
        title: 'ACT III · EDGE OF THE BRIDGE',
        subtitle: 'Searching the skyline for one familiar light',
        environment: 'rain-bridge',
        pose: 'reach-sun',
        camera: 'closeup-reach',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 0.9,
        weather: 'rain',
      },
      {
        title: 'ACT IV · FADING INTO MIST',
        subtitle: 'Quiet silhouette swallowed by midnight',
        environment: 'rain-bridge',
        pose: 'solitude',
        camera: 'pullback-solitude',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 0.48,
        weather: 'rain',
      },
    ],
  },
  'ocean-farewell': {
    title: 'Ocean Farewell',
    acts: [
      {
        title: 'ACT I · BY THE TIDE',
        subtitle: 'Two shadows standing at the edge of the sea',
        environment: 'ocean-cliff',
        pose: 'solitude',
        camera: 'establishing-wide',
        hasWings: false,
        hasCompanion: true,
        sunIntensity: 0.65,
        weather: 'embers',
      },
      {
        title: 'ACT II · DRIFTING APART',
        subtitle: 'Waves rising between unspoken words',
        environment: 'ocean-cliff',
        pose: 'walk',
        camera: 'side-tracking',
        hasWings: false,
        hasCompanion: true,
        sunIntensity: 0.8,
        weather: 'embers',
      },
      {
        title: 'ACT III · LAST REACH',
        subtitle: 'Reaching toward the distant moonlit horizon',
        environment: 'ocean-cliff',
        pose: 'reach-sun',
        camera: 'closeup-reach',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 1.0,
        weather: 'embers',
      },
      {
        title: 'ACT IV · ONLY THE OCEAN',
        subtitle: 'Left standing above the endless tide',
        environment: 'ocean-cliff',
        pose: 'solitude',
        camera: 'pullback-solitude',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 0.55,
        weather: 'embers',
      },
    ],
  },
  'cosmic-odyssey': {
    title: 'Cosmic Odyssey',
    acts: [
      {
        title: 'ACT I · ADRIFT',
        subtitle: 'Floating weightless among silent monoliths',
        environment: 'star-void',
        pose: 'drift',
        camera: 'establishing-wide',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 0.6,
        weather: 'stars',
      },
      {
        title: 'ACT II · TOWARD THE STAR',
        subtitle: 'Ascending into the pull of a distant sun',
        environment: 'star-void',
        pose: 'fly-ascend',
        camera: 'low-angle-heroic',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 0.82,
        weather: 'stars',
      },
      {
        title: 'ACT III · EVENT HORIZON',
        subtitle: 'Hands outstretched into radiant starlight',
        environment: 'star-void',
        pose: 'reach-sun',
        camera: 'closeup-reach',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 1.0,
        weather: 'stars',
      },
      {
        title: 'ACT IV · INFINITE QUIET',
        subtitle: 'A lone figure suspended in deep space',
        environment: 'star-void',
        pose: 'drift',
        camera: 'pullback-solitude',
        hasWings: false,
        hasCompanion: false,
        sunIntensity: 0.58,
        weather: 'stars',
      },
    ],
  },
};

export function parseLyrics(rawText: string, duration: number): LyricLine[] {
  const safeDur = Math.max(0.5, duration);
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) return [];

  const lrcPattern = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;
  const timed: LyricLine[] = [];
  const untimed: string[] = [];

  for (const line of rawLines) {
    const match = lrcPattern.exec(line);
    if (match) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracStr = match[3] || '0';
      const frac = Number(fracStr) / Math.pow(10, fracStr.length);
      const t = mins * 60 + secs + frac;
      const text = match[4].trim();
      if (text.length > 0 && t < safeDur) {
        timed.push({ startTime: t, endTime: safeDur, text });
      }
    } else {
      untimed.push(line);
    }
  }

  if (timed.length > 0) {
    timed.sort((a, b) => a.startTime - b.startTime);
    for (let i = 0; i < timed.length - 1; i++) {
      timed[i].endTime = Math.min(safeDur, Math.max(timed[i].startTime + 0.5, timed[i + 1].startTime));
    }
    timed[timed.length - 1].endTime = safeDur;
    return timed;
  }

  // Evenly distribute plain lyric lines across [0.6s, duration - 0.6s]
  const startPad = Math.min(0.6, safeDur * 0.08);
  const usable = Math.max(0.4, safeDur - startPad * 2);
  const step = usable / untimed.length;

  return untimed.map((text, idx) => ({
    startTime: startPad + idx * step,
    endTime: startPad + (idx + 1) * step,
    text,
  }));
}

export function inferStoryPresetFromPrompt(
  prompt: string,
  lyricsText = '',
  trackName = '',
): Exclude<StoryPresetId, 'custom'> {
  const hay = `${prompt} ${lyricsText} ${trackName}`.toLowerCase();

  const scores: Record<Exclude<StoryPresetId, 'custom'>, number> = {
    icarus: 0,
    'winner-takes-all': 0,
    'midnight-walk': 0,
    'ocean-farewell': 0,
    'cosmic-odyssey': 0,
  };

  const countMatches = (words: string[], weight = 1) => {
    let s = 0;
    for (const w of words) {
      if (hay.includes(w)) s += weight;
    }
    return s;
  };

  scores.icarus += countMatches([
    'icarus', 'wing', 'wings', 'wax', 'feather', 'feathers', 'too close', 'sun', 'fly', 'flight', 'soar', 'burn', 'fall',
  ], 2);

  scores['winner-takes-all'] += countMatches([
    'winner', 'takes it all', 'win', 'winning', 'loser', 'crown', 'king', 'queen', 'victory', 'climb', 'stairs', 'summit', 'top', 'trophy', 'alone', 'standing tall', 'abba',
  ], 2);

  scores['midnight-walk'] += countMatches([
    'rain', 'midnight', 'street', 'bridge', 'city', 'neon', 'night', 'lamp', 'shadow', 'walk', 'walking',
  ], 2);

  scores['ocean-farewell'] += countMatches([
    'ocean', 'sea', 'wave', 'waves', 'cliff', 'shore', 'goodbye', 'farewell', 'leave', 'leaving', 'apart', 'tide',
  ], 2);

  scores['cosmic-odyssey'] += countMatches([
    'space', 'star', 'stars', 'cosmos', 'cosmic', 'galaxy', 'orbit', 'astronaut', 'void', 'planet', 'monolith',
  ], 2);

  let best: Exclude<StoryPresetId, 'custom'> = 'icarus';
  let bestScore = -1;
  for (const [id, score] of Object.entries(scores) as Array<[Exclude<StoryPresetId, 'custom'>, number]>) {
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }

  return bestScore > 0 ? best : 'icarus';
}

/**
 * Finds the track's emotional climax timestamp (peak 3-second rolling vocal + energy window)
 * within [25%, 82%] of duration so Act III lands cleanly on the song's biggest musical swell.
 */
function findClimaxWindow(track: AnalyzedTrack): { climaxStart: number; climaxEnd: number } {
  const dur = Math.max(1.0, track.duration);
  const frames = track.frames;
  if (frames.length < 30 || dur < 4.0) {
    return { climaxStart: dur * 0.5, climaxEnd: dur * 0.78 };
  }

  const winFrames = Math.min(frames.length - 1, Math.round(track.fps * 3.0));
  const minIdx = Math.floor(frames.length * 0.25);
  const maxIdx = Math.max(minIdx + 1, Math.floor(frames.length * 0.78) - winFrames);

  let bestScore = -1;
  let bestCenterIdx = Math.floor(frames.length * 0.62);

  for (let i = minIdx; i <= maxIdx; i += 6) {
    let sum = 0;
    for (let j = 0; j < winFrames; j += 3) {
      const fr = frames[i + j];
      sum += fr.energySmooth * 0.58 + fr.vocal * 0.42;
    }
    if (sum > bestScore) {
      bestScore = sum;
      bestCenterIdx = i + (winFrames >> 1);
    }
  }

  const centerTime = frames[Math.min(frames.length - 1, bestCenterIdx)].time;
  const act3Half = Math.max(1.2, dur * 0.14);
  const climaxStart = Math.max(dur * 0.34, Math.min(dur * 0.68, centerTime - act3Half));
  const climaxEnd = Math.min(dur * 0.86, Math.max(climaxStart + 1.2, centerTime + act3Half));
  return { climaxStart, climaxEnd };
}

export function generateStoryScript(
  track: AnalyzedTrack,
  options: {
    presetId: StoryPresetId;
    prompt: string;
    lyricsText: string;
  },
): StoryScript {
  const dur = Math.max(0.5, track.duration);
  const resolvedPreset: Exclude<StoryPresetId, 'custom'> =
    options.presetId === 'custom'
      ? inferStoryPresetFromPrompt(options.prompt, options.lyricsText, track.name)
      : options.presetId;

  const archetype = ARCHETYPES[resolvedPreset];
  const { climaxStart, climaxEnd } = findClimaxWindow(track);

  // Split [0..climaxStart] into Act I + Act II, [climaxStart..climaxEnd] = Act III, [climaxEnd..dur] = Act IV
  const act1End = climaxStart * 0.46;
  const boundaries: Array<[number, number]> = [
    [0, act1End],
    [act1End, climaxStart],
    [climaxStart, climaxEnd],
    [climaxEnd, dur],
  ];

  // Apply custom prompt modifiers on top of the selected archetype
  const promptLower = options.prompt.toLowerCase();
  const forceWings = /\b(wing|wings|angel|fly|flying|icarus)\b/.test(promptLower);
  const forceRain = /\b(rain|storm|drizzle)\b/.test(promptLower);
  const forceStairs = /\b(stair|stairs|steps|climb|summit|trophy|winner)\b/.test(promptLower);
  const forceSun = /\b(sun|solar|gold|light)\b/.test(promptLower);
  const forceSpace = /\b(space|star|stars|galaxy|cosmos)\b/.test(promptLower);

  const acts: StoryAct[] = archetype.acts.map((tpl, idx) => {
    const [startTime, endTime] = boundaries[idx];
    let environment = tpl.environment;
    let weather = tpl.weather;
    let hasWings = tpl.hasWings || forceWings;

    if (options.presetId === 'custom') {
      if (forceRain) {
        weather = 'rain';
        if (idx === 1 || idx === 2) environment = 'rain-bridge';
      }
      if (forceStairs && idx >= 1) environment = 'summit-stairs';
      if (forceSun && idx >= 1) environment = 'sun-sky';
      if (forceSpace && idx >= 1) {
        environment = 'star-void';
        weather = 'stars';
      }
    }

    return {
      id: idx,
      startTime,
      endTime,
      title: tpl.title,
      subtitle: tpl.subtitle,
      environment,
      pose: tpl.pose,
      camera: tpl.camera,
      hasWings,
      hasCompanion: tpl.hasCompanion,
      sunIntensity: tpl.sunIntensity,
      weather,
      transition: idx === 0 ? 'crossfade' : idx === 2 ? 'radial' : 'crossfade',
      transitionDuration: Math.min(1.1, Math.max(0.35, (endTime - startTime) * 0.18)),
    };
  });

  const lyrics = parseLyrics(options.lyricsText, dur);

  return {
    presetId: resolvedPreset,
    title:
      options.prompt.trim().length > 0 && options.presetId === 'custom'
        ? options.prompt.trim().slice(0, 48)
        : archetype.title,
    prompt: options.prompt,
    acts,
    lyrics,
  };
}
