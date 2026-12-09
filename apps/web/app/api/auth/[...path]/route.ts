import { auth } from "@/lib/auth/server";

type Handlers = ReturnType<typeof auth.handler>;
type Context = Parameters<Handlers["GET"]>[1];

// Resolves auth.handler() per request so `next build` does not need the Neon Auth env.
function forward(method: keyof Handlers) {
  return (request: Request, context: Context) => auth.handler()[method](request, context);
}

export const GET = forward("GET");
export const POST = forward("POST");
export const PUT = forward("PUT");
export const DELETE = forward("DELETE");
export const PATCH = forward("PATCH");
