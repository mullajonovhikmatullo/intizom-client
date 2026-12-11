import { getCurrentUser } from "./auth";

/**
 * The last data each screen showed, kept so its loading state can draw the very
 * same layout (same rows, same sections) under a skeleton mask instead of a
 * generic placeholder that jumps when the data arrives. Scoped to the signed-in
 * user and cleared on logout.
 */
const PREFIX = "layout-cache:";

function storageKey(key: string) {
  const user = getCurrentUser();
  return user ? `${PREFIX}${user.id}:${key}` : null;
}

export function recallLayout<T>(key: string): T | undefined {
  const k = storageKey(key);
  if (!k) return undefined;
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

export function rememberLayout<T>(key: string, value: T) {
  const k = storageKey(key);
  if (!k) return;
  try {
    localStorage.setItem(k, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the next load just falls back to placeholders.
  }
}

export function clearLayoutCache() {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(PREFIX))
    .forEach((key) => localStorage.removeItem(key));
}
