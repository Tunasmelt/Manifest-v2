// FEAT-004 Neon Auth server instance (ADR-008).
import { createNeonAuth, type NeonAuth } from "@neon/auth/next/server";

let instance: NeonAuth | undefined;

function neonAuth(): NeonAuth {
  instance ??= createNeonAuth({
    baseUrl: process.env.NEON_AUTH_BASE_URL!,
    cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! },
  });
  return instance;
}

// Created on first use: createNeonAuth throws without its env, and `next build` loads route modules.
export const auth: NeonAuth = new Proxy({} as NeonAuth, {
  get(_target, key) {
    const value: unknown = Reflect.get(neonAuth(), key);
    return typeof value === "function" ? value.bind(neonAuth()) : value;
  },
});
