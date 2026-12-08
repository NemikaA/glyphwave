export type SectionType =
  | 'intro'
  | 'verse'
  | 'buildup'
  | 'drop'
  | 'breakdown'
  | 'outro';

export type MoodProfile =
  | 'atmospheric'
  | 'groove'
  | 'cinematic'
  | 'energetic';

export interface AudioFrame {
  time: number;
  rms: number;
  energy: number;
  energySmooth: number;
  subBass: number;
  bass: number;
  lowMid: number;
  mid: number;
  highMid: number;
  treble: number;
  vocal: number;
  harmonic: number;
  percussive: number;
  harmonicShift: number;
  flux: number;
  centroid: number;
  flatness: number;
  isOnset: boolean;
  onsetStrength: number;
  isKick: boolean;
  kickStrength: number;
  isSnare: boolean;
  snareStrength: number;
  beatPhase: number;
  beatIndex: number;
  barIndex: number;
  sectionType: SectionType;
  spectrum32: Float32Array;
  chroma12: Float32Array;
}

export interface AudioSection {
  startTime: number;
  endTime: number;
  type: SectionType;
  avgEnergy: number;
}

export interface AnalyzedTrack {
  name: string;
  duration: number;
  sampleRate: number;
  bpm: number;
  mood: MoodProfile;
  seed: number;
  fps: number;
  frames: AudioFrame[];
  waveformPeaks: Float32Array;
  sections: AudioSection[];
  audioBuffer: AudioBuffer;
}
