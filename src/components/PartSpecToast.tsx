import React from 'react';
import { X } from 'lucide-react';
import { HardwarePartSpec } from '../robotics/apriltagData';

interface PartSpecToastProps {
  spec: HardwarePartSpec;
  onClose: () => void;
}

export const PartSpecToast: React.FC<PartSpecToastProps> = ({ spec, onClose }) => {
  return (
    <div className="fixed bottom-28 left-1/2 -translate-x-1/2 z-20 w-[min(460px,92vw)] rounded-lg bg-[#12171d]/95 border border-white/14 shadow-xl px-4 py-3.5 text-slate-100">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] text-slate-400">{spec.category}</div>
          <h3 className="text-sm font-semibold text-white leading-snug mt-0.5">{spec.name}</h3>
        </div>
        <button
          onClick={onClose}
          aria-label="Đóng thông tin bộ phận"
          className="p-1 text-slate-400 hover:text-white transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <p className="text-xs text-slate-300 leading-relaxed mt-1.5">{spec.summary}</p>
      <ul className="mt-2 pt-2 border-t border-white/10 space-y-1">
        {spec.specs.map((line, i) => (
          <li key={i} className="text-[11px] font-mono-num text-emerald-300/90">
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
};
