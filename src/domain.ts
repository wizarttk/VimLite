export const DISABLED_HOSTS_KEY = "disabledHosts";

export function extractHostKey(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.hostname.toLowerCase();
    }
    if (parsed.protocol === "file:") {
      return "file://";
    }
    return "";
  } catch {
    return "";
  }
}

export function normalizeHostList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const normalized = item.trim().toLowerCase();
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

export function isHostDisabled(disabledHosts: unknown, hostKey: string): boolean {
  if (!hostKey || !Array.isArray(disabledHosts)) return false;
  return disabledHosts.includes(hostKey);
}

export function toggleHostDisabled(
  disabledHosts: unknown,
  hostKey: string,
  enabled: boolean,
): string[] {
  const list = normalizeHostList(disabledHosts);
  if (!hostKey) return list;
  const filtered = list.filter((item) => item !== hostKey);
  if (!enabled) {
    filtered.push(hostKey);
  }
  return filtered;
}
