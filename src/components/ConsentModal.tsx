import { ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';

interface ConsentModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  showRememberCheckbox?: boolean;
  onConfirm: (remember: boolean) => void;
  onCancel: () => void;
  destructive?: boolean;
}

export function ConsentModal({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  showRememberCheckbox = false,
  onConfirm,
  onCancel,
  destructive = false,
}: ConsentModalProps) {
  const [remember, setRemember] = useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {!destructive && (
              <div className="w-10 h-10 rounded-xl bg-[#F2F2EE] dark:bg-[#22242A] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-[#141413] dark:text-[#F4F4F1]" />
              </div>
            )}
            <h2 id="modal-title" className="text-lg font-semibold text-[#141413] dark:text-[#F4F4F1]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="min-h-[40px] min-w-[40px] -mr-2 -mt-2 flex items-center justify-center rounded-lg text-[#62625D] dark:text-[#9A9CA2] hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[#52524E] dark:text-[#B4B6BC]">
          {description}
        </p>

        {showRememberCheckbox && (
          <label className="mt-4 flex items-center gap-2.5 text-sm text-[#3F3F3B] dark:text-[#D4D6DA] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              className="w-4 h-4 rounded border-[#C8C8C2] dark:border-[#3A3D45] accent-[#D93829]"
            />
            <span>Remember my permission for AI processing</span>
          </label>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-4 rounded-xl text-sm font-medium text-[#3F3F3B] dark:text-[#D4D6DA] bg-[#F2F2EE] dark:bg-[#22242A] hover:bg-[#E7E7E2] dark:hover:bg-[#2C2F37] transition-colors whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(remember)}
            className={`min-h-[44px] px-5 rounded-xl text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 ${
              destructive
                ? 'bg-[#D93829] hover:bg-[#C02F21]'
                : 'bg-[#141413] dark:bg-[#F4F4F1] dark:text-[#141413] hover:opacity-90'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
