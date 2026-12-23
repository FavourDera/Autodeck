import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { TopBar } from './components/TopBar';
import { ToolRail } from './components/ToolRail';
import { HistorySidebar } from './components/HistorySidebar';
import { CanvasStage } from './components/CanvasStage';
import { InspectorPanel } from './components/InspectorPanel';
import { TimelinePanel } from './components/TimelinePanel';
import { HelpModal } from './components/HelpModal';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_BACKGROUND,
  DEFAULT_CROP,
  DEFAULT_MASK_SETTINGS,
  type AdjustmentSettings,
  type BackgroundSettings,
  type CompareMode,
  type CropRect,
  type EditRegion,
  type EditorSnapshot,
  type HistoryEntry,
  type HistoryFilter,
  type InspectorTab,
  type MaskSettings,
  type MaskStroke,
  type MediaAsset,
  type ToolMode,
  uid,
} from './types/editor';
import { renderProcessedFrame } from './lib/imageEngine';
import {
  clearAllHistory,
  deleteHistoryEntry,
  loadHistoryEntries,
  saveHistoryEntry,
} from './lib/historyStore';
import {
  createAlpineSampleImage,
  createAlpineSampleVideo,
  createStudioProductSample,
} from './lib/sampleMedia';
import { exportCleanedVideo, extractVideoFilmstrip } from './lib/videoExport';

interface ToastState {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function makeThumbnail(source: HTMLCanvasElement, maxW = 320): string {
  const ratio = source.height / Math.max(1, source.width);
  const w = Math.min(maxW, Math.max(120, source.width));
  const h = Math.max(68, Math.round(w * ratio));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0d1c36';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
  }
  return c.toDataURL('image/jpeg', 0.78);
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number>(0);
  const clearCommitTimerRef = useRef<number>(0);
  const deleteCommitTimersRef = useRef<Map<string, number>>(new Map());

  const [asset, setAsset] = useState<MediaAsset | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  // Start collapsed for a minimal, distraction-free studio
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');

  const [activeTool, setActiveTool] = useState<ToolMode>('inpaint');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('adjust');
  const [compareMode, setCompareMode] = useState<CompareMode>('split');

  const [regions, setRegions] = useState<EditRegion[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [maskStrokes, setMaskStrokes] = useState<MaskStroke[]>([]);
  const [maskSettings, setMaskSettings] = useState<MaskSettings>(DEFAULT_MASK_SETTINGS);
  const [crop, setCrop] = useState<CropRect>(DEFAULT_CROP);
  const [background, setBackground] = useState<BackgroundSettings>(DEFAULT_BACKGROUND);
  const [adjustments, setAdjustments] = useState<AdjustmentSettings>(DEFAULT_ADJUSTMENTS);

  const [livePreview, setLivePreview] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [featherEnabled, setFeatherEnabled] = useState(true);
  const [eyedropperActive, setEyedropperActive] = useState(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [filmstrip, setFilmstrip] = useState<string[]>([]);

  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);

  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportLabel, setExportLabel] = useState('');
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);

  const [helpOpen, setHelpOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void, durationMs = 3000) => {
      setToast({ message, actionLabel, onAction });
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), durationMs);
    },
    []
  );

  const captureSnapshot = useCallback(
    (): EditorSnapshot => ({
      regions: regions.map((r) => ({ ...r })),
      maskStrokes: maskStrokes.map((s) => ({ ...s, points: [...s.points] })),
      maskSettings: { ...maskSettings },
      crop: { ...crop },
      background: { ...background },
      adjustments: { ...adjustments },
    }),
    [regions, maskStrokes, maskSettings, crop, background, adjustments]
  );

  const pushUndo = useCallback(() => {
    setUndoStack((prev) => [...prev.slice(-24), captureSnapshot()]);
    setRedoStack([]);
  }, [captureSnapshot]);

  const applySnapshot = useCallback((snap: EditorSnapshot) => {
    setRegions(snap.regions);
    setMaskStrokes(snap.maskStrokes);
    setMaskSettings(snap.maskSettings);
    setCrop(snap.crop);
    setBackground(snap.background);
    setAdjustments(snap.adjustments);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-24), captureSnapshot()]);
      applySnapshot(last);
      return prev.slice(0, -1);
    });
  }, [applySnapshot, captureSnapshot]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-24), captureSnapshot()]);
      applySnapshot(next);
      return prev.slice(0, -1);
    });
  }, [applySnapshot, captureSnapshot]);

  // Boot: load history gracefully + default sample
  useEffect(() => {
    loadHistoryEntries()
      .then((items) => setHistoryEntries(items))
      .catch(() => {
        setStorageWarning('History will only persist for this session.');
      });

    createAlpineSampleImage().then(({ asset: demoAsset, regions: demoRegions }) => {
      setAsset(demoAsset);
      setRegions(demoRegions);
      setSelectedRegionId(demoRegions[0]?.id ?? null);
      setDuration(0);
      setCurrentTime(0);
      setCompareMode('split');
    });

    return () => {
      window.clearTimeout(clearCommitTimerRef.current);
      deleteCommitTimersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || asset?.kind !== 'video') return;
    const onTime = () => setCurrentTime(vid.currentTime);
    const onMeta = () => setDuration(vid.duration || asset.duration);
    const onEnd = () => setIsPlaying(false);
    const onPause = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);

    vid.addEventListener('timeupdate', onTime);
    vid.addEventListener('loadedmetadata', onMeta);
    vid.addEventListener('ended', onEnd);
    vid.addEventListener('pause', onPause);
    vid.addEventListener('play', onPlay);
    return () => {
      vid.removeEventListener('timeupdate', onTime);
      vid.removeEventListener('loadedmetadata', onMeta);
      vid.removeEventListener('ended', onEnd);
      vid.removeEventListener('pause', onPause);
      vid.removeEventListener('play', onPlay);
    };
  }, [asset]);

  useEffect(() => {
    if (!asset || asset.kind !== 'video') {
      setFilmstrip([]);
      return;
    }
    let cancelled = false;
    extractVideoFilmstrip(asset.src, asset.duration, 9).then((frames) => {
      if (!cancelled) setFilmstrip(frames);
    });
    return () => {
      cancelled = true;
    };
  }, [asset]);

  const loadSample = useCallback(
    async (sampleId: 'alpine-image' | 'studio-product' | 'alpine-video') => {
      setLoadingSampleId(sampleId);
      setMediaError(null);
      try {
        setIsPlaying(false);
        setUndoStack([]);
        setRedoStack([]);
        setMaskStrokes([]);
        setCrop(DEFAULT_CROP);
        setAdjustments(DEFAULT_ADJUSTMENTS);
        setEyedropperActive(false);

        if (sampleId === 'alpine-image') {
          const { asset: a, regions: r } = await createAlpineSampleImage();
          setAsset(a);
          setRegions(r);
          setSelectedRegionId(r[0]?.id ?? null);
          setBackground(DEFAULT_BACKGROUND);
          setDuration(0);
          setCurrentTime(0);
          setActiveTool('inpaint');
          setCompareMode('split');
        } else if (sampleId === 'studio-product') {
          const { asset: a, regions: r } = await createStudioProductSample();
          setAsset(a);
          setRegions(r);
          setSelectedRegionId(r[0]?.id ?? null);
          setBackground({
            ...DEFAULT_BACKGROUND,
            enabled: true,
            algorithm: 'auto-edge',
            tolerance: 24,
            softness: 16,
            backdropMode: 'transparent',
          });
          setDuration(0);
          setCurrentTime(0);
          setActiveTool('background');
          setInspectorTab('adjust');
          setCompareMode('split');
        } else {
          // Graceful degradation if MediaRecorder WebM synthesis isn't supported
          const { asset: a, regions: r } = await createAlpineSampleVideo();
          setAsset(a);
          setRegions(r);
          setSelectedRegionId(r[0]?.id ?? null);
          setBackground(DEFAULT_BACKGROUND);
          setDuration(a.duration);
          setCurrentTime(0);
          setActiveTool('inpaint');
          setCompareMode('split');
        }
      } catch {
        // Fallback smoothly to still sample image if browser lacks WebM synthesis
        if (sampleId === 'alpine-video') {
          const { asset: a, regions: r } = await createAlpineSampleImage();
          setAsset(a);
          setRegions(r);
          setSelectedRegionId(r[0]?.id ?? null);
          setBackground(DEFAULT_BACKGROUND);
          setDuration(0);
          setCurrentTime(0);
          setActiveTool('inpaint');
          showToast('Video clip synthesis unavailable in this browser — opened still sample.');
        } else {
          showToast('Could not load sample media.');
        }
      } finally {
        setLoadingSampleId(null);
      }
    },
    [showToast]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name);
      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
      if (!isVideo && !isImage) {
        setMediaError('Unsupported file type. Try MP4, MOV, WebM, PNG, JPG, or WebP.');
        return;
      }

      const url = URL.createObjectURL(file);
      setMediaError(null);
      setIsPlaying(false);
      setUndoStack([]);
      setRedoStack([]);
      setMaskStrokes([]);
      setRegions([]);
      setSelectedRegionId(null);
      setCrop(DEFAULT_CROP);
      setBackground(DEFAULT_BACKGROUND);
      setAdjustments(DEFAULT_ADJUSTMENTS);
      setCurrentTime(0);
      setEyedropperActive(false);

      if (isImage) {
        const img = new Image();
        img.onload = () => {
          setAsset({
            id: uid('img'),
            name: file.name,
            kind: 'image',
            src: url,
            width: img.naturalWidth,
            height: img.naturalHeight,
            duration: 0,
            sizeBytes: file.size,
            mimeType: file.type || 'image/png',
            blob: file,
          });
          setDuration(0);
          setCompareMode('cleaned');
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          setMediaError('This image appears corrupted or unreadable.');
        };
        img.src = url;
      } else {
        const probe = document.createElement('video');
        probe.preload = 'metadata';
        probe.src = url;
        probe.onloadedmetadata = () => {
          const dur = Number.isFinite(probe.duration) && probe.duration > 0 ? probe.duration : 10;
          setAsset({
            id: uid('vid'),
            name: file.name,
            kind: 'video',
            src: url,
            width: probe.videoWidth || 1280,
            height: probe.videoHeight || 720,
            duration: dur,
            sizeBytes: file.size,
            mimeType: file.type || 'video/mp4',
            blob: file,
          });
          setDuration(dur);
          setMaskSettings((m) => ({ ...m, startTime: 0, endTime: dur }));
          setCompareMode('cleaned');
        };
        probe.onerror = () => {
          URL.revokeObjectURL(url);
          setMediaError('This browser cannot decode that video codec. Try MP4 (H.264) or WebM.');
        };
      }
    },
    []
  );

  const handleTogglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || asset?.kind !== 'video') return;
    if (vid.paused) vid.play().catch(() => {});
    else vid.pause();
  }, [asset]);

  const handleSeek = useCallback(
    (time: number) => {
      const safe = Math.max(0, Math.min(duration || asset?.duration || 0, time));
      setCurrentTime(safe);
      if (videoRef.current) videoRef.current.currentTime = safe;
    },
    [duration, asset]
  );

  const handleCreateRegion = useCallback(
    (region: EditRegion) => {
      pushUndo();
      setRegions((prev) => [...prev, region]);
      setSelectedRegionId(region.id);
      setInspectorTab('adjust');
    },
    [pushUndo]
  );

  const handleAddDefaultRegion = useCallback(() => {
    if (!asset) return;
    const maxDur = asset.kind === 'video' ? Math.max(1, duration || asset.duration) : 60;
    const newReg: EditRegion = {
      id: uid('reg'),
      label: `Region ${regions.length + 1}`,
      x: 0.35 + ((regions.length * 0.04) % 0.2),
      y: 0.35 + ((regions.length * 0.04) % 0.2),
      w: 0.24,
      h: 0.12,
      method: activeTool === 'blur' ? 'blur' : activeTool === 'cover' ? 'cover' : 'inpaint',
      enabled: true,
      startTime: 0,
      endTime: maxDur,
      strength: activeTool === 'blur' ? 10 : 5,
      feather: 6,
      coverStyle: 'auto-gradient',
      coverColor: '#13264a',
      cloneOffsetX: -0.25,
      cloneOffsetY: 0,
    };
    handleCreateRegion(newReg);
  }, [asset, duration, regions.length, activeTool, handleCreateRegion]);

  const handleUpdateRegion = useCallback(
    (id: string, patch: Partial<EditRegion>, commit = false) => {
      if (commit) pushUndo();
      if (Object.keys(patch).length === 0) return;
      setRegions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    },
    [pushUndo]
  );

  const handleDeleteRegion = useCallback(
    (id: string) => {
      const removed = regions.find((r) => r.id === id);
      pushUndo();
      setRegions((prev) => {
        const next = prev.filter((r) => r.id !== id);
        if (selectedRegionId === id) setSelectedRegionId(next[0]?.id ?? null);
        return next;
      });
      if (removed) {
        showToast(`Removed ${removed.label}`, 'Undo', handleUndo, 3500);
      }
    },
    [regions, pushUndo, selectedRegionId, showToast, handleUndo]
  );

  const handleSplitAtPlayhead = useCallback(() => {
    if (!selectedRegionId || asset?.kind !== 'video') return;
    const target = regions.find((r) => r.id === selectedRegionId);
    if (!target) return;
    if (currentTime <= target.startTime + 0.2 || currentTime >= target.endTime - 0.2) {
      showToast('Place playhead inside the region bar to split.');
      return;
    }
    pushUndo();
    const second: EditRegion = {
      ...target,
      id: uid('reg'),
      label: `${target.label} B`,
      startTime: currentTime,
      endTime: target.endTime,
    };
    setRegions((prev) =>
      prev.flatMap((r) => (r.id === target.id ? [{ ...r, endTime: currentTime }, second] : [r]))
    );
    setSelectedRegionId(second.id);
    showToast('Split region', 'Undo', handleUndo, 3000);
  }, [selectedRegionId, asset, regions, currentTime, pushUndo, showToast, handleUndo]);

  const handleAddMaskStroke = useCallback(
    (stroke: MaskStroke) => {
      pushUndo();
      setMaskStrokes((prev) => [...prev, stroke]);
    },
    [pushUndo]
  );

  const handleApplyAspectCrop = useCallback(
    (aspect: CropRect['aspect']) => {
      if (!asset) return;
      pushUndo();
      if (aspect === 'free') {
        setCrop((c) => ({ ...c, aspect: 'free', enabled: true }));
        return;
      }
      const [rw, rh] = aspect.split(':').map(Number);
      const targetRatio = rw / rh;
      const srcRatio = asset.width / Math.max(1, asset.height);
      let w = 0.9;
      let h = 0.9;
      if (targetRatio > srcRatio) {
        w = 0.92;
        h = (w * srcRatio) / targetRatio;
      } else {
        h = 0.92;
        w = (h * targetRatio) / srcRatio;
      }
      setCrop({
        enabled: true,
        aspect,
        w: Math.min(1, w),
        h: Math.min(1, h),
        x: Math.max(0, (1 - Math.min(1, w)) / 2),
        y: Math.max(0, (1 - Math.min(1, h)) / 2),
      });
    },
    [asset, pushUndo]
  );

  const buildActionSummary = useCallback(() => {
    const parts: string[] = [];
    const activeRegs = regions.filter((r) => r.enabled).length;
    if (activeRegs > 0) parts.push(`${activeRegs} region${activeRegs > 1 ? 's' : ''}`);
    if (maskStrokes.length > 0) parts.push('Mask');
    if (background.enabled) parts.push('Cutout');
    if (crop.enabled) parts.push('Crop');
    return parts.length > 0 ? parts.join(' · ') : 'Adjusted';
  }, [regions, maskStrokes.length, background.enabled, crop.enabled]);

  // Optimistic history insert: shows immediately in UI with pending state while persisting
  const recordHistoryOptimistic = useCallback(
    async (outputBlob: Blob, thumbUrl: string, mimeType: string, outName: string) => {
      if (!asset) return;
      const entry: HistoryEntry = {
        id: uid('job'),
        name: outName,
        kind: asset.kind,
        actionSummary: buildActionSummary(),
        createdAt: Date.now(),
        width: asset.width,
        height: asset.height,
        duration: asset.kind === 'video' ? duration || asset.duration : 0,
        sizeBytes: outputBlob.size,
        mimeType,
        thumbnailDataUrl: thumbUrl,
        outputBlob,
        settings: captureSnapshot(),
      };

      setHistoryEntries((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)]);
      setPendingIds((prev) => new Set(prev).add(entry.id));

      try {
        await saveHistoryEntry(entry);
        setStorageWarning(null);
      } catch {
        setStorageWarning('Browser storage is full — keeping recent exports for this session only.');
      } finally {
        setPendingIds((prev) => {
          const next = new Set(prev);
          next.delete(entry.id);
          return next;
        });
      }
    },
    [asset, buildActionSummary, captureSnapshot, duration]
  );

  const handleSnapshot = useCallback(
    (canvas: HTMLCanvasElement) => {
      if (!asset) return;
      canvas.toBlob((blob) => {
        if (!blob) return;
        const base = asset.name.replace(/\.[^/.]+$/, '');
        const outName = `${base}-cleaned.png`;
        triggerDownload(blob, outName);
        showToast(`Saved ${outName}`);
      }, 'image/png');
    },
    [asset, showToast]
  );

  const handleExport = useCallback(async () => {
    if (!asset || isExporting) return;
    const base = asset.name.replace(/\.[^/.]+$/, '');

    if (asset.kind === 'image') {
      setIsExporting(true);
      setExportProgress(30);
      setExportLabel('Rendering PNG…');
      try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Image load failed'));
          img.src = asset.src;
        });

        const fullCanvas = renderProcessedFrame({
          source: img,
          sourceWidth: img.naturalWidth || asset.width,
          sourceHeight: img.naturalHeight || asset.height,
          currentTime: 0,
          regions,
          maskStrokes,
          maskSettings,
          crop,
          background,
          adjustments,
          featherEnabled,
          livePreview: true,
        });

        setExportProgress(85);
        const blob = await new Promise<Blob>((resolve, reject) => {
          fullCanvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Could not encode PNG'))),
            'image/png'
          );
        });

        const outName = `${base}-cleaned.png`;
        triggerDownload(blob, outName);
        const thumb = makeThumbnail(fullCanvas);
        recordHistoryOptimistic(blob, thumb, 'image/png', outName);
        showToast(`Saved ${outName}`, 'History', () => setHistoryOpen(true), 3500);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Export failed.');
      } finally {
        setIsExporting(false);
        setExportProgress(0);
        setExportLabel('');
      }
      return;
    }

    // Graceful degradation when MediaRecorder is unsupported
    if (typeof MediaRecorder === 'undefined') {
      if (videoRef.current) {
        const c = renderProcessedFrame({
          source: videoRef.current,
          sourceWidth: asset.width,
          sourceHeight: asset.height,
          currentTime,
          regions,
          maskStrokes,
          maskSettings,
          crop,
          background,
          adjustments,
          featherEnabled,
          livePreview: true,
        });
        handleSnapshot(c);
        showToast('Video encoding unavailable — saved current cleaned frame as PNG.');
      }
      return;
    }

    setIsPlaying(false);
    videoRef.current?.pause();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExporting(true);
    setExportProgress(4);
    setExportLabel('Starting export…');

    try {
      const result = await exportCleanedVideo({
        videoUrl: asset.src,
        sourceWidth: asset.width,
        sourceHeight: asset.height,
        duration: duration || asset.duration,
        regions,
        maskStrokes,
        maskSettings,
        crop,
        background,
        adjustments,
        featherEnabled,
        includeAudio,
        signal: controller.signal,
        onProgress: (pct, label) => {
          setExportProgress(pct);
          setExportLabel(label);
        },
      });

      const outName = `${base}-cleaned.${result.extension}`;
      triggerDownload(result.blob, outName);

      let thumb = filmstrip[0] || '';
      if (!thumb && videoRef.current) {
        const tc = document.createElement('canvas');
        tc.width = 320;
        tc.height = 180;
        const tctx = tc.getContext('2d');
        if (tctx) {
          tctx.drawImage(videoRef.current, 0, 0, tc.width, tc.height);
          thumb = tc.toDataURL('image/jpeg', 0.72);
        }
      }
      recordHistoryOptimistic(result.blob, thumb, result.mimeType, outName);
      showToast(`Exported ${outName}`, 'History', () => setHistoryOpen(true), 3500);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export paused.');
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
      setExportProgress(0);
      setExportLabel('');
    }
  }, [
    asset,
    isExporting,
    regions,
    maskStrokes,
    maskSettings,
    crop,
    background,
    adjustments,
    featherEnabled,
    currentTime,
    duration,
    includeAudio,
    filmstrip,
    recordHistoryOptimistic,
    handleSnapshot,
    showToast,
  ]);

  const handleRestoreHistory = useCallback(
    (entry: HistoryEntry) => {
      if (!entry.outputBlob && !entry.thumbnailDataUrl) return;
      const src = entry.outputBlob ? URL.createObjectURL(entry.outputBlob) : entry.thumbnailDataUrl;
      setMediaError(null);
      setAsset({
        id: entry.id,
        name: entry.name,
        kind: entry.kind,
        src,
        width: entry.width,
        height: entry.height,
        duration: entry.duration,
        sizeBytes: entry.sizeBytes,
        mimeType: entry.mimeType,
        blob: entry.outputBlob,
      });
      setRegions([]);
      setSelectedRegionId(null);
      setMaskStrokes([]);
      setBackground(DEFAULT_BACKGROUND);
      setCrop(DEFAULT_CROP);
      setAdjustments(DEFAULT_ADJUSTMENTS);
      setDuration(entry.duration);
      setCurrentTime(0);
      setCompareMode('cleaned');
    },
    []
  );

  // Optimistic delete with 4s Undo window and rollback if storage delete fails
  const handleDeleteHistory = useCallback(
    (id: string) => {
      const targetIndex = historyEntries.findIndex((e) => e.id === id);
      if (targetIndex === -1) return;
      const removed = historyEntries[targetIndex];

      setHistoryEntries((prev) => prev.filter((e) => e.id !== id));

      const timer = window.setTimeout(() => {
        deleteCommitTimersRef.current.delete(id);
        deleteHistoryEntry(id).catch(() => {
          setHistoryEntries((prev) => {
            if (prev.some((e) => e.id === id)) return prev;
            const next = [...prev];
            next.splice(Math.min(targetIndex, next.length), 0, removed);
            return next;
          });
          showToast('Could not delete item from local storage.');
        });
      }, 4000);

      deleteCommitTimersRef.current.set(id, timer);

      showToast(
        `Removed ${removed.name}`,
        'Undo',
        () => {
          const pending = deleteCommitTimersRef.current.get(id);
          if (pending) {
            window.clearTimeout(pending);
            deleteCommitTimersRef.current.delete(id);
          }
          setHistoryEntries((prev) => {
            if (prev.some((e) => e.id === id)) return prev;
            const next = [...prev];
            next.splice(Math.min(targetIndex, next.length), 0, removed);
            return next;
          });
          setToast(null);
        },
        4000
      );
    },
    [historyEntries, showToast]
  );

  // Optimistic clear all with Undo window
  const handleClearHistory = useCallback(() => {
    const backup = [...historyEntries];
    setHistoryEntries([]);
    window.clearTimeout(clearCommitTimerRef.current);
    clearCommitTimerRef.current = window.setTimeout(() => {
      clearAllHistory().catch(() => {
        setHistoryEntries(backup);
        showToast('Could not clear local storage.');
      });
    }, 4000);

    showToast(
      'Cleared history',
      'Undo',
      () => {
        window.clearTimeout(clearCommitTimerRef.current);
        setHistoryEntries(backup);
        setToast(null);
      },
      4000
    );
  }, [historyEntries, showToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space' && asset?.kind === 'video') {
        e.preventDefault();
        handleTogglePlay();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRegionId) {
        e.preventDefault();
        handleDeleteRegion(selectedRegionId);
      } else if (e.key.toLowerCase() === 'b' && asset) {
        setCompareMode((m) => (m === 'split' ? 'cleaned' : 'split'));
      } else if (e.key === '[' && selectedRegionId && asset?.kind === 'video') {
        handleUpdateRegion(selectedRegionId, { startTime: currentTime }, true);
      } else if (e.key === ']' && selectedRegionId && asset?.kind === 'video') {
        handleUpdateRegion(selectedRegionId, { endTime: currentTime }, true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    asset,
    selectedRegionId,
    currentTime,
    handleTogglePlay,
    handleUndo,
    handleRedo,
    handleDeleteRegion,
    handleUpdateRegion,
  ]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileSelected(file);
  };

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top,#0f254f_0%,#061024_62%,#040a18_100%)] text-[#e8f0fe] relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/*,image/png,image/jpeg,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileSelected(f);
          e.target.value = '';
        }}
      />

      <TopBar
        asset={asset}
        historyOpen={historyOpen}
        onToggleHistory={() => setHistoryOpen((v) => !v)}
        onUploadClick={() => fileInputRef.current?.click()}
        compareMode={compareMode}
        onCompareModeChange={setCompareMode}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <ToolRail
          activeTool={activeTool}
          onSelectTool={(t) => {
            setActiveTool(t);
            setEyedropperActive(false);
            setInspectorTab('adjust');
            if (t === 'background' && !background.enabled) {
              setBackground((b) => ({ ...b, enabled: true }));
            }
          }}
          historyOpen={historyOpen}
          onToggleHistory={() => setHistoryOpen((v) => !v)}
          onOpenHelp={() => setHelpOpen(true)}
        />

        <HistorySidebar
          open={historyOpen}
          entries={historyEntries}
          pendingIds={pendingIds}
          storageWarning={storageWarning}
          filter={historyFilter}
          onFilterChange={setHistoryFilter}
          onRestoreEntry={handleRestoreHistory}
          onDownloadEntry={(entry) => {
            if (entry.outputBlob) triggerDownload(entry.outputBlob, entry.name);
          }}
          onDeleteEntry={handleDeleteHistory}
          onClearAll={handleClearHistory}
          onLoadSample={loadSample}
          onUploadClick={() => fileInputRef.current?.click()}
          loadingSampleId={loadingSampleId}
        />

        <CanvasStage
          asset={asset}
          mediaError={mediaError}
          activeTool={activeTool}
          compareMode={compareMode}
          onCompareModeChange={setCompareMode}
          regions={regions}
          selectedRegionId={selectedRegionId}
          onSelectRegion={setSelectedRegionId}
          onCreateRegion={handleCreateRegion}
          onUpdateRegion={handleUpdateRegion}
          onDeleteRegion={handleDeleteRegion}
          maskStrokes={maskStrokes}
          maskSettings={maskSettings}
          onAddMaskStroke={handleAddMaskStroke}
          crop={crop}
          onUpdateCrop={(patch, commit) => {
            if (commit) pushUndo();
            if (Object.keys(patch).length > 0) setCrop((c) => ({ ...c, ...patch }));
          }}
          background={background}
          onPickKeyColor={(hex) => {
            pushUndo();
            setBackground((b) => ({ ...b, keyColor: hex, algorithm: 'chroma', enabled: true }));
            showToast(`Sampled ${hex.toUpperCase()}`);
          }}
          adjustments={adjustments}
          featherEnabled={featherEnabled}
          livePreview={livePreview}
          currentTime={currentTime}
          duration={duration}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onSnapshot={handleSnapshot}
          onUploadClick={() => fileInputRef.current?.click()}
          onLoadFallbackSample={() => loadSample('alpine-image')}
          eyedropperActive={eyedropperActive}
          onEyedropperDone={() => setEyedropperActive(false)}
          videoRef={videoRef}
        />

        <InspectorPanel
          asset={asset}
          activeTool={activeTool}
          tab={inspectorTab}
          onTabChange={setInspectorTab}
          regions={regions}
          selectedRegionId={selectedRegionId}
          onSelectRegion={setSelectedRegionId}
          onUpdateRegion={handleUpdateRegion}
          onDeleteRegion={handleDeleteRegion}
          onAddDefaultRegion={handleAddDefaultRegion}
          maskSettings={maskSettings}
          maskStrokeCount={maskStrokes.length}
          onUpdateMaskSettings={(patch) => setMaskSettings((m) => ({ ...m, ...patch }))}
          onClearMask={() => {
            pushUndo();
            setMaskStrokes([]);
          }}
          crop={crop}
          onUpdateCrop={(patch, commit) => {
            if (commit) pushUndo();
            if (Object.keys(patch).length > 0) setCrop((c) => ({ ...c, ...patch }));
          }}
          onApplyAspectCrop={handleApplyAspectCrop}
          background={background}
          onUpdateBackground={(patch) => setBackground((b) => ({ ...b, ...patch }))}
          eyedropperActive={eyedropperActive}
          onToggleEyedropper={() => setEyedropperActive((v) => !v)}
          adjustments={adjustments}
          onUpdateAdjustments={(patch) => setAdjustments((a) => ({ ...a, ...patch }))}
          onResetAdjustments={() => {
            pushUndo();
            setAdjustments(DEFAULT_ADJUSTMENTS);
          }}
          currentTime={currentTime}
        />
      </div>

      <TimelinePanel
        asset={asset}
        regions={regions}
        selectedRegionId={selectedRegionId}
        onSelectRegion={setSelectedRegionId}
        onUpdateRegion={handleUpdateRegion}
        onDeleteSelected={() => selectedRegionId && handleDeleteRegion(selectedRegionId)}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        currentTime={currentTime}
        duration={duration}
        isPlaying={isPlaying}
        onSeek={handleSeek}
        filmstrip={filmstrip}
        livePreview={livePreview}
        onToggleLivePreview={() => setLivePreview((v) => !v)}
        includeAudio={includeAudio}
        onToggleIncludeAudio={() => setIncludeAudio((v) => !v)}
        featherEnabled={featherEnabled}
        onToggleFeatherEnabled={() => setFeatherEnabled((v) => !v)}
        onExport={handleExport}
        isExporting={isExporting}
        exportProgress={exportProgress}
      />

      {/* Export progress pill */}
      {isExporting && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2 rounded-xl bg-[#0d1e3c]/95 border border-blue-400/30 shadow-2xl">
          <div className="w-36 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-white">
              <span className="truncate">{exportLabel || 'Exporting…'}</span>
              <span className="font-mono tabular-nums ml-2">{exportProgress}%</span>
            </div>
            <div className="h-1 rounded-full bg-blue-950 overflow-hidden">
              <div
                className="h-full bg-[#3b82f6] motion-glide"
                style={{ width: `${exportProgress}%` }}
              />
            </div>
          </div>
          {asset?.kind === 'video' && (
            <button
              type="button"
              onClick={() => exportAbortRef.current?.abort()}
              title="Cancel export"
              className="w-6 h-6 rounded flex items-center justify-center text-[#94a8c9] hover:text-white hover:bg-rose-500/20"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Drag overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#061024]/82 backdrop-blur-xs pointer-events-none">
          <div className="p-9 rounded-2xl border-2 border-dashed border-[#3b82f6] bg-[#0d1e3c]/90 text-center">
            <Upload className="w-8 h-8 text-blue-400 mx-auto mb-2.5" />
            <p className="text-[15px] font-semibold text-white">Drop to open</p>
            <p className="text-[12px] text-[#8ea5cc] mt-1">MP4, MOV, WebM, PNG, JPG, WebP</p>
          </div>
        </div>
      )}

      {/* Toast with optional Undo / quick action */}
      {toast && !isExporting && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-3.5 py-1.5 rounded-lg bg-[#0d2248]/95 border border-blue-400/25 text-[12px] text-[#e8f0fe] shadow-xl">
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              onClick={toast.onAction}
              className="font-semibold text-blue-300 hover:text-white transition-colors"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
