import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { AnalyzedTrack } from '../audio/types.ts';
import { loadCustom3DModel, type LoadedCustomModel } from '../cinema/customAssetLoader.ts';
import type { MediaSourceController } from '../cinema/mediaEngine.ts';
import { ThreeStoryRenderer } from '../cinema/storyRenderer.ts';
import type { StoryScript } from '../cinema/types.ts';
import { WebGLAsciiEngine } from '../engine/webglPipeline.ts';
import {
  VideoFrameCompositor,
  type AspectRatioId,
  type SceneCue,
  type StudioVisualConfig,
} from '../visuals/choreographer.ts';

export type ExportResolution = '720p' | '1080p';
export type ExportFormat = 'mp4' | 'webm';

export interface ExportOptions {
  resolution: ExportResolution;
  fps: 30 | 60;
  format: ExportFormat;
}

export interface ExportProgress {
  phase: 'preparing' | 'encoding-audio' | 'encoding-video' | 'muxing' | 'recording';
  progress: number;
  currentFrame: number;
  totalFrames: number;
  etaSeconds: number;
  message: string;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  format: ExportFormat;
}

export function getExportDimensions(
  aspectRatio: AspectRatioId,
  resolution: ExportResolution,
): { width: number; height: number } {
  const shortSide = resolution === '1080p' ? 1080 : 720;
  const longSide = resolution === '1080p' ? 1920 : 1280;

  let width = longSide;
  let height = shortSide;
  if (aspectRatio === '4:5') {
    width = shortSide;
    height = resolution === '1080p' ? 1350 : 900;
  } else if (aspectRatio === '1:1') {
    width = shortSide;
    height = shortSide;
  } else if (aspectRatio === '9:16') {
    width = shortSide;
    height = longSide;
  }

  return {
    width: width & ~1,
    height: height & ~1,
  };
}

export function isWebCodecsAvailable(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioData !== 'undefined'
  );
}

async function probeH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const codecs = ['avc1.640028', 'avc1.4d0028', 'avc1.420028', 'avc1.42001f'];
  for (const codec of codecs) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
      hardwareAcceleration: 'prefer-hardware',
    };
    try {
      const res = await VideoEncoder.isConfigSupported(config);
      if (res.supported) return res.config ?? config;
    } catch {
      // Try next
    }
    const fallbackConfig: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
    };
    try {
      const res = await VideoEncoder.isConfigSupported(fallbackConfig);
      if (res.supported) return res.config ?? fallbackConfig;
    } catch {
      // Try next
    }
  }
  return null;
}

async function probeAudioConfig(
  sampleRate: number,
  numberOfChannels: number,
): Promise<{ config: AudioEncoderConfig; muxerCodec: 'aac' | 'opus' } | null> {
  if (typeof AudioEncoder === 'undefined') return null;

  const candidates: Array<{ codec: string; muxerCodec: 'aac' | 'opus'; bitrate: number }> = [
    { codec: 'mp4a.40.2', muxerCodec: 'aac', bitrate: 192_000 },
    { codec: 'opus', muxerCodec: 'opus', bitrate: 160_000 },
  ];

  for (const c of candidates) {
    const cfg: AudioEncoderConfig = {
      codec: c.codec,
      sampleRate,
      numberOfChannels,
      bitrate: c.bitrate,
    };
    try {
      const res = await AudioEncoder.isConfigSupported(cfg);
      if (res.supported) {
        return { config: res.config ?? cfg, muxerCodec: c.muxerCodec };
      }
    } catch {
      // Try next
    }
  }
  return null;
}

function sanitizeFilename(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return base || 'glyphwave-track';
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function exportMp4Offline(
  track: AnalyzedTrack,
  cues: SceneCue[],
  storyScript: StoryScript | null,
  customHeroFile: File | null,
  mediaSource: MediaSourceController | null,
  visualConfig: StudioVisualConfig,
  exportOpts: ExportOptions,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const { width, height } = getExportDimensions(
    visualConfig.aspectRatio,
    exportOpts.resolution,
  );
  const fps = exportOpts.fps;
  const bitrate = exportOpts.resolution === '1080p' ? 12_000_000 : 7_000_000;

  onProgress({
    phase: 'preparing',
    progress: 0.01,
    currentFrame: 0,
    totalFrames: Math.max(1, Math.ceil(track.duration * fps)),
    etaSeconds: 0,
    message: 'Checking WebCodecs H.264 & AAC support...',
  });

  const videoConfig = await probeH264Config(width, height, fps, bitrate);
  if (!videoConfig) {
    throw new Error('H.264 VideoEncoder is not supported on this browser.');
  }

  const audioBuffer = track.audioBuffer;
  const numChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const sampleRate = audioBuffer.sampleRate;
  const audioProbe = await probeAudioConfig(sampleRate, numChannels);
  if (!audioProbe) {
    throw new Error('AAC/Opus AudioEncoder is not supported on this browser.');
  }

  const totalFrames = Math.max(1, Math.ceil(track.duration * fps));
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
      frameRate: fps,
    },
    audio: {
      codec: audioProbe.muxerCodec,
      numberOfChannels: numChannels,
      sampleRate,
    },
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => {
      muxer.addAudioChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure(videoConfig);
  audioEncoder.configure(audioProbe.config);

  const engine = new WebGLAsciiEngine();
  const storyRenderer =
    visualConfig.engineMode === 'story' || visualConfig.engineMode === 'filigree'
      ? new ThreeStoryRenderer()
      : null;
  let exportCustomModel: LoadedCustomModel | null = null;

  try {
    if (storyRenderer && customHeroFile) {
      exportCustomModel = await loadCustom3DModel(customHeroFile);
      storyRenderer.setCustomHero(exportCustomModel);
    }

    const chunkFrames = 4096;
    const totalAudioFrames = audioBuffer.length;
    const totalAudioChunks = Math.ceil(totalAudioFrames / chunkFrames);

    for (let c = 0; c < totalAudioChunks; c++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      if (encoderError) throw encoderError;

      const offset = c * chunkFrames;
      const count = Math.min(chunkFrames, totalAudioFrames - offset);
      const planarData = new Float32Array(count * numChannels);

      for (let ch = 0; ch < numChannels; ch++) {
        const chData = audioBuffer.getChannelData(ch);
        const dstOffset = ch * count;
        for (let i = 0; i < count; i++) {
          const s = chData[offset + i];
          planarData[dstOffset + i] = s < -1 ? -1 : s > 1 ? 1 : s;
        }
      }

      const timestampUs = Math.round((offset / sampleRate) * 1_000_000);
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: count,
        numberOfChannels: numChannels,
        timestamp: timestampUs,
        data: planarData,
      });

      try {
        audioEncoder.encode(audioData);
      } finally {
        audioData.close();
      }

      if (c % 24 === 0) {
        onProgress({
          phase: 'encoding-audio',
          progress: 0.04 + (c / Math.max(1, totalAudioChunks)) * 0.1,
          currentFrame: 0,
          totalFrames,
          etaSeconds: 0,
          message: `Encoding audio stream (${Math.round((c / Math.max(1, totalAudioChunks)) * 100)}%)...`,
        });
        await yieldToMain();
      }
    }

    await audioEncoder.flush();

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false })!;
    const compositor = new VideoFrameCompositor();
    engine.resetFeedback();

    const frameDurationUs = Math.round(1_000_000 / fps);
    const keyFrameInterval = fps * 2;
    const startPerf = performance.now();

    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
      if (encoderError) throw encoderError;

      while (videoEncoder.encodeQueueSize > 8) {
        if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
        if (encoderError) throw encoderError;
        await yieldToMain();
      }

      const t = f / fps;
      if (visualConfig.engineMode === 'media' && mediaSource) {
        await mediaSource.seekVideoTo(t);
      }

      compositor.renderFrame({
        targetCtx: ctx,
        width,
        height,
        track,
        cues,
        storyScript,
        storyRenderer,
        mediaSource,
        isPlaying: false,
        time: t,
        config: visualConfig,
        engine,
      });

      const timestampUs = Math.round(t * 1_000_000);
      const videoFrame = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      try {
        videoEncoder.encode(videoFrame, {
          keyFrame: f % keyFrameInterval === 0,
        });
      } finally {
        videoFrame.close();
      }

      if (f % 6 === 0 || f === totalFrames - 1) {
        const elapsed = (performance.now() - startPerf) / 1000;
        const rate = f > 0 ? f / Math.max(0.05, elapsed) : 0;
        const remaining = rate > 0 ? Math.max(0, (totalFrames - f) / rate) : 0;

        onProgress({
          phase: 'encoding-video',
          progress: 0.14 + ((f + 1) / totalFrames) * 0.82,
          currentFrame: f + 1,
          totalFrames,
          etaSeconds: remaining,
          message: `Rendering ASCII frame ${f + 1} / ${totalFrames}`,
        });
        await yieldToMain();
      }
    }

    onProgress({
      phase: 'muxing',
      progress: 0.97,
      currentFrame: totalFrames,
      totalFrames,
      etaSeconds: 0,
      message: 'Finalizing MP4 container...',
    });

    await videoEncoder.flush();
    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    return {
      blob,
      filename: `${sanitizeFilename(track.name)}-ascii.mp4`,
      format: 'mp4',
    };
  } finally {
    exportCustomModel?.dispose();
    storyRenderer?.dispose();
    engine.dispose();
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {
      // ignore
    }
    try {
      if (audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {
      // ignore
    }
  }
}

async function exportWebmLive(
  track: AnalyzedTrack,
  cues: SceneCue[],
  storyScript: StoryScript | null,
  customHeroFile: File | null,
  mediaSource: MediaSourceController | null,
  visualConfig: StudioVisualConfig,
  exportOpts: ExportOptions,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const { width, height } = getExportDimensions(
    visualConfig.aspectRatio,
    exportOpts.resolution,
  );
  const fps = exportOpts.fps;
  const totalFrames = Math.max(1, Math.ceil(track.duration * fps));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const engine = new WebGLAsciiEngine();
  const storyRenderer =
    visualConfig.engineMode === 'story' || visualConfig.engineMode === 'filigree'
      ? new ThreeStoryRenderer()
      : null;
  let exportCustomModel: LoadedCustomModel | null = null;
  if (storyRenderer && customHeroFile) {
    exportCustomModel = await loadCustom3DModel(customHeroFile);
    storyRenderer.setCustomHero(exportCustomModel);
  }
  const compositor = new VideoFrameCompositor();

  compositor.renderFrame({
    targetCtx: ctx,
    width,
    height,
    track,
    cues,
    storyScript,
    storyRenderer,
    mediaSource,
    isPlaying: true,
    time: 0,
    config: visualConfig,
    engine,
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx({ sampleRate: track.sampleRate });
  await audioCtx.resume();

  const dest = audioCtx.createMediaStreamDestination();
  const source = audioCtx.createBufferSource();
  source.buffer = track.audioBuffer;
  source.connect(dest);

  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeTypes = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const mimeType =
    mimeTypes.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: exportOpts.resolution === '1080p' ? 12_000_000 : 7_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  return new Promise<ExportResult>((resolve, reject) => {
    let rafId = 0;
    let settled = false;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      exportCustomModel?.dispose();
      storyRenderer?.dispose();
      engine.dispose();
      try {
        source.stop();
      } catch {
        // ignore
      }
      canvasStream.getTracks().forEach((t) => t.stop());
      dest.stream.getTracks().forEach((t) => t.stop());
      audioCtx.close().catch(() => {});
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      cleanup();
      reject(new DOMException('Export cancelled', 'AbortError'));
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const blob = new Blob(chunks, { type: mimeType });
      resolve({
        blob,
        filename: `${sanitizeFilename(track.name)}-ascii.webm`,
        format: 'webm',
      });
    };

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('MediaRecorder failed while capturing WebM video.'));
    };

    recorder.start(250);
    const startTime = audioCtx.currentTime;
    source.start(startTime);

    const tick = () => {
      if (settled) return;
      const elapsed = Math.max(0, audioCtx.currentTime - startTime);
      const clamped = Math.min(track.duration, elapsed);

      compositor.renderFrame({
        targetCtx: ctx,
        width,
        height,
        track,
        cues,
        storyScript,
        storyRenderer,
        mediaSource,
        isPlaying: true,
        time: clamped,
        config: visualConfig,
        engine,
      });

      const currentFrame = Math.min(totalFrames, Math.round(clamped * fps));
      onProgress({
        phase: 'recording',
        progress: Math.min(0.99, clamped / Math.max(0.1, track.duration)),
        currentFrame,
        totalFrames,
        etaSeconds: Math.max(0, track.duration - clamped),
        message: `Live WebM capture: ${clamped.toFixed(1)}s / ${track.duration.toFixed(1)}s`,
      });

      if (elapsed >= track.duration) {
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}

export async function exportAsciiVideo(
  track: AnalyzedTrack,
  cues: SceneCue[],
  storyScript: StoryScript | null,
  customHeroFile: File | null,
  mediaSource: MediaSourceController | null,
  visualConfig: StudioVisualConfig,
  exportOpts: ExportOptions,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  if (exportOpts.format === 'mp4') {
    if (!isWebCodecsAvailable()) {
      return exportWebmLive(
        track,
        cues,
        storyScript,
        customHeroFile,
        mediaSource,
        visualConfig,
        { ...exportOpts, format: 'webm' },
        onProgress,
        signal,
      );
    }
    try {
      return await exportMp4Offline(
        track,
        cues,
        storyScript,
        customHeroFile,
        mediaSource,
        visualConfig,
        exportOpts,
        onProgress,
        signal,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      onProgress({
        phase: 'preparing',
        progress: 0.02,
        currentFrame: 0,
        totalFrames: Math.max(1, Math.ceil(track.duration * exportOpts.fps)),
        etaSeconds: track.duration,
        message: 'MP4 encoder unavailable; switching to WebM live capture...',
      });
      return exportWebmLive(
        track,
        cues,
        storyScript,
        customHeroFile,
        mediaSource,
        visualConfig,
        { ...exportOpts, format: 'webm' },
        onProgress,
        signal,
      );
    }
  }

  return exportWebmLive(
    track,
    cues,
    storyScript,
    customHeroFile,
    mediaSource,
    visualConfig,
    exportOpts,
    onProgress,
    signal,
  );
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
