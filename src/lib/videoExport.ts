import type {
  AdjustmentSettings,
  BackgroundSettings,
  CropRect,
  EditRegion,
  MaskSettings,
  MaskStroke,
} from '../types/editor';
import { renderProcessedFrame } from './imageEngine';

export interface VideoExportParams {
  videoUrl: string;
  sourceWidth: number;
  sourceHeight: number;
  duration: number;
  regions: EditRegion[];
  maskStrokes: MaskStroke[];
  maskSettings: MaskSettings;
  crop: CropRect;
  background: BackgroundSettings;
  adjustments: AdjustmentSettings;
  featherEnabled: boolean;
  includeAudio: boolean;
  onProgress: (pct: number, label: string) => void;
  signal?: AbortSignal;
}

/**
 * Exports a cleaned video entirely on the user's device using HTML5 Canvas + MediaRecorder.
 * Applies active watermark removals strictly within each region's timeline [startTime, endTime].
 */
export async function exportCleanedVideo(params: VideoExportParams): Promise<{
  blob: Blob;
  mimeType: string;
  extension: string;
}> {
  const {
    videoUrl,
    sourceWidth,
    sourceHeight,
    duration,
    regions,
    maskStrokes,
    maskSettings,
    crop,
    background,
    adjustments,
    featherEnabled,
    includeAudio,
    onProgress,
    signal,
  } = params;

  const mimeCandidates = [
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
    { mime: 'video/mp4', ext: 'mp4' },
  ];

  const chosen = mimeCandidates.find(
    (c) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)
  ) ?? { mime: 'video/webm', ext: 'webm' };

  const video = document.createElement('video');
  video.src = videoUrl;
  video.muted = !includeAudio;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error('Could not load source video for export.'));
    };
    const cleanup = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onErr);
    };
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('error', onErr);
    video.load();
  });

  const vw = video.videoWidth || sourceWidth || 1280;
  const vh = video.videoHeight || sourceHeight || 720;
  const totalDur = Math.max(0.2, Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration);

  // Target canvas matches cropped dimensions
  const outCanvas = document.createElement('canvas');
  const maxDim = Math.max(vw, vh) > 1280 ? 1280 : undefined;
  renderProcessedFrame(
    {
      source: video,
      sourceWidth: vw,
      sourceHeight: vh,
      currentTime: 0,
      regions,
      maskStrokes,
      maskSettings,
      crop,
      background,
      adjustments,
      featherEnabled,
      livePreview: true,
      maxRenderDim: maxDim,
    },
    outCanvas
  );

  const canvasStream = outCanvas.captureStream(30);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  if (includeAudio) {
    try {
      const vidWithCapture = video as HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      };
      const mediaStream = vidWithCapture.captureStream?.() ?? vidWithCapture.mozCaptureStream?.();
      if (mediaStream) {
        const audioTracks = mediaStream.getAudioTracks();
        audioTracks.forEach((t) => tracks.push(t));
      }
    } catch {
      // Ignore audio capture restriction gracefully
    }
  }

  const combined = new MediaStream(tracks);
  const recorder = new MediaRecorder(combined, {
    mimeType: chosen.mime,
    videoBitsPerSecond: 4_200_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  video.currentTime = 0;
  onProgress(2, 'Preparing frames…');

  let aborted = false;
  const onAbort = () => {
    aborted = true;
    try {
      video.pause();
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {
      // Ignore
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      combined.getTracks().forEach((t) => t.stop());
      if (aborted) {
        reject(new Error('Export cancelled.'));
      } else {
        resolve(new Blob(chunks, { type: chosen.mime.split(';')[0] }));
      }
    };
    recorder.onerror = () => reject(new Error('Video encoder encountered an error.'));
  });

  recorder.start(120);
  await video.play();

  await new Promise<void>((resolve) => {
    let raf = 0;
    const renderLoop = () => {
      if (aborted) {
        cancelAnimationFrame(raf);
        resolve();
        return;
      }

      renderProcessedFrame(
        {
          source: video,
          sourceWidth: vw,
          sourceHeight: vh,
          currentTime: video.currentTime,
          regions,
          maskStrokes,
          maskSettings,
          crop,
          background,
          adjustments,
          featherEnabled,
          livePreview: true,
          maxRenderDim: maxDim,
        },
        outCanvas
      );

      const pct = Math.min(99, Math.max(2, Math.round((video.currentTime / totalDur) * 100)));
      onProgress(pct, `Rendering ${video.currentTime.toFixed(1)}s / ${totalDur.toFixed(1)}s`);

      if (video.ended || video.currentTime >= totalDur - 0.02) {
        cancelAnimationFrame(raf);
        resolve();
        return;
      }
      raf = requestAnimationFrame(renderLoop);
    };
    raf = requestAnimationFrame(renderLoop);
  });

  video.pause();
  if (recorder.state !== 'inactive') {
    recorder.stop();
  }
  signal?.removeEventListener('abort', onAbort);

  const blob = await donePromise;
  onProgress(100, 'Finished');
  return {
    blob,
    mimeType: chosen.mime.split(';')[0],
    extension: chosen.ext,
  };
}

/** Extract evenly spaced filmstrip thumbnail URLs directly from a local video */
export async function extractVideoFilmstrip(
  videoUrl: string,
  duration: number,
  count = 8
): Promise<string[]> {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const video = document.createElement('video');
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  try {
    await new Promise<void>((resolve, reject) => {
      const ok = () => {
        video.removeEventListener('loadeddata', ok);
        video.removeEventListener('error', err);
        resolve();
      };
      const err = () => {
        video.removeEventListener('loadeddata', ok);
        video.removeEventListener('error', err);
        reject(new Error('load failed'));
      };
      video.addEventListener('loadeddata', ok);
      video.addEventListener('error', err);
      video.load();
    });

    const thumbs: string[] = [];
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 90;
    const ctx = c.getContext('2d');
    if (!ctx) return [];

    for (let i = 0; i < count; i++) {
      const t = Math.min(duration - 0.05, Math.max(0, (i / Math.max(1, count - 1)) * (duration * 0.96)));
      await new Promise<void>((resolve) => {
        const done = () => {
          video.removeEventListener('seeked', done);
          resolve();
        };
        video.addEventListener('seeked', done);
        video.currentTime = t;
        setTimeout(resolve, 400);
      });
      ctx.drawImage(video, 0, 0, c.width, c.height);
      thumbs.push(c.toDataURL('image/jpeg', 0.68));
    }
    return thumbs;
  } catch {
    return [];
  }
}
