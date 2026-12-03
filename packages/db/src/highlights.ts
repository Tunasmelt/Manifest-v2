import { httpsCallable, type Functions } from "firebase/functions";
import type { HighlightColor, HighlightInput, ReaderHighlight } from "@manifest/types";
import { DbError } from "./errors";

export interface ReaderHighlightRow {
  id: string;
  user_id: string;
  document_id: string;
  page_id: string;
  start_offset: number;
  end_offset: number;
  selected_text: string;
  color: HighlightColor;
  created_at: string;
  block_id?: string;
  unanchored?: boolean;
}

export function readerHighlightRow(highlight: ReaderHighlight): ReaderHighlightRow {
  return {
    id: highlight.id,
    user_id: highlight.userId,
    document_id: highlight.documentId,
    page_id: highlight.pageId,
    ...(highlight.blockId && { block_id: highlight.blockId }),
    start_offset: highlight.anchor?.startOffset ?? highlight.startOffset,
    end_offset: highlight.anchor?.endOffset ?? highlight.endOffset,
    selected_text: highlight.quote ?? "",
    color: highlight.color,
    created_at: highlight.createdAt,
    unanchored: !highlight.anchor,
  };
}

export type ReaderActivity =
  | { kind: "state"; documentId: string }
  | ({ kind: "highlight" } & HighlightInput)
  | { kind: "colour"; documentId: string; highlightId: string; color: HighlightColor }
  | { kind: "remove"; documentId: string; highlightId: string }
  | { kind: "bookmark"; documentId: string; bookmarked: boolean }
  | { kind: "progress"; documentId: string; pageNumber: number };

type ActivityResults = {
  state: { highlights: ReaderHighlight[]; pageNumber: number | null; bookmarked: boolean };
  highlight: ReaderHighlight;
  colour: null;
  remove: null;
  bookmark: { bookmarked: boolean; bookmarkCount: number };
  progress: null;
};

export async function sendReaderActivity<C extends ReaderActivity>(functions: Functions, command: C): Promise<ActivityResults[C["kind"]]> {
  try {
    return (await httpsCallable<C, ActivityResults[C["kind"]]>(functions, "readerActivity")(command)).data;
  } catch (error) {
    throw DbError.from(error);
  }
}
