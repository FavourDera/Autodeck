import type { EditRegion, MediaAsset } from '../types/editor';

/** Draws a lush procedural alpine lake frame (matching the calm cobalt aesthetic) with removable watermark overlays */
export function drawAlpineLakeScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t = 0,
  includeWatermark = true
) {
  ctx.save();

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.44);
  sky.addColorStop(0, '#4f86c6');
  sky.addColorStop(0.55, '#89b7e2');
  sky.addColorStop(1, '#cbe1f4');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.45);

  // Soft drifting clouds
  const cloudShift = (t * 14) % (w + 300);
  const drawCloud = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
    ctx.fillStyle = `rgba(248, 251, 255, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - rx * 0.48, cy + ry * 0.25, rx * 0.56, ry * 0.68, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + rx * 0.52, cy + ry * 0.2, rx * 0.62, ry * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCloud(((w * 0.25 + cloudShift) % (w + 260)) - 130, h * 0.14, w * 0.085, h * 0.028, 0.72);
  drawCloud(((w * 0.72 + cloudShift * 0.65) % (w + 300)) - 150, h * 0.1, w * 0.11, h * 0.032, 0.64);
  drawCloud(((w * 0.52 + cloudShift * 0.4) % (w + 240)) - 120, h * 0.2, w * 0.07, h * 0.022, 0.5);

  // Distant mountain ridge
  ctx.beginPath();
  ctx.moveTo(0, h * 0.43);
  ctx.lineTo(w * 0.12, h * 0.29);
  ctx.lineTo(w * 0.23, h * 0.34);
  ctx.lineTo(w * 0.36, h * 0.18);
  ctx.lineTo(w * 0.48, h * 0.26);
  ctx.lineTo(w * 0.62, h * 0.14);
  ctx.lineTo(w * 0.76, h * 0.24);
  ctx.lineTo(w * 0.89, h * 0.19);
  ctx.lineTo(w, h * 0.32);
  ctx.lineTo(w, h * 0.46);
  ctx.lineTo(0, h * 0.46);
  ctx.closePath();
  const farMtn = ctx.createLinearGradient(0, h * 0.14, 0, h * 0.46);
  farMtn.addColorStop(0, '#5a6e8d');
  farMtn.addColorStop(0.55, '#465c7d');
  farMtn.addColorStop(1, '#2d4160');
  ctx.fillStyle = farMtn;
  ctx.fill();

  // Snow highlight facets
  const drawSnowCap = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    ctx.fillStyle = 'rgba(236, 244, 255, 0.72)';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fill();
  };
  drawSnowCap(w * 0.36, h * 0.18, w * 0.31, h * 0.26, w * 0.39, h * 0.24);
  drawSnowCap(w * 0.62, h * 0.14, w * 0.56, h * 0.25, w * 0.65, h * 0.22);
  drawSnowCap(w * 0.89, h * 0.19, w * 0.84, h * 0.25, w * 0.92, h * 0.25);

  // Midground forested slopes
  ctx.fillStyle = '#1b3844';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.46);
  ctx.lineTo(0, h * 0.32);
  ctx.lineTo(w * 0.18, h * 0.41);
  ctx.lineTo(w * 0.38, h * 0.45);
  ctx.lineTo(w * 0.68, h * 0.44);
  ctx.lineTo(w * 0.86, h * 0.36);
  ctx.lineTo(w, h * 0.29);
  ctx.lineTo(w, h * 0.47);
  ctx.closePath();
  ctx.fill();

  // Lake water body
  const water = ctx.createLinearGradient(0, h * 0.45, 0, h);
  water.addColorStop(0, '#1e8bb8');
  water.addColorStop(0.28, '#0c6ca0');
  water.addColorStop(0.68, '#0a4876');
  water.addColorStop(1, '#092e54');
  ctx.fillStyle = water;
  ctx.fillRect(0, h * 0.45, w, h * 0.55);

  // Reflected alpine peak shimmer
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#9dd5f0';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.45);
  ctx.lineTo(w * 0.36, h * 0.69);
  ctx.lineTo(w * 0.5, h * 0.45);
  ctx.moveTo(w * 0.52, h * 0.45);
  ctx.lineTo(w * 0.63, h * 0.72);
  ctx.lineTo(w * 0.77, h * 0.45);
  ctx.fill();
  ctx.restore();

  // Animated water ripples
  ctx.strokeStyle = 'rgba(182, 232, 255, 0.22)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 24; i++) {
    const ry = h * 0.48 + ((i * 22) % (h * 0.48));
    const phase = Math.sin(t * 2.1 + i * 0.9) * 18;
    const rx = ((i * 97) % (w * 0.7)) + w * 0.14 + phase;
    const rw = 26 + ((i * 19) % 72);
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + rw, ry);
    ctx.stroke();
  }

  // Left & Right pine silhouettes
  const drawPine = (px: number, py: number, size: number) => {
    ctx.fillStyle = '#0d2228';
    for (let k = 0; k < 4; k++) {
      const yTop = py - size * (0.4 + k * 0.22);
      const wHalf = size * (0.34 - k * 0.065);
      ctx.beginPath();
      ctx.moveTo(px, yTop);
      ctx.lineTo(px - wHalf, yTop + size * 0.36);
      ctx.lineTo(px + wHalf, yTop + size * 0.36);
      ctx.closePath();
      ctx.fill();
    }
  };
  for (let i = 0; i < 7; i++) {
    drawPine(w * (0.02 + i * 0.03), h * 0.68 - i * 8, h * (0.28 - i * 0.02));
    drawPine(w * (0.98 - i * 0.03), h * 0.66 - i * 7, h * (0.26 - i * 0.018));
  }

  // Foreground warm sandstone boulder + seated silhouette traveler
  const rockGrad = ctx.createLinearGradient(w * 0.32, h * 0.72, w * 0.68, h);
  rockGrad.addColorStop(0, '#8d7963');
  rockGrad.addColorStop(0.5, '#594b3e');
  rockGrad.addColorStop(1, '#26201c');
  ctx.fillStyle = rockGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.28, h);
  ctx.quadraticCurveTo(w * 0.34, h * 0.76, w * 0.5, h * 0.74);
  ctx.quadraticCurveTo(w * 0.67, h * 0.76, w * 0.73, h);
  ctx.closePath();
  ctx.fill();

  // Subtle sunlit boulder highlight
  ctx.fillStyle = 'rgba(229, 204, 168, 0.24)';
  ctx.beginPath();
  ctx.ellipse(w * 0.49, h * 0.79, w * 0.13, h * 0.028, -0.05, 0, Math.PI * 2);
  ctx.fill();

  // Traveler silhouette with amber beanie
  ctx.fillStyle = '#151a24';
  ctx.beginPath();
  ctx.roundRect(w * 0.468, h * 0.635, w * 0.064, h * 0.115, 18);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(w * 0.455, h * 0.745, w * 0.028, h * 0.022, -0.25, 0, Math.PI * 2);
  ctx.ellipse(w * 0.545, h * 0.745, w * 0.028, h * 0.022, 0.25, 0, Math.PI * 2);
  ctx.fill();
  // Head & beanie
  ctx.fillStyle = '#d98a1c';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.598, Math.min(w, h) * 0.032, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#1e222b';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.606, Math.min(w, h) * 0.028, 0, Math.PI * 2);
  ctx.fill();

  // Removable watermark overlays (for testing watermark removal right away)
  if (includeWatermark) {
    // Bottom-right semi-transparent logo stamp
    const wmX = w * 0.73;
    const wmY = h * 0.855;
    const wmW = w * 0.22;
    const wmH = h * 0.085;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(wmX, wmY, wmW, wmH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = `700 ${Math.round(h * 0.032)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DEMO STUDIO', wmX + wmW / 2, wmY + wmH / 2 + 1);

    // Top-left timestamp overlay
    const tsX = w * 0.04;
    const tsY = h * 0.055;
    const secs = Math.floor(t);
    const ms = Math.floor((t - secs) * 100);
    const label = `REC 2026-12-23  00:${String(secs).padStart(2, '0')}.${String(ms).padStart(2, '0')}`;
    ctx.fillStyle = 'rgba(8, 16, 36, 0.52)';
    ctx.beginPath();
    ctx.roundRect(tsX, tsY, w * 0.255, h * 0.058, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.font = `600 ${Math.round(h * 0.022)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(label, tsX + 12, tsY + h * 0.031);
  }

  ctx.restore();
}

/** Studio ceramic vessel on clean flat-lit backdrop — ideal for instant background removal demos */
export function drawStudioProductScene(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  // Clean pale slate studio backdrop (easy to detect automatically with Auto-Edge)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#dde5f0');
  bg.addColorStop(0.65, '#d5dfec');
  bg.addColorStop(1, '#c8d5e6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Soft floor contact shadow
  const sh = ctx.createRadialGradient(w * 0.5, h * 0.81, w * 0.02, w * 0.5, h * 0.81, w * 0.19);
  sh.addColorStop(0, 'rgba(30, 48, 78, 0.32)');
  sh.addColorStop(1, 'rgba(30, 48, 78, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.81, w * 0.19, h * 0.045, 0, 0, Math.PI * 2);
  ctx.fill();

  // Matte cobalt ceramic bottle/vase silhouette
  const body = ctx.createLinearGradient(w * 0.36, 0, w * 0.64, 0);
  body.addColorStop(0, '#12316b');
  body.addColorStop(0.28, '#2563eb');
  body.addColorStop(0.55, '#1d4ed8');
  body.addColorStop(0.84, '#0f2857');
  body.addColorStop(1, '#091836');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(w * 0.455, h * 0.23);
  ctx.lineTo(w * 0.545, h * 0.23);
  ctx.bezierCurveTo(w * 0.555, h * 0.34, w * 0.635, h * 0.43, w * 0.635, h * 0.62);
  ctx.bezierCurveTo(w * 0.635, h * 0.74, w * 0.58, h * 0.81, w * 0.5, h * 0.81);
  ctx.bezierCurveTo(w * 0.42, h * 0.81, w * 0.365, h * 0.74, w * 0.365, h * 0.62);
  ctx.bezierCurveTo(w * 0.365, h * 0.43, w * 0.445, h * 0.34, w * 0.455, h * 0.23);
  ctx.closePath();
  ctx.fill();

  // Rim highlight
  ctx.fillStyle = '#3b82f6';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.23, w * 0.045, h * 0.014, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#091a3d';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.23, w * 0.036, h * 0.009, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp studio label band
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(w * 0.415, h * 0.54, w * 0.17, h * 0.125, 4);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${Math.round(h * 0.032)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NORDIC', w * 0.5, h * 0.592);
  ctx.fillStyle = '#475569';
  ctx.font = `500 ${Math.round(h * 0.019)}px "JetBrains Mono", monospace`;
  ctx.fillText('EDITION 01', w * 0.5, h * 0.632);

  // Specular highlight stripe
  const spec = ctx.createLinearGradient(w * 0.42, h * 0.3, w * 0.445, h * 0.72);
  spec.addColorStop(0, 'rgba(255,255,255,0.34)');
  spec.addColorStop(1, 'rgba(255,255,255,0.02)');
  ctx.fillStyle = spec;
  ctx.beginPath();
  ctx.ellipse(w * 0.435, h * 0.49, w * 0.012, h * 0.15, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Removable top-right corner tag
  const wx = w * 0.78;
  const wy = h * 0.06;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.beginPath();
  ctx.roundRect(wx, wy, w * 0.17, h * 0.068, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = `600 ${Math.round(h * 0.023)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SAMPLE RAW', wx + w * 0.085, wy + h * 0.036);

  ctx.restore();
}

export async function createAlpineSampleImage(): Promise<{
  asset: MediaAsset;
  regions: EditRegion[];
}> {
  const w = 1280;
  const h = 720;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  drawAlpineLakeScene(ctx, w, h, 0, true);
  const dataUrl = c.toDataURL('image/png');

  return {
    asset: {
      id: 'sample_alpine_image',
      name: 'alpine-lake-sample.png',
      kind: 'image',
      src: dataUrl,
      width: w,
      height: h,
      duration: 0,
      sizeBytes: Math.round((dataUrl.length * 3) / 4),
      mimeType: 'image/png',
      isSample: true,
      sampleId: 'alpine-image',
    },
    regions: [
      {
        id: 'reg_demo_logo',
        label: 'Corner logo',
        x: 0.722,
        y: 0.844,
        w: 0.236,
        h: 0.108,
        method: 'inpaint',
        enabled: true,
        startTime: 0,
        endTime: 60,
        strength: 6,
        feather: 6,
        coverStyle: 'auto-gradient',
        coverColor: '#0e2c52',
        cloneOffsetX: -0.26,
        cloneOffsetY: 0,
      },
      {
        id: 'reg_demo_timestamp',
        label: 'Timestamp overlay',
        x: 0.035,
        y: 0.048,
        w: 0.266,
        h: 0.072,
        method: 'inpaint',
        enabled: true,
        startTime: 0,
        endTime: 60,
        strength: 5,
        feather: 5,
        coverStyle: 'auto-gradient',
        coverColor: '#568ac6',
        cloneOffsetX: 0.28,
        cloneOffsetY: 0,
      },
    ],
  };
}

export async function createStudioProductSample(): Promise<{
  asset: MediaAsset;
  regions: EditRegion[];
}> {
  const w = 1280;
  const h = 720;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  drawStudioProductScene(ctx, w, h);
  const dataUrl = c.toDataURL('image/png');

  return {
    asset: {
      id: 'sample_studio_product',
      name: 'nordic-vessel-studio.png',
      kind: 'image',
      src: dataUrl,
      width: w,
      height: h,
      duration: 0,
      sizeBytes: Math.round((dataUrl.length * 3) / 4),
      mimeType: 'image/png',
      isSample: true,
      sampleId: 'studio-product',
    },
    regions: [
      {
        id: 'reg_raw_tag',
        label: 'Sample tag',
        x: 0.773,
        y: 0.052,
        w: 0.184,
        h: 0.084,
        method: 'inpaint',
        enabled: true,
        startTime: 0,
        endTime: 60,
        strength: 5,
        feather: 5,
        coverStyle: 'auto-solid',
        coverColor: '#dbe4f0',
        cloneOffsetX: -0.22,
        cloneOffsetY: 0,
      },
    ],
  };
}

/** Synthesizes a real 5-second WebM video clip directly on-device via canvas captureStream + MediaRecorder */
export async function createAlpineSampleVideo(): Promise<{
  asset: MediaAsset;
  regions: EditRegion[];
}> {
  const w = 960;
  const h = 540;
  const durationSec = 5;
  const fps = 24;

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const mimeOptions = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mime =
    typeof MediaRecorder !== 'undefined'
      ? mimeOptions.find((m) => MediaRecorder.isTypeSupported(m))
      : undefined;

  if (!mime || typeof c.captureStream !== 'function') {
    throw new Error('Browser does not support local WebM clip synthesis.');
  }

  const stream = c.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_800_000 });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  drawAlpineLakeScene(ctx, w, h, 0, true);
  recorder.start(100);

  await new Promise<void>((resolve) => {
    const start = performance.now();
    const tick = () => {
      const elapsed = (performance.now() - start) / 1000;
      if (elapsed >= durationSec) {
        drawAlpineLakeScene(ctx, w, h, durationSec, true);
        resolve();
        return;
      }
      drawAlpineLakeScene(ctx, w, h, elapsed, true);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const blob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
    recorder.stop();
  });
  stream.getTracks().forEach((t) => t.stop());

  const url = URL.createObjectURL(blob);
  return {
    asset: {
      id: 'sample_alpine_video',
      name: 'alpine-lake-motion.webm',
      kind: 'video',
      src: url,
      width: w,
      height: h,
      duration: durationSec,
      sizeBytes: blob.size,
      mimeType: 'video/webm',
      isSample: true,
      sampleId: 'alpine-video',
      blob,
    },
    regions: [
      {
        id: 'reg_vid_logo',
        label: 'Corner logo',
        x: 0.722,
        y: 0.844,
        w: 0.236,
        h: 0.108,
        method: 'inpaint',
        enabled: true,
        startTime: 0,
        endTime: durationSec,
        strength: 5,
        feather: 6,
        coverStyle: 'auto-gradient',
        coverColor: '#0e2c52',
        cloneOffsetX: -0.26,
        cloneOffsetY: 0,
      },
      {
        id: 'reg_vid_ts',
        label: 'Timestamp overlay',
        x: 0.035,
        y: 0.048,
        w: 0.266,
        h: 0.072,
        method: 'inpaint',
        enabled: true,
        startTime: 0.5,
        endTime: 4.5,
        strength: 5,
        feather: 5,
        coverStyle: 'auto-gradient',
        coverColor: '#568ac6',
        cloneOffsetX: 0.28,
        cloneOffsetY: 0,
      },
    ],
  };
}
