import { create } from "zustand";
import { persist } from "zustand/middleware";

// Design-token-aligned paper tones (matches ReaderShell TONE_CONFIG)
export type PaperTone = "cream" | "sepia" | "paper" | "night" | "truedark";

// Typography presets (matches DB enum)
export type ReaderTypography = "novel" | "journal" | "magazine";

type ReaderState = {
  paperTone:   PaperTone;
  typography:  ReaderTypography;
  fontSize:    number;  // 12–28
  currentPage: number;

  setPaperTone:   (tone: PaperTone) => void;
  setTypography:  (t: ReaderTypography) => void;
  setFontSize:    (size: number) => void;
  setCurrentPage: (page: number) => void;
};

export const useReaderStore = create<ReaderState>()(
  persist(
    (set) => ({
      paperTone:   "sepia",
      typography:  "novel",
      fontSize:    18,
      currentPage: 0,

      setPaperTone:   (paperTone)   => set({ paperTone }),
      setTypography:  (typography)  => set({ typography }),
      setFontSize:    (fontSize)    => set({ fontSize: Math.min(28, Math.max(12, fontSize)) }),
      setCurrentPage: (currentPage) => set({ currentPage }),
    }),
    {
      name: "manifest-reader-prefs",
      partialize: (s) => ({
        paperTone:  s.paperTone,
        typography: s.typography,
        fontSize:   s.fontSize,
      }),
    }
  )
);
