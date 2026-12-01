"use client";

import { useRef, useState, useEffect, useTransition } from "react";
import { useBlockDrag, useBlockResize } from "./use-block-drag";
import { useEditorStore } from "@manifest/db/stores/editor";
import { uploadImage } from "@/lib/actions/storage";
import type { ImageZoneBlock as TImageZoneBlock } from "@manifest/types";

const SUPABASE_URL = process.env["NEXT_PUBLIC_SUPABASE_URL"]!;
const BUCKET = "document-images";

function storageUrl(path: string) {
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;
}

type Props = {
  block: TImageZoneBlock;
  pageId: string;
  documentId: string;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  isSelected: boolean;
};

export function ImageZoneBlock({ block, pageId, documentId, canvasRef, isSelected }: Props) {
  const { updateBlock, removeBlock, setSelectedBlockId } = useEditorStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Live position & size during drag/resize (avoid store writes per frame)
  const [liveGeom, setLiveGeom] = useState({
    x: block.x, y: block.y, width: block.width, height: block.height,
  });

  useEffect(() => {
    setLiveGeom({ x: block.x, y: block.y, width: block.width, height: block.height });
  }, [block.x, block.y, block.width, block.height]);

  // Listen to canvas drag/resize events
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isSelected) return;

    function onDragMove(e: Event) {
      const { x, y } = (e as CustomEvent).detail;
      setLiveGeom((g) => ({ ...g, x, y }));
    }
    function onResizeMove(e: Event) {
      const { x, y, width, height } = (e as CustomEvent).detail;
      setLiveGeom({ x, y, width, height });
    }

    canvas.addEventListener("block-drag-move", onDragMove);
    canvas.addEventListener("block-resize-move", onResizeMove);
    return () => {
      canvas.removeEventListener("block-drag-move", onDragMove);
      canvas.removeEventListener("block-resize-move", onResizeMove);
    };
  }, [canvasRef, isSelected]);

  const { startDrag } = useBlockDrag(
    canvasRef,
    block.x,
    block.y,
    ({ x, y }) => {
      setLiveGeom((g) => ({ ...g, x, y }));
      updateBlock(pageId, block.id, { x, y });
    },
    block.width,   // clamp right edge
    block.height   // clamp bottom edge
  );

  const { startResize } = useBlockResize(
    canvasRef,
    { x: block.x, y: block.y, width: block.width, height: block.height },
    (updates) => {
      setLiveGeom(updates);
      updateBlock(pageId, block.id, updates);
    }
  );

  async function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    // Client-side size check for immediate feedback (server also validates)
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("Image must be under 10 MB");
      e.target.value = "";
      return;
    }

    const fd = new FormData();
    fd.append("file", file);
    fd.append("documentId", documentId);
    fd.append("pageId", pageId);
    // Pass old path so the server can delete it after the new upload succeeds
    if (block.storagePath) fd.append("replacePath", block.storagePath);

    startTransition(async () => {
      const result = await uploadImage(fd);
      if ("error" in result) {
        setUploadError(result.error);
      } else {
        updateBlock(pageId, block.id, {
          storagePath: result.path,
          imageUrl: result.imageUrl,
          imageWidth: result.imageWidth,
          imageHeight: result.imageHeight,
        });
      }
    });

    // Reset so same file can be re-picked
    e.target.value = "";
  }

  const imageUrl = block.imageUrl ?? (block.storagePath ? storageUrl(block.storagePath) : null);

  return (
    <div
      className="absolute group"
      style={{
        left: `${liveGeom.x}%`,
        top: `${liveGeom.y}%`,
        width: `${liveGeom.width}%`,
        height: `${liveGeom.height}%`,
        zIndex: isSelected ? 20 : 15,
      }}
      onClick={() => setSelectedBlockId(block.id)}
    >
      {/* Selection ring */}
      {isSelected && (
        <div
          className="absolute inset-0 rounded-sm pointer-events-none"
          style={{ boxShadow: "0 0 0 2px #D4A24C" }}
        />
      )}

      {/* ── Drag handle (top bar) ────────────────────────────────── */}
      <div
        className={[
          "absolute -top-6 left-0 h-6 flex items-center gap-1 px-1.5",
          "opacity-0 transition-opacity cursor-grab active:cursor-grabbing",
          isSelected ? "opacity-100" : "group-hover:opacity-100",
        ].join(" ")}
        onMouseDown={startDrag}
      >
        <DragDotsIcon />
        <span style={{ fontSize: 10, color: "#8A8275", userSelect: "none", fontFamily: "var(--font-mono)" }}>Image</span>
        <button
          style={{
            marginLeft:  4,
            color:       "#5C5648",
            background:  "none",
            border:      "none",
            cursor:      "pointer",
            fontSize:    11,
            lineHeight:  1,
            padding:     "0 2px",
            transition:  "color 0.1s",
          }}
          onMouseDown={(e) => { e.stopPropagation(); removeBlock(pageId, block.id); }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#C75A3A")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#5C5648")}
          title="Delete image zone (Delete)"
        >
          ✕
        </button>
      </div>

      {/* ── Image area ──────────────────────────────────────────── */}
      <div
        className="w-full h-full rounded-sm overflow-hidden relative"
        style={{
          border:     "1.5px dashed rgba(92,86,72,0.5)",
          background: imageUrl ? "transparent" : "rgba(26,22,18,0.6)",
        }}
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={block.alt ?? ""}
            className="w-full h-full object-cover"
            draggable={false}
          />
        ) : (
          <button
            className="w-full h-full flex flex-col items-center justify-center gap-2 transition-colors"
            style={{ color: "#5C5648", background: "none", border: "none", cursor: isPending ? "wait" : "pointer" }}
            onClick={() => fileInputRef.current?.click()}
            disabled={isPending}
            onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#8A8275")}
            onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#5C5648")}
          >
            {isPending ? (
              <UploadingSpinner />
            ) : (
              <>
                <ImagePlaceholderIcon />
                <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", letterSpacing: "0.06em" }}>
                  Click to add image
                </span>
              </>
            )}
          </button>
        )}

        {/* Replace image button (shown on hover when image is set) */}
        {imageUrl && isSelected && (
          <button
            className="absolute bottom-2 right-2 px-2 py-1 rounded transition-colors"
            style={{
              background: "rgba(20,17,15,0.75)",
              color:      "#C4BBA9",
              fontSize:   11,
              fontFamily: "var(--font-mono)",
              border:     "none",
              cursor:     "pointer",
            }}
            onClick={() => fileInputRef.current?.click()}
            onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "rgba(20,17,15,0.95)")}
            onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "rgba(20,17,15,0.75)")}
          >
            Replace
          </button>
        )}

        {uploadError && (
          <p
            className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded"
            style={{ fontSize: 10, color: "#C75A3A", background: "rgba(20,17,15,0.85)", fontFamily: "var(--font-mono)" }}
          >
            {uploadError}
          </p>
        )}
      </div>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFilePick}
      />

      {/* ── Resize handles (corners) ─────────────────────────────── */}
      {isSelected && (
        <>
          {(["nw", "ne", "sw", "se"] as const).map((corner) => (
            <ResizeHandle key={corner} corner={corner} onMouseDown={(e) => startResize(e, corner)} />
          ))}
        </>
      )}
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

const cornerStyles: Record<string, string> = {
  nw: "-top-1.5 -left-1.5 cursor-nw-resize",
  ne: "-top-1.5 -right-1.5 cursor-ne-resize",
  sw: "-bottom-1.5 -left-1.5 cursor-sw-resize",
  se: "-bottom-1.5 -right-1.5 cursor-se-resize",
};

function ResizeHandle({ corner, onMouseDown }: { corner: string; onMouseDown: (e: React.MouseEvent) => void }) {
  return (
    <div
      className={["absolute w-3 h-3 rounded-sm", cornerStyles[corner]].join(" ")}
      style={{ background: "#D4A24C", border: "2px solid #14110F" }}
      onMouseDown={onMouseDown}
    />
  );
}

function DragDotsIcon() {
  return (
    <svg width="10" height="14" viewBox="0 0 10 14" fill="none">
      {[0, 4].map((cx) =>
        [2, 6, 10].map((cy) => (
          <circle key={`${cx}-${cy}`} cx={cx + 2} cy={cy} r={1} fill="#6B6B6B" />
        ))
      )}
    </svg>
  );
}

function ImagePlaceholderIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
      <rect x="3" y="3" width="22" height="22" rx="3" stroke="currentColor" strokeWidth="1.5"/>
      <circle cx="10" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M3 19l6-6 4 4 3-3 9 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

function UploadingSpinner() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="animate-spin">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="2" strokeDasharray="22 22" strokeLinecap="round"/>
    </svg>
  );
}
