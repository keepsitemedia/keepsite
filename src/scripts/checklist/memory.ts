// What this device remembers between visits. Storage can be full, blocked
// or missing (a private window); the page works the same without it, so
// every read and write is guarded and a failure is silent.
import { page } from './state';

const key = (name: string) => `ks-cl-${name}-${page.boot.slug}`;

export function recall<T>(name: string): T | null {
  try {
    const raw = localStorage.getItem(key(name));
    return raw == null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export function remember(name: string, value: unknown) {
  try { localStorage.setItem(key(name), JSON.stringify(value)); } catch { /* the page works without storage */ }
}
