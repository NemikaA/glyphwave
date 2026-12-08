# GlyphWave — Code-Driven Procedural ASCII Music Video Studio

Generate dynamic, audio-reactive ASCII music videos purely in code (zero ML weights, zero external APIs, zero FFmpeg required).

## Features
- **Pure TypeScript Audio DSP**: 60fps STFT analysis, 6 frequency bands, spectral flux/centroid/flatness, onset/kick/snare detection, BPM estimation, and structural section segmentation.
- **Procedural Visual Engine**: Audio-choreographed generative scenes with multi-theme palettes, bloom, CRT scanlines, beat chromatic aberration, and storyboard cue editing.
- **In-Browser Video Export**: Offline H.264 + AAC `.mp4` export via WebCodecs + `mp4-muxer` with automatic `MediaRecorder` `.webm` fallback.

## Run Locally

```bash
npm install
npm run dev
```
