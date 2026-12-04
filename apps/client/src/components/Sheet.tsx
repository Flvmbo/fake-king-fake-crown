import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

/** A modal sheet: slides up from the bottom on phones, a centred panel on wide screens. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose?.();
      }}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <h2>{title}</h2>
          {onClose && (
            <button className="btn-icon" onClick={onClose} aria-label="Close">
              ×
            </button>
          )}
        </header>
        {children}
      </div>
    </dialog>
  );
}
