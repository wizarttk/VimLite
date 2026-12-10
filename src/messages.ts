export interface OpenNewTabMessage {
  type: "OPEN_NEW_TAB";
  url: string;
  active?: boolean;
}

export interface CloseCurrentTabMessage {
  type: "CLOSE_CURRENT_TAB";
}

const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "file:", "ftp:"]);

export function isNavigableUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return ALLOWED_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

export function isOpenNewTabMessage(value: unknown): value is OpenNewTabMessage {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "OPEN_NEW_TAB" && typeof candidate.url === "string";
}

export function isCloseCurrentTabMessage(value: unknown): value is CloseCurrentTabMessage {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return candidate.type === "CLOSE_CURRENT_TAB";
}
