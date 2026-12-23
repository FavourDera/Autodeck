import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Camera,
  Maximize2,
  Minimize2,
  Columns2,
  Trash2,
} from 'lucide-react';
import type {
  AdjustmentSettings,
  BackgroundSettings,
  CompareMode,
  CropRect,
  EditRegion,
  MaskSettings,
  MaskStroke,
  MediaAsset,
  ToolMode,
} from '../types/editor';
import { formatTimecode, uid } from '../types/editor';
import { renderProcessedFrame, sampleColorAtPoint } from '../lib/imageEngine';

interface CanvasStageProps {
  asset: MediaAsset | null;
  mediaError: string | null;
  activeTool: ToolMode;
  compareMode: CompareMode;
  onCompareModeChange: (mode: CompareMode) => void;
  regions: EditRegion[];
  selectedRegionId: string | null;
  onSelectRegion: (id: string | null) => void;
  onCreateRegion: (region: EditRegion) => void;
  onUpdateRegion: (id: string, patch: Partial<EditRegion>, commit?: boolean) => void;
  onDeleteRegion: (id: string) => void;
  maskStrokes: MaskStroke[];
  maskSettings: MaskSettings;
  onAddMaskStroke: (stroke: MaskStroke) => void;
  crop: CropRect;
  onUpdateCrop: (patch: Partial<CropRect>, commit?: boolean) => void;
  background: BackgroundSettings;
  onPickKeyColor: (hex: string) => void;
  adjustments: AdjustmentSettings;
  featherEnabled: boolean;
  livePreview: boolean;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onSnapshot: (canvas: HTMLCanvasElement) => void;
  onUploadClick: () => void;
  onLoadFallbackSample: () => void;
  eyedropperActive: boolean;
  onEyedropperDone: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}

type DragAction =
  | { type: 'none' }
  | { type: 'draw-region'; startX: number; startY: number; curX: number; curY: number }
  | { type: 'move-region'; id: string; startX: number; startY: number; orig: EditRegion }
  | { type: 'resize-region'; id: string; handle: string; startX: number; startY: number; orig: EditRegion }
  | { type: 'crop-move'; startX: number; startY: number; orig: CropRect }
  | { type: 'crop-resize'; handle: string; startX: number; startY: number; orig: CropRect }
  | { type: 'split' }
  | { type: 'mask-draw'; stroke: MaskStroke };

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;

export function CanvasStage({
  asset,
  mediaError,
  activeTool,
  compareMode,
  onCompareModeChange,
  regions,
  selectedRegionId,
  onSelectRegion,
  onCreateRegion,
  onUpdateRegion,
  onDeleteRegion,
  maskStrokes,
  maskSettings,
  onAddMaskStroke,
  crop,
  onUpdateCrop,
  background,
  onPickKeyColor,
  adjustments,
  featherEnabled,
  livePreview,
  currentTime,
  duration,
  isPlaying,
  onTogglePlay,
  onSeek,
  onSnapshot,
  onUploadClick,
  onLoadFallbackSample,
  eyedropperActive,
  onEyedropperDone,
  videoRef,
}: CanvasStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameBoxRef = useRef<HTMLDivElement>(null);
  const cleanCanvasRef = useRef<HTMLCanvasElement>(null);
  const origCanvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgReady, setImgReady] = useState(0);
  const [splitPos, setSplitPos] = useState(0.5);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dragState, setDragState] = useState<DragAction>({ type: 'none' });
  const [liveMaskStroke, setLiveMaskStroke] = useState<MaskStroke | null>(null);
  const [draftBox, setDraftBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [mediaSize, setMediaSize] = useState<{ w: number; h: number }>({ w: 1280, h: 720 });
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 800, h: 450 });
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [isSettling, setIsSettling] = useState(false);
  const settleTimerRef = useRef<number>(0);
  const rafRenderRef = useRef<number>(0);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setViewportSize({ w: Math.max(120, r.width - 32), h: Math.max(120, r.height - 32) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!asset || asset.kind !== 'image') {
      imgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgRef.current = img;
      setMediaSize({ w: img.naturalWidth || asset.width, h: img.naturalHeight || asset.height });
      setImgReady((v) => v + 1);
    };
    img.src = asset.src;
  }, [asset]);

  useEffect(() => {
    if (asset && asset.kind === 'video') {
      setMediaSize({ w: asset.width || 1280, h: asset.height || 720 });
    }
  }, [asset]);

  const drawFrame = useCallback(
    (timeOverride?: number) => {
      if (!asset) return;
      const cleanCanvas = cleanCanvasRef.current;
      const origCanvas = origCanvasRef.current;
      if (!cleanCanvas || !origCanvas) return;

      const sourceEl = asset.kind === 'video' ? videoRef.current : imgRef.current;
      if (!sourceEl) return;
      if (asset.kind === 'video') {
        const vid = sourceEl as HTMLVideoElement;
        if (vid.readyState < 2) return;
      }

      const sw =
        asset.kind === 'video'
          ? (sourceEl as HTMLVideoElement).videoWidth || asset.width
          : (sourceEl as HTMLImageElement).naturalWidth || asset.width;
      const sh =
        asset.kind === 'video'
          ? (sourceEl as HTMLVideoElement).videoHeight || asset.height
          : (sourceEl as HTMLImageElement).naturalHeight || asset.height;

      const t = timeOverride ?? (asset.kind === 'video' ? (videoRef.current?.currentTime ?? currentTime) : 0);
      const maxDim = isPlaying ? 720 : 1200;

      const oScale = Math.min(1, maxDim / Math.max(sw, sh));
      const ow = Math.max(1, Math.round(sw * oScale));
      const oh = Math.max(1, Math.round(sh * oScale));

      const cropActive = livePreview && crop.enabled && activeTool !== 'crop' && crop.w > 0.05 && crop.h > 0.05;

      if (cropActive) {
        origCanvas.width = Math.max(1, Math.round(crop.w * ow));
        origCanvas.height = Math.max(1, Math.round(crop.h * oh));
        const octx = origCanvas.getContext('2d');
        if (octx) {
          octx.clearRect(0, 0, origCanvas.width, origCanvas.height);
          octx.drawImage(
            sourceEl,
            crop.x * sw,
            crop.y * sh,
            crop.w * sw,
            crop.h * sh,
            0,
            0,
            origCanvas.width,
            origCanvas.height
          );
        }
      } else {
        origCanvas.width = ow;
        origCanvas.height = oh;
        const octx = origCanvas.getContext('2d');
        if (octx) {
          octx.clearRect(0, 0, ow, oh);
          octx.drawImage(sourceEl, 0, 0, ow, oh);
        }
      }

      const effectiveCrop = activeTool === 'crop' ? { ...crop, enabled: false } : crop;
      const allStrokes = liveMaskStroke ? [...maskStrokes, liveMaskStroke] : maskStrokes;

      renderProcessedFrame(
        {
          source: sourceEl,
          sourceWidth: sw,
          sourceHeight: sh,
          currentTime: t,
          regions,
          maskStrokes: allStrokes,
          maskSettings,
          crop: effectiveCrop,
          background,
          adjustments,
          featherEnabled,
          livePreview: compareMode !== 'original' && livePreview,
          maxRenderDim: maxDim,
        },
        cleanCanvas
      );
    },
    [
      asset,
      videoRef,
      currentTime,
      isPlaying,
      livePreview,
      crop,
      activeTool,
      maskStrokes,
      liveMaskStroke,
      regions,
      maskSettings,
      background,
      adjustments,
      featherEnabled,
      compareMode,
    ]
  );

  // Subtle perceived latency settle (55ms) on parameter/slider edits during still preview
  useEffect(() => {
    if (isPlaying) {
      drawFrame();
      return;
    }
    setIsSettling(true);
    window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      cancelAnimationFrame(rafRenderRef.current);
      rafRenderRef.current = requestAnimationFrame(() => {
        drawFrame();
        setIsSettling(false);
      });
    }, 55);
    return () => {
      window.clearTimeout(settleTimerRef.current);
      cancelAnimationFrame(rafRenderRef.current);
    };
  }, [drawFrame, imgReady, isPlaying]);

  useEffect(() => {
    if (!asset || asset.kind !== 'video' || !isPlaying) return;
    let id = 0;
    const loop = () => {
      drawFrame();
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [asset, isPlaying, drawFrame]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      stageRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const getNormCoords = (clientX: number, clientY: number) => {
    const el = frameBoxRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!asset || e.button !== 0) return;
    const pt = getNormCoords(e.clientX, e.clientY);

    if (eyedropperActive) {
      const sourceEl = asset.kind === 'video' ? videoRef.current : imgRef.current;
      if (sourceEl) {
        const hex = sampleColorAtPoint(sourceEl, mediaSize.w, mediaSize.h, pt.x, pt.y);
        onPickKeyColor(hex);
      }
      onEyedropperDone();
      return;
    }

    if (activeTool === 'mask') {
      const el = frameBoxRef.current;
      const minSide = el ? Math.min(el.clientWidth, el.clientHeight) : 500;
      const radiusNorm = Math.max(0.008, maskSettings.brushSize / 2 / Math.max(100, minSide));
      const stroke: MaskStroke = {
        id: uid('stroke'),
        points: [pt],
        radius: radiusNorm,
        erase: maskSettings.eraseMode,
      };
      setLiveMaskStroke(stroke);
      setDragState({ type: 'mask-draw', stroke });
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
      return;
    }

    if (activeTool === 'select' || activeTool === 'inpaint' || activeTool === 'blur' || activeTool === 'cover') {
      onSelectRegion(null);
      setDraftBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
      setDragState({ type: 'draw-region', startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
      (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    }
  };

  const handleRegionPointerDown = (e: React.PointerEvent, region: EditRegion, handle?: string) => {
    e.stopPropagation();
    if (eyedropperActive || activeTool === 'mask' || activeTool === 'crop') return;
    onSelectRegion(region.id);
    onUpdateRegion(region.id, {}, true);
    const pt = getNormCoords(e.clientX, e.clientY);
    if (handle) {
      setDragState({
        type: 'resize-region',
        id: region.id,
        handle,
        startX: pt.x,
        startY: pt.y,
        orig: { ...region },
      });
    } else {
      setDragState({
        type: 'move-region',
        id: region.id,
        startX: pt.x,
        startY: pt.y,
        orig: { ...region },
      });
    }
    frameBoxRef.current?.setPointerCapture(e.pointerId);
  };

  const handleCropPointerDown = (e: React.PointerEvent, handle?: string) => {
    e.stopPropagation();
    onUpdateCrop({}, true);
    const pt = getNormCoords(e.clientX, e.clientY);
    if (handle) {
      setDragState({ type: 'crop-resize', handle, startX: pt.x, startY: pt.y, orig: { ...crop } });
    } else {
      setDragState({ type: 'crop-move', startX: pt.x, startY: pt.y, orig: { ...crop } });
    }
    frameBoxRef.current?.setPointerCapture(e.pointerId);
  };

  const handleSplitPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    setDragState({ type: 'split' });
    frameBoxRef.current?.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getNormCoords(e.clientX, e.clientY);
    setHoverPos(pt);

    if (dragState.type === 'none') return;

    if (dragState.type === 'split') {
      setSplitPos(Math.max(0.02, Math.min(0.98, pt.x)));
      return;
    }

    if (dragState.type === 'mask-draw') {
      const updated: MaskStroke = {
        ...dragState.stroke,
        points: [...dragState.stroke.points, pt],
      };
      setDragState({ type: 'mask-draw', stroke: updated });
      setLiveMaskStroke(updated);
      return;
    }

    if (dragState.type === 'draw-region') {
      const x = Math.min(dragState.startX, pt.x);
      const y = Math.min(dragState.startY, pt.y);
      const w = Math.abs(pt.x - dragState.startX);
      const h = Math.abs(pt.y - dragState.startY);
      setDraftBox({ x, y, w, h });
      setDragState({ ...dragState, curX: pt.x, curY: pt.y });
      return;
    }

    if (dragState.type === 'move-region') {
      const dx = pt.x - dragState.startX;
      const dy = pt.y - dragState.startY;
      const nx = Math.max(0, Math.min(1 - dragState.orig.w, dragState.orig.x + dx));
      const ny = Math.max(0, Math.min(1 - dragState.orig.h, dragState.orig.y + dy));
      onUpdateRegion(dragState.id, { x: nx, y: ny }, false);
      return;
    }

    if (dragState.type === 'resize-region') {
      const dx = pt.x - dragState.startX;
      const dy = pt.y - dragState.startY;
      const { x, y, w, h } = dragState.orig;
      let nx = x;
      let ny = y;
      let nw = w;
      let nh = h;
      const minSz = 0.02;

      if (dragState.handle.includes('e')) nw = Math.max(minSz, Math.min(1 - x, w + dx));
      if (dragState.handle.includes('s')) nh = Math.max(minSz, Math.min(1 - y, h + dy));
      if (dragState.handle.includes('w')) {
        const clamped = Math.max(0, Math.min(x + w - minSz, x + dx));
        nw = x + w - clamped;
        nx = clamped;
      }
      if (dragState.handle.includes('n')) {
        const clamped = Math.max(0, Math.min(y + h - minSz, y + dy));
        nh = y + h - clamped;
        ny = clamped;
      }
      onUpdateRegion(dragState.id, { x: nx, y: ny, w: nw, h: nh }, false);
      return;
    }

    if (dragState.type === 'crop-move') {
      const dx = pt.x - dragState.startX;
      const dy = pt.y - dragState.startY;
      const nx = Math.max(0, Math.min(1 - dragState.orig.w, dragState.orig.x + dx));
      const ny = Math.max(0, Math.min(1 - dragState.orig.h, dragState.orig.y + dy));
      onUpdateCrop({ x: nx, y: ny, enabled: true }, false);
      return;
    }

    if (dragState.type === 'crop-resize') {
      const dx = pt.x - dragState.startX;
      const dy = pt.y - dragState.startY;
      const { x, y, w, h } = dragState.orig;
      let nx = x;
      let ny = y;
      let nw = w;
      let nh = h;
      const minSz = 0.1;

      if (dragState.handle.includes('e')) nw = Math.max(minSz, Math.min(1 - x, w + dx));
      if (dragState.handle.includes('s')) nh = Math.max(minSz, Math.min(1 - y, h + dy));
      if (dragState.handle.includes('w')) {
        const clamped = Math.max(0, Math.min(x + w - minSz, x + dx));
        nw = x + w - clamped;
        nx = clamped;
      }
      if (dragState.handle.includes('n')) {
        const clamped = Math.max(0, Math.min(y + h - minSz, y + dy));
        nh = y + h - clamped;
        ny = clamped;
      }
      onUpdateCrop({ x: nx, y: ny, w: nw, h: nh, enabled: true }, false);
    }
  };

  const handleStagePointerUp = () => {
    if (dragState.type === 'draw-region' && draftBox) {
      if (draftBox.w > 0.02 && draftBox.h > 0.02) {
        const defaultMethod =
          activeTool === 'blur' ? 'blur' : activeTool === 'cover' ? 'cover' : 'inpaint';
        const newRegion: EditRegion = {
          id: uid('reg'),
          label: `Region ${regions.length + 1}`,
          x: draftBox.x,
          y: draftBox.y,
          w: draftBox.w,
          h: draftBox.h,
          method: defaultMethod,
          enabled: true,
          startTime: 0,
          endTime: asset && asset.kind === 'video' ? Math.max(1, asset.duration) : 60,
          strength: defaultMethod === 'blur' ? 10 : 5,
          feather: 6,
          coverStyle: 'auto-gradient',
          coverColor: '#13264a',
          cloneOffsetX: draftBox.x > 0.4 ? -Math.min(0.28, draftBox.w + 0.04) : Math.min(0.28, draftBox.w + 0.04),
          cloneOffsetY: 0,
        };
        onCreateRegion(newRegion);
      }
      setDraftBox(null);
    } else if (dragState.type === 'mask-draw' && liveMaskStroke) {
      onAddMaskStroke(liveMaskStroke);
      setLiveMaskStroke(null);
    }
    setDragState({ type: 'none' });
  };

  const showRegionOverlays =
    !eyedropperActive &&
    activeTool !== 'crop' &&
    activeTool !== 'mask' &&
    activeTool !== 'background' &&
    compareMode !== 'side-by-side';

  const effW = crop.enabled && activeTool !== 'crop' && asset ? mediaSize.w * crop.w : mediaSize.w;
  const effH = crop.enabled && activeTool !== 'crop' && asset ? mediaSize.h * crop.h : mediaSize.h;
  const mediaRatio = effW / Math.max(1, effH);
  const vpRatio = viewportSize.w / Math.max(1, viewportSize.h);
  const fittedW = vpRatio > mediaRatio ? viewportSize.h * mediaRatio : viewportSize.w;
  const fittedH = vpRatio > mediaRatio ? viewportSize.h : viewportSize.w / Math.max(0.01, mediaRatio);

  const cursorClass = eyedropperActive
    ? 'cursor-crosshair'
    : activeTool === 'mask'
    ? 'cursor-none'
    : activeTool === 'crop' || activeTool === 'background'
    ? 'cursor-default'
    : 'cursor-crosshair';

  const totalDur = asset?.kind === 'video' ? Math.max(0.01, duration || asset.duration) : 0;
  const scrubPct = totalDur > 0 ? Math.min(100, Math.max(0, (currentTime / totalDur) * 100)) : 0;
  const isDraggingSplit = dragState.type === 'split';

  return (
    <section
      ref={stageRef}
      aria-label="Preview canvas"
      className="flex-1 min-w-0 flex flex-col studio-panel rounded-xl overflow-hidden m-2 select-none"
    >
      {asset?.kind === 'video' && (
        <video
          ref={videoRef}
          src={asset.src}
          playsInline
          crossOrigin="anonymous"
          preload="auto"
          className="hidden"
          onLoadedData={() => drawFrame(0)}
          onSeeked={() => drawFrame()}
        />
      )}

      {/* Viewport */}
      <div
        ref={viewportRef}
        className="flex-1 min-h-0 flex items-center justify-center p-4 bg-[#071329]/55 relative overflow-hidden"
      >
        {mediaError ? (
          <div className="max-w-sm text-center p-7 rounded-xl border border-blue-300/15 bg-[#0b1b38]/75 space-y-3">
            <p className="text-[14px] font-semibold text-white">Unable to preview this file</p>
            <p className="text-[12px] text-[#8ea5cc] leading-relaxed">{mediaError}</p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={onUploadClick}
                className="h-8 px-4 rounded-lg bg-[#2563eb] hover:bg-[#3b82f6] text-[12px] font-medium text-white transition-colors"
              >
                Choose another
              </button>
              <button
                type="button"
                onClick={onLoadFallbackSample}
                className="h-8 px-3.5 rounded-lg bg-[#102447] hover:bg-[#193566] text-[12px] font-medium text-[#dce8ff] transition-colors"
              >
                Open sample
              </button>
            </div>
          </div>
        ) : !asset ? (
          <div className="max-w-sm text-center p-8 rounded-xl border border-dashed border-blue-300/20 bg-[#0b1b38]/55">
            <p className="text-[14px] font-semibold text-white">Drop a video or image</p>
            <p className="text-[12px] text-[#7f98bf] mt-1.5 leading-relaxed">
              MP4, MOV, WebM, PNG, JPG, WebP — processed on this device.
            </p>
            <button
              type="button"
              onClick={onUploadClick}
              className="mt-4 h-8 px-4 rounded-lg bg-[#2563eb] hover:bg-[#3b82f6] text-[12px] font-semibold text-white transition-colors"
            >
              Upload
            </button>
          </div>
        ) : (
          <div
            ref={frameBoxRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerLeave={() => setHoverPos(null)}
            style={{ width: `${Math.floor(fittedW)}px`, height: `${Math.floor(fittedH)}px` }}
            className={`relative rounded-lg overflow-hidden shadow-[0_14px_40px_rgba(0,0,0,0.45)] border border-blue-300/12 ${
              background.enabled && background.backdropMode === 'transparent' ? 'checker-bg' : 'bg-[#050d1e]'
            } ${cursorClass}`}
          >
            {/* Cleaned canvas with subtle tactile settle pulse */}
            <canvas
              ref={cleanCanvasRef}
              className={`absolute inset-0 w-full h-full object-contain block pointer-events-none ${
                isSettling && !isPlaying ? 'canvas-settling' : 'canvas-settled'
              }`}
            />

            {/* Original canvas for split wipe or original toggle */}
            <canvas
              ref={origCanvasRef}
              className={`absolute inset-0 w-full h-full object-contain block pointer-events-none ${
                compareMode === 'split' || compareMode === 'original' ? 'opacity-100' : 'opacity-0'
              }`}
              style={
                compareMode === 'split'
                  ? {
                      clipPath: `inset(0 ${(1 - splitPos) * 100}% 0 0)`,
                      transition: isDraggingSplit ? 'none' : 'clip-path 160ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }
                  : undefined
              }
            />

            {/* Split divider */}
            {compareMode === 'split' && (
              <>
                <span className="absolute top-2.5 left-2.5 z-20 text-[10px] font-medium text-white bg-black/55 px-2 py-0.5 rounded pointer-events-none">
                  Original
                </span>
                <span className="absolute top-2.5 right-2.5 z-20 text-[10px] font-medium text-white bg-[#2563eb]/85 px-2 py-0.5 rounded pointer-events-none">
                  Clean
                </span>
                <div
                  onPointerDown={handleSplitPointerDown}
                  style={{ left: `${splitPos * 100}%` }}
                  className={`absolute inset-y-0 z-30 -translate-x-1/2 w-5 cursor-ew-resize flex items-center justify-center group ${
                    isDraggingSplit ? '' : 'motion-glide'
                  }`}
                >
                  <div className="w-[1.5px] h-full bg-white/85 shadow-[0_0_8px_rgba(0,0,0,0.65)]" />
                  <div className="absolute top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-[#2563eb] border-2 border-white shadow-lg flex items-center justify-center text-white transition-transform duration-150 group-hover:scale-110">
                    <Columns2 className="w-3.5 h-3.5" />
                  </div>
                </div>
              </>
            )}

            {eyedropperActive && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-lg bg-[#2563eb] text-white text-[11px] font-medium shadow-lg pointer-events-none">
                Click background to sample
              </div>
            )}

            {/* Region overlays */}
            {showRegionOverlays &&
              regions.map((region) => {
                const isSelected = region.id === selectedRegionId;
                const activeAtTime =
                  asset.kind !== 'video' ||
                  (currentTime >= region.startTime - 0.02 && currentTime <= region.endTime + 0.02);
                return (
                  <div
                    key={region.id}
                    onPointerDown={(e) => handleRegionPointerDown(e, region)}
                    style={{
                      left: `${region.x * 100}%`,
                      top: `${region.y * 100}%`,
                      width: `${region.w * 100}%`,
                      height: `${region.h * 100}%`,
                    }}
                    className={`absolute z-20 cursor-move transition-opacity duration-150 ${
                      !region.enabled
                        ? 'border border-dashed border-slate-400/40 opacity-40'
                        : isSelected
                        ? 'border-2 border-[#3b82f6] bg-blue-500/8'
                        : activeAtTime
                        ? 'border border-dashed border-white/45 hover:border-blue-300'
                        : 'border border-dashed border-purple-400/35 opacity-30'
                    }`}
                  >
                    {isSelected && (
                      <div className="absolute -top-6 left-0 flex items-center gap-1 bg-[#2563eb] text-white text-[10px] font-medium px-1.5 py-0.5 rounded shadow whitespace-nowrap">
                        <span>{region.label}</span>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteRegion(region.id);
                          }}
                          title="Delete region"
                          className="ml-0.5 hover:text-rose-200"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    )}

                    {isSelected &&
                      HANDLES.map((h) => {
                        const posStyle: React.CSSProperties = {};
                        if (h.includes('n')) posStyle.top = -4;
                        else if (h.includes('s')) posStyle.bottom = -4;
                        else posStyle.top = 'calc(50% - 4px)';
                        if (h.includes('w')) posStyle.left = -4;
                        else if (h.includes('e')) posStyle.right = -4;
                        else posStyle.left = 'calc(50% - 4px)';
                        const cur =
                          h === 'nw' || h === 'se'
                            ? 'nwse-resize'
                            : h === 'ne' || h === 'sw'
                            ? 'nesw-resize'
                            : h === 'n' || h === 's'
                            ? 'ns-resize'
                            : 'ew-resize';
                        return (
                          <div
                            key={h}
                            onPointerDown={(e) => handleRegionPointerDown(e, region, h)}
                            style={{ ...posStyle, cursor: cur }}
                            className="absolute w-2.5 h-2.5 rounded-sm bg-white border border-[#2563eb] shadow"
                          />
                        );
                      })}
                  </div>
                );
              })}

            {draftBox && draftBox.w > 0.005 && draftBox.h > 0.005 && (
              <div
                style={{
                  left: `${draftBox.x * 100}%`,
                  top: `${draftBox.y * 100}%`,
                  width: `${draftBox.w * 100}%`,
                  height: `${draftBox.h * 100}%`,
                }}
                className="absolute z-30 border-2 border-[#60a5fa] bg-blue-500/12 pointer-events-none"
              />
            )}

            {activeTool === 'crop' && (
              <div className="absolute inset-0 z-25">
                <div className="absolute bg-black/55 pointer-events-none" style={{ top: 0, left: 0, right: 0, height: `${crop.y * 100}%` }} />
                <div className="absolute bg-black/55 pointer-events-none" style={{ bottom: 0, left: 0, right: 0, height: `${(1 - crop.y - crop.h) * 100}%` }} />
                <div className="absolute bg-black/55 pointer-events-none" style={{ top: `${crop.y * 100}%`, height: `${crop.h * 100}%`, left: 0, width: `${crop.x * 100}%` }} />
                <div className="absolute bg-black/55 pointer-events-none" style={{ top: `${crop.y * 100}%`, height: `${crop.h * 100}%`, right: 0, width: `${(1 - crop.x - crop.w) * 100}%` }} />
                <div
                  onPointerDown={(e) => handleCropPointerDown(e)}
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                  }}
                  className="absolute border-2 border-white cursor-move"
                >
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/25 pointer-events-none" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/25 pointer-events-none" />
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/25 pointer-events-none" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/25 pointer-events-none" />
                  {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                    <div
                      key={h}
                      onPointerDown={(e) => handleCropPointerDown(e, h)}
                      style={{
                        top: h.includes('n') ? -5 : undefined,
                        bottom: h.includes('s') ? -5 : undefined,
                        left: h.includes('w') ? -5 : undefined,
                        right: h.includes('e') ? -5 : undefined,
                        cursor: h === 'nw' || h === 'se' ? 'nwse-resize' : 'nesw-resize',
                      }}
                      className="absolute w-3 h-3 bg-[#2563eb] border-2 border-white rounded-sm"
                    />
                  ))}
                </div>
              </div>
            )}

            {activeTool === 'mask' && hoverPos && (
              <div
                style={{
                  left: `${hoverPos.x * 100}%`,
                  top: `${hoverPos.y * 100}%`,
                  width: maskSettings.brushSize,
                  height: maskSettings.brushSize,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 pointer-events-none z-40 transition-transform duration-75 ${
                  maskSettings.eraseMode
                    ? 'border-amber-300 bg-amber-300/12'
                    : 'border-white bg-blue-500/18'
                }`}
              />
            )}
          </div>
        )}
      </div>

      {/* Minimal transport bar with damped seek feedback */}
      <div className="h-11 shrink-0 flex items-center gap-3 px-3.5 border-t border-blue-300/10 bg-[#09162e]/85">
        {asset?.kind === 'video' ? (
          <>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => onSeek(Math.max(0, currentTime - 0.5))}
                title="Back 0.5s"
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#8ea5cc] hover:text-white hover:bg-blue-400/10 transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                title={isPlaying ? 'Pause' : 'Play'}
                className="w-7 h-7 rounded-md flex items-center justify-center text-white bg-blue-500/18 hover:bg-[#2563eb] transition-colors"
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onSeek(Math.min(totalDur, currentTime + 0.5))}
                title="Forward 0.5s"
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#8ea5cc] hover:text-white hover:bg-blue-400/10 transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className="font-mono text-[11px] tabular-nums text-[#c5d6f5] shrink-0">
              {formatTimecode(currentTime)}
            </span>

            {/* Custom damped progress seek rail */}
            <div className="relative flex-1 h-4 flex items-center">
              <div className="w-full h-[3px] rounded-full bg-blue-300/18 overflow-hidden pointer-events-none">
                <div
                  className={`h-full bg-[#3b82f6] rounded-full ${isPlaying ? '' : 'motion-glide'}`}
                  style={{ width: `${scrubPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={totalDur}
                step={0.02}
                value={currentTime}
                onChange={(e) => onSeek(parseFloat(e.target.value))}
                aria-label="Seek video"
                className="studio-range absolute inset-0 w-full opacity-0 hover:opacity-100 focus:opacity-100"
                style={{ background: 'transparent' }}
              />
            </div>

            <span className="font-mono text-[11px] tabular-nums text-[#7f98bf] shrink-0">
              {formatTimecode(totalDur)}
            </span>
          </>
        ) : (
          <span className="flex-1 text-[12px] text-[#7f98bf] truncate">
            {activeTool === 'mask'
              ? 'Paint over any overlay to mask and restore.'
              : activeTool === 'background'
              ? 'Tune Tolerance to separate subject from backdrop.'
              : activeTool === 'crop'
              ? 'Drag handles to frame the crop.'
              : 'Drag on canvas to select an overlay to remove.'}
          </span>
        )}

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={!asset}
            onClick={() => onCompareModeChange(compareMode === 'split' ? 'cleaned' : 'split')}
            title="Split compare (B)"
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors disabled:opacity-30 ${
              compareMode === 'split'
                ? 'bg-[#2563eb] text-white'
                : 'text-[#8ea5cc] hover:text-white hover:bg-blue-400/10'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!asset}
            onClick={() => {
              if (cleanCanvasRef.current) onSnapshot(cleanCanvasRef.current);
            }}
            title="Save PNG snapshot"
            className="w-7 h-7 rounded-md flex items-center justify-center text-[#8ea5cc] hover:text-white hover:bg-blue-400/10 disabled:opacity-30 transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="w-7 h-7 rounded-md flex items-center justify-center text-[#8ea5cc] hover:text-white hover:bg-blue-400/10 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </section>
  );
}
