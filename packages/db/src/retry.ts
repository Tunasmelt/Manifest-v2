import { DbError } from "./errors";

export async function retryNetwork<T>(operation: () => Promise<T>, maxAttempts = 3): Promise<T> {
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
    throw new DbError("The attempt limit must be a positive integer.", "invalid");
  }

  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const failure = DbError.from(error);
      if (failure.kind !== "network" || attempt >= maxAttempts) throw failure;
    }
  }
}
