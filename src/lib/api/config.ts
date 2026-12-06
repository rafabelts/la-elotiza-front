export function isMockData(): boolean {
  return process.env.NEXT_PUBLIC_DATA_SOURCE === "mock" || process.env.NODE_ENV === "test";
}
