export type KenBurnsMotion = 'zoom' | 'pan' | 'static';

export interface KenBurnsTransform {
  scale: number;
  panX: number; // -1..1 normalized offset inside available slack
  panY: number;
}

/**
 * Computes deterministic Ken Burns camera motion (ecoay/ascii-music-video style)
 * driven smoothly by normalized playback progress & musical energy.
 */
export function computeKenBurnsTransform(
  motion: KenBurnsMotion,
  progress01: number,
  energySmooth: number,
): KenBurnsTransform {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  const e = Math.max(0, Math.min(1, Number.isFinite(energySmooth) ? energySmooth : 0));

  if (motion === 'static') {
    return { scale: 1.0, panX: 0, panY: 0 };
  }
  if (motion === 'pan') {
    return {
      scale: 1.14 + e * 0.04,
      panX: -0.7 + p * 1.4,
      panY: Math.sin(p * Math.PI) * -0.25,
    };
  }
  // 'zoom'
  return {
    scale: 1.02 + p * 0.22 + e * 0.04,
    panX: Math.sin(p * Math.PI * 0.5) * 0.15,
    panY: -p * 0.12,
  };
}

export class MediaSourceController {
  public readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  private kind: 'none' | 'image' | 'video' = 'none';
  private name = '';
  private objectUrl: string | null = null;
  private imageEl: HTMLImageElement | null = null;
  private videoEl: HTMLVideoElement | null = null;
  public motion: KenBurnsMotion = 'zoom';

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 720;
    this.canvas.height = 406;
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
  }

  public getStatus(): { kind: 'none' | 'image' | 'video'; name: string } {
    return { kind: this.kind, name: this.name };
  }

  public async loadFile(file: File): Promise<{ kind: 'image' | 'video'; name: string }> {
    this.clearSource();
    const url = URL.createObjectURL(file);
    this.objectUrl = url;
    this.name = file.name;

    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);

    if (isVideo) {
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'auto';

      await new Promise<void>((resolve, reject) => {
        const onReady = () => {
          cleanup();
          resolve();
        };
        const onErr = () => {
          cleanup();
          reject(new Error(`Could not decode video "${file.name}".`));
        };
        const cleanup = () => {
          video.removeEventListener('loadeddata', onReady);
          video.removeEventListener('error', onErr);
        };
        video.addEventListener('loadeddata', onReady);
        video.addEventListener('error', onErr);
      });

      this.videoEl = video;
      this.kind = 'video';
      return { kind: 'video', name: file.name };
    }

    const img = new Image();
    img.src = url;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(`Could not load image "${file.name}".`));
    });
    this.imageEl = img;
    this.kind = 'image';
    return { kind: 'image', name: file.name };
  }

  public async seekVideoTo(timeSec: number): Promise<void> {
    if (this.kind !== 'video' || !this.videoEl) return;
    const vid = this.videoEl;
    const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 10;
    const target = ((timeSec % dur) + dur) % dur;

    if (Math.abs(vid.currentTime - target) < 0.012) return;

    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        vid.removeEventListener('seeked', finish);
        resolve();
      };
      vid.addEventListener('seeked', finish);
      vid.currentTime = target;
      setTimeout(finish, 240);
    });
  }

  public renderFrame(
    width: number,
    height: number,
    timeSec: number,
    progress01: number,
    energySmooth: number,
    isPlaying: boolean,
  ): HTMLCanvasElement {
    const rw = Math.max(160, Math.min(720, width & ~1));
    const rh = Math.max(120, Math.min(720, height & ~1));
    if (this.canvas.width !== rw || this.canvas.height !== rh) {
      this.canvas.width = rw;
      this.canvas.height = rh;
    }

    const ctx = this.ctx;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, rw, rh);

    const drawSource = (src: HTMLImageElement | HTMLVideoElement, sw: number, sh: number) => {
      if (sw <= 0 || sh <= 0) return;
      const kb = computeKenBurnsTransform(this.motion, progress01, energySmooth);
      const coverScale = Math.max(rw / sw, rh / sh) * kb.scale;
      const dw = sw * coverScale;
      const dh = sh * coverScale;
      const slackX = Math.max(0, dw - rw);
      const slackY = Math.max(0, dh - rh);
      const dx = (rw - dw) * 0.5 + kb.panX * slackX * 0.5;
      const dy = (rh - dh) * 0.5 + kb.panY * slackY * 0.5;
      ctx.drawImage(src, dx, dy, dw, dh);
    };

    if (this.kind === 'image' && this.imageEl) {
      drawSource(this.imageEl, this.imageEl.naturalWidth, this.imageEl.naturalHeight);
      return this.canvas;
    }

    if (this.kind === 'video' && this.videoEl) {
      const vid = this.videoEl;
      if (isPlaying && vid.paused) {
        vid.play().catch(() => {});
      } else if (!isPlaying && !vid.paused) {
        vid.pause();
      }
      drawSource(vid, vid.videoWidth, vid.videoHeight);
      return this.canvas;
    }

    // Elegant procedural placeholder when no external image/video has been uploaded yet
    const grad = ctx.createRadialGradient(
      rw * 0.5,
      rh * (0.42 - Math.sin(timeSec * 0.6) * 0.05),
      rw * 0.04,
      rw * 0.5,
      rh * 0.5,
      rw * 0.55,
    );
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.32, '#94a3b8');
    grad.addColorStop(0.75, '#1e293b');
    grad.addColorStop(1, '#000000');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, rw, rh);

    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(rw * 0.5, rh * 0.48, Math.min(rw, rh) * (0.24 + energySmooth * 0.06), 0, Math.PI * 2);
    ctx.stroke();

    return this.canvas;
  }

  public clearSource(): void {
    if (this.videoEl) {
      this.videoEl.pause();
      this.videoEl.src = '';
      this.videoEl = null;
    }
    this.imageEl = null;
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.kind = 'none';
    this.name = '';
  }

  public dispose(): void {
    this.clearSource();
  }
}
