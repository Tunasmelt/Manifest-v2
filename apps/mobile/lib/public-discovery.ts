import type { CollectionSummary, DiscoveredCollection, DiscoveredDocument, DiscoveredProfile, DiscoveryCommand, DiscoveryCursor, DiscoveryResults } from "@manifest/db/explore";
import { DbError } from "@manifest/db";

export type DiscoverySend = <C extends DiscoveryCommand>(command: C) => Promise<DiscoveryResults[C["kind"]]>;
type Status = "loading" | "ready" | "error";
export interface MobileAuthorSnapshot {
  status: Status; profile: DiscoveredProfile | null; documents: DiscoveredDocument[];
  nextCursor: DiscoveryCursor | null; busy: boolean; error?: string; pageError?: string; followError?: string;
}
export interface MobileAuthorController {
  snapshot(): MobileAuthorSnapshot;
  load(): Promise<boolean>;
  loadMore(): Promise<boolean>;
  setFollowing(following: boolean): Promise<boolean>;
}
export function createMobileAuthorController(target: { username: string } | { ownerId: string }, viewerUid: string | null, send: DiscoverySend, pageSize = 20): MobileAuthorController {
  const state: MobileAuthorSnapshot = { status: "loading", profile: null, documents: [], nextCursor: null, busy: false };
  async function run(kind: "load" | "page" | "follow", action: () => Promise<void>) {
    if (state.busy) return false;
    state.busy = true;
    const field = kind === "load" ? "error" : kind === "page" ? "pageError" : "followError";
    delete state[field];
    if (kind === "load") { state.status = "loading"; delete state.pageError; delete state.followError; }
    try { await action(); return true; }
    catch (failure) {
      state[field] = failure instanceof DbError ? failure.message : "Couldn't load the latest author information. Try again.";
      if (kind === "load") state.status = "error";
      return false;
    } finally { state.busy = false; }
  }
  return {
    snapshot: () => ({ ...state, profile: state.profile && { ...state.profile, profile: { ...state.profile.profile } },
      documents: state.documents.map(copyDocument), nextCursor: state.nextCursor && { ...state.nextCursor } }),
    load: () => run("load", async () => {
      let username: string;
      if ("username" in target) username = target.username.trim();
      else {
        const found = await send({ kind: "explore", ownerId: target.ownerId, pageSize: 1 });
        const first = found.items[0];
        if (!first || first.ownerId !== target.ownerId || !first.authorSummary.username) throw new DbError("Public author unavailable.", "not-found");
        username = first.authorSummary.username;
      }
      const profile = await send({ kind: "profile", username });
      if ("ownerId" in target && profile.profile.id !== target.ownerId) throw new DbError("Public author unavailable.", "not-found");
      const page = await send({ kind: "explore", ownerId: profile.profile.id, pageSize });
      state.profile = profile; state.documents = page.items; state.nextCursor = page.nextCursor; state.status = "ready";
    }),
    loadMore: async () => {
      if (!state.profile || !state.nextCursor || state.status !== "ready") return false;
      return run("page", async () => {
        const page = await send({ kind: "explore", ownerId: state.profile!.profile.id, pageSize, cursor: state.nextCursor });
        const ids = new Set(state.documents.map(document => document.id));
        state.documents = [...state.documents, ...page.items.filter(document => !ids.has(document.id))];
        state.nextCursor = page.nextCursor;
      });
    },
    setFollowing: following => run("follow", async () => {
      const profile = state.profile;
      if (!viewerUid) throw new DbError("Sign in to follow authors.", "forbidden");
      if (!profile || profile.following === null) throw new DbError("Refresh the author's follow status before changing it.", "forbidden");
      if (profile.profile.id === viewerUid) throw new DbError("You cannot follow yourself.", "invalid");
      const result = await send({ kind: "follow", targetUid: profile.profile.id, following });
      state.profile = { ...profile, following: result.following, followerCount: result.followerCount };
    }),
  };
}

function copyDocument(document: DiscoveredDocument): DiscoveredDocument {
  return { ...document, authorSummary: { ...document.authorSummary } };
}
export interface MobileFollowingSnapshot { status: Status; documents: DiscoveredDocument[]; busy: boolean; error?: string }
export interface MobileFollowingController { snapshot(): MobileFollowingSnapshot; load(): Promise<boolean> }
export function createMobileFollowingController(viewerUid: string | null, send: DiscoverySend, pageSize = 20): MobileFollowingController {
  const state: MobileFollowingSnapshot = { status: "loading", documents: [], busy: false };
  return {
    snapshot: () => ({ ...state, documents: state.documents.map(copyDocument) }),
    load: async () => {
      if (state.busy) return false;
      state.busy = true; state.status = "loading"; delete state.error;
      try {
        if (!viewerUid) throw new DbError("Sign in to see Following.", "forbidden");
        state.documents = await send({ kind: "followingFeed", pageSize });
        state.status = "ready";
        return true;
      } catch (failure) {
        state.status = "error";
        state.error = failure instanceof DbError ? failure.message : "Couldn't refresh Following. Try again.";
        return false;
      } finally { state.busy = false; }
    },
  };
}
export interface MobileCollectionSnapshot { status: Status; collections: CollectionSummary[]; collection: DiscoveredCollection | null; busy: boolean; error?: string }
export interface MobileCollectionController { snapshot(): MobileCollectionSnapshot; load(): Promise<boolean> }
export function createMobileCollectionController(slug: string | null, send: DiscoverySend): MobileCollectionController {
  const state: MobileCollectionSnapshot = { status: "loading", collections: [], collection: null, busy: false };
  return {
    snapshot: () => ({ ...state, collections: state.collections.map(collection => ({ ...collection })),
      collection: state.collection && { ...state.collection, entries: state.collection.entries.map(entry => ({ ...entry, document: copyDocument(entry.document) })) } }),
    load: async () => {
      if (state.busy) return false;
      state.busy = true; state.status = "loading"; delete state.error;
      try {
        if (slug === null) state.collections = await send({ kind: "collections" });
        else state.collection = await send({ kind: "collection", slug });
        state.status = "ready";
        return true;
      } catch (failure) {
        state.status = "error";
        state.error = failure instanceof DbError ? failure.message : "Couldn't load collections. Try again.";
        return false;
      } finally { state.busy = false; }
    },
  };
}
