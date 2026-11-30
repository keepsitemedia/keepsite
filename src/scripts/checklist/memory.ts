// What this device remembers between visits. Storage can be full, blocked
// or missing (a private window); the page works the same without it, so
// every read and write is guarded and a failure is silent.
import { page } from './state';

const key = (name: string) => `ks-cl-${name}-${page.boot.slug}`;

export function recall<T>(name: string): T | null {
  return read<T>(key(name));
}

export function remember(name: string, value: unknown) {
  write(key(name), value);
}

// For what belongs to the device rather than to one list (her choice of
// keyboard shortcuts), the same guards without the slug.
export const recallDevice = <T>(name: string) => read<T>(`ks-cl-${name}`);
export const rememberDevice = (name: string, value: unknown) => write(`ks-cl-${name}`, value);

function read<T>(k: string): T | null {
  try {
    const raw = localStorage.getItem(k);
    return raw == null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

function write(k: string, value: unknown) {
  try { localStorage.setItem(k, JSON.stringify(value)); } catch { /* the page works without storage */ }
}
