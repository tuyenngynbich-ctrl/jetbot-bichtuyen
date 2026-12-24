import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AprilTagWaypoint,
  DEFAULT_RUN_HISTORY,
  DEFAULT_WAYPOINTS,
  HARDWARE_PARTS,
  MAZE_HALF_SIZE_M,
  MazeRunRecord,
} from './robotics/apriltagData';
import {
  JetBotSimulationEngine,
  LogEntry,
  SimSnapshot,
} from './robotics/simulationEngine';
import { DEFAULT_OBSTACLES, MazeObstacle } from './robotics/obstacleSystem';
import {
  AppMode,
  InspectCameraPreset,
  JetBotViewport,
  ManualInputState,
  MazeCameraPreset,
  StudioTheme,
} from './components/JetBotViewport';
import { ControlDock } from './components/ControlDock';
import { PartSpecToast } from './components/PartSpecToast';
import { ManualPadOverlay } from './components/ManualPadOverlay';
import { WebcamGesturePanel } from './components/WebcamGesturePanel';
import { COMMAND_STATUS_VI, RobotGestureCommand } from './robotics/handGestureClassifier';

const STORAGE_KEY_HISTORY = 'jetbot_apriltag_run_history_v1';

function loadRunHistory(): MazeRunRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HISTORY);
    if (!raw) return DEFAULT_RUN_HISTORY;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_RUN_HISTORY;
}

export default function App() {
  const [mode, setMode] = useState<AppMode>('inspect');
  const [studioTheme, setStudioTheme] = useState<StudioTheme>('dark');
  const [transparentBg, setTransparentBg] = useState<boolean>(false);
  const [explode, setExplode] = useState<number>(0);
  const [lidarEnabled, setLidarEnabled] = useState<boolean>(true);
  const [showLidarRays, setShowLidarRays] = useState<boolean>(true);
  const [showFovCone, setShowFovCone] = useState<boolean>(true);
  const [showCamPip, setShowCamPip] = useState<boolean>(true);
  const [showWebcamPanel, setShowWebcamPanel] = useState<boolean>(false);
  const [gestureControlEnabled, setGestureControlEnabled] = useState<boolean>(false);
  const [gestureCameraActive, setGestureCameraActive] = useState<boolean>(false);
  const [manualSpeed, setManualSpeed] = useState<number>(0.75);
  const [gestureRobotCmd, setGestureRobotCmd] = useState<RobotGestureCommand>('STOP');
  const [simSpeed, setSimSpeed] = useState<number>(1);
  const [inspectPreset, setInspectPreset] = useState<InspectCameraPreset>('iso');
  const [inspectPresetNonce, setInspectPresetNonce] = useState<number>(0);
  const [mazePreset, setMazePreset] = useState<MazeCameraPreset>('orbit');
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);

  const [waypoints, setWaypoints] = useState<AprilTagWaypoint[]>(() =>
    DEFAULT_WAYPOINTS.map((w) => ({ ...w }))
  );
  const [obstacles, setObstacles] = useState<MazeObstacle[]>(() =>
    DEFAULT_OBSTACLES.map((o) => ({ ...o }))
  );
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [simSnap, setSimSnap] = useState<SimSnapshot | null>(null);
  const [runHistory, setRunHistory] = useState<MazeRunRecord[]>(loadRunHistory);

  const engineRef = useRef<JetBotSimulationEngine | null>(null);
  const manualInputRef = useRef<ManualInputState>({ forward: 0, turn: 0 });
  const gestureInputRef = useRef<ManualInputState>({ forward: 0, turn: 0 });
  const keysDownRef = useRef<Set<string>>(new Set());

  const handleLog = useCallback((entry: LogEntry) => {
    setLogs((prev) => [...prev.slice(-120), entry]);
  }, []);

  const handleComplete = useCallback((success: boolean, totalSec: number, failedTag: number | null) => {
    setRunHistory((prev) => {
      const next: MazeRunRecord[] = [
        ...prev,
        {
          lan: prev.length + 1,
          thoi_gian: totalSec,
          hoan_thanh: success,
          dung_o_tag: failedTag,
          ghi_chu: success ? 'Chạy mô phỏng 3D tự động' : `Dừng tại TAG ${failedTag}`,
        },
      ];
      try {
        localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }, []);

  // Initialize simulation engine once
  useEffect(() => {
    const eng = new JetBotSimulationEngine(DEFAULT_WAYPOINTS, handleLog, handleComplete);
    eng.resetPose(false);
    engineRef.current = eng;
    setSimSnap(eng.snapshot());
  }, [handleLog, handleComplete]);

  // Keyboard shortcuts (H toggles dock, WASD/Arrows steer in Manual mode)
  useEffect(() => {
    const syncManualKeys = () => {
      const keys = keysDownRef.current;
      let f = 0;
      let t = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) t += 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) t -= 1;
      manualInputRef.current.forward = f;
      manualInputRef.current.turn = t;
    };

    const stopAllSafe = (reason?: string) => {
      keysDownRef.current.clear();
      manualInputRef.current.forward = 0;
      manualInputRef.current.turn = 0;
      gestureInputRef.current.forward = 0;
      gestureInputRef.current.turn = 0;
      setGestureControlEnabled(false);
      engineRef.current?.emergencyStop(reason);
      if (engineRef.current) setSimSnap(engineRef.current.snapshot());
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        stopAllSafe('Phím SPACE — STOP khẩn cấp.');
        return;
      }
      if (e.code === 'KeyH') {
        setDockCollapsed((v) => !v);
        return;
      }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
        keysDownRef.current.add(e.code);
        syncManualKeys();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDownRef.current.delete(e.code);
      syncManualKeys();
    };

    const onBlur = () => {
      keysDownRef.current.clear();
      manualInputRef.current.forward = 0;
      manualInputRef.current.turn = 0;
      gestureInputRef.current.forward = 0;
      gestureInputRef.current.turn = 0;
    };

    const onVisibility = () => {
      if (document.hidden) onBlur();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleModeChange = (nextMode: AppMode) => {
    const prevMode = mode;
    setMode(nextMode);
    setSelectedPartId(null);
    // Strict mutual exclusion: always clear held manual keys & gesture inputs on mode change
    keysDownRef.current.clear();
    manualInputRef.current.forward = 0;
    manualInputRef.current.turn = 0;
    gestureInputRef.current.forward = 0;
    gestureInputRef.current.turn = 0;

    if (nextMode !== 'inspect') {
      setExplode(0);
      setLidarEnabled(true);
    }

    if (nextMode === 'gesture') {
      // Dedicated Cử chỉ tay mode: stop AUTO, open webcam widget & enable single-hand control
      engineRef.current?.stop();
      setShowWebcamPanel(true);
      setGestureControlEnabled(true);
    } else if (nextMode === 'manual') {
      // Stop any AUTO command immediately and hand control to student; keep webcam off unless toggled
      engineRef.current?.stop();
      setGestureControlEnabled(false);
      setShowWebcamPanel(false);
    } else if (nextMode === 'maze' && (prevMode === 'manual' || prevMode === 'gesture')) {
      // Switching MANUAL/GESTURE -> AUTO: turn off webcam & restart AprilTag search sequence
      setGestureControlEnabled(false);
      setShowWebcamPanel(false);
      engineRef.current?.restartAutoSearch();
    } else {
      setGestureControlEnabled(false);
      setShowWebcamPanel(false);
      if (nextMode === 'inspect') {
        engineRef.current?.stop();
      }
    }
    if (engineRef.current) setSimSnap(engineRef.current.snapshot());
  };

  const handleStartMaze = () => {
    setLogs([]);
    engineRef.current?.startMaze();
    if (engineRef.current) setSimSnap(engineRef.current.snapshot());
  };

  const handleStopMaze = () => {
    engineRef.current?.stop();
    if (engineRef.current) setSimSnap(engineRef.current.snapshot());
  };

  const handleEmergencyStop = () => {
    keysDownRef.current.clear();
    manualInputRef.current.forward = 0;
    manualInputRef.current.turn = 0;
    gestureInputRef.current.forward = 0;
    gestureInputRef.current.turn = 0;
    setGestureControlEnabled(false);
    engineRef.current?.emergencyStop('Nút STOP — dừng khẩn cấp robot.');
    if (engineRef.current) setSimSnap(engineRef.current.snapshot());
  };

  const handleResetMaze = () => {
    engineRef.current?.resetPose(true);
    if (engineRef.current) setSimSnap(engineRef.current.snapshot());
  };

  const handleUpdateWaypoint = useCallback((tagId: number, patch: Partial<AprilTagWaypoint>) => {
    setWaypoints((prev) =>
      prev.map((w) => (w.tag_id === tagId ? { ...w, ...patch } : w))
    );
  }, []);

  const handleMoveObstacle = useCallback((obstacleId: string, x: number, z: number) => {
    setObstacles((prev) =>
      prev.map((o) => (o.id === obstacleId ? { ...o, x, z } : o))
    );
  }, []);

  const handleResetWaypoints = useCallback(() => {
    setWaypoints(DEFAULT_WAYPOINTS.map((w) => ({ ...w })));
  }, []);

  const handleResetSceneItems = useCallback(() => {
    setWaypoints(DEFAULT_WAYPOINTS.map((w) => ({ ...w })));
    setObstacles(DEFAULT_OBSTACLES.map((o) => ({ ...o })));
  }, []);

  const handleBlockActiveTag = useCallback(() => {
    const eng = engineRef.current;
    const targetWp = eng ? waypoints[eng.stepIndex] ?? waypoints[0] : waypoints[0];
    if (!targetWp) return;
    const rx = eng ? eng.x : 0;
    const rz = eng ? eng.z : 0;
    const bx = rx + (targetWp.worldX - rx) * 0.52;
    const bz = rz + (targetWp.worldZ - rz) * 0.52;
    const lim = MAZE_HALF_SIZE_M - 0.14;
    setObstacles((prev) =>
      prev.map((o, idx) =>
        idx === 0
          ? { ...o, x: Math.max(-lim, Math.min(lim, bx)), z: Math.max(-lim, Math.min(lim, bz)) }
          : o
      )
    );
  }, [waypoints]);

  const handleClearHistory = () => {
    setRunHistory(DEFAULT_RUN_HISTORY);
    try {
      localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(DEFAULT_RUN_HISTORY));
    } catch {
      // ignore
    }
  };

  const handleInspectPreset = (p: InspectCameraPreset) => {
    setInspectPreset(p);
    setInspectPresetNonce((n) => n + 1);
  };

  const activeSpec = selectedPartId ? HARDWARE_PARTS[selectedPartId] ?? null : null;
  const isLight = studioTheme === 'light';

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none ${
        transparentBg ? 'bg-transparent' : ''
      }`}
    >
      {/* Full-viewport 3D WebGL Scene */}
      <JetBotViewport
        mode={mode}
        studioTheme={studioTheme}
        transparentBg={transparentBg}
        explodeTarget={explode}
        lidarEnabled={lidarEnabled}
        showLidarRays={showLidarRays}
        showFovCone={showFovCone}
        showCamPip={showCamPip}
        simSpeed={simSpeed}
        inspectPreset={inspectPreset}
        inspectPresetNonce={inspectPresetNonce}
        mazePreset={mazePreset}
        selectedPartId={selectedPartId}
        waypoints={waypoints}
        obstacles={obstacles}
        engineRef={engineRef}
        manualInputRef={manualInputRef}
        gestureInputRef={gestureInputRef}
        manualSpeedScale={manualSpeed}
        onSelectPart={setSelectedPartId}
        onUpdateWaypoint={handleUpdateWaypoint}
        onMoveObstacle={handleMoveObstacle}
        onSnapshot={setSimSnap}
      />

      {/* Minimal top-left title & live unboxed metadata */}
      {!dockCollapsed && (
      <header className="pointer-events-none fixed top-4 left-5 z-20">
        <h1
          className={`text-lg font-bold tracking-tight leading-none ${
            isLight ? 'text-slate-900' : 'text-slate-50'
          }`}
        >
          JetBot 3D
        </h1>
        <p
          className={`text-xs mt-1 ${
            isLight ? 'text-slate-600' : 'text-slate-400'
          }`}
        >
          Waveshare · RPLIDAR A1 · AprilTag tag36h11
        </p>

        {/* Quiet unboxed status line during Maze mode */}
        {mode === 'maze' && simSnap && (
          <div
            className={`mt-2 text-xs font-mono-num flex items-center gap-2 ${
              isLight ? 'text-slate-700' : 'text-slate-300'
            }`}
          >
            <span>
              {simSnap.phase === 'completed'
                ? 'Hoàn thành'
                : simSnap.phase === 'failed'
                ? `Dừng TAG ${simSnap.targetTagId}`
                : simSnap.phase === 'idle'
                ? 'Sẵn sàng'
                : `Bước ${simSnap.stepIndex + 1}/4 · TAG ${simSnap.targetTagId} (${simSnap.phase})`}
            </span>
            <span aria-hidden="true">·</span>
            <span>{simSnap.elapsedSec.toFixed(1)}s</span>
            {simSnap.tagState.seen && (
              <>
                <span aria-hidden="true">·</span>
                <span>z={simSnap.tagState.z_m.toFixed(2)}m</span>
              </>
            )}
          </div>
        )}

        {mode === 'manual' && (
          <div
            className={`mt-2 text-xs font-mono-num flex items-center gap-2 ${
              isLight ? 'text-slate-700' : 'text-slate-300'
            }`}
          >
            <span>MANUAL</span>
            <span aria-hidden="true">·</span>
            <span>{Math.round(manualSpeed * 100)}%</span>
            {gestureCameraActive && gestureControlEnabled && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-400">CỬ CHỈ: {COMMAND_STATUS_VI[gestureRobotCmd]}</span>
              </>
            )}
          </div>
        )}

        {mode === 'gesture' && (
          <div
            className={`mt-2 text-xs font-mono-num flex items-center gap-2 ${
              isLight ? 'text-slate-700' : 'text-slate-300'
            }`}
          >
            <span>CỬ CHỈ TAY</span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-semibold ${
                gestureRobotCmd === 'FORWARD'
                  ? 'text-emerald-400'
                  : gestureRobotCmd === 'BACKWARD'
                  ? 'text-amber-300'
                  : gestureRobotCmd === 'LEFT' || gestureRobotCmd === 'RIGHT'
                  ? 'text-sky-400'
                  : 'text-rose-400'
              }`}
            >
              {COMMAND_STATUS_VI[gestureRobotCmd]}
            </span>
            <span aria-hidden="true">·</span>
            <span>{Math.round(manualSpeed * 100)}%</span>
          </div>
        )}

        {mode === 'inspect' && !activeSpec && (
          <p
            className={`mt-1.5 text-[11px] ${
              isLight ? 'text-slate-500' : 'text-slate-500'
            }`}
          >
            Kéo để xoay · Cuộn để phóng · Nhấn bộ phận xem thông số
          </p>
        )}
        {mode !== 'inspect' && (
          <p
            className={`mt-1 text-[11px] ${
              isLight ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            Kéo chuột lên bảng AprilTag hoặc vật cản để di chuyển
          </p>
        )}
      </header>
      )}

      {/* Hardware component specification note (only shown when a part is clicked in Inspect mode) */}
      {mode === 'inspect' && activeSpec && (
        <PartSpecToast spec={activeSpec} onClose={() => setSelectedPartId(null)} />
      )}

      {/* Minimal corner 5-button hold pad in MANUAL mode (opposite the top-right virtual camera) */}
      {mode === 'manual' && !dockCollapsed && (
        <ManualPadOverlay
          manualInputRef={manualInputRef}
          onEmergencyStop={handleEmergencyStop}
        />
      )}

      {/* Real laptop webcam hand-gesture control panel (MediaPipe Hands, 1 hand) */}
      <WebcamGesturePanel
        visible={mode === 'gesture' || (mode === 'manual' && showWebcamPanel)}
        autoStart={mode === 'gesture'}
        onClose={
          mode === 'manual'
            ? () => {
                setShowWebcamPanel(false);
                setGestureControlEnabled(false);
                gestureInputRef.current.forward = 0;
                gestureInputRef.current.turn = 0;
              }
            : undefined
        }
        gestureControlEnabled={gestureControlEnabled}
        onToggleGestureControl={() => setGestureControlEnabled((v) => !v)}
        speedScale={manualSpeed}
        onSpeedScaleChange={setManualSpeed}
        gestureInputRef={gestureInputRef}
        onRobotCommandChange={setGestureRobotCmd}
        onCameraActiveChange={setGestureCameraActive}
      />

      {/* Unified Collapsible Bottom Control Dock */}
      <ControlDock
        mode={mode}
        onModeChange={handleModeChange}
        studioTheme={studioTheme}
        onToggleTheme={() => setStudioTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        transparentBg={transparentBg}
        onToggleTransparentBg={() => setTransparentBg((v) => !v)}
        explode={explode}
        onExplodeChange={setExplode}
        lidarEnabled={lidarEnabled}
        onToggleLidar={() => setLidarEnabled((v) => !v)}
        showLidarRays={showLidarRays}
        onToggleLidarRays={() => setShowLidarRays((v) => !v)}
        showFovCone={showFovCone}
        onToggleFovCone={() => setShowFovCone((v) => !v)}
        showCamPip={showCamPip}
        onToggleCamPip={() => setShowCamPip((v) => !v)}
        showWebcamPanel={showWebcamPanel}
        onToggleWebcamPanel={() => setShowWebcamPanel((v) => !v)}
        simSpeed={simSpeed}
        onSimSpeedChange={setSimSpeed}
        inspectPreset={inspectPreset}
        onInspectPreset={handleInspectPreset}
        mazePreset={mazePreset}
        onMazePreset={setMazePreset}
        simSnap={simSnap}
        onStartMaze={handleStartMaze}
        onStopMaze={handleStopMaze}
        onEmergencyStop={handleEmergencyStop}
        onResetMaze={handleResetMaze}
        waypoints={waypoints}
        onUpdateWaypoint={handleUpdateWaypoint}
        onResetWaypoints={handleResetWaypoints}
        onBlockActiveTag={handleBlockActiveTag}
        onResetSceneItems={handleResetSceneItems}
        logs={logs}
        runHistory={runHistory}
        onClearHistory={handleClearHistory}
        manualInputRef={manualInputRef}
        collapsed={dockCollapsed}
        onToggleCollapsed={() => setDockCollapsed((v) => !v)}
      />
    </div>
  );
}
