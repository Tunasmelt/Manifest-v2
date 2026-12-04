// FEAT-004 Neon Auth token verification. Stub until the feature is built; see docs/features/FEAT-004.md.
export interface VerifiedUser {
  uid: string;
  name?: string;
}

export function createTokenVerifier(_options: { jwksUrl: string; issuer: string }): (token: string) => Promise<VerifiedUser> {
  return async () => {
    throw new Error("FEAT-004 is not built yet.");
  };
}
