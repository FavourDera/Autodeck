import {
  RotateCcw,
  Sun,
  Contrast,
  Droplet,
  Thermometer,
  Pipette,
  Eye,
  EyeOff,
  Trash2,
  Plus,
} from 'lucide-react';
import type {
  AdjustmentSettings,
  BackgroundSettings,
  CropRect,
  EditRegion,
  InspectorTab,
  MaskSettings,
  MediaAsset,
  RemovalMethod,
  ToolMode,
} from '../types/editor';
import { formatTimecode } from '../types/editor';
import { Disclosure } from './Disclosure';

interface InspectorPanelProps {
  asset: MediaAsset | null;
  activeTool: ToolMode;
  tab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  regions: EditRegion[];
  selectedRegionId: string | null;
  onSelectRegion: (id: string) => void;
  onUpdateRegion: (id: string, patch: Partial<EditRegion>, commit?: boolean) => void;
  onDeleteRegion: (id: string) => void;
  onAddDefaultRegion: () => void;
  maskSettings: MaskSettings;
  maskStrokeCount: number;
  onUpdateMaskSettings: (patch: Partial<MaskSettings>) => void;
  onClearMask: () => void;
  crop: CropRect;
  onUpdateCrop: (patch: Partial<CropRect>, commit?: boolean) => void;
  onApplyAspectCrop: (aspect: CropRect['aspect']) => void;
  background: BackgroundSettings;
  onUpdateBackground: (patch: Partial<BackgroundSettings>) => void;
  eyedropperActive: boolean;
  onToggleEyedropper: () => void;
  adjustments: AdjustmentSettings;
  onUpdateAdjustments: (patch: Partial<AdjustmentSettings>) => void;
  onResetAdjustments: () => void;
  currentTime: number;
}

function StudioSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  icon: Icon,
  onChange,
  onReset,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  icon?: typeof Sun;
  onChange: (val: number) => void;
  onReset?: () => void;
}) {
  const pct = ((value - min) / Math.max(0.0001, max - min)) * 100;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[12px]">
        <div className="flex items-center gap-2 text-[#c5d6f5]">
          {Icon && <Icon className="w-3.5 h-3.5 text-[#7f98bf]" />}
          <span>{label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] tabular-nums text-[#8ba2c7]">
            {value}
            {unit}
          </span>
          {onReset && value !== 0 && (
            <button
              type="button"
              onClick={onReset}
              title={`Reset ${label}`}
              className="text-[#6983ab] hover:text-white transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-range w-full"
        style={{
          background: `linear-gradient(to right, #3b82f6 0%, #3b82f6 ${pct}%, rgba(148,163,184,0.2) ${pct}%, rgba(148,163,184,0.2) 100%)`,
        }}
      />
    </div>
  );
}

function ToneCurveWidget({
  adjustments,
  onChange,
}: {
  adjustments: AdjustmentSettings;
  onChange: (patch: Partial<AdjustmentSettings>) => void;
}) {
  const w = 232;
  const h = 80;
  const y0 = h - 8;
  const yShadow = Math.max(8, Math.min(h - 8, h * 0.72 - adjustments.curveShadow * 0.58));
  const yMid = Math.max(8, Math.min(h - 8, h * 0.5 - adjustments.curveMid * 0.58));
  const yHigh = Math.max(8, Math.min(h - 8, h * 0.28 - adjustments.curveHighlight * 0.58));
  const y1 = 8;
  const path = `M 6 ${y0} C ${w * 0.2} ${yShadow}, ${w * 0.35} ${yMid}, ${w * 0.5} ${yMid} S ${w * 0.78} ${yHigh}, ${w - 6} ${y1}`;

  return (
    <div className="space-y-2.5">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[76px] rounded-lg bg-[#071329] p-1">
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={`h_${f}`}
            x1={6}
            x2={w - 6}
            y1={h * f}
            y2={h * f}
            stroke="rgba(148,184,255,0.08)"
          />
        ))}
        <path d={path} fill="none" stroke="#3b82f6" strokeWidth={2} strokeLinecap="round" className="motion-glide" />
        <circle cx={w * 0.25} cy={yShadow} r={3} fill="#e8f0fe" stroke="#2563eb" strokeWidth={1.5} />
        <circle cx={w * 0.5} cy={yMid} r={3} fill="#e8f0fe" stroke="#2563eb" strokeWidth={1.5} />
        <circle cx={w * 0.75} cy={yHigh} r={3} fill="#e8f0fe" stroke="#2563eb" strokeWidth={1.5} />
      </svg>
      <StudioSlider
        label="Shadows"
        value={adjustments.curveShadow}
        min={-50}
        max={50}
        onChange={(curveShadow) => onChange({ curveShadow })}
      />
      <StudioSlider
        label="Midtones"
        value={adjustments.curveMid}
        min={-50}
        max={50}
        onChange={(curveMid) => onChange({ curveMid })}
      />
      <StudioSlider
        label="Highlights"
        value={adjustments.curveHighlight}
        min={-50}
        max={50}
        onChange={(curveHighlight) => onChange({ curveHighlight })}
      />
    </div>
  );
}

export function InspectorPanel({
  asset,
  activeTool,
  tab,
  onTabChange,
  regions,
  selectedRegionId,
  onSelectRegion,
  onUpdateRegion,
  onDeleteRegion,
  onAddDefaultRegion,
  maskSettings,
  maskStrokeCount,
  onUpdateMaskSettings,
  onClearMask,
  crop,
  onUpdateCrop,
  onApplyAspectCrop,
  background,
  onUpdateBackground,
  eyedropperActive,
  onToggleEyedropper,
  adjustments,
  onUpdateAdjustments,
  onResetAdjustments,
  currentTime,
}: InspectorPanelProps) {
  const selectedRegion = regions.find((r) => r.id === selectedRegionId) ?? null;
  const maxDuration = asset?.kind === 'video' ? Math.max(0.5, asset.duration) : 60;

  const activeTab = tab === 'timing' ? 'timing' : 'adjust';

  const toneModified =
    adjustments.brightness !== 0 ||
    adjustments.contrast !== 0 ||
    adjustments.saturation !== 0 ||
    adjustments.warmth !== 0 ||
    adjustments.curveMid !== 0 ||
    adjustments.curveShadow !== 0 ||
    adjustments.curveHighlight !== 0;

  const curveModified =
    adjustments.curveMid !== 0 ||
    adjustments.curveShadow !== 0 ||
    adjustments.curveHighlight !== 0;

  return (
    <aside
      aria-label="Tool settings"
      className="w-[268px] shrink-0 flex flex-col studio-panel rounded-xl overflow-hidden m-2 ml-0"
    >
      {/* Minimal 2-tab header: Edit / Regions */}
      <div className="grid grid-cols-2 border-b border-blue-300/10 shrink-0">
        <button
          type="button"
          onClick={() => onTabChange('adjust')}
          className={`h-10 text-[12px] font-medium border-b-2 transition-colors focus-visible:outline-none ${
            activeTab === 'adjust'
              ? 'border-[#3b82f6] text-white'
              : 'border-transparent text-[#7f98bf] hover:text-[#dce8ff]'
          }`}
        >
          Edit
        </button>
        <button
          type="button"
          onClick={() => onTabChange('timing')}
          className={`h-10 text-[12px] font-medium border-b-2 transition-colors focus-visible:outline-none ${
            activeTab === 'timing'
              ? 'border-[#3b82f6] text-white'
              : 'border-transparent text-[#7f98bf] hover:text-[#dce8ff]'
          }`}
        >
          Regions{regions.length > 0 ? ` · ${regions.length}` : ''}
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {activeTab === 'timing' ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-white">Active overlays</span>
              <button
                type="button"
                disabled={!asset}
                onClick={onAddDefaultRegion}
                className="h-7 px-2 rounded-md bg-blue-500/16 hover:bg-[#2563eb] text-[11px] font-medium text-white flex items-center gap-1 disabled:opacity-40 transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
            </div>

            {regions.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-[12px] text-[#9eb4d6]">No regions yet</p>
                <p className="text-[11px] text-[#6d87b0] mt-1">
                  Drag across any watermark or timestamp on the preview.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {regions.map((region) => {
                  const selected = region.id === selectedRegionId;
                  return (
                    <div
                      key={region.id}
                      onClick={() => onSelectRegion(region.id)}
                      className={`p-2.5 rounded-lg border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[#11264c] border-[#3b82f6]/70'
                          : 'bg-[#091731]/80 border-blue-300/10 hover:border-blue-300/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[12px] font-medium text-white truncate">
                            {region.label}
                          </div>
                          <div className="text-[10px] text-[#7f98bf] capitalize font-mono tabular-nums">
                            {region.method}
                            {asset?.kind === 'video' && (
                              <> · {formatTimecode(region.startTime)}–{formatTimecode(region.endTime)}</>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateRegion(region.id, { enabled: !region.enabled }, true);
                            }}
                            title={region.enabled ? 'Hide' : 'Show'}
                            className="w-6 h-6 rounded flex items-center justify-center text-[#8ea5cc] hover:text-white"
                          >
                            {region.enabled ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5 opacity-45" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteRegion(region.id);
                            }}
                            title="Delete"
                            className="w-6 h-6 rounded flex items-center justify-center text-[#8ea5cc] hover:text-rose-300"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {selected && asset?.kind === 'video' && (
                        <div className="mt-2" onClick={(e) => e.stopPropagation()}>
                          <Disclosure title="Timing range" summary={`${region.startTime.toFixed(1)}–${region.endTime.toFixed(1)}s`}>
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[10px] text-[#7f98bf]">
                                <span>Start</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateRegion(
                                      region.id,
                                      { startTime: Math.min(region.endTime - 0.1, currentTime) },
                                      true
                                    )
                                  }
                                  className="text-blue-300 hover:text-white"
                                >
                                  Set playhead
                                </button>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={maxDuration}
                                step={0.05}
                                value={region.startTime}
                                onChange={(e) =>
                                  onUpdateRegion(
                                    region.id,
                                    { startTime: Math.min(region.endTime - 0.1, parseFloat(e.target.value)) },
                                    false
                                  )
                                }
                                className="studio-range w-full bg-blue-300/20"
                              />
                              <div className="flex items-center justify-between text-[10px] text-[#7f98bf] pt-1">
                                <span>End</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateRegion(
                                      region.id,
                                      { endTime: Math.max(region.startTime + 0.1, currentTime) },
                                      true
                                    )
                                  }
                                  className="text-blue-300 hover:text-white"
                                >
                                  Set playhead
                                </button>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={maxDuration}
                                step={0.05}
                                value={region.endTime}
                                onChange={(e) =>
                                  onUpdateRegion(
                                    region.id,
                                    { endTime: Math.max(region.startTime + 0.1, parseFloat(e.target.value)) },
                                    false
                                  )
                                }
                                className="studio-range w-full bg-blue-300/20"
                              />
                            </div>
                          </Disclosure>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* BACKGROUND REMOVER */}
            {activeTool === 'background' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold text-white">Background</h3>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={background.enabled}
                    onClick={() => onUpdateBackground({ enabled: !background.enabled })}
                    className={`w-9 h-5 rounded-full transition-colors duration-200 relative ${
                      background.enabled ? 'bg-[#2563eb]' : 'bg-[#1a2f52]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${
                        background.enabled ? 'translate-x-[18px]' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#08152e]">
                  {(
                    [
                      { id: 'auto-edge', label: 'Smart Edge' },
                      { id: 'chroma', label: 'Color Key' },
                    ] as const
                  ).map((alg) => (
                    <button
                      key={alg.id}
                      type="button"
                      onClick={() => onUpdateBackground({ algorithm: alg.id, enabled: true })}
                      className={`h-7 text-[11px] font-medium rounded-md transition-all duration-150 ${
                        background.algorithm === alg.id
                          ? 'bg-[#2563eb] text-white'
                          : 'text-[#8ea5cc] hover:text-white'
                      }`}
                    >
                      {alg.label}
                    </button>
                  ))}
                </div>

                {background.algorithm === 'chroma' && (
                  <div className="flex items-center gap-2">
                    <label className="flex-1 flex items-center gap-2 h-8 px-2.5 rounded-lg bg-[#08152e] border border-blue-300/12 cursor-pointer">
                      <input
                        type="color"
                        value={background.keyColor}
                        onChange={(e) =>
                          onUpdateBackground({ keyColor: e.target.value, enabled: true })
                        }
                        className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer"
                      />
                      <span className="font-mono text-[11px] text-[#dce8ff] uppercase">
                        {background.keyColor}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={onToggleEyedropper}
                      className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium transition-colors ${
                        eyedropperActive
                          ? 'bg-[#2563eb] text-white'
                          : 'bg-[#0e2040] text-[#c5d6f5] hover:text-white'
                      }`}
                    >
                      <Pipette className="w-3.5 h-3.5" />
                      <span>Pick</span>
                    </button>
                  </div>
                )}

                <StudioSlider
                  label="Tolerance"
                  value={background.tolerance}
                  min={4}
                  max={80}
                  onChange={(tolerance) => onUpdateBackground({ tolerance, enabled: true })}
                />

                <Disclosure
                  title="Edge & spill"
                  summary={`Soft ${background.softness} · Despill ${background.despill}%`}
                >
                  <StudioSlider
                    label="Edge softness"
                    value={background.softness}
                    min={0}
                    max={70}
                    onChange={(softness) => onUpdateBackground({ softness, enabled: true })}
                  />
                  <StudioSlider
                    label="Spill suppression"
                    value={background.despill}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(despill) => onUpdateBackground({ despill, enabled: true })}
                  />
                  <StudioSlider
                    label="Edge smooth"
                    value={background.edgeRefinement}
                    min={0}
                    max={3}
                    onChange={(edgeRefinement) =>
                      onUpdateBackground({ edgeRefinement, enabled: true })
                    }
                  />
                  <label className="flex items-center justify-between text-[12px] text-[#b9cdef] cursor-pointer pt-1">
                    <span>Invert mask</span>
                    <input
                      type="checkbox"
                      checked={background.invert}
                      onChange={(e) => onUpdateBackground({ invert: e.target.checked })}
                      className="accent-[#2563eb] w-3.5 h-3.5 rounded"
                    />
                  </label>
                </Disclosure>

                <Disclosure
                  title="Backdrop"
                  summary={
                    background.backdropMode === 'transparent'
                      ? 'Clear'
                      : background.backdropMode === 'solid'
                      ? 'Solid'
                      : 'Gradient'
                  }
                >
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#08152e]">
                    {(
                      [
                        { id: 'transparent', label: 'Clear' },
                        { id: 'solid', label: 'Color' },
                        { id: 'gradient', label: 'Gradient' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onUpdateBackground({ backdropMode: m.id })}
                        className={`h-7 text-[11px] font-medium rounded-md transition-colors ${
                          background.backdropMode === m.id
                            ? 'bg-[#2563eb] text-white'
                            : 'text-[#8ea5cc] hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {background.backdropMode !== 'transparent' && (
                    <div className="flex items-center gap-2">
                      <label className="flex-1 flex items-center gap-2 h-8 px-2 rounded-lg bg-[#08152e] border border-blue-300/12 cursor-pointer">
                        <input
                          type="color"
                          value={background.backdropColor}
                          onChange={(e) => onUpdateBackground({ backdropColor: e.target.value })}
                          className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer"
                        />
                        <span className="font-mono text-[10px] text-[#dce8ff]">
                          {background.backdropColor}
                        </span>
                      </label>
                      {background.backdropMode === 'gradient' && (
                        <label className="flex-1 flex items-center gap-2 h-8 px-2 rounded-lg bg-[#08152e] border border-blue-300/12 cursor-pointer">
                          <input
                            type="color"
                            value={background.backdropGradientEnd}
                            onChange={(e) =>
                              onUpdateBackground({ backdropGradientEnd: e.target.value })
                            }
                            className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer"
                          />
                          <span className="font-mono text-[10px] text-[#dce8ff]">
                            {background.backdropGradientEnd}
                          </span>
                        </label>
                      )}
                    </div>
                  )}
                </Disclosure>
              </div>
            )}

            {/* CROP */}
            {activeTool === 'crop' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold text-white">Crop</h3>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={crop.enabled}
                    onClick={() => onUpdateCrop({ enabled: !crop.enabled }, true)}
                    className={`w-9 h-5 rounded-full transition-colors duration-200 relative ${
                      crop.enabled ? 'bg-[#2563eb]' : 'bg-[#1a2f52]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${
                        crop.enabled ? 'translate-x-[18px]' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(['free', '16:9', '9:16', '1:1', '4:3'] as Array<CropRect['aspect']>).map(
                    (ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => onApplyAspectCrop(ratio)}
                        className={`h-8 rounded-lg text-[11px] font-medium capitalize transition-colors ${
                          crop.aspect === ratio
                            ? 'bg-[#2563eb] text-white'
                            : 'bg-[#08152e] text-[#9eb4d6] hover:text-white'
                        }`}
                      >
                        {ratio}
                      </button>
                    )
                  )}
                </div>

                <Disclosure
                  title="Dimensions"
                  summary={`${Math.round(crop.w * 100)}% × ${Math.round(crop.h * 100)}%`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8ba2c7]">
                    <span>
                      Origin {Math.round(crop.x * 100)}%, {Math.round(crop.y * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCrop(
                          { enabled: false, x: 0.05, y: 0.05, w: 0.9, h: 0.9, aspect: 'free' },
                          true
                        )
                      }
                      className="text-blue-300 hover:text-white font-sans"
                    >
                      Reset
                    </button>
                  </div>
                </Disclosure>
              </div>
            )}

            {/* MASK BRUSH */}
            {activeTool === 'mask' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold text-white">Mask Brush</h3>
                  {maskStrokeCount > 0 && (
                    <button
                      type="button"
                      onClick={onClearMask}
                      className="text-[11px] text-[#7f98bf] hover:text-rose-300 transition-colors"
                    >
                      Clear ({maskStrokeCount})
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#08152e]">
                  <button
                    type="button"
                    onClick={() => onUpdateMaskSettings({ eraseMode: false })}
                    className={`h-7 text-[11px] font-medium rounded-md transition-colors ${
                      !maskSettings.eraseMode
                        ? 'bg-[#2563eb] text-white'
                        : 'text-[#8ea5cc] hover:text-white'
                    }`}
                  >
                    Paint
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateMaskSettings({ eraseMode: true })}
                    className={`h-7 text-[11px] font-medium rounded-md transition-colors ${
                      maskSettings.eraseMode
                        ? 'bg-amber-600 text-white'
                        : 'text-[#8ea5cc] hover:text-white'
                    }`}
                  >
                    Erase
                  </button>
                </div>

                <StudioSlider
                  label="Brush size"
                  value={maskSettings.brushSize}
                  min={10}
                  max={96}
                  unit="px"
                  onChange={(brushSize) => onUpdateMaskSettings({ brushSize })}
                />

                <Disclosure
                  title="Fill style"
                  summary={`${maskSettings.method} · ${maskSettings.strength}`}
                >
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#08152e]">
                    {(['inpaint', 'blur', 'pixelate'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onUpdateMaskSettings({ method: m })}
                        className={`h-7 text-[11px] font-medium capitalize rounded-md transition-colors ${
                          maskSettings.method === m
                            ? 'bg-[#2563eb] text-white'
                            : 'text-[#8ea5cc] hover:text-white'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <StudioSlider
                    label="Strength"
                    value={maskSettings.strength}
                    min={1}
                    max={10}
                    onChange={(strength) => onUpdateMaskSettings({ strength })}
                  />
                </Disclosure>
              </div>
            )}

            {/* OVERLAY / WATERMARK REMOVAL */}
            {(activeTool === 'select' ||
              activeTool === 'inpaint' ||
              activeTool === 'blur' ||
              activeTool === 'cover') && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold text-white">Remove Overlay</h3>
                  <button
                    type="button"
                    disabled={!asset}
                    onClick={onAddDefaultRegion}
                    className="h-6 px-2 rounded bg-blue-500/15 hover:bg-[#2563eb] text-[11px] font-medium text-white flex items-center gap-1 disabled:opacity-40 transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Box</span>
                  </button>
                </div>

                {!selectedRegion ? (
                  <p className="text-[12px] text-[#7f98bf] leading-relaxed py-2">
                    Drag directly over any logo, badge, or timestamp on the preview to remove it.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={selectedRegion.label}
                        onChange={(e) =>
                          onUpdateRegion(selectedRegion.id, { label: e.target.value }, false)
                        }
                        aria-label="Region label"
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#08152e] border border-blue-300/12 text-[12px] text-white focus:outline-none focus:border-[#3b82f6]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateRegion(selectedRegion.id, { enabled: !selectedRegion.enabled }, true)
                        }
                        title={selectedRegion.enabled ? 'Disable' : 'Enable'}
                        className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors ${
                          selectedRegion.enabled
                            ? 'bg-blue-500/18 text-blue-200'
                            : 'bg-[#08152e] text-[#6983ab]'
                        }`}
                      >
                        {selectedRegion.enabled ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRegion(selectedRegion.id)}
                        title="Delete region"
                        className="h-8 w-8 rounded-lg flex items-center justify-center bg-[#08152e] text-[#8ea5cc] hover:text-rose-300 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Primary 3 methods directly visible */}
                    <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#08152e]">
                      {(
                        [
                          { id: 'inpaint', label: 'Inpaint' },
                          { id: 'blur', label: 'Blur' },
                          { id: 'cover', label: 'Cover' },
                        ] as Array<{ id: RemovalMethod; label: string }>
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            onUpdateRegion(selectedRegion.id, { method: m.id, enabled: true }, true)
                          }
                          className={`h-7 rounded-md text-[11px] font-medium transition-all duration-150 ${
                            selectedRegion.method === m.id
                              ? 'bg-[#2563eb] text-white'
                              : 'text-[#8ea5cc] hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Primary slider for current method */}
                    {(selectedRegion.method === 'inpaint' ||
                      selectedRegion.method === 'blur' ||
                      selectedRegion.method === 'pixelate') && (
                      <StudioSlider
                        label={
                          selectedRegion.method === 'inpaint'
                            ? 'Strength'
                            : selectedRegion.method === 'blur'
                            ? 'Radius'
                            : 'Block size'
                        }
                        value={selectedRegion.strength}
                        min={1}
                        max={selectedRegion.method === 'inpaint' ? 10 : 28}
                        onChange={(strength) =>
                          onUpdateRegion(selectedRegion.id, { strength }, false)
                        }
                      />
                    )}

                    {/* Progressive disclosure: extra methods & fine tuning */}
                    <Disclosure
                      title="Fine-tune"
                      summary={
                        selectedRegion.method === 'pixelate' || selectedRegion.method === 'clone'
                          ? `${selectedRegion.method} · ${selectedRegion.feather}px`
                          : `Feather ${selectedRegion.feather}px`
                      }
                      defaultOpen={
                        selectedRegion.method === 'pixelate' ||
                        selectedRegion.method === 'clone' ||
                        selectedRegion.method === 'cover'
                      }
                    >
                      <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#08152e]">
                        {(
                          [
                            { id: 'pixelate', label: 'Mosaic' },
                            { id: 'clone', label: 'Clone patch' },
                          ] as Array<{ id: RemovalMethod; label: string }>
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              onUpdateRegion(selectedRegion.id, { method: m.id, enabled: true }, true)
                            }
                            className={`h-7 rounded-md text-[11px] font-medium transition-colors ${
                              selectedRegion.method === m.id
                                ? 'bg-[#2563eb] text-white'
                                : 'text-[#8ea5cc] hover:text-white'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      {selectedRegion.method === 'cover' && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#08152e]">
                            {(
                              [
                                { id: 'auto-gradient', label: 'Auto Grad' },
                                { id: 'auto-solid', label: 'Auto Fill' },
                                { id: 'solid', label: 'Color' },
                              ] as const
                            ).map((cs) => (
                              <button
                                key={cs.id}
                                type="button"
                                onClick={() =>
                                  onUpdateRegion(selectedRegion.id, { coverStyle: cs.id }, true)
                                }
                                className={`h-6 rounded text-[10px] font-medium transition-colors ${
                                  selectedRegion.coverStyle === cs.id
                                    ? 'bg-[#2563eb] text-white'
                                    : 'text-[#8ea5cc] hover:text-white'
                                }`}
                              >
                                {cs.label}
                              </button>
                            ))}
                          </div>
                          {selectedRegion.coverStyle === 'solid' && (
                            <label className="flex items-center gap-2 h-8 px-2.5 rounded-lg bg-[#08152e] cursor-pointer">
                              <input
                                type="color"
                                value={selectedRegion.coverColor}
                                onChange={(e) =>
                                  onUpdateRegion(
                                    selectedRegion.id,
                                    { coverColor: e.target.value },
                                    false
                                  )
                                }
                                className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer"
                              />
                              <span className="font-mono text-[11px] text-[#dce8ff]">
                                {selectedRegion.coverColor}
                              </span>
                            </label>
                          )}
                        </div>
                      )}

                      {selectedRegion.method === 'clone' && (
                        <div className="space-y-2.5">
                          <StudioSlider
                            label="Offset X"
                            value={Math.round(selectedRegion.cloneOffsetX * 100)}
                            min={-60}
                            max={60}
                            unit="%"
                            onChange={(v) =>
                              onUpdateRegion(selectedRegion.id, { cloneOffsetX: v / 100 }, false)
                            }
                          />
                          <StudioSlider
                            label="Offset Y"
                            value={Math.round(selectedRegion.cloneOffsetY * 100)}
                            min={-60}
                            max={60}
                            unit="%"
                            onChange={(v) =>
                              onUpdateRegion(selectedRegion.id, { cloneOffsetY: v / 100 }, false)
                            }
                          />
                        </div>
                      )}

                      <StudioSlider
                        label="Edge feather"
                        value={selectedRegion.feather}
                        min={0}
                        max={24}
                        unit="px"
                        onChange={(feather) =>
                          onUpdateRegion(selectedRegion.id, { feather }, false)
                        }
                      />

                      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#6d87b0]">
                        <span>
                          {Math.round(selectedRegion.x * 100)}%, {Math.round(selectedRegion.y * 100)}%
                        </span>
                        <span>
                          {Math.round(selectedRegion.w * 100)}% × {Math.round(selectedRegion.h * 100)}%
                        </span>
                      </div>
                    </Disclosure>
                  </>
                )}
              </div>
            )}

            {/* Quiet shared Tone & Color disclosure tucked under every tool */}
            <Disclosure title="Tone & color" summary={toneModified ? 'Adjusted' : 'Default'}>
              <div className="space-y-3">
                <StudioSlider
                  label="Brightness"
                  value={adjustments.brightness}
                  min={-100}
                  max={100}
                  icon={Sun}
                  onChange={(brightness) => onUpdateAdjustments({ brightness })}
                  onReset={() => onUpdateAdjustments({ brightness: 0 })}
                />
                <StudioSlider
                  label="Contrast"
                  value={adjustments.contrast}
                  min={-100}
                  max={100}
                  icon={Contrast}
                  onChange={(contrast) => onUpdateAdjustments({ contrast })}
                  onReset={() => onUpdateAdjustments({ contrast: 0 })}
                />
                <StudioSlider
                  label="Saturation"
                  value={adjustments.saturation}
                  min={-100}
                  max={100}
                  icon={Droplet}
                  onChange={(saturation) => onUpdateAdjustments({ saturation })}
                  onReset={() => onUpdateAdjustments({ saturation: 0 })}
                />
                <StudioSlider
                  label="Warmth"
                  value={adjustments.warmth}
                  min={-100}
                  max={100}
                  icon={Thermometer}
                  onChange={(warmth) => onUpdateAdjustments({ warmth })}
                  onReset={() => onUpdateAdjustments({ warmth: 0 })}
                />

                <Disclosure title="Tone curve" summary={curveModified ? 'Custom' : 'Linear'}>
                  <ToneCurveWidget adjustments={adjustments} onChange={onUpdateAdjustments} />
                </Disclosure>

                {toneModified && (
                  <button
                    type="button"
                    onClick={onResetAdjustments}
                    className="w-full h-7 rounded-md text-[11px] font-medium text-[#9eb4d6] hover:text-white bg-[#08152e] hover:bg-[#11264c] transition-colors"
                  >
                    Reset tone
                  </button>
                )}
              </div>
            </Disclosure>
          </div>
        )}
      </div>
    </aside>
  );
}
