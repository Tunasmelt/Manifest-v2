import { getUser } from "@/lib/supabase/server";

// ── Rate limiter ───────────────────────────────────────────────────────────────
// Simple in-process sliding-window limiter: max 10 requests per user per minute.
// Resets automatically as the window slides — no external dependency needed.
// For multi-instance deployments, replace with Redis (Upstash is a good fit).

const RATE_LIMIT_MAX      = 10;        // requests per window
const RATE_LIMIT_WINDOW   = 60_000;    // 1 minute in ms

// Map<userId, timestamp[]>
const requestLog = new Map<string, number[]>();

function checkRateLimit(userId: string): { allowed: boolean; retryAfter: number } {
  const now       = Date.now();
  const cutoff    = now - RATE_LIMIT_WINDOW;
  const history   = (requestLog.get(userId) ?? []).filter((t) => t > cutoff);

  if (history.length >= RATE_LIMIT_MAX) {
    // Oldest request in window — retry once it ages out
    const retryAfter = Math.ceil(((history[0] ?? now) + RATE_LIMIT_WINDOW - now) / 1000);
    return { allowed: false, retryAfter };
  }

  history.push(now);
  requestLog.set(userId, history);
  return { allowed: true, retryAfter: 0 };
}

// ── Prompts ────────────────────────────────────────────────────────────────────

const SYSTEM_PROMPTS: Record<string, string> = {
  improve:  "You are a literary editor. Improve the given text's clarity, rhythm, and word choice. Return only the improved text, no commentary.",
  continue: "You are a creative writer. Continue the story naturally from where the given text ends. Write one or two paragraphs. Return only the continuation.",
  grammar:  "You are a proofreader. Fix all grammar, punctuation, and spelling errors in the given text without changing its voice or style. Return only the corrected text.",
  title:    "You are a title writer. Suggest exactly three creative, evocative titles for the given text. Format as a numbered list 1. 2. 3. with nothing else.",
  shorter:  "You are an editor. Rewrite the given text to be more concise — roughly half the length — without losing any key meaning. Return only the shorter version.",
  rephrase: "You are a writer. Rephrase the given text in a fresh, distinctive way, keeping the same meaning but with entirely different wording. Return only the rephrased text.",
};

// ── Handler ────────────────────────────────────────────────────────────────────

export async function POST(request: Request): Promise<Response> {
  // Require authentication — don't expose the API key to anonymous users
  const user = await getUser();
  if (!user) {
    return Response.json({ error: "Not authenticated" }, { status: 401 });
  }

  // Per-user rate limit
  const { allowed, retryAfter } = checkRateLimit(user.id);
  if (!allowed) {
    return Response.json(
      { error: `Rate limit exceeded. Try again in ${retryAfter}s.` },
      {
        status: 429,
        headers: {
          "Retry-After":       String(retryAfter),
          "X-RateLimit-Limit": String(RATE_LIMIT_MAX),
          "X-RateLimit-Reset": String(Math.ceil((Date.now() + retryAfter * 1000) / 1000)),
        },
      }
    );
  }

  let action: string, content: string;
  try {
    const body = await request.json() as { action?: string; content?: string };
    action  = (body.action  ?? "improve").trim();
    content = (body.content ?? "").trim();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (!content) {
    return Response.json({ error: "No content provided" }, { status: 400 });
  }

  // Enforce a max content length to limit LLM token consumption
  if (content.length > 8_000) {
    return Response.json({ error: "Content too long (max 8 000 characters)." }, { status: 413 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "ANTHROPIC_API_KEY is not configured" }, { status: 503 });
  }

  const systemPrompt = SYSTEM_PROMPTS[action] ?? SYSTEM_PROMPTS.improve!;

  const anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key":         apiKey,
      "anthropic-version": "2023-06-01",
      "content-type":      "application/json",
    },
    body: JSON.stringify({
      model:      "claude-haiku-4-5-20251001",
      max_tokens: 600,
      system:     systemPrompt,
      messages:   [{ role: "user", content }],
    }),
  });

  if (!anthropicRes.ok) {
    const err = await anthropicRes.json().catch(() => ({})) as { error?: { message?: string } };
    return Response.json(
      { error: err.error?.message ?? `Anthropic API error ${anthropicRes.status}` },
      { status: 502 }
    );
  }

  const data = await anthropicRes.json() as {
    content?: { type: string; text: string }[];
  };

  const text = data.content?.find((c) => c.type === "text")?.text ?? "";
  return Response.json({ text });
}
