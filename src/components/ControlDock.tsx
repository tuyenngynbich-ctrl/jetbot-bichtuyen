import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Play,
  Square,
  RotateCcw,
  Sun,
  Moon,
  Radar,
  Eye,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Camera,
  Box,
  Layers,
  Hand,
  X,
} from 'lucide-react';
import {
  AprilTagWaypoint,
  CURRICULUM_STAGES,
  MazeRunRecord,
  REAL_CALIBRATION,
} from '../robotics/apriltagData';
import { LogEntry, SimSnapshot } from '../robotics/simulationEngine';
import {
  AppMode,
  InspectCameraPreset,
  ManualInputState,
  MazeCameraPreset,
  StudioTheme,
} from './JetBotViewport';

interface ControlDockProps {
  mode: AppMode;
  onModeChange: (m: AppMode) => void;
  studioTheme: StudioTheme;
  onToggleTheme: () => void;
  transparentBg: boolean;
  onToggleTransparentBg: () => void;
  explode: number;
  onExplodeChange: (v: number) => void;
  lidarEnabled: boolean;
  onToggleLidar: () => void;
  showLidarRays: boolean;
  onToggleLidarRays: () => void;
  showFovCone: boolean;
  onToggleFovCone: () => void;
  showCamPip: boolean;
  onToggleCamPip: () => void;
  showWebcamPanel: boolean;
  onToggleWebcamPanel: () => void;
  simSpeed: number;
  onSimSpeedChange: (s: number) => void;
  inspectPreset: InspectCameraPreset;
  onInspectPreset: (p: InspectCameraPreset) => void;
  mazePreset: MazeCameraPreset;
  onMazePreset: (p: MazeCameraPreset) => void;
  simSnap: SimSnapshot | null;
  onStartMaze: () => void;
  onStopMaze: () => void;
  onEmergencyStop: () => void;
  onResetMaze: () => void;
  waypoints: AprilTagWaypoint[];
  onUpdateWaypoint: (tagId: number, patch: Partial<AprilTagWaypoint>) => void;
  onResetWaypoints: () => void;
  onBlockActiveTag: () => void;
  onResetSceneItems: () => void;
  logs: LogEntry[];
  runHistory: MazeRunRecord[];
  onClearHistory: () => void;
  manualInputRef: React.MutableRefObject<ManualInputState>;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

type DrawerTab = 'table' | 'log' | 'curriculum';

const INSPECT_PRESETS: Array<{ id: InspectCameraPreset; label: string }> = [
  { id: 'iso', label: '3/4' },
  { id: 'front', label: 'Trước' },
  { id: 'top', label: 'Trên' },
  { id: 'side', label: 'Hông' },
  { id: 'back', label: 'Sau' },
  { id: 'bottom', label: 'Đáy' },
];

const MAZE_PRESETS: Array<{ id: MazeCameraPreset; label: string }> = [
  { id: 'orbit', label: 'Tự do' },
  { id: 'top', label: 'Trên' },
  { id: 'follow', label: 'Theo sau' },
  { id: 'fpv', label: 'Góc nhìn CAM' },
];

export const ControlDock: React.FC<ControlDockProps> = ({
  mode,
  onModeChange,
  studioTheme,
  onToggleTheme,
  transparentBg,
  onToggleTransparentBg,
  explode,
  onExplodeChange,
  lidarEnabled,
  onToggleLidar,
  showLidarRays,
  onToggleLidarRays,
  showFovCone,
  onToggleFovCone,
  showCamPip,
  onToggleCamPip,
  showWebcamPanel,
  onToggleWebcamPanel,
  simSpeed,
  onSimSpeedChange,
  inspectPreset,
  onInspectPreset,
  mazePreset,
  onMazePreset,
  simSnap,
  onStartMaze,
  onStopMaze,
  onEmergencyStop,
  onResetMaze,
  waypoints,
  onUpdateWaypoint,
  onResetWaypoints,
  onBlockActiveTag,
  onResetSceneItems,
  logs,
  runHistory,
  onClearHistory,
  manualInputRef,
  collapsed,
  onToggleCollapsed,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('table');

  const isRunning = simSnap && (simSnap.phase === 'scan' || simSnap.phase === 'approach' || simSnap.phase === 'avoid' || simSnap.phase === 'pause');

  const setManual = (forward: number, turn: number) => {
    manualInputRef.current.forward = forward;
    manualInputRef.current.turn = turn;
  };

  const bestRun = runHistory
    .filter((r) => r.hoan_thanh)
    .reduce<MazeRunRecord | null>((b, r) => (!b || r.thoi_gian < b.thoi_gian ? r : b), null);

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center w-[min(980px,96vw)] pointer-events-none">
      {/* Slide-up Configuration & Log Drawer (only visible when explicitly toggled) */}
      {drawerOpen && !collapsed && (
        <div className="pointer-events-auto w-full mb-2.5 rounded-lg bg-[#11161c]/95 border border-white/14 shadow-2xl text-slate-100 overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-white/10">
            <div className="flex items-center gap-1 bg-white/5 p-0.5 rounded-md">
              {(
                [
                  { id: 'table', label: 'Bảng AprilTag' },
                  { id: 'log', label: `Nhật ký (${logs.length})` },
                  { id: 'curriculum', label: 'Tiết 25–34 & Kết quả' },
                ] as Array<{ id: DrawerTab; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setDrawerTab(t.id)}
                  className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    drawerTab === t.id
                      ? 'bg-[#2e9b4b] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="hidden sm:inline text-[11px] font-mono-num text-slate-400">
                fx={REAL_CALIBRATION.fx.toFixed(1)} · fy={REAL_CALIBRATION.fy.toFixed(1)} · RMS={REAL_CALIBRATION.rms_error.toFixed(4)} px
              </span>
              <button
                onClick={() => setDrawerOpen(false)}
                aria-label="Đóng bảng cấu hình"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-h-[250px] overflow-y-auto studio-scroll p-3.5">
            {drawerTab === 'table' && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs text-slate-300">
                    Tham số lấy trực tiếp từ <span className="font-mono-num text-emerald-300">APRILTAG_TABLE</span> (họ tag36h11, cạnh 0.15 m). Chỉnh để thử nghiệm ngay trong mê cung:
                  </p>
                  <button
                    onClick={onResetWaypoints}
                    className="text-xs text-slate-300 hover:text-white underline cursor-pointer whitespace-nowrap shrink-0 ml-3"
                  >
                    Mặc định
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="text-slate-400 border-b border-white/10">
                        <th className="py-1.5 pr-3 font-medium">ID</th>
                        <th className="py-1.5 pr-3 font-medium">Vai trò / Vị trí</th>
                        <th className="py-1.5 pr-3 font-medium">Hướng scan</th>
                        <th className="py-1.5 pr-3 font-medium">Dừng z (m)</th>
                        <th className="py-1.5 pr-3 font-medium">Tốc độ tiến</th>
                        <th className="py-1.5 pr-3 font-medium">Tốc độ scan</th>
                        <th className="py-1.5 pr-3 font-medium">Lệch x (m)</th>
                        <th className="py-1.5 font-medium">Dung sai (m)</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono-num divide-y divide-white/5">
                      {waypoints.map((wp) => (
                        <tr key={wp.tag_id} className="hover:bg-white/[0.03]">
                          <td className="py-1.5 pr-3 text-emerald-400 font-semibold">TAG {wp.tag_id}</td>
                          <td className="py-1.5 pr-3 font-sans text-slate-200 whitespace-nowrap">
                            {wp.position} · {wp.tag_id === 3 ? 'ĐÍCH' : `WP ${wp.tag_id + 1}`}
                          </td>
                          <td className="py-1.5 pr-3">
                            <button
                              onClick={() =>
                                onUpdateWaypoint(wp.tag_id, {
                                  direction: wp.direction === 'left' ? 'right' : 'left',
                                })
                              }
                              className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-100 cursor-pointer"
                            >
                              {wp.direction}
                            </button>
                          </td>
                          <td className="py-1.5 pr-3">
                            <input
                              type="number"
                              step="0.05"
                              min="0.2"
                              max="0.7"
                              value={wp.desired_z_m}
                              onChange={(e) =>
                                onUpdateWaypoint(wp.tag_id, {
                                  desired_z_m: Math.max(0.2, Math.min(0.7, parseFloat(e.target.value) || 0.4)),
                                })
                              }
                              className="w-16 px-1.5 py-0.5 rounded bg-white/10 text-white border border-white/15 focus:outline-none focus:border-emerald-400"
                            />
                          </td>
                          <td className="py-1.5 pr-3">
                            <input
                              type="number"
                              step="0.02"
                              min="0.08"
                              max="0.35"
                              value={wp.forward_speed}
                              onChange={(e) =>
                                onUpdateWaypoint(wp.tag_id, {
                                  forward_speed: Math.max(0.08, Math.min(0.35, parseFloat(e.target.value) || 0.2)),
                                })
                              }
                              className="w-16 px-1.5 py-0.5 rounded bg-white/10 text-white border border-white/15 focus:outline-none focus:border-emerald-400"
                            />
                          </td>
                          <td className="py-1.5 pr-3">
                            <input
                              type="number"
                              step="0.01"
                              min="0.03"
                              max="0.12"
                              value={wp.turn_speed_scan}
                              onChange={(e) =>
                                onUpdateWaypoint(wp.tag_id, {
                                  turn_speed_scan: Math.max(0.03, Math.min(0.12, parseFloat(e.target.value) || 0.06)),
                                })
                              }
                              className="w-16 px-1.5 py-0.5 rounded bg-white/10 text-white border border-white/15 focus:outline-none focus:border-emerald-400"
                            />
                          </td>
                          <td className="py-1.5 pr-3">
                            <input
                              type="number"
                              step="0.01"
                              min="0.03"
                              max="0.2"
                              value={wp.center_margin}
                              onChange={(e) =>
                                onUpdateWaypoint(wp.tag_id, {
                                  center_margin: Math.max(0.03, Math.min(0.2, parseFloat(e.target.value) || 0.1)),
                                })
                              }
                              className="w-16 px-1.5 py-0.5 rounded bg-white/10 text-white border border-white/15 focus:outline-none focus:border-emerald-400"
                            />
                          </td>
                          <td className="py-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0.02"
                              max="0.1"
                              value={wp.stop_tolerance}
                              onChange={(e) =>
                                onUpdateWaypoint(wp.tag_id, {
                                  stop_tolerance: Math.max(0.02, Math.min(0.1, parseFloat(e.target.value) || 0.05)),
                                })
                              }
                              className="w-16 px-1.5 py-0.5 rounded bg-white/10 text-white border border-white/15 focus:outline-none focus:border-emerald-400"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {drawerTab === 'log' && (
              <div className="font-mono-num text-[11px] space-y-1">
                {logs.length === 0 ? (
                  <div className="text-slate-400 py-4 text-center font-sans">
                    Nhấn "Chạy mê cung" để xem nhật ký scan_for_tag() và approach_tag().
                  </div>
                ) : (
                  logs.slice(-60).map((entry) => (
                    <div key={entry.id} className="flex gap-2.5 leading-snug">
                      <span className="text-slate-500 shrink-0">{entry.time.toFixed(1).padStart(5, ' ')}s</span>
                      <span
                        className={`shrink-0 ${
                          entry.tag === 'scan'
                            ? 'text-sky-400'
                            : entry.tag === 'approach'
                            ? 'text-emerald-400'
                            : entry.tag === 'maze'
                            ? 'text-amber-300'
                            : 'text-slate-400'
                        }`}
                      >
                        [{entry.tag}]
                      </span>
                      <span className="text-slate-200">{entry.text}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {drawerTab === 'curriculum' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="text-xs font-semibold text-white mb-2">Chuỗi thực hành CMU11-JETBOT</div>
                  <div className="space-y-1.5">
                    {CURRICULUM_STAGES.map((st) => (
                      <div key={st.id} className="py-1 border-b border-white/5 last:border-b-0">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-slate-100">
                            {st.lesson} · {st.title}
                          </span>
                          <span className="font-mono-num text-[10px] text-emerald-300/90 shrink-0">
                            {st.codeRef}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{st.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-white">Bảng kết quả (KET_QUA)</span>
                    {runHistory.length > 1 && (
                      <button
                        onClick={onClearHistory}
                        className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
                      >
                        Xóa lượt mới
                      </button>
                    )}
                  </div>
                  <table className="w-full text-[11px] font-mono-num border-collapse">
                    <thead>
                      <tr className="text-slate-400 border-b border-white/10 text-left">
                        <th className="py-1 pr-2">Lần</th>
                        <th className="py-1 pr-2">Thời gian</th>
                        <th className="py-1 pr-2">Trạng thái</th>
                        <th className="py-1 font-sans">Ghi chú</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {runHistory.map((r) => (
                        <tr key={r.lan}>
                          <td className="py-1.5 pr-2 text-slate-300">{r.lan}</td>
                          <td className="py-1.5 pr-2 text-white">{r.thoi_gian.toFixed(2)}s</td>
                          <td className={`py-1.5 pr-2 ${r.hoan_thanh ? 'text-emerald-400' : 'text-amber-400'}`}>
                            {r.hoan_thanh ? 'Hoàn thành' : `Dừng T${r.dung_o_tag}`}
                          </td>
                          <td className="py-1.5 font-sans text-slate-300">{r.ghi_chu}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {bestRun && (
                    <div className="mt-2.5 text-[11px] text-emerald-300 font-mono-num">
                      Tốt nhất: {bestRun.thoi_gian.toFixed(2)}s (lần {bestRun.lan})
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Collapse / Expand toggle tab attached to top edge of dock */}
      <button
        onClick={onToggleCollapsed}
        className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 rounded-t-md bg-[#11161c]/90 border border-b-0 border-white/14 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        {collapsed ? (
          <>
            <ChevronUp className="w-3.5 h-3.5" /> Hiện điều khiển
          </>
        ) : (
          <>
            <ChevronDown className="w-3.5 h-3.5" /> Ẩn điều khiển
          </>
        )}
      </button>

      {/* Main unified bottom dock */}
      {!collapsed && (
        <div className="pointer-events-auto w-full rounded-xl bg-[#11161c]/92 border border-white/14 shadow-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-slate-100">
          {/* Primary mode segmented control */}
          <div className="flex items-center gap-0.5 bg-white/8 p-0.5 rounded-lg shrink-0">
            {(
              [
                { id: 'inspect', label: 'Mô hình 3D' },
                { id: 'maze', label: 'AUTO · Mê cung' },
                { id: 'manual', label: 'MANUAL · Lái tay' },
                { id: 'gesture', label: 'Cử chỉ tay' },
              ] as Array<{ id: AppMode; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                onClick={() => onModeChange(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  mode === item.id
                    ? 'bg-[#2e9b4b] text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Contextual controls for active mode */}
          {mode === 'inspect' && (
            <div className="flex flex-wrap items-center gap-3 flex-1 justify-center">
              <label className="flex items-center gap-2 text-xs text-slate-300 whitespace-nowrap shrink-0">
                <span>Tách lớp</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={explode}
                  onChange={(e) => onExplodeChange(parseFloat(e.target.value))}
                  className="studio-slider w-24"
                />
                <span className="font-mono-num text-[11px] text-slate-200 w-8 text-right">
                  {Math.round(explode * 100)}%
                </span>
              </label>

              <button
                onClick={onToggleLidar}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                  lidarEnabled
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Radar className="w-3.5 h-3.5" />
                RPLIDAR A1
              </button>

              <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-md shrink-0">
                {INSPECT_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    onClick={() => onInspectPreset(pr.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      inspectPreset === pr.id
                        ? 'bg-white/18 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === 'maze' && (
            <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-center">
              {!isRunning ? (
                <button
                  onClick={onStartMaze}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2e9b4b] hover:bg-[#35ab54] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Chạy mê cung
                </button>
              ) : (
                <button
                  onClick={onStopMaze}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Square className="w-3 h-3 fill-current" />
                  Dừng
                </button>
              )}

              <button
                onClick={onResetMaze}
                aria-label="Đặt lại vị trí xuất phát"
                className="p-1.5 rounded-md bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-md shrink-0">
                {[1, 2, 3].map((spd) => (
                  <button
                    key={spd}
                    onClick={() => onSimSpeedChange(spd)}
                    className={`px-2 py-1 text-[11px] font-mono-num rounded cursor-pointer whitespace-nowrap shrink-0 ${
                      simSpeed === spd ? 'bg-white/18 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {spd}×
                  </button>
                ))}
              </div>

              <button
                onClick={onToggleLidarRays}
                className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer border ${
                  showLidarRays
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Radar className="w-3.5 h-3.5" />
                LIDAR
              </button>

              <button
                onClick={onToggleFovCone}
                className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer border ${
                  showFovCone
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                FOV
              </button>

              <button
                onClick={onBlockActiveTag}
                title="Đặt vật cản trước bảng đang tìm (kiểm tra Bài 3)"
                className="flex items-center gap-1 px-2 py-1.5 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer border bg-amber-500/15 border-amber-400/40 text-amber-200 hover:bg-amber-500/25"
              >
                <Box className="w-3.5 h-3.5" />
                Chặn tag
              </button>

              <button
                onClick={onResetSceneItems}
                title="Đặt lại vị trí 4 bảng AprilTag & vật cản"
                className="px-2 py-1.5 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white"
              >
                Reset tag
              </button>

              <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-md shrink-0">
                {MAZE_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    onClick={() => onMazePreset(pr.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      mazePreset === pr.id
                        ? 'bg-white/18 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === 'manual' && (
            <div className="flex flex-wrap items-center gap-2 flex-1 justify-center">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onPointerDown={() => setManual(0, 1)}
                  onPointerUp={() => setManual(0, 0)}
                  onPointerLeave={() => setManual(0, 0)}
                  onPointerCancel={() => setManual(0, 0)}
                  aria-label="Rẽ trái (A / Mũi tên trái)"
                  className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  onPointerDown={() => setManual(1, 0)}
                  onPointerUp={() => setManual(0, 0)}
                  onPointerLeave={() => setManual(0, 0)}
                  onPointerCancel={() => setManual(0, 0)}
                  aria-label="Tiến (W / Mũi tên lên)"
                  className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  onPointerDown={() => setManual(-1, 0)}
                  onPointerUp={() => setManual(0, 0)}
                  onPointerLeave={() => setManual(0, 0)}
                  onPointerCancel={() => setManual(0, 0)}
                  aria-label="Lùi (S / Mũi tên xuống)"
                  className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  onPointerDown={() => setManual(0, -1)}
                  onPointerUp={() => setManual(0, 0)}
                  onPointerLeave={() => setManual(0, 0)}
                  onPointerCancel={() => setManual(0, 0)}
                  aria-label="Rẽ phải (D / Mũi tên phải)"
                  className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                onClick={() => {
                  setManual(0, 0);
                  onEmergencyStop();
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Square className="w-3 h-3 fill-current" />
                STOP
              </button>
              <span className="text-[11px] text-slate-400 whitespace-nowrap hidden md:inline">
                WASD / ↑↓←→ · SPACE dừng
              </span>
              <button
                onClick={onResetMaze}
                className="flex items-center gap-1 px-2 py-1.5 rounded-md bg-white/8 hover:bg-white/15 text-xs text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                onClick={onToggleWebcamPanel}
                title="Bật/tắt điều khiển cử chỉ qua webcam thật"
                className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer border ${
                  showWebcamPanel
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
                Webcam
              </button>
              <button
                onClick={onToggleLidarRays}
                className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer border ${
                  showLidarRays
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Radar className="w-3.5 h-3.5" />
                LIDAR
              </button>
              <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-md shrink-0">
                {MAZE_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    onClick={() => onMazePreset(pr.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      mazePreset === pr.id
                        ? 'bg-white/18 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === 'gesture' && (
            <div className="flex flex-wrap items-center gap-2 flex-1 justify-center">
              <button
                onClick={() => {
                  setManual(0, 0);
                  onEmergencyStop();
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Square className="w-3 h-3 fill-current" />
                STOP
              </button>
              <span className="text-[11px] text-slate-400 whitespace-nowrap hidden md:inline">
                1 ngón: Tiến · 2 ngón: Lùi · Cái: Phải · Út: Trái · 5 ngón: Dừng
              </span>
              <button
                onClick={onResetMaze}
                className="flex items-center gap-1 px-2 py-1.5 rounded-md bg-white/8 hover:bg-white/15 text-xs text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                onClick={onToggleLidarRays}
                className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs whitespace-nowrap shrink-0 cursor-pointer border ${
                  showLidarRays
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <Radar className="w-3.5 h-3.5" />
                LIDAR
              </button>
              <div className="flex items-center gap-0.5 bg-white/5 p-0.5 rounded-md shrink-0">
                {MAZE_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    onClick={() => onMazePreset(pr.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      mazePreset === pr.id
                        ? 'bg-white/18 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Right utility icons */}
          <div className="flex items-center gap-1.5 shrink-0">
            {mode !== 'inspect' && (
              <button
                onClick={onToggleCamPip}
                title="Bật/tắt khung camera IMX219"
                className={`p-1.5 rounded-md cursor-pointer transition-colors border ${
                  showCamPip
                    ? 'bg-white/15 border-white/25 text-white'
                    : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={() => setDrawerOpen((v) => !v)}
              title="Bảng AprilTag, Nhật ký & Giáo trình"
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors border whitespace-nowrap shrink-0 ${
                drawerOpen
                  ? 'bg-[#2e9b4b]/25 border-emerald-400/60 text-emerald-200'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Bảng & Log
            </button>
            <button
              onClick={onToggleTransparentBg}
              title="Bật/tắt nền trong suốt"
              className={`p-1.5 rounded-md cursor-pointer transition-colors border ${
                transparentBg
                  ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onToggleTheme}
              title="Đổi nền studio sáng/tối"
              className="p-1.5 rounded-md bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 hover:text-white cursor-pointer transition-colors"
            >
              {studioTheme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
