// Name matching for HubSpot companies and deals against Zeit clients and projects.
// A suggestion is only a suggestion: the person confirms it.

export function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function namesMatch(a: string, b: string): boolean {
  const left = normalizeName(a);
  const right = normalizeName(b);
  return Boolean(left && right && left === right);
}

export function suggestByName<T extends { id: string; name: string }>(
  sourceName: string,
  candidates: T[],
): T | null {
  const hits = candidates.filter((c) => namesMatch(sourceName, c.name));
  return hits.length === 1 ? hits[0]! : null;
}
