'use client';

import React, { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/lib/api-client';
import type { PopupRecord } from '@/types';
import { Button } from '@/components/ui/Button';

function shouldShowPopup(popup: PopupRecord): boolean {
  if (typeof window === 'undefined') return false;
  const key = `viba_popup_${popup.popup_id}`;
  if (popup.display_frequency === 'always') return true;
  if (popup.display_frequency === 'once_per_session') {
    return !window.sessionStorage.getItem(key);
  }
  if (popup.display_frequency === 'once_ever') {
    return !window.localStorage.getItem(key);
  }
  if (popup.display_frequency === 'once_per_day') {
    const last = window.localStorage.getItem(key);
    const today = new Date().toISOString().slice(0, 10);
    return last !== today;
  }
  return true;
}

function markPopupDismissed(popup: PopupRecord): void {
  if (typeof window === 'undefined') return;
  const key = `viba_popup_${popup.popup_id}`;
  if (popup.display_frequency === 'once_per_session') {
    window.sessionStorage.setItem(key, '1');
  } else if (popup.display_frequency === 'once_ever') {
    window.localStorage.setItem(key, '1');
  } else if (popup.display_frequency === 'once_per_day') {
    window.localStorage.setItem(key, new Date().toISOString().slice(0, 10));
  }
}

const APPEARANCE_CLASSES: Record<string, string> = {
  standard: 'border-surface-border bg-white text-ink',
  highlight: 'border-teal bg-white text-ink ring-2 ring-teal/20',
  warning: 'border-amber-300 bg-amber-50 text-amber-950',
  minimal: 'border-surface-border bg-surface-muted text-ink',
};

export function CustomerPopupHost() {
  const { user, role, loading } = useAuth();
  const isAdmin = Boolean(user && (role === 'admin' || role === 'super_admin'));
  const [activePopup, setActivePopup] = useState<PopupRecord | null>(null);

  useEffect(() => {
    if (loading || isAdmin) {
      setActivePopup(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = user ? await user.getIdToken() : undefined;
        const list = await apiClient.popups.getActive(token);
        if (cancelled) return;
        // Identity Document Upload is triggered on demand inside Profile; show announcement/info popups automatically
        const next = list.find(
          (p) => p.category !== 'identity_document_upload' && shouldShowPopup(p)
        );
        setActivePopup(next || null);
      } catch {
        // Non-blocking
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, loading, user]);

  if (isAdmin || !activePopup) return null;

  const dismiss = () => {
    markPopupDismissed(activePopup);
    setActivePopup(null);
  };

  const cardStyle = APPEARANCE_CLASSES[activePopup.appearance] || APPEARANCE_CLASSES.standard;

  if (activePopup.display_position === 'top_banner') {
    return (
      <div className={`border-b px-4 py-2.5 text-xs ${cardStyle}`}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 shrink-0 text-teal" />
            <p>
              <strong className="font-semibold">{activePopup.title}:</strong>{' '}
              {activePopup.description || activePopup.content}
            </p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss notice"
            className="rounded p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  if (activePopup.display_position === 'bottom_right') {
    return (
      <div className={`fixed bottom-4 right-4 z-50 w-[92vw] max-w-sm rounded-xl border p-4 shadow-xl ${cardStyle}`}>
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-bold text-navy">{activePopup.title}</h3>
          <button type="button" onClick={dismiss} aria-label="Close" className="rounded p-1 hover:bg-black/5">
            <X className="h-4 w-4" />
          </button>
        </div>
        {activePopup.banner_url && (
          <img
            src={activePopup.banner_url}
            alt={activePopup.title}
            className="mt-2 max-h-32 w-full rounded-lg object-cover"
          />
        )}
        {activePopup.description && <p className="mt-1.5 text-xs text-ink-muted">{activePopup.description}</p>}
        {activePopup.content && <p className="mt-1.5 text-xs">{activePopup.content}</p>}
        <div className="mt-3 flex justify-end">
          <Button size="sm" onClick={dismiss}>
            Got it
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy/55 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className={`w-full max-w-lg rounded-xl border p-5 shadow-2xl ${cardStyle}`}>
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-bold text-navy">{activePopup.title}</h3>
          <button type="button" onClick={dismiss} aria-label="Close popup" className="rounded p-1 hover:bg-black/5">
            <X className="h-4 w-4" />
          </button>
        </div>
        {activePopup.banner_url && (
          <img
            src={activePopup.banner_url}
            alt={activePopup.title}
            className="mt-3 max-h-48 w-full rounded-lg object-cover"
          />
        )}
        {activePopup.description && <p className="mt-2 text-xs font-medium text-ink-muted">{activePopup.description}</p>}
        {activePopup.content && <p className="mt-2 whitespace-pre-line text-xs">{activePopup.content}</p>}
        <div className="mt-4 flex justify-end">
          <Button size="sm" onClick={dismiss}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
