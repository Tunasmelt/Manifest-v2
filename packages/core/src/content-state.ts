import type { ContentState } from '@manifest/types';

export type TransitionResult = { ok: true } | { ok: false; reason: string };

const allowedTransitions: Record<ContentState, readonly ContentState[]> = {
  private: ['draft'],
  draft: ['private', 'public'],
  public: ['draft'],
};

export function canTransition(from: ContentState, to: ContentState): TransitionResult {
  return allowedTransitions[from].includes(to)
    ? { ok: true }
    : { ok: false, reason: 'This content state change is unavailable.' };
}

export function canSchedule(state: ContentState, at: Date, now: Date): TransitionResult {
  if (state !== 'draft') return { ok: false, reason: 'Only drafts can be scheduled.' };
  return at.getTime() > now.getTime()
    ? { ok: true }
    : { ok: false, reason: 'Pick a time in the future.' };
}
