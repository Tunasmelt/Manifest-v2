"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { PHOTO_DRAG_TYPE, imageSrc } from "@manifest/editor";
import type { TrayPhoto } from "@manifest/types";
import type { FlowSession } from "./FlowEditor";

// FEAT-046 REQ-156: the owner's photo tray. Photos are listed in upload order (five at most); a photo is placed by
// dragging it onto a page or with Insert at the caret, and only a photo that is not placed can be removed.

const MAX_PHOTOS = 5;

export function PhotoTray({ documentId, session }: { documentId: string; session: FlowSession }) {
  const { actions } = session;
  const [photos, setPhotos] = useState<TrayPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  const placed = session.placedPaths();

  const refresh = useCallback(async () => {
    const result = await actions.trayList(documentId).catch(() => ({ photos: undefined, error: "Couldn't load the photo tray." }));
    if (result.photos) setPhotos(result.photos);
    else if (result.error) setError(result.error);
  }, [actions, documentId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    try { input.value = ""; } catch { /* some inputs refuse a reset */ }
    if (!file) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("documentId", documentId);
    form.set("file", file);
    const result = await actions.trayUpload(form).catch(() => ({ error: "Couldn't upload the photo." }));
    if ("error" in result && result.error) setError(result.error);
    await refresh();
    setBusy(false);
  }

  async function remove(storagePath: string) {
    setError(null);
    const result = await actions.trayRemove(documentId, storagePath).catch(() => ({ error: "Couldn't remove the photo." }));
    if (result.error) setError(result.error);
    await refresh();
  }

  return (
    <aside aria-label="Photo tray" style={{ width: 200, flexShrink: 0, padding: 12, borderLeft: "1px solid #332C25", color: "#F2EDE3", fontSize: 12, overflowY: "auto" }}>
      <label style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
        <span>Add photo ({photos.length}/{MAX_PHOTOS})</span>
        <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" disabled={busy || photos.length >= MAX_PHOTOS} onChange={upload} />
      </label>
      {error && <p role="alert" style={{ color: "#E8A08A", margin: "0 0 8px" }}>{error}</p>}
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        {photos.map((photo) => {
          const isPlaced = placed.has(photo.storagePath);
          return (
            <li key={photo.storagePath} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => session.insertPhoto(photo.storagePath)}>Insert</button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageSrc(photo.storagePath)}
                alt=""
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(PHOTO_DRAG_TYPE, photo.storagePath);
                  event.dataTransfer.effectAllowed = "copy";
                }}
                style={{ width: "100%", borderRadius: 4, cursor: "grab" }}
              />
              {isPlaced && <span title="Placed on a page">Placed</span>}
              <button type="button" aria-label="Remove photo" disabled={isPlaced} onClick={() => void remove(photo.storagePath)}>Remove</button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
