import "server-only";

export function normalizeSummary(items: string[]): string[] {
  return items
    .map((item) => item.trim().replace(/^(?:[-•*]|\d+[.)])(?:\s+|$)/u, ""))
    .filter(Boolean);
}
