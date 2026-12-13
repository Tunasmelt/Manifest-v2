"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { duration, feedback } from "@manifest/config/interaction";

export type ToastTone = "neutral" | "success" | "danger";
type ToastAction = { label: string; onAction: () => void };
type ToastItem = { id: number; message: string; tone: ToastTone; action?: ToastAction; persist: boolean };

// Module-level store: call toast() from anywhere, render <Toaster /> once.
let current: ToastItem | null = null;
let nextId = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/**
 * Shows one toast, replacing any current one. Errors stay until dismissed;
 * toasts with an action (Undo, Retry) stay longer than plain ones.
 */
export function toast(message: string, options: { tone?: ToastTone; action?: ToastAction } = {}): number {
  const tone = options.tone ?? "neutral";
  nextId += 1;
  current = { id: nextId, message, tone, ...(options.action ? { action: options.action } : {}), persist: tone === "danger" && !feedback.errorAutoDismiss };
  emit();
  return nextId;
}

export function dismissToast(id?: number) {
  if (current && (id === undefined || current.id === id)) {
    current = null;
    emit();
  }
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

const dot: Record<ToastTone, string> = { neutral: "#d4a24c", success: "#7a9472", danger: "#e08263" };

export function Toaster() {
  const item = useSyncExternalStore(subscribe, () => current, () => null);
  const [shown, setShown] = useState<ToastItem | null>(null);
  const [leaving, setLeaving] = useState(false);
  const remaining = useRef(0);

  // Keep the leaving toast on screen until its exit finishes.
  useEffect(() => {
    if (item) {
      setShown(item);
      setLeaving(false);
      remaining.current = item.action ? feedback.toastWithActionMs : feedback.toastMs;
      return;
    }
    if (!shown) return;
    setLeaving(true);
    const t = setTimeout(() => setShown(null), duration.exit);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);

  // Auto-dismiss; the timer pauses while the tab is hidden or the pointer rests on the toast.
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!item || item.persist || paused) return;
    let hidden = document.visibilityState === "hidden";
    let started = Date.now();
    let timer = hidden ? undefined : setTimeout(() => dismissToast(item.id), remaining.current);
    const onVisibility = () => {
      const nowHidden = document.visibilityState === "hidden";
      if (nowHidden === hidden) return;
      hidden = nowHidden;
      if (hidden) {
        clearTimeout(timer);
        remaining.current -= Date.now() - started;
      } else {
        started = Date.now();
        timer = setTimeout(() => dismissToast(item.id), Math.max(0, remaining.current));
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      if (!hidden) remaining.current -= Date.now() - started;
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [item, paused]);

  return (
    <div aria-live="polite" aria-atomic="true" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      {shown ? (
        <div
          key={shown.id}
          role={shown.tone === "danger" ? "alert" : "status"}
          data-leaving={leaving || undefined}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          className="mf-toast pointer-events-auto flex max-w-md items-center gap-3 rounded-[14px] border border-[#4a4136] bg-ink3 py-3 pl-4 pr-2 text-[15px] text-paper shadow-[0_6px_14px_rgba(0,0,0,0.28)]"
        >
          <span aria-hidden className="h-2 w-2 flex-none rounded-full" style={{ backgroundColor: dot[shown.tone] }} />
          <span className="flex-1">{shown.message}</span>
          {shown.action ? (
            <button
              type="button"
              className="mf-press mf-press-sm min-h-9 rounded-[10px] px-3 text-[13px] font-medium text-gold hover:bg-ink4"
              onClick={() => {
                shown.action?.onAction();
                dismissToast(shown.id);
              }}
            >
              {shown.action.label}
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Dismiss"
            className="mf-press mf-press-sm grid min-h-9 min-w-9 place-items-center rounded-[10px] text-paper-dim hover:bg-ink4"
            onClick={() => dismissToast(shown.id)}
          >
            ×
          </button>
        </div>
      ) : null}
    </div>
  );
}
