// FEAT-004 mobile client for Neon Auth (ADR-008). Talks to Neon Auth with fetch (no SDK: @neon/auth
// has no Expo plugin and Managed Auth has no bearer support). Every request goes to the Auth URL with
// `credentials: "omit"` and the trusted web Origin. The signed session cookie from `set-cookie` is kept
// in the secure store and sent back as a Cookie header.

import { createGoogleSignIn } from "./google-auth";

export const SESSION_COOKIE = "__Secure-neon-auth.session_token";
const COOKIE_KEY = "neon_auth_session_cookie";
const TOKEN_MARGIN_MS = 60_000;

export interface SecureStoreLike {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export interface NeonAuthOptions {
  baseUrl: string;
  origin: string;
  store: SecureStoreLike;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  now?: () => number;
}

export interface SessionUser {
  id: string;
  email: string | null;
  name?: string | null;
}

/** An error Neon Auth returned: `code` and `message` from its JSON body, `status` from the response. */
export class NeonAuthError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "NeonAuthError";
  }
}

// Copied from apps/web/lib/auth/errors.ts (mobile may not import web). Codes win over the message.
function strings(value: unknown, key: "code" | "message"): string[] {
  if (typeof value !== "object" || value === null) return [];
  const found: string[] = [];
  const direct = (value as Record<string, unknown>)[key];
  if (typeof direct === "string" && direct) found.push(direct);
  const nested = (value as { error?: unknown }).error;
  if (typeof nested === "object" && nested !== null) {
    const inner = (nested as Record<string, unknown>)[key];
    if (typeof inner === "string" && inner) found.push(inner);
  }
  return found;
}

export function authErrorText(failure: unknown, fallback: string): string {
  const codes = strings(failure, "code").map((code) => code.toUpperCase());
  if (codes.some((code) => code === "INVALID_EMAIL_OR_PASSWORD" || code === "INVALID_CREDENTIALS")) {
    return "Wrong email or password.";
  }
  if (codes.some((code) => code.startsWith("USER_ALREADY_EXISTS"))) return "An account with this email already exists.";
  return strings(failure, "message")[0] ?? fallback;
}

/** The `name=value` pair of the signed session cookie in a (possibly joined) set-cookie header. */
export function sessionCookieFrom(setCookie: string | null): string | null {
  if (!setCookie) return null;
  const match = /(?:^|[,;]\s*)__Secure-neon-auth\.session_token=([^;,\s]*)/.exec(setCookie);
  return match && match[1] ? `${SESSION_COOKIE}=${match[1]}` : null;
}

function expiryOf(token: string): number | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    // base64url → Latin-1 text without atob (not typed in React Native); enough to read `exp`.
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let bits = 0;
    let count = 0;
    let text = "";
    for (const char of payload.replace(/=+$/, "")) {
      const value = alphabet.indexOf(char);
      if (value < 0) return null;
      bits = (bits << 6) | value;
      count += 6;
      if (count >= 8) {
        count -= 8;
        text += String.fromCharCode((bits >> count) & 0xff);
      }
    }
    const exp = (JSON.parse(text) as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function createNeonAuth(options: NeonAuthOptions) {
  const base = options.baseUrl.replace(/\/+$/, "");
  const send = options.fetch ?? ((url: string, init?: RequestInit) => fetch(url, init));
  const now = options.now ?? Date.now;
  let cached: { token: string; expiresAt: number } | null = null;

  async function request(path: string, init: { method?: string; body?: unknown; cookie?: string | null } = {}) {
    const headers: Record<string, string> = { Origin: options.origin, Accept: "application/json" };
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    if (init.cookie) headers.Cookie = init.cookie;
    const response = await send(base + path, {
      method: init.method ?? "GET",
      headers,
      credentials: "omit",
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const failure = (payload ?? {}) as { code?: unknown; message?: unknown };
      throw new NeonAuthError(
        typeof failure.message === "string" ? failure.message : "",
        response.status,
        typeof failure.code === "string" ? failure.code : undefined,
      );
    }
    return { response, payload };
  }

  async function keepSession(response: Response) {
    const cookie = sessionCookieFrom(response.headers.get("set-cookie"));
    if (!cookie) throw new NeonAuthError("Neon Auth returned no session.", response.status);
    cached = null;
    await options.store.setItemAsync(COOKIE_KEY, cookie);
  }

  function userOf(payload: unknown): SessionUser | null {
    const user = (payload as { user?: { id?: unknown; email?: unknown; name?: unknown } } | null)?.user;
    if (!user || typeof user.id !== "string" || !user.id) return null;
    return {
      id: user.id,
      email: typeof user.email === "string" ? user.email : null,
      name: typeof user.name === "string" ? user.name : null,
    };
  }

  return {
    async beginGoogle(callbackURL: string): Promise<{ url: string; challenge: string }> {
      const callback = new URL(callbackURL);
      if (callback.origin !== new URL(options.origin).origin || callback.pathname !== "/auth/mobile" ||
          callback.username || callback.password || callback.hash ||
          callback.searchParams.getAll("state").length !== 1 ||
          !/^[a-f0-9]{32,128}$/.test(callback.searchParams.get("state") ?? "")) {
        throw new NeonAuthError("The Google sign-in callback is not configured correctly.", 0);
      }
      const { response, payload } = await request("/sign-in/social", {
        method: "POST", body: { provider: "google", callbackURL, disableRedirect: true },
      });
      const match = /(?:^|[,;]\s*)(__Secure-neon-auth\.session_(?:challenge|challange))=([^;,\s]+)/.exec(response.headers.get("set-cookie") ?? "");
      const url = (payload as { url?: unknown } | null)?.url;
      if (!match || typeof url !== "string") throw new NeonAuthError("Neon Auth returned no Google sign-in challenge.", response.status);
      const target = new URL(url);
      const authBase = new URL(base);
      if (target.origin !== authBase.origin || !target.pathname.startsWith(authBase.pathname.replace(/\/$/, "") + "/") ||
          target.username || target.password || target.hash) {
        throw new NeonAuthError("Neon Auth returned an invalid Google sign-in URL.", response.status);
      }
      return { url: target.toString(), challenge: `${match[1]}=${match[2]}` };
    },

    async completeGoogle(verifier: string, challenge: string): Promise<SessionUser> {
      if (!/^[A-Za-z0-9._~-]{1,4096}$/.test(verifier) ||
          !/^__Secure-neon-auth\.session_(?:challenge|challange)=[^;,\s]+$/.test(challenge)) {
        throw new NeonAuthError("Google sign-in returned an invalid verifier or challenge.", 0);
      }
      const { response, payload } = await request(`/get-session?neon_auth_session_verifier=${encodeURIComponent(verifier)}`, { cookie: challenge });
      const user = userOf(payload);
      if (!user) throw new NeonAuthError("Neon Auth returned no signed-in user.", response.status);
      await keepSession(response);
      return user;
    },

    async signUpEmail(input: { email: string; password: string; name: string }) {
      const { response, payload } = await request("/sign-up/email", { method: "POST", body: input });
      await keepSession(response);
      return userOf(payload);
    },

    async signInEmail(input: { email: string; password: string }) {
      const { response, payload } = await request("/sign-in/email", { method: "POST", body: input });
      await keepSession(response);
      return userOf(payload);
    },

    async signOut() {
      const cookie = await options.store.getItemAsync(COOKIE_KEY);
      cached = null;
      try {
        if (cookie) await request("/sign-out", { method: "POST", body: {}, cookie });
      } catch {
        // The stored cookie is deleted below whatever the server says.
      } finally {
        await options.store.deleteItemAsync(COOKIE_KEY);
      }
    },

    /** The signed-in user from the stored cookie, or null. A rejected cookie is deleted. */
    async currentSession(): Promise<SessionUser | null> {
      const cookie = await options.store.getItemAsync(COOKIE_KEY);
      if (!cookie) return null;
      try {
        const { payload } = await request("/get-session", { cookie });
        const user = userOf(payload);
        if (!user) {
          cached = null;
          await options.store.deleteItemAsync(COOKIE_KEY);
        }
        return user;
      } catch (error) {
        if (error instanceof NeonAuthError && error.status === 401) {
          cached = null;
          await options.store.deleteItemAsync(COOKIE_KEY);
          return null;
        }
        throw error;
      }
    },

    /** A Neon Auth JWT for the API, cached until a minute before its `exp`. */
    async accessToken(): Promise<string | null> {
      if (cached && now() < cached.expiresAt - TOKEN_MARGIN_MS) return cached.token;
      const cookie = await options.store.getItemAsync(COOKIE_KEY);
      if (!cookie) return null;
      const { payload } = await request("/token", { cookie });
      const token = (payload as { token?: unknown } | null)?.token;
      if (typeof token !== "string") return null;
      const expiresAt = expiryOf(token);
      cached = expiresAt === null ? null : { token, expiresAt };
      return token;
    },

    async sendPasswordResetCode(email: string) {
      await request("/email-otp/send-verification-otp", { method: "POST", body: { email, type: "forget-password" } });
    },

    async resetPassword(input: { email: string; otp: string; password: string }) {
      await request("/email-otp/reset-password", { method: "POST", body: input });
    },
  };
}

export type NeonAuth = ReturnType<typeof createNeonAuth>;

// The app's client: Auth URL and trusted web Origin from the Expo env, cookie in expo-secure-store.
// expo-secure-store is required lazily so this module loads outside React Native (unit tests).
const secureStore: SecureStoreLike = {
  getItemAsync: (key) => (require("expo-secure-store") as SecureStoreLike).getItemAsync(key),
  setItemAsync: (key, value) => (require("expo-secure-store") as SecureStoreLike).setItemAsync(key, value),
  deleteItemAsync: (key) => (require("expo-secure-store") as SecureStoreLike).deleteItemAsync(key),
};

let appClient: NeonAuth | null = null;
function client(): NeonAuth {
  if (appClient) return appClient;
  const baseUrl = process.env.EXPO_PUBLIC_NEON_AUTH_URL;
  const origin = process.env.EXPO_PUBLIC_AUTH_ORIGIN;
  if (!baseUrl || !origin) {
    throw new NeonAuthError("Sign-in is not configured: set EXPO_PUBLIC_NEON_AUTH_URL and EXPO_PUBLIC_AUTH_ORIGIN.", 0);
  }
  appClient = createNeonAuth({ baseUrl, origin, store: secureStore });
  return appClient;
}

type SessionListener = (user: SessionUser | null) => void;
const listeners = new Set<SessionListener>();

/** Called after sign-up, sign-in and sign-out with the new user (or null). Returns an unsubscribe. */
export function onSessionChange(listener: SessionListener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function announce(user: SessionUser | null) {
  for (const listener of listeners) listener(user);
}

export async function signUpEmail(input: { email: string; password: string; name: string }) {
  const user = await client().signUpEmail(input);
  announce(user ?? await client().currentSession());
}

export async function signInEmail(input: { email: string; password: string }) {
  const user = await client().signInEmail(input);
  announce(user ?? await client().currentSession());
}

let googleClient: ReturnType<typeof createGoogleSignIn> | null = null;

/** Google OAuth uses the system browser; its session challenge stays in memory for this attempt. */
export async function signInGoogle(): Promise<void> {
  if (!googleClient) {
    const origin = process.env.EXPO_PUBLIC_AUTH_ORIGIN;
    if (!origin) throw new NeonAuthError("Google sign-in is not configured: set EXPO_PUBLIC_AUTH_ORIGIN.", 0);
    googleClient = createGoogleSignIn({
      auth: client(),
      callbackUrl: new URL("/auth/mobile", origin).toString(),
      randomState: () => {
        const { getRandomBytes } = require("expo-crypto") as typeof import("expo-crypto");
        return Array.from(getRandomBytes(32), (byte) => byte.toString(16).padStart(2, "0")).join("");
      },
      openSession: (url, redirectUri) => {
        const { openAuthSessionAsync } = require("expo-web-browser") as typeof import("expo-web-browser");
        return openAuthSessionAsync(url, redirectUri);
      },
    });
  }
  const user = await googleClient.signIn();
  if (user) announce(user);
}

export async function signOut() {
  try {
    await client().signOut();
  } finally {
    announce(null);
  }
}

export const currentSession = () => client().currentSession();
export const accessToken = () => client().accessToken();
export const sendPasswordResetCode = (email: string) => client().sendPasswordResetCode(email);
export const resetPassword = (input: { email: string; otp: string; password: string }) => client().resetPassword(input);
