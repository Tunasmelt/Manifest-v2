"use client";

import { useCallback, useRef, useEffect } from "react";

type DragResult = { x: number; y: number };
type OnDragEnd = (result: DragResult) => void;

/**
 * Returns a `startDrag` handler for an absolutely-positioned block on the canvas.
 * Coordinates are expressed as % of the canvas container dimensions.
 *
 * Edge-cases handled:
 * - Listeners are always cleaned up even if the component unmounts mid-drag.
 * - Clamping accounts for block width / height so the block cannot be dragged
 *   partially off the right or bottom canvas edge.
 */
export function useBlockDrag(
  canvasRef: React.RefObject<HTMLDivElement | null>,
  currentX: number,
  currentY: number,
  onDragEnd: OnDragEnd,
  blockWidth = 0,   // % — used for right-edge clamping
  blockHeight = 0,  // % — used for bottom-edge clamping
  disabled = false
) {
  const startPosRef = useRef<{ mouseX: number; mouseY: number; blockX: number; blockY: number } | null>(null);
  const currentRef = useRef<DragResult>({ x: currentX, y: currentY });
  const activeListenersRef = useRef<{ move: (e: MouseEvent) => void; up: (e: MouseEvent) => void } | null>(null);

  // Keep currentRef in sync
  currentRef.current = { x: currentX, y: currentY };

  // Clean up if the component unmounts while a drag is in progress
  useEffect(() => {
    return () => {
      if (activeListenersRef.current) {
        window.removeEventListener("mousemove", activeListenersRef.current.move);
        window.removeEventListener("mouseup", activeListenersRef.current.up);
        activeListenersRef.current = null;
      }
    };
  }, []);

  const clampX = useCallback((x: number) => Math.max(0, Math.min(100 - blockWidth, x)), [blockWidth]);
  const clampY = useCallback((y: number) => Math.max(0, Math.min(100 - blockHeight, y)), [blockHeight]);

  const startDrag = useCallback(
    (e: React.MouseEvent) => {
      if (disabled) return;
      e.preventDefault();
      e.stopPropagation();

      startPosRef.current = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        blockX: currentRef.current.x,
        blockY: currentRef.current.y,
      };

      const canvas = canvasRef.current;
      if (!canvas) return;

      function onMouseMove(ev: MouseEvent) {
        const start = startPosRef.current;
        const c = canvasRef.current;
        if (!start || !c) return;

        const rect = c.getBoundingClientRect();
        const dxPct = ((ev.clientX - start.mouseX) / rect.width) * 100;
        const dyPct = ((ev.clientY - start.mouseY) / rect.height) * 100;

        const newX = clampX(start.blockX + dxPct);
        const newY = clampY(start.blockY + dyPct);

        c.dispatchEvent(
          new CustomEvent("block-drag-move", {
            detail: { x: newX, y: newY },
            bubbles: false,
          })
        );
      }

      function onMouseUp(ev: MouseEvent) {
        const start = startPosRef.current;
        const c = canvasRef.current;
        startPosRef.current = null;
        activeListenersRef.current = null;

        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);

        if (!start || !c) return;

        const rect = c.getBoundingClientRect();
        const dxPct = ((ev.clientX - start.mouseX) / rect.width) * 100;
        const dyPct = ((ev.clientY - start.mouseY) / rect.height) * 100;

        onDragEnd({
          x: clampX(start.blockX + dxPct),
          y: clampY(start.blockY + dyPct),
        });
      }

      activeListenersRef.current = { move: onMouseMove, up: onMouseUp };
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [canvasRef, disabled, onDragEnd, clampX, clampY]
  );

  return { startDrag };
}

/**
 * Hook for resizing a block (image zone) via corner handles.
 * Returns a `startResize(e, corner)` handler.
 */
export function useBlockResize(
  canvasRef: React.RefObject<HTMLDivElement | null>,
  block: { x: number; y: number; width: number; height: number },
  onResizeEnd: (updates: { x: number; y: number; width: number; height: number }) => void
) {
  type Corner = "se" | "sw" | "ne" | "nw";

  const activeListenersRef = useRef<{ move: (e: MouseEvent) => void; up: (e: MouseEvent) => void } | null>(null);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (activeListenersRef.current) {
        window.removeEventListener("mousemove", activeListenersRef.current.move);
        window.removeEventListener("mouseup", activeListenersRef.current.up);
        activeListenersRef.current = null;
      }
    };
  }, []);

  const startResize = useCallback(
    (e: React.MouseEvent, corner: Corner) => {
      e.preventDefault();
      e.stopPropagation();

      const startMouse = { x: e.clientX, y: e.clientY };
      const startBlock = { ...block };
      const MIN = 5; // minimum block dimension in %

      function computeGeom(ev: MouseEvent) {
        const c = canvasRef.current;
        if (!c) return startBlock;
        const rect = c.getBoundingClientRect();
        const dxPct = ((ev.clientX - startMouse.x) / rect.width) * 100;
        const dyPct = ((ev.clientY - startMouse.y) / rect.height) * 100;

        let { x, y, width, height } = startBlock;

        if (corner === "se") {
          width  = Math.max(MIN, width  + dxPct);
          height = Math.max(MIN, height + dyPct);
        } else if (corner === "sw") {
          const newX = Math.max(0, x + dxPct);
          width  = Math.max(MIN, width - (newX - x));
          x      = newX;
          height = Math.max(MIN, height + dyPct);
        } else if (corner === "ne") {
          const newY = Math.max(0, y + dyPct);
          height = Math.max(MIN, height - (newY - y));
          y      = newY;
          width  = Math.max(MIN, width + dxPct);
        } else { // nw
          const newX = Math.max(0, x + dxPct);
          const newY = Math.max(0, y + dyPct);
          width  = Math.max(MIN, width  - (newX - x));
          height = Math.max(MIN, height - (newY - y));
          x = newX;
          y = newY;
        }

        // Clamp to canvas right/bottom edges
        width  = Math.min(width,  100 - x);
        height = Math.min(height, 100 - y);

        return { x, y, width, height };
      }

      function onMouseMove(ev: MouseEvent) {
        const geom = computeGeom(ev);
        canvasRef.current?.dispatchEvent(
          new CustomEvent("block-resize-move", { detail: geom, bubbles: false })
        );
      }

      function onMouseUp(ev: MouseEvent) {
        activeListenersRef.current = null;
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
        onResizeEnd(computeGeom(ev));
      }

      activeListenersRef.current = { move: onMouseMove, up: onMouseUp };
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [canvasRef, block, onResizeEnd]
  );

  return { startResize };
}
