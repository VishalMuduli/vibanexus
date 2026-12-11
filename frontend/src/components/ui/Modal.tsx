'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Modal({ open, onClose, title, children, footer }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    >
      <div className="w-full max-w-lg rounded-lg border border-surface-border bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-surface-border px-5 py-4">
          <h3 className="text-base font-semibold text-navy">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-md p-1 text-ink-muted hover:bg-surface-muted hover:text-navy"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 text-sm text-ink">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-surface-border bg-surface-muted px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
