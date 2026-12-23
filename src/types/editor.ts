export type MediaKind = 'image' | 'video';

export type ToolMode =
  | 'select'
  | 'inpaint'
  | 'background'
  | 'blur'
  | 'cover'
  | 'crop'
  | 'mask';

export type RemovalMethod = 'inpaint' | 'blur' | 'pixelate' | 'cover' | 'clone';

export type CompareMode = 'cleaned' | 'split' | 'side-by-side' | 'original';

export type CoverStyle = 'auto-gradient' | 'auto-solid' | 'solid';

export type BackdropMode = 'transparent' | 'solid' | 'gradient';

export type BgAlgorithm = 'auto-edge' | 'chroma';

export type InspectorTab = 'adjust' | 'timing' | 'enhance';

export type HistoryFilter = 'all' | 'video' | 'image';

export interface EditRegion {
  id: string;
  label: string;
  /** Normalized coordinates [0..1] relative to full frame */
  x: number;
  y: number;
  w: number;
  h: number;
  method: RemovalMethod;
  enabled: boolean;
  startTime: number;
  endTime: number;
  /** Algorithm tuning */
  strength: number; // Inpaint passes (1..8) or blur radius (4..48) or pixel size (4..40)
  feather: number; // Edge feather px (0..24)
  coverStyle: CoverStyle;
  coverColor: string;
  /** Clone source offset in normalized coords */
  cloneOffsetX: number;
  cloneOffsetY: number;
}

export interface MaskStroke {
  id: string;
  points: Array<{ x: number; y: number }>; // Normalized [0..1]
  radius: number; // Normalized relative to min(width, height)
  erase: boolean;
}

export interface MaskSettings {
  enabled: boolean;
  method: 'inpaint' | 'blur' | 'pixelate';
  brushSize: number; // px in UI scale (8..96)
  eraseMode: boolean;
  feather: number;
  strength: number;
  startTime: number;
  endTime: number;
}

export interface CropRect {
  enabled: boolean;
  /** Normalized [0..1] */
  x: number;
  y: number;
  w: number;
  h: number;
  aspect: 'free' | '16:9' | '9:16' | '1:1' | '4:3';
}

export interface BackgroundSettings {
  enabled: boolean;
  algorithm: BgAlgorithm;
  keyColor: string; // hex
  tolerance: number; // 0..100
  softness: number; // 0..100
  despill: number; // 0..100
  invert: boolean;
  edgeRefinement: number; // 0..4 px
  backdropMode: BackdropMode;
  backdropColor: string;
  backdropGradientEnd: string;
  backdropAngle: number;
}

export interface AdjustmentSettings {
  brightness: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  warmth: number; // -100..100
  curveMid: number; // -50..50
  curveShadow: number; // -50..50
  curveHighlight: number; // -50..50
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  src: string; // objectURL or dataURL
  width: number;
  height: number;
  duration: number; // 0 for images
  sizeBytes: number;
  mimeType: string;
  isSample?: boolean;
  sampleId?: 'alpine-image' | 'studio-product' | 'alpine-video';
  /** Raw blob kept in memory for reliable re-saving or export */
  blob?: Blob;
}

export interface EditorSnapshot {
  regions: EditRegion[];
  maskStrokes: MaskStroke[];
  maskSettings: MaskSettings;
  crop: CropRect;
  background: BackgroundSettings;
  adjustments: AdjustmentSettings;
}

export interface HistoryEntry {
  id: string;
  name: string;
  kind: MediaKind;
  actionSummary: string;
  createdAt: number;
  width: number;
  height: number;
  duration: number;
  sizeBytes: number;
  mimeType: string;
  thumbnailDataUrl: string;
  /** Saved output blob (optional, stored in IndexedDB) */
  outputBlob?: Blob;
  /** Serialized editor state so the job can be inspected or tweaked */
  settings?: EditorSnapshot;
  isDemo?: boolean;
}

export const DEFAULT_ADJUSTMENTS: AdjustmentSettings = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  curveMid: 0,
  curveShadow: 0,
  curveHighlight: 0,
};

export const DEFAULT_BACKGROUND: BackgroundSettings = {
  enabled: false,
  algorithm: 'auto-edge',
  keyColor: '#dbe4f0',
  tolerance: 26,
  softness: 18,
  despill: 35,
  invert: false,
  edgeRefinement: 1,
  backdropMode: 'transparent',
  backdropColor: '#0e1e3c',
  backdropGradientEnd: '#2563eb',
  backdropAngle: 135,
};

export const DEFAULT_CROP: CropRect = {
  enabled: false,
  x: 0.05,
  y: 0.05,
  w: 0.9,
  h: 0.9,
  aspect: 'free',
};

export const DEFAULT_MASK_SETTINGS: MaskSettings = {
  enabled: true,
  method: 'inpaint',
  brushSize: 34,
  eraseMode: false,
  feather: 6,
  strength: 5,
  startTime: 0,
  endTime: 60,
};

export function formatTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe - Math.floor(safe)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}
