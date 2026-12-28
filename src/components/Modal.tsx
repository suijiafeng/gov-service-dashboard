import { ReactNode, useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}

export function Modal({ title, subtitle, onClose, children, width = 560 }: ModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      className="fixed inset-0 m-auto max-h-none max-w-none bg-transparent p-4 text-inherit backdrop:bg-black/70"
      onCancel={onClose}
      onClick={onClose}
    >
      <div
        className="relative max-h-[82vh] rounded-lg border border-[color:var(--gov-border-strong)] bg-[var(--gov-bg-panel-strong)] shadow-[0_4px_12px_rgba(0,0,0,0.28)]"
        style={{ width, maxWidth: 'calc(100vw - 32px)' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[color:var(--gov-border)] px-4 py-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <h3 className="truncate text-sm font-semibold tracking-normal text-[var(--gov-text-primary)]">{title}</h3>
            {subtitle && <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--gov-text-muted)]">{subtitle}</span>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="gov-btn shrink-0 rounded-md p-1 text-[var(--gov-text-muted)] hover:bg-[rgba(120,175,235,0.16)] hover:text-[var(--gov-text-primary)]"
            aria-label="关闭"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div className="custom-scrollbar overflow-y-auto p-4" style={{ maxHeight: 'calc(82vh - 52px)' }}>
          {children}
        </div>
      </div>
    </dialog>
  );
}
