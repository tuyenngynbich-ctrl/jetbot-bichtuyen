import React from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Square } from 'lucide-react';
import { ManualInputState } from './JetBotViewport';

interface ManualPadOverlayProps {
  manualInputRef: React.MutableRefObject<ManualInputState>;
  onEmergencyStop: () => void;
}

/**
 * Compact 5-button corner control pad (opposite the virtual IMX219 camera window)
 * for hold-to-move manual driving in MANUAL mode.
 */
export const ManualPadOverlay: React.FC<ManualPadOverlayProps> = ({
  manualInputRef,
  onEmergencyStop,
}) => {
  const setManual = (forward: number, turn: number) => {
    manualInputRef.current.forward = forward;
    manualInputRef.current.turn = turn;
  };

  const holdProps = (forward: number, turn: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      setManual(forward, turn);
    },
    onPointerUp: () => setManual(0, 0),
    onPointerLeave: () => setManual(0, 0),
    onPointerCancel: () => setManual(0, 0),
  });

  return (
    <div
      className="fixed bottom-20 left-4 z-20 rounded-lg bg-[#11161c]/88 border border-white/15 p-2 shadow-xl text-slate-100 select-none touch-none"
      aria-label="Bảng điều khiển tay JetBot"
    >
      <div className="grid grid-cols-3 gap-1.5 w-[138px]">
        <div />
        <button
          type="button"
          {...holdProps(1, 0)}
          title="Tiến (W)"
          aria-label="Tiến"
          className="h-10 rounded bg-white/10 hover:bg-white/20 active:bg-emerald-600/80 flex items-center justify-center cursor-pointer transition-colors"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <div />

        <button
          type="button"
          {...holdProps(0, 1)}
          title="Quay trái (A)"
          aria-label="Quay trái"
          className="h-10 rounded bg-white/10 hover:bg-white/20 active:bg-emerald-600/80 flex items-center justify-center cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setManual(0, 0);
            onEmergencyStop();
          }}
          title="Dừng ngay (SPACE)"
          aria-label="STOP"
          className="h-10 rounded bg-rose-600 hover:bg-rose-500 active:bg-rose-700 flex items-center justify-center text-[10px] font-bold tracking-wide cursor-pointer transition-colors"
        >
          <Square className="w-3 h-3 fill-current" />
        </button>
        <button
          type="button"
          {...holdProps(0, -1)}
          title="Quay phải (D)"
          aria-label="Quay phải"
          className="h-10 rounded bg-white/10 hover:bg-white/20 active:bg-emerald-600/80 flex items-center justify-center cursor-pointer transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
        </button>

        <div />
        <button
          type="button"
          {...holdProps(-1, 0)}
          title="Lùi (S)"
          aria-label="Lùi"
          className="h-10 rounded bg-white/10 hover:bg-white/20 active:bg-emerald-600/80 flex items-center justify-center cursor-pointer transition-colors"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
        <div />
      </div>
      <div className="mt-1.5 text-center text-[10px] font-mono-num text-slate-400">
        WASD · SPACE dừng
      </div>
    </div>
  );
};
