import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { Camera, CameraOff, Hand, X } from 'lucide-react';
import {
  classifyHandLandmarks,
  COMMAND_STATUS_VI,
  GESTURE_LABELS,
  GestureKind,
  GestureStabilityFilter,
  RobotGestureCommand,
} from '../robotics/handGestureClassifier';
import { ManualInputState } from './JetBotViewport';

interface WebcamGesturePanelProps {
  visible: boolean;
  autoStart?: boolean;
  onClose?: () => void;
  gestureControlEnabled: boolean;
  onToggleGestureControl: () => void;
  speedScale: number;
  onSpeedScaleChange: (v: number) => void;
  gestureInputRef: React.MutableRefObject<ManualInputState>;
  onRobotCommandChange: (cmd: RobotGestureCommand) => void;
  onCameraActiveChange: (active: boolean) => void;
}

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const VIEW_W = 248;
const VIEW_H = 186;

export const WebcamGesturePanel: React.FC<WebcamGesturePanelProps> = ({
  visible,
  autoStart = false,
  onClose,
  gestureControlEnabled,
  onToggleGestureControl,
  speedScale,
  onSpeedScaleChange,
  gestureInputRef,
  onRobotCommandChange,
  onCameraActiveChange,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const rafRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastTimestampMsRef = useRef<number>(0);
  const filterRef = useRef<GestureStabilityFilter>(new GestureStabilityFilter(2));
  const gestureEnabledRef = useRef<boolean>(gestureControlEnabled);
  gestureEnabledRef.current = gestureControlEnabled;

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [modelStatus, setModelStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gestureKind, setGestureKind] = useState<GestureKind>('no_hand');
  const [robotCmd, setRobotCmd] = useState<RobotGestureCommand>('STOP');
  const autoStartedForOpenRef = useRef<boolean>(false);

  const applyRobotCommand = useCallback(
    (cmd: RobotGestureCommand) => {
      if (cmd === 'FORWARD') {
        gestureInputRef.current.forward = 1;
        gestureInputRef.current.turn = 0;
      } else if (cmd === 'BACKWARD') {
        gestureInputRef.current.forward = -1;
        gestureInputRef.current.turn = 0;
      } else if (cmd === 'LEFT') {
        gestureInputRef.current.forward = 0;
        gestureInputRef.current.turn = 1;
      } else if (cmd === 'RIGHT') {
        gestureInputRef.current.forward = 0;
        gestureInputRef.current.turn = -1;
      } else {
        gestureInputRef.current.forward = 0;
        gestureInputRef.current.turn = 0;
      }
      setRobotCmd((prev) => (prev === cmd ? prev : cmd));
      onRobotCommandChange(cmd);
    },
    [gestureInputRef, onRobotCommandChange]
  );

  const stopCamera = useCallback(
    (reason?: string) => {
      cancelAnimationFrame(rafRef.current);
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      const ctx = overlayRef.current?.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, VIEW_W, VIEW_H);
      }
      filterRef.current.reset();
      setCameraActive(false);
      onCameraActiveChange(false);
      setGestureKind('no_hand');
      applyRobotCommand('STOP');
      if (reason) setErrorMsg(reason);
    },
    [applyRobotCommand, onCameraActiveChange]
  );

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list.filter((d) => d.kind === 'videoinput');
      setDevices(cams);
      if (cams.length > 0 && !cams.some((c) => c.deviceId === selectedDeviceId)) {
        setSelectedDeviceId(cams[0].deviceId);
      }
    } catch {
      // ignore enumeration errors
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
    };
  }, [refreshDevices]);

  // Zero robot command immediately whenever gesture control toggle turns off
  useEffect(() => {
    if (!gestureControlEnabled) {
      filterRef.current.reset();
      applyRobotCommand('STOP');
    }
  }, [gestureControlEnabled, applyRobotCommand]);

  const ensureLandmarker = useCallback(async (): Promise<HandLandmarker | null> => {
    if (landmarkerRef.current) {
      setModelStatus('ready');
      return landmarkerRef.current;
    }
    setModelStatus('loading');
    try {
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      const lm = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: HAND_MODEL_URL,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1, // Chỉ nhận diện 1 bàn tay
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.5,
      });
      landmarkerRef.current = lm;
      setModelStatus('ready');
      return lm;
    } catch {
      try {
        const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
        const lm = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: HAND_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.5,
        });
        landmarkerRef.current = lm;
        setModelStatus('ready');
        return lm;
      } catch {
        setModelStatus('error');
        setErrorMsg('Không tải được mô hình MediaPipe Hands (kiểm tra kết nối mạng).');
        return null;
      }
    }
  }, []);

  const drawLandmarks = useCallback(
    (landmarks: Array<{ x: number; y: number; z: number }> | null, activeCmd: RobotGestureCommand) => {
      const canvas = overlayRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, VIEW_W, VIEW_H);

      if (!landmarks || landmarks.length < 21) return;

      const color =
        activeCmd === 'FORWARD'
          ? '#00ff88'
          : activeCmd === 'BACKWARD'
          ? '#fbbf24'
          : activeCmd === 'LEFT' || activeCmd === 'RIGHT'
          ? '#38bdf8'
          : '#f87171';

      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      for (const conn of HandLandmarker.HAND_CONNECTIONS) {
        const a = landmarks[conn.start];
        const b = landmarks[conn.end];
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo((1 - a.x) * VIEW_W, a.y * VIEW_H);
        ctx.lineTo((1 - b.x) * VIEW_W, b.y * VIEW_H);
        ctx.stroke();
      }

      ctx.fillStyle = '#ffffff';
      for (const lm of landmarks) {
        ctx.beginPath();
        ctx.arc((1 - lm.x) * VIEW_W, lm.y * VIEW_H, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    []
  );

  const startDetectionLoop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);

    const step = () => {
      const video = videoRef.current;
      const stream = streamRef.current;
      if (!video || !stream || video.readyState < 2) {
        rafRef.current = requestAnimationFrame(step);
        return;
      }

      if (video.currentTime !== lastVideoTimeRef.current) {
        lastVideoTimeRef.current = video.currentTime;
        const lm = landmarkerRef.current;
        if (lm) {
          let ts = performance.now();
          if (ts <= lastTimestampMsRef.current) ts = lastTimestampMsRef.current + 1;
          lastTimestampMsRef.current = ts;

          try {
            const res = lm.detectForVideo(video, ts);
            const hand = res.landmarks && res.landmarks.length > 0 ? res.landmarks[0] : null;
            const cls = classifyHandLandmarks(hand);
            const stableCmd = filterRef.current.update(cls.command);
            setGestureKind((prev) => (prev === cls.gesture ? prev : cls.gesture));
            const effectiveCmd: RobotGestureCommand = gestureEnabledRef.current
              ? stableCmd
              : 'STOP';
            applyRobotCommand(effectiveCmd);
            drawLandmarks(hand, stableCmd);
          } catch {
            filterRef.current.reset();
            applyRobotCommand('STOP');
          }
        }
      }

      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [applyRobotCommand, drawLandmarks]);

  const startCamera = useCallback(async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Trình duyệt không hỗ trợ truy cập webcam (getUserMedia).');
      return;
    }

    stopCamera();

    try {
      const videoConstraint: MediaTrackConstraints = {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: 'user',
      };
      if (selectedDeviceId) {
        videoConstraint.deviceId = { exact: selectedDeviceId };
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraint,
        audio: false,
      });

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.addEventListener('ended', () => {
          stopCamera('Webcam đã ngắt kết nối — robot đã dừng an toàn.');
        });
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      setCameraActive(true);
      onCameraActiveChange(true);
      await refreshDevices();

      const lm = await ensureLandmarker();
      if (lm) {
        startDetectionLoop();
      }
    } catch (err) {
      const name = (err as DOMException)?.name ?? '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg('Bạn chưa cấp quyền webcam. Hãy cho phép camera trong trình duyệt.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMsg('Không tìm thấy webcam trên laptop.');
      } else {
        setErrorMsg('Không thể mở webcam. Kiểm tra thiết bị không bị ứng dụng khác chiếm dụng.');
      }
      stopCamera();
    }
  }, [
    ensureLandmarker,
    onCameraActiveChange,
    refreshDevices,
    selectedDeviceId,
    startDetectionLoop,
    stopCamera,
  ]);

  // Auto-start laptop webcam when entering dedicated "Cử chỉ tay" mode;
  // immediately stop webcam when leaving mode!
  useEffect(() => {
    if (visible && autoStart && !autoStartedForOpenRef.current) {
      autoStartedForOpenRef.current = true;
      startCamera();
    } else if (!visible) {
      autoStartedForOpenRef.current = false;
      if (streamRef.current || cameraActive) {
        stopCamera();
      }
    }
  }, [visible, autoStart, cameraActive, startCamera, stopCamera]);

  // Cleanup everything cleanly on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, [stopCamera]);

  if (!visible) return null;

  const statusText = COMMAND_STATUS_VI[robotCmd];
  const cmdBadgeColor =
    robotCmd === 'FORWARD'
      ? 'text-emerald-400'
      : robotCmd === 'BACKWARD'
      ? 'text-amber-300'
      : robotCmd === 'LEFT' || robotCmd === 'RIGHT'
      ? 'text-sky-400'
      : 'text-rose-400';

  return (
    <div className="fixed top-20 left-4 z-25 w-[264px] rounded-lg bg-[#11161c]/92 border border-white/15 shadow-2xl text-slate-100 p-2 select-none">
      {/* Header */}
      <div className="flex items-center justify-between mb-1.5 px-0.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <Hand className="w-3.5 h-3.5 text-emerald-400" />
          <span>Cử chỉ tay (1 bàn tay)</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Đóng cửa sổ webcam"
            className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Mirrored real laptop webcam preview + MediaPipe hand skeleton */}
      <div
        className="relative rounded overflow-hidden bg-black border border-white/10"
        style={{ width: VIEW_W, height: VIEW_H }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover -scale-x-100 ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
        />
        <canvas
          ref={overlayRef}
          width={VIEW_W}
          height={VIEW_H}
          className="pointer-events-none absolute inset-0 w-full h-full"
        />
        {!cameraActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-[11px] text-slate-400 px-3 text-center">
            <CameraOff className="w-5 h-5 mb-1 opacity-70" />
            <span>Nhấn &ldquo;BẬT CAMERA&rdquo; để kết nối webcam thật</span>
          </div>
        )}
        {cameraActive && modelStatus === 'loading' && (
          <div className="absolute inset-0 bg-black/55 flex items-center justify-center text-[11px] text-slate-200">
            Đang tải MediaPipe Hands...
          </div>
        )}
        {/* Clear large Vietnamese status readout inside preview */}
        <div className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded bg-[#0a0d10]/85 border border-white/15 font-mono-num text-xs font-bold">
          <span className={cmdBadgeColor}>{statusText}</span>
        </div>
        <div className="absolute bottom-0 inset-x-0 flex items-center justify-between px-2 py-0.5 bg-[#0a0d10]/85 font-mono-num text-[10px]">
          <span className="truncate text-slate-200 pr-2">{GESTURE_LABELS[gestureKind]}</span>
          <span className={`font-bold shrink-0 ${cmdBadgeColor}`}>{statusText}</span>
        </div>
      </div>

      {errorMsg && (
        <p className="mt-1.5 text-[10px] leading-snug text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded px-2 py-1">
          {errorMsg}
        </p>
      )}

      {/* Webcam selector if laptop has multiple cameras */}
      {devices.length > 1 && (
        <select
          value={selectedDeviceId}
          onChange={(e) => {
            setSelectedDeviceId(e.target.value);
            if (cameraActive) stopCamera();
          }}
          className="mt-1.5 w-full px-2 py-1 rounded bg-white/10 border border-white/15 text-[11px] text-slate-100 focus:outline-none focus:border-emerald-400"
        >
          {devices.map((d, idx) => (
            <option key={d.deviceId || idx} value={d.deviceId} className="bg-[#11161c]">
              {d.label || `Webcam ${idx + 1}`}
            </option>
          ))}
        </select>
      )}

      {/* Camera ON/OFF + Gesture ON/OFF */}
      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
        {!cameraActive ? (
          <button
            type="button"
            onClick={startCamera}
            className="flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-[#2e9b4b] hover:bg-[#35ab54] text-white text-[11px] font-semibold cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            BẬT CAMERA
          </button>
        ) : (
          <button
            type="button"
            onClick={() => stopCamera()}
            className="flex items-center justify-center gap-1 px-2 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
          >
            <CameraOff className="w-3.5 h-3.5" />
            TẮT CAMERA
          </button>
        )}

        <button
          type="button"
          onClick={onToggleGestureControl}
          disabled={!cameraActive}
          className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-semibold border transition-colors ${
            !cameraActive
              ? 'bg-white/5 border-white/10 text-slate-500 cursor-not-allowed'
              : gestureControlEnabled
              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 cursor-pointer'
              : 'bg-white/10 border-white/20 text-slate-200 hover:bg-white/15 cursor-pointer'
          }`}
        >
          Cử chỉ: {gestureControlEnabled ? 'BẬT' : 'TẮT'}
        </button>
      </div>

      {/* Speed slider */}
      <label className="mt-2 flex items-center gap-2 text-[11px] text-slate-300">
        <span className="whitespace-nowrap">Tốc độ</span>
        <input
          type="range"
          min={0.2}
          max={1}
          step={0.05}
          value={speedScale}
          onChange={(e) => onSpeedScaleChange(parseFloat(e.target.value))}
          className="studio-slider flex-1"
        />
        <span className="font-mono-num text-[10px] w-8 text-right">
          {Math.round(speedScale * 100)}%
        </span>
      </label>

      {/* Compact exact gesture legend */}
      <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-slate-300 leading-snug border-t border-white/10 pt-1.5">
        <span>1 ngón trỏ: <b className="text-emerald-300">Tiến</b></span>
        <span>Trỏ + giữa: <b className="text-amber-300">Lùi</b></span>
        <span>Ngón cái: <b className="text-sky-300">Quay phải</b></span>
        <span>Ngón út: <b className="text-sky-300">Quay trái</b></span>
        <span className="col-span-2">Xòe 5 ngón / rời tay: <b className="text-rose-300">Dừng</b></span>
      </div>
    </div>
  );
};
