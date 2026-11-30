export async function retryNetwork<T>(_operation: () => Promise<T>, _maxAttempts = 3): Promise<T> {
  throw new Error("FEAT-002 retry stub");
}