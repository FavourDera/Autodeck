import type {
  AdjustmentSettings,
  BackgroundSettings,
  CropRect,
  EditRegion,
  MaskSettings,
  MaskStroke,
} from '../types/editor';

export interface RenderPipelineOptions {
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
  sourceWidth: number;
  sourceHeight: number;
  currentTime: number;
  regions: EditRegion[];
  maskStrokes: MaskStroke[];
  maskSettings: MaskSettings;
  crop: CropRect;
  background: BackgroundSettings;
  adjustments: AdjustmentSettings;
  featherEnabled: boolean;
  livePreview: boolean;
  /** Optional max dimension to keep interactive scrubbing ultra smooth */
  maxRenderDim?: number;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0, 0];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  // Perceptually weighted Euclidean distance (redmean approximation)
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

/** Deterministic fast pseudo-random noise for subtle grain synthesis */
function hashNoise(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295 - 0.5;
}

/** Separable fast box blur on an RGBA patch */
function blurRectInPlace(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  radius: number,
  feather: number
) {
  const rad = Math.max(1, Math.min(40, Math.round(radius)));
  const x0 = Math.max(0, rx);
  const y0 = Math.max(0, ry);
  const x1 = Math.min(imgW, rx + rw);
  const y1 = Math.min(imgH, ry + rh);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 1 || h <= 1) return;

  const src = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const rowOff = ((y0 + y) * imgW + x0) * 4;
    src.set(data.subarray(rowOff, rowOff + w * 4), y * w * 4);
  }

  const tmp = new Float32Array(w * h * 3);
  const out = new Float32Array(w * h * 3);

  // Two box passes approximate Gaussian nicely
  const runPass = (input: Uint8ClampedArray | Float32Array, isSrc: boolean) => {
    for (let y = 0; y < h; y++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      for (let x = 0; x <= Math.min(rad, w - 1); x++) {
        const i = (y * w + x) * (isSrc ? 4 : 3);
        sr += input[i];
        sg += input[i + 1];
        sb += input[i + 2];
        count++;
      }
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 3;
        tmp[o] = sr / count;
        tmp[o + 1] = sg / count;
        tmp[o + 2] = sb / count;

        const addX = x + rad + 1;
        if (addX < w) {
          const i = (y * w + addX) * (isSrc ? 4 : 3);
          sr += input[i];
          sg += input[i + 1];
          sb += input[i + 2];
          count++;
        }
        const remX = x - rad;
        if (remX >= 0) {
          const i = (y * w + remX) * (isSrc ? 4 : 3);
          sr -= input[i];
          sg -= input[i + 1];
          sb -= input[i + 2];
          count--;
        }
      }
    }

    for (let x = 0; x < w; x++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      for (let y = 0; y <= Math.min(rad, h - 1); y++) {
        const i = (y * w + x) * 3;
        sr += tmp[i];
        sg += tmp[i + 1];
        sb += tmp[i + 2];
        count++;
      }
      for (let y = 0; y < h; y++) {
        const o = (y * w + x) * 3;
        out[o] = sr / count;
        out[o + 1] = sg / count;
        out[o + 2] = sb / count;

        const addY = y + rad + 1;
        if (addY < h) {
          const i = (addY * w + x) * 3;
          sr += tmp[i];
          sg += tmp[i + 1];
          sb += tmp[i + 2];
          count++;
        }
        const remY = y - rad;
        if (remY >= 0) {
          const i = (remY * w + x) * 3;
          sr -= tmp[i];
          sg -= tmp[i + 1];
          sb -= tmp[i + 2];
          count--;
        }
      }
    }
  };

  runPass(src, true);
  runPass(out, false);

  const f = Math.max(0, Math.min(feather, Math.min(w, h) * 0.45));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let alpha = 1;
      if (f > 0.5) {
        const dEdge = Math.min(x, y, w - 1 - x, h - 1 - y);
        if (dEdge < f) {
          alpha = dEdge / f;
          alpha = alpha * alpha * (3 - 2 * alpha); // smoothstep
        }
      }
      const di = ((y0 + y) * imgW + (x0 + x)) * 4;
      const oi = (y * w + x) * 3;
      data[di] = clampByte(data[di] + (out[oi] - data[di]) * alpha);
      data[di + 1] = clampByte(data[di + 1] + (out[oi + 1] - data[di + 1]) * alpha);
      data[di + 2] = clampByte(data[di + 2] + (out[oi + 2] - data[di + 2]) * alpha);
    }
  }
}

function pixelateRectInPlace(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  blockSize: number,
  feather: number
) {
  const bs = Math.max(3, Math.min(48, Math.round(blockSize)));
  const x0 = Math.max(0, rx);
  const y0 = Math.max(0, ry);
  const x1 = Math.min(imgW, rx + rw);
  const y1 = Math.min(imgH, ry + rh);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 1 || h <= 1) return;

  const f = Math.max(0, Math.min(feather, Math.min(w, h) * 0.4));

  for (let by = y0; by < y1; by += bs) {
    for (let bx = x0; bx < x1; bx += bs) {
      const bx1 = Math.min(x1, bx + bs);
      const by1 = Math.min(y1, by + bs);
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let n = 0;
      for (let y = by; y < by1; y++) {
        for (let x = bx; x < bx1; x++) {
          const i = (y * imgW + x) * 4;
          sr += data[i];
          sg += data[i + 1];
          sb += data[i + 2];
          n++;
        }
      }
      const ar = sr / n;
      const ag = sg / n;
      const ab = sb / n;
      for (let y = by; y < by1; y++) {
        for (let x = bx; x < bx1; x++) {
          let alpha = 1;
          if (f > 0.5) {
            const dEdge = Math.min(x - x0, y - y0, x1 - 1 - x, y1 - 1 - y);
            if (dEdge < f) {
              alpha = dEdge / f;
              alpha = alpha * alpha * (3 - 2 * alpha);
            }
          }
          const i = (y * imgW + x) * 4;
          data[i] = clampByte(data[i] + (ar - data[i]) * alpha);
          data[i + 1] = clampByte(data[i + 1] + (ag - data[i + 1]) * alpha);
          data[i + 2] = clampByte(data[i + 2] + (ab - data[i + 2]) * alpha);
        }
      }
    }
  }
}

/**
 * Multi-directional Coons-patch + harmonic relaxation + micro-grain texture matching
 * watermark inpainting. Reconstructs smooth skies, water, gradients, and studio backdrops cleanly.
 */
function inpaintRectInPlace(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  passes: number,
  feather: number
) {
  const x0 = Math.max(0, Math.floor(rx));
  const y0 = Math.max(0, Math.floor(ry));
  const x1 = Math.min(imgW, Math.ceil(rx + rw));
  const y1 = Math.min(imgH, Math.ceil(ry + rh));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 2 || h < 2) return;

  const ring = Math.max(2, Math.min(6, Math.round(Math.min(w, h) * 0.08)));

  const sampleAvg = (sx0: number, sy0: number, sx1: number, sy1: number): [number, number, number, number] => {
    const cx0 = Math.max(0, sx0);
    const cy0 = Math.max(0, sy0);
    const cx1 = Math.min(imgW, sx1);
    const cy1 = Math.min(imgH, sy1);
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let n = 0;
    for (let y = cy0; y < cy1; y++) {
      for (let x = cx0; x < cx1; x++) {
        const i = (y * imgW + x) * 4;
        sr += data[i];
        sg += data[i + 1];
        sb += data[i + 2];
        n++;
      }
    }
    if (n === 0) return [128, 128, 128, 0];
    return [sr / n, sg / n, sb / n, n];
  };

  // Build smoothed boundary arrays for all 4 edges (top, bottom, left, right)
  const top = new Float32Array(w * 3);
  const bot = new Float32Array(w * 3);
  const left = new Float32Array(h * 3);
  const right = new Float32Array(h * 3);

  const hasTop = y0 > 0;
  const hasBot = y1 < imgH;
  const hasLeft = x0 > 0;
  const hasRight = x1 < imgW;

  // Compute border texture variance (std dev) for realistic grain synthesis
  let sumDiff = 0;
  let diffCount = 0;

  for (let x = 0; x < w; x++) {
    const px = x0 + x;
    if (hasTop) {
      const [r, g, b] = sampleAvg(px - 1, y0 - ring, px + 2, y0);
      top[x * 3] = r;
      top[x * 3 + 1] = g;
      top[x * 3 + 2] = b;
      const pi = (Math.max(0, y0 - 1) * imgW + px) * 4;
      sumDiff += Math.abs(data[pi] - r) + Math.abs(data[pi + 1] - g) + Math.abs(data[pi + 2] - b);
      diffCount += 3;
    }
    if (hasBot) {
      const [r, g, b] = sampleAvg(px - 1, y1, px + 2, y1 + ring);
      bot[x * 3] = r;
      bot[x * 3 + 1] = g;
      bot[x * 3 + 2] = b;
      const pi = (Math.min(imgH - 1, y1) * imgW + px) * 4;
      sumDiff += Math.abs(data[pi] - r) + Math.abs(data[pi + 1] - g) + Math.abs(data[pi + 2] - b);
      diffCount += 3;
    }
  }

  for (let y = 0; y < h; y++) {
    const py = y0 + y;
    if (hasLeft) {
      const [r, g, b] = sampleAvg(x0 - ring, py - 1, x0, py + 2);
      left[y * 3] = r;
      left[y * 3 + 1] = g;
      left[y * 3 + 2] = b;
      const pi = (py * imgW + Math.max(0, x0 - 1)) * 4;
      sumDiff += Math.abs(data[pi] - r) + Math.abs(data[pi + 1] - g) + Math.abs(data[pi + 2] - b);
      diffCount += 3;
    }
    if (hasRight) {
      const [r, g, b] = sampleAvg(x1, py - 1, x1 + ring, py + 2);
      right[y * 3] = r;
      right[y * 3 + 1] = g;
      right[y * 3 + 2] = b;
      const pi = (py * imgW + Math.min(imgW - 1, x1)) * 4;
      sumDiff += Math.abs(data[pi] - r) + Math.abs(data[pi + 1] - g) + Math.abs(data[pi + 2] - b);
      diffCount += 3;
    }
  }

  // Fallback for borders touching frame edges
  if (!hasTop && hasBot) top.set(bot);
  if (!hasBot && hasTop) bot.set(top);
  if (!hasLeft && hasRight) left.set(right);
  if (!hasRight && hasLeft) right.set(left);

  // Smooth the 1D boundary profiles slightly to prevent single-pixel streaks
  const smooth1D = (arr: Float32Array, len: number, radius: number) => {
    const copy = new Float32Array(arr);
    for (let i = 0; i < len; i++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let n = 0;
      for (let k = -radius; k <= radius; k++) {
        const idx = i + k;
        if (idx >= 0 && idx < len) {
          sr += copy[idx * 3];
          sg += copy[idx * 3 + 1];
          sb += copy[idx * 3 + 2];
          n++;
        }
      }
      arr[i * 3] = sr / n;
      arr[i * 3 + 1] = sg / n;
      arr[i * 3 + 2] = sb / n;
    }
  };
  smooth1D(top, w, 2);
  smooth1D(bot, w, 2);
  smooth1D(left, h, 2);
  smooth1D(right, h, 2);

  const avgEdgeNoise = diffCount > 0 ? Math.min(18, (sumDiff / diffCount) * 0.95) : 0;

  // Transfinite bilinear interpolation (harmonic membrane estimate) weighted by edge proximity
  const buf = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const v = h > 1 ? y / (h - 1) : 0.5;
    const dTop = y + 1;
    const dBot = h - y;
    for (let x = 0; x < w; x++) {
      const u = w > 1 ? x / (w - 1) : 0.5;
      const dLeft = x + 1;
      const dRight = w - x;

      // Inverse-distance squared weights give natural propagation from nearest crisp contour
      const wt = hasTop ? 1 / (dTop * dTop + 0.5) : 0;
      const wb = hasBot ? 1 / (dBot * dBot + 0.5) : 0;
      const wl = hasLeft ? 1 / (dLeft * dLeft + 0.5) : 0;
      const wr = hasRight ? 1 / (dRight * dRight + 0.5) : 0;
      const wSum = wt + wb + wl + wr || 1;

      const oi = (y * w + x) * 3;
      const idwR = (top[x * 3] * wt + bot[x * 3] * wb + left[y * 3] * wl + right[y * 3] * wr) / wSum;
      const idwG =
        (top[x * 3 + 1] * wt + bot[x * 3 + 1] * wb + left[y * 3 + 1] * wl + right[y * 3 + 1] * wr) /
        wSum;
      const idwB =
        (top[x * 3 + 2] * wt + bot[x * 3 + 2] * wb + left[y * 3 + 2] * wl + right[y * 3 + 2] * wr) /
        wSum;

      // Linear cross-blend for straight horizons and gradients
      const linV_R = top[x * 3] * (1 - v) + bot[x * 3] * v;
      const linV_G = top[x * 3 + 1] * (1 - v) + bot[x * 3 + 1] * v;
      const linV_B = top[x * 3 + 2] * (1 - v) + bot[x * 3 + 2] * v;

      const linH_R = left[y * 3] * (1 - u) + right[y * 3] * u;
      const linH_G = left[y * 3 + 1] * (1 - u) + right[y * 3 + 1] * u;
      const linH_B = left[y * 3 + 2] * (1 - u) + right[y * 3 + 2] * u;

      // Favor horizontal continuity slightly when box is wider than tall (typical for logos/timestamps)
      const horizBias = w >= h ? 0.58 : 0.42;
      const linR = linV_R * (1 - horizBias) + linH_R * horizBias;
      const linG = linV_G * (1 - horizBias) + linH_G * horizBias;
      const linB = linV_B * (1 - horizBias) + linH_B * horizBias;

      // Blend IDW near edges with linear interior so horizons stay level without pinch artifacts
      const edgeWeight = Math.min(1, 1 - Math.min(u, 1 - u, v, 1 - v) * 2.1);
      const idwMix = 0.25 + 0.55 * edgeWeight;

      buf[oi] = idwR * idwMix + linR * (1 - idwMix);
      buf[oi + 1] = idwG * idwMix + linG * (1 - idwMix);
      buf[oi + 2] = idwB * idwMix + linB * (1 - idwMix);
    }
  }

  // Iterative Gauss-Seidel harmonic relaxation passes (pinned to real edge samples)
  const numPasses = Math.max(1, Math.min(10, Math.round(passes)));
  for (let p = 0; p < numPasses; p++) {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const oi = (y * w + x) * 3;
        const l = oi - 3;
        const r = oi + 3;
        const t = oi - w * 3;
        const b = oi + w * 3;
        buf[oi] = (buf[oi] * 2 + buf[l] + buf[r] + buf[t] + buf[b]) / 6;
        buf[oi + 1] = (buf[oi + 1] * 2 + buf[l + 1] + buf[r + 1] + buf[t + 1] + buf[b + 1]) / 6;
        buf[oi + 2] = (buf[oi + 2] * 2 + buf[l + 2] + buf[r + 2] + buf[t + 2] + buf[b + 2]) / 6;
      }
    }
  }

  // Subtle horizontal wave texture transfer from adjacent strip above/below when present
  const f = Math.max(0, Math.min(feather, Math.min(w, h) * 0.42));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const oi = (y * w + x) * 3;
      const grain = avgEdgeNoise > 0.6 ? hashNoise(x0 + x, y0 + y) * avgEdgeNoise * 0.85 : 0;

      // Mirror subtle detail from nearest clean vertical border if available
      let detailR = 0;
      let detailG = 0;
      let detailB = 0;
      if (hasTop && y < h * 0.5) {
        const srcY = Math.max(0, y0 - 1 - (y % Math.max(2, Math.min(10, ring + 3))));
        const si = (srcY * imgW + (x0 + x)) * 4;
        const damp = Math.max(0, 1 - y / (h * 0.5)) * 0.22;
        detailR = (data[si] - top[x * 3]) * damp;
        detailG = (data[si + 1] - top[x * 3 + 1]) * damp;
        detailB = (data[si + 2] - top[x * 3 + 2]) * damp;
      } else if (hasBot && y >= h * 0.5) {
        const dist = h - 1 - y;
        const srcY = Math.min(imgH - 1, y1 + (dist % Math.max(2, Math.min(10, ring + 3))));
        const si = (srcY * imgW + (x0 + x)) * 4;
        const damp = Math.max(0, 1 - dist / (h * 0.5)) * 0.22;
        detailR = (data[si] - bot[x * 3]) * damp;
        detailG = (data[si + 1] - bot[x * 3 + 1]) * damp;
        detailB = (data[si + 2] - bot[x * 3 + 2]) * damp;
      }

      const nr = buf[oi] + grain + detailR;
      const ng = buf[oi + 1] + grain + detailG;
      const nb = buf[oi + 2] + grain + detailB;

      let alpha = 1;
      if (f > 0.5) {
        const dEdge = Math.min(x, y, w - 1 - x, h - 1 - y);
        if (dEdge < f) {
          alpha = dEdge / f;
          alpha = alpha * alpha * (3 - 2 * alpha);
        }
      }

      const di = ((y0 + y) * imgW + (x0 + x)) * 4;
      data[di] = clampByte(data[di] + (nr - data[di]) * alpha);
      data[di + 1] = clampByte(data[di + 1] + (ng - data[di + 1]) * alpha);
      data[di + 2] = clampByte(data[di + 2] + (nb - data[di + 2]) * alpha);
    }
  }
}

function coverRectInPlace(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  region: EditRegion,
  feather: number
) {
  const x0 = Math.max(0, Math.floor(rx));
  const y0 = Math.max(0, Math.floor(ry));
  const x1 = Math.min(imgW, Math.ceil(rx + rw));
  const y1 = Math.min(imgH, Math.ceil(ry + rh));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 1 || h < 1) return;

  const sampleBorderAvg = (side: 'top' | 'bot'): [number, number, number] => {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let n = 0;
    const py = side === 'top' ? Math.max(0, y0 - 2) : Math.min(imgH - 1, y1 + 1);
    for (let x = x0; x < x1; x++) {
      const i = (py * imgW + x) * 4;
      sr += data[i];
      sg += data[i + 1];
      sb += data[i + 2];
      n++;
    }
    if (n === 0) return [20, 32, 56];
    return [sr / n, sg / n, sb / n];
  };

  let cTop: [number, number, number];
  let cBot: [number, number, number];

  if (region.coverStyle === 'solid') {
    cTop = hexToRgb(region.coverColor);
    cBot = cTop;
  } else if (region.coverStyle === 'auto-solid') {
    const a = sampleBorderAvg('top');
    const b = sampleBorderAvg('bot');
    cTop = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
    cBot = cTop;
  } else {
    cTop = sampleBorderAvg('top');
    cBot = sampleBorderAvg('bot');
  }

  const f = Math.max(0, Math.min(feather, Math.min(w, h) * 0.4));
  for (let y = 0; y < h; y++) {
    const t = h > 1 ? y / (h - 1) : 0;
    const fr = cTop[0] + (cBot[0] - cTop[0]) * t;
    const fg = cTop[1] + (cBot[1] - cTop[1]) * t;
    const fb = cTop[2] + (cBot[2] - cTop[2]) * t;
    for (let x = 0; x < w; x++) {
      let alpha = 1;
      if (f > 0.5) {
        const dEdge = Math.min(x, y, w - 1 - x, h - 1 - y);
        if (dEdge < f) {
          alpha = dEdge / f;
          alpha = alpha * alpha * (3 - 2 * alpha);
        }
      }
      const di = ((y0 + y) * imgW + (x0 + x)) * 4;
      data[di] = clampByte(data[di] + (fr - data[di]) * alpha);
      data[di + 1] = clampByte(data[di + 1] + (fg - data[di + 1]) * alpha);
      data[di + 2] = clampByte(data[di + 2] + (fb - data[di + 2]) * alpha);
    }
  }
}

function cloneRectInPlace(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  offsetX: number,
  offsetY: number,
  feather: number
) {
  const x0 = Math.max(0, Math.floor(rx));
  const y0 = Math.max(0, Math.floor(ry));
  const x1 = Math.min(imgW, Math.ceil(rx + rw));
  const y1 = Math.min(imgH, Math.ceil(ry + rh));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 1 || h < 1) return;

  const srcCopy = new Uint8ClampedArray(data);
  const dx = Math.round(offsetX * imgW);
  const dy = Math.round(offsetY * imgH);
  const f = Math.max(0, Math.min(feather, Math.min(w, h) * 0.4));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tx = x0 + x;
      const ty = y0 + y;
      const sx = Math.max(0, Math.min(imgW - 1, tx + dx));
      const sy = Math.max(0, Math.min(imgH - 1, ty + dy));
      let alpha = 1;
      if (f > 0.5) {
        const dEdge = Math.min(x, y, w - 1 - x, h - 1 - y);
        if (dEdge < f) {
          alpha = dEdge / f;
          alpha = alpha * alpha * (3 - 2 * alpha);
        }
      }
      const di = (ty * imgW + tx) * 4;
      const si = (sy * imgW + sx) * 4;
      data[di] = clampByte(data[di] + (srcCopy[si] - data[di]) * alpha);
      data[di + 1] = clampByte(data[di + 1] + (srcCopy[si + 1] - data[di + 1]) * alpha);
      data[di + 2] = clampByte(data[di + 2] + (srcCopy[si + 2] - data[di + 2]) * alpha);
    }
  }
}

/** Applies freehand mask brush strokes using inward diffusion / blur / pixelate */
function applyMaskStrokesInPlace(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  strokes: MaskStroke[],
  settings: MaskSettings,
  featherEnabled: boolean
) {
  if (!settings.enabled || strokes.length === 0) return;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = imgW;
  maskCanvas.height = imgH;
  const mctx = maskCanvas.getContext('2d');
  if (!mctx) return;

  const minDim = Math.min(imgW, imgH);
  mctx.lineCap = 'round';
  mctx.lineJoin = 'round';

  let minX = imgW;
  let minY = imgH;
  let maxX = 0;
  let maxY = 0;

  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    const lineW = Math.max(4, stroke.radius * minDim * 2);
    mctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
    mctx.strokeStyle = 'rgba(255,255,255,1)';
    mctx.fillStyle = 'rgba(255,255,255,1)';
    mctx.lineWidth = lineW;

    if (stroke.points.length === 1) {
      const px = stroke.points[0].x * imgW;
      const py = stroke.points[0].y * imgH;
      mctx.beginPath();
      mctx.arc(px, py, lineW / 2, 0, Math.PI * 2);
      mctx.fill();
      if (!stroke.erase) {
        minX = Math.min(minX, px - lineW);
        minY = Math.min(minY, py - lineW);
        maxX = Math.max(maxX, px + lineW);
        maxY = Math.max(maxY, py + lineW);
      }
    } else {
      mctx.beginPath();
      mctx.moveTo(stroke.points[0].x * imgW, stroke.points[0].y * imgH);
      for (let i = 1; i < stroke.points.length; i++) {
        const px = stroke.points[i].x * imgW;
        const py = stroke.points[i].y * imgH;
        mctx.lineTo(px, py);
        if (!stroke.erase) {
          minX = Math.min(minX, px - lineW);
          minY = Math.min(minY, py - lineW);
          maxX = Math.max(maxX, px + lineW);
          maxY = Math.max(maxY, py + lineW);
        }
      }
      mctx.stroke();
      if (!stroke.erase) {
        const p0x = stroke.points[0].x * imgW;
        const p0y = stroke.points[0].y * imgH;
        minX = Math.min(minX, p0x - lineW);
        minY = Math.min(minY, p0y - lineW);
        maxX = Math.max(maxX, p0x + lineW);
        maxY = Math.max(maxY, p0y + lineW);
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return;

  const maskData = mctx.getImageData(0, 0, imgW, imgH).data;
  const rx0 = Math.max(0, Math.floor(minX));
  const ry0 = Math.max(0, Math.floor(minY));
  const rx1 = Math.min(imgW, Math.ceil(maxX));
  const ry1 = Math.min(imgH, Math.ceil(maxY));

  const backup = new Uint8ClampedArray(data);

  if (settings.method === 'blur') {
    blurRectInPlace(data, imgW, imgH, rx0, ry0, rx1 - rx0, ry1 - ry0, Math.max(6, settings.strength * 3.2), 0);
  } else if (settings.method === 'pixelate') {
    pixelateRectInPlace(data, imgW, imgH, rx0, ry0, rx1 - rx0, ry1 - ry0, Math.max(6, settings.strength * 2.5), 0);
  } else {
    // Iterative pull-push inward diffusion specifically on masked pixels
    const rw = rx1 - rx0;
    const rh = ry1 - ry0;
    const size = rw * rh;
    const known = new Uint8Array(size);
    const work = new Float32Array(size * 3);

    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const gi = ((ry0 + y) * imgW + (rx0 + x)) * 4;
        const li = y * rw + x;
        const isMasked = maskData[gi + 3] > 28;
        known[li] = isMasked ? 0 : 1;
        work[li * 3] = data[gi];
        work[li * 3 + 1] = data[gi + 1];
        work[li * 3 + 2] = data[gi + 2];
      }
    }

    // Repeatedly dilate known boundary inward until every masked pixel is filled
    const maxIters = Math.min(64, Math.max(12, Math.round(Math.max(rw, rh) * 0.45)));
    const nextKnown = new Uint8Array(known);
    for (let iter = 0; iter < maxIters; iter++) {
      let changed = false;
      for (let y = 1; y < rh - 1; y++) {
        for (let x = 1; x < rw - 1; x++) {
          const li = y * rw + x;
          if (known[li]) continue;
          let sr = 0;
          let sg = 0;
          let sb = 0;
          let n = 0;
          const neighbors = [li - 1, li + 1, li - rw, li + rw, li - rw - 1, li - rw + 1, li + rw - 1, li + rw + 1];
          for (const ni of neighbors) {
            if (known[ni]) {
              sr += work[ni * 3];
              sg += work[ni * 3 + 1];
              sb += work[ni * 3 + 2];
              n++;
            }
          }
          if (n > 0) {
            work[li * 3] = sr / n;
            work[li * 3 + 1] = sg / n;
            work[li * 3 + 2] = sb / n;
            nextKnown[li] = 1;
            changed = true;
          }
        }
      }
      known.set(nextKnown);
      if (!changed) break;
    }

    // Smooth filled area gently
    const smoothPasses = Math.max(2, settings.strength);
    for (let p = 0; p < smoothPasses; p++) {
      for (let y = 1; y < rh - 1; y++) {
        for (let x = 1; x < rw - 1; x++) {
          const li = y * rw + x;
          const gi = ((ry0 + y) * imgW + (rx0 + x)) * 4;
          if (maskData[gi + 3] <= 28) continue;
          const l = (li - 1) * 3;
          const r = (li + 1) * 3;
          const t = (li - rw) * 3;
          const b = (li + rw) * 3;
          const c = li * 3;
          work[c] = (work[c] * 2 + work[l] + work[r] + work[t] + work[b]) / 6;
          work[c + 1] = (work[c + 1] * 2 + work[l + 1] + work[r + 1] + work[t + 1] + work[b + 1]) / 6;
          work[c + 2] = (work[c + 2] * 2 + work[l + 2] + work[r + 2] + work[t + 2] + work[b + 2]) / 6;
        }
      }
    }

    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const gi = ((ry0 + y) * imgW + (rx0 + x)) * 4;
        if (maskData[gi + 3] <= 28) continue;
        const c = (y * rw + x) * 3;
        data[gi] = clampByte(work[c]);
        data[gi + 1] = clampByte(work[c + 1]);
        data[gi + 2] = clampByte(work[c + 2]);
      }
    }
  }

  // Soft alpha blend back strictly along mask footprint
  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      const i = (y * imgW + x) * 4;
      const mAlpha = maskData[i + 3] / 255;
      const blend = featherEnabled ? mAlpha : mAlpha > 0.25 ? 1 : 0;
      if (blend < 1) {
        data[i] = clampByte(backup[i] + (data[i] - backup[i]) * blend);
        data[i + 1] = clampByte(backup[i + 1] + (data[i + 1] - backup[i + 1]) * blend);
        data[i + 2] = clampByte(backup[i + 2] + (data[i + 2] - backup[i + 2]) * blend);
      }
    }
  }
}

/**
 * Smart Background Removal (auto-edge connected flood fill OR global chroma key)
 * with perceptual redmean color distance, soft feathering, and color spill suppression.
 */
function applyBackgroundRemoval(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  bg: BackgroundSettings
) {
  if (!bg.enabled) return;

  const threshold = Math.max(4, bg.tolerance * 3.1);
  const softRange = Math.max(1, bg.softness * 2.4);
  const total = imgW * imgH;
  const alphaOut = new Float32Array(total);
  alphaOut.fill(1);

  let seeds: Array<[number, number, number]> = [];

  if (bg.algorithm === 'chroma') {
    seeds = [hexToRgb(bg.keyColor)];
  } else {
    // Sample perimeter ring points into up to 4 dominant backdrop color clusters
    const sampleStep = Math.max(1, Math.floor(Math.min(imgW, imgH) / 48));
    const borderSamples: Array<[number, number, number]> = [];
    const pushPx = (x: number, y: number) => {
      const i = (y * imgW + x) * 4;
      borderSamples.push([data[i], data[i + 1], data[i + 2]]);
    };
    for (let x = 0; x < imgW; x += sampleStep) {
      pushPx(x, 0);
      pushPx(x, imgH - 1);
    }
    for (let y = 0; y < imgH; y += sampleStep) {
      pushPx(0, y);
      pushPx(imgW - 1, y);
    }

    // Simple greedy clustering so subtle studio gradients are captured cleanly
    const clusters: Array<{ sumR: number; sumG: number; sumB: number; count: number }> = [];
    const clusterThresh = 38;
    for (const [r, g, b] of borderSamples) {
      let matched = false;
      for (const c of clusters) {
        const cr = c.sumR / c.count;
        const cg = c.sumG / c.count;
        const cb = c.sumB / c.count;
        if (rgbDist(r, g, b, cr, cg, cb) < clusterThresh) {
          c.sumR += r;
          c.sumG += g;
          c.sumB += b;
          c.count++;
          matched = true;
          break;
        }
      }
      if (!matched && clusters.length < 6) {
        clusters.push({ sumR: r, sumG: g, sumB: b, count: 1 });
      }
    }
    clusters.sort((a, b) => b.count - a.count);
    seeds = clusters
      .slice(0, 4)
      .map((c) => [c.sumR / c.count, c.sumG / c.count, c.sumB / c.count]);
    if (seeds.length === 0) seeds = [hexToRgb(bg.keyColor)];
  }

  const minSeedDist = (r: number, g: number, b: number): number => {
    let best = 9999;
    for (let s = 0; s < seeds.length; s++) {
      const sd = seeds[s];
      const d = rgbDist(r, g, b, sd[0], sd[1], sd[2]);
      if (d < best) best = d;
    }
    return best;
  };

  if (bg.algorithm === 'auto-edge') {
    // Connected BFS flood fill starting from all border pixels matching backdrop seeds
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (x: number, y: number) => {
      const idx = y * imgW + x;
      if (visited[idx]) return;
      const i = idx * 4;
      const d = minSeedDist(data[i], data[i + 1], data[i + 2]);
      if (d <= threshold + softRange) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < imgW; x++) {
      tryEnqueue(x, 0);
      tryEnqueue(x, imgH - 1);
    }
    for (let y = 1; y < imgH - 1; y++) {
      tryEnqueue(0, y);
      tryEnqueue(imgW - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % imgW;
      const y = (idx - x) / imgW;
      const i = idx * 4;
      const d = minSeedDist(data[i], data[i + 1], data[i + 2]);

      if (d <= threshold) {
        alphaOut[idx] = 0;
      } else {
        alphaOut[idx] = Math.min(1, (d - threshold) / softRange);
      }

      if (x > 0) tryEnqueue(x - 1, y);
      if (x < imgW - 1) tryEnqueue(x + 1, y);
      if (y > 0) tryEnqueue(x, y - 1);
      if (y < imgH - 1) tryEnqueue(x, y + 1);
    }
  } else {
    // Global color key removal (ideal for green/blue screen or uniform studio sheet)
    for (let idx = 0; idx < total; idx++) {
      const i = idx * 4;
      const d = minSeedDist(data[i], data[i + 1], data[i + 2]);
      if (d <= threshold) {
        alphaOut[idx] = 0;
      } else if (d < threshold + softRange) {
        alphaOut[idx] = (d - threshold) / softRange;
      }
    }
  }

  // Optional subtle edge refinement (1-pass box alpha smoothing)
  if (bg.edgeRefinement > 0) {
    const r = Math.min(3, Math.round(bg.edgeRefinement));
    const copy = new Float32Array(alphaOut);
    for (let y = r; y < imgH - r; y++) {
      for (let x = r; x < imgW - r; x++) {
        const idx = y * imgW + x;
        const c = copy[idx];
        // Only smooth near boundary transitions to keep crisp subject core
        if (c > 0.02 && c < 0.98) {
          let sum = 0;
          let count = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              sum += copy[(y + dy) * imgW + (x + dx)];
              count++;
            }
          }
          alphaOut[idx] = sum / count;
        }
      }
    }
  }

  const refSeed = seeds[0];
  const despillStrength = Math.max(0, Math.min(1, bg.despill / 100));

  for (let idx = 0; idx < total; idx++) {
    const i = idx * 4;
    let a = bg.invert ? 1 - alphaOut[idx] : alphaOut[idx];
    a = Math.max(0, Math.min(1, a));

    // Edge color despill (pulls halo color gently toward neutral luminance)
    if (despillStrength > 0 && a > 0.04 && a < 0.92 && !bg.invert) {
      const pull = (1 - a) * despillStrength * 0.55;
      const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      const seedBias = rgbDist(data[i], data[i + 1], data[i + 2], refSeed[0], refSeed[1], refSeed[2]);
      if (seedBias < threshold + softRange * 1.4) {
        data[i] = clampByte(data[i] + (lum - data[i]) * pull);
        data[i + 1] = clampByte(data[i + 1] + (lum - data[i + 1]) * pull);
        data[i + 2] = clampByte(data[i + 2] + (lum - data[i + 2]) * pull);
      }
    }

    data[i + 3] = Math.round(data[i + 3] * a);
  }
}

/** Applies lighting, contrast, saturation, warmth, and spline tone curve adjustments */
function applyAdjustments(data: Uint8ClampedArray, adj: AdjustmentSettings) {
  const isNeutral =
    adj.brightness === 0 &&
    adj.contrast === 0 &&
    adj.saturation === 0 &&
    adj.warmth === 0 &&
    adj.curveMid === 0 &&
    adj.curveShadow === 0 &&
    adj.curveHighlight === 0;
  if (isNeutral) return;

  // Build 256-entry tone curve LUT
  const lut = new Uint8ClampedArray(256);
  const brightOffset = (adj.brightness / 100) * 65;
  const contrastFactor = Math.pow((adj.contrast + 100) / 100, 1.5);

  for (let v = 0; v < 256; v++) {
    const t = v / 255;
    // Smooth curve adjustments in shadow, midtone, and highlight zones
    const wShadow = Math.max(0, 1 - t * 2) * (1 - t);
    const wMid = Math.sin(t * Math.PI);
    const wHigh = Math.max(0, (t - 0.5) * 2) * t;
    let nv =
      v +
      brightOffset +
      adj.curveShadow * wShadow * 1.3 +
      adj.curveMid * wMid * 0.9 +
      adj.curveHighlight * wHigh * 1.3;
    nv = (nv - 128) * contrastFactor + 128;
    lut[v] = clampByte(nv);
  }

  const sat = 1 + adj.saturation / 100;
  const warmR = adj.warmth * 0.38;
  const warmB = -adj.warmth * 0.38;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    let r = lut[data[i]] + warmR;
    let g = lut[data[i + 1]];
    let b = lut[data[i + 2]] + warmB;

    if (sat !== 1) {
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * sat;
      g = gray + (g - gray) * sat;
      b = gray + (b - gray) * sat;
    }

    data[i] = clampByte(r);
    data[i + 1] = clampByte(g);
    data[i + 2] = clampByte(b);
  }
}

/**
 * Renders a complete processed frame (watermark removals, mask strokes,
 * background removal + backdrop replacement, tone adjustments, and crop).
 */
export function renderProcessedFrame(
  opts: RenderPipelineOptions,
  targetCanvas?: HTMLCanvasElement
): HTMLCanvasElement {
  const {
    source,
    sourceWidth,
    sourceHeight,
    currentTime,
    regions,
    maskStrokes,
    maskSettings,
    crop,
    background,
    adjustments,
    featherEnabled,
    livePreview,
    maxRenderDim,
  } = opts;

  let drawW = Math.max(1, sourceWidth);
  let drawH = Math.max(1, sourceHeight);

  if (maxRenderDim && Math.max(drawW, drawH) > maxRenderDim) {
    const scale = maxRenderDim / Math.max(drawW, drawH);
    drawW = Math.max(1, Math.round(drawW * scale));
    drawH = Math.max(1, Math.round(drawH * scale));
  }

  // Work canvas holds full uncropped frame so normalized coordinates match overlays
  const work = document.createElement('canvas');
  work.width = drawW;
  work.height = drawH;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  if (!wctx) return work;

  wctx.clearRect(0, 0, drawW, drawH);
  wctx.drawImage(source, 0, 0, drawW, drawH);

  if (livePreview) {
    const activeRegions = regions.filter(
      (r) =>
        r.enabled &&
        r.w > 0.004 &&
        r.h > 0.004 &&
        currentTime >= r.startTime - 0.02 &&
        currentTime <= r.endTime + 0.02
    );

    const hasMask =
      maskSettings.enabled &&
      maskStrokes.length > 0 &&
      currentTime >= maskSettings.startTime - 0.02 &&
      currentTime <= maskSettings.endTime + 0.02;

    const hasAdj =
      adjustments.brightness !== 0 ||
      adjustments.contrast !== 0 ||
      adjustments.saturation !== 0 ||
      adjustments.warmth !== 0 ||
      adjustments.curveMid !== 0 ||
      adjustments.curveShadow !== 0 ||
      adjustments.curveHighlight !== 0;

    if (activeRegions.length > 0 || hasMask || background.enabled || hasAdj) {
      const imgData = wctx.getImageData(0, 0, drawW, drawH);
      const data = imgData.data;

      // 1. Apply region watermark removals
      for (const region of activeRegions) {
        const rx = region.x * drawW;
        const ry = region.y * drawH;
        const rw = region.w * drawW;
        const rh = region.h * drawH;
        const f = featherEnabled ? region.feather : 0;

        if (region.method === 'inpaint') {
          inpaintRectInPlace(data, drawW, drawH, rx, ry, rw, rh, region.strength, f);
        } else if (region.method === 'blur') {
          blurRectInPlace(data, drawW, drawH, Math.floor(rx), Math.floor(ry), Math.ceil(rw), Math.ceil(rh), region.strength * 1.4, f);
        } else if (region.method === 'pixelate') {
          pixelateRectInPlace(data, drawW, drawH, Math.floor(rx), Math.floor(ry), Math.ceil(rw), Math.ceil(rh), Math.max(4, region.strength * 1.3), f);
        } else if (region.method === 'cover') {
          coverRectInPlace(data, drawW, drawH, rx, ry, rw, rh, region, f);
        } else if (region.method === 'clone') {
          cloneRectInPlace(data, drawW, drawH, rx, ry, rw, rh, region.cloneOffsetX, region.cloneOffsetY, f);
        }
      }

      // 2. Apply freehand mask brush strokes
      if (hasMask) {
        applyMaskStrokesInPlace(data, drawW, drawH, maskStrokes, maskSettings, featherEnabled);
      }

      // 3. Apply tone & color adjustments
      if (hasAdj) {
        applyAdjustments(data, adjustments);
      }

      // 4. Apply background removal alpha cutout
      if (background.enabled) {
        applyBackgroundRemoval(data, drawW, drawH, background);
      }

      wctx.putImageData(imgData, 0, 0);
    }
  }

  // Output canvas (applies crop + optional replacement backdrop)
  const cropActive = livePreview && crop.enabled && crop.w > 0.05 && crop.h > 0.05;
  const cx = cropActive ? Math.round(crop.x * drawW) : 0;
  const cy = cropActive ? Math.round(crop.y * drawH) : 0;
  const cw = cropActive ? Math.max(1, Math.round(crop.w * drawW)) : drawW;
  const ch = cropActive ? Math.max(1, Math.round(crop.h * drawH)) : drawH;

  const out = targetCanvas ?? document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const octx = out.getContext('2d');
  if (!octx) return out;

  octx.clearRect(0, 0, cw, ch);

  if (livePreview && background.enabled && background.backdropMode !== 'transparent') {
    if (background.backdropMode === 'solid') {
      octx.fillStyle = background.backdropColor;
      octx.fillRect(0, 0, cw, ch);
    } else if (background.backdropMode === 'gradient') {
      const rad = ((background.backdropAngle - 90) * Math.PI) / 180;
      const x1 = cw / 2 - Math.cos(rad) * cw * 0.7;
      const y1 = ch / 2 - Math.sin(rad) * ch * 0.7;
      const x2 = cw / 2 + Math.cos(rad) * cw * 0.7;
      const y2 = ch / 2 + Math.sin(rad) * ch * 0.7;
      const grad = octx.createLinearGradient(x1, y1, x2, y2);
      grad.addColorStop(0, background.backdropColor);
      grad.addColorStop(1, background.backdropGradientEnd);
      octx.fillStyle = grad;
      octx.fillRect(0, 0, cw, ch);
    }
  }

  octx.drawImage(work, cx, cy, cw, ch, 0, 0, cw, ch);
  return out;
}

/** Sample average RGB hex at a normalized canvas point for the chroma eyedropper */
export function sampleColorAtPoint(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  normX: number,
  normY: number
): string {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#dbe4f0';
  ctx.drawImage(source, 0, 0, 64, 64);
  const px = Math.max(0, Math.min(63, Math.round(normX * 63)));
  const py = Math.max(0, Math.min(63, Math.round(normY * 63)));
  const d = ctx.getImageData(px, py, 1, 1).data;
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(d[0])}${toHex(d[1])}${toHex(d[2])}`;
}
