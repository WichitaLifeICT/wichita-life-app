/**
 * Private preview links for the directory before it launches: app.wichitalifeict.com/directory?preview=<code>.
 * Opening one (in the browser, or in the app via the same link) remembers the code on this device, and every
 * database request then carries it in the x-directory-preview header, which opens the directory for that visitor
 * without an account. Staff make and turn off codes; see supabase/migrations/*_directory_preview_links.sql.
 *
 * Plain module code, not a hook: the Supabase client's fetch needs the code before any screen asks for data.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

const KEY = 'wl.directoryPreview';
let code: string | null = null;
const listeners = new Set<() => void>();

function codeFrom(url: string | null) {
  if (!url) return null;
  try {
    const value = Linking.parse(url).queryParams?.preview;
    return typeof value === 'string' && /^[a-z0-9]{8,64}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

function remember(found: string) {
  if (found === code) return;
  code = found;
  AsyncStorage.setItem(KEY, found).catch(() => {});
  listeners.forEach((fn) => fn());
}

// A code in the link that opened the app (or page) wins; otherwise one this device saved before.
const ready: Promise<void> = (async () => {
  try {
    const opened = Platform.OS === 'web' ? (typeof window === 'undefined' ? null : window.location.href) : await Linking.getInitialURL();
    const found = codeFrom(opened);
    if (found) remember(found);
    else code = await AsyncStorage.getItem(KEY);
  } catch {
    // No storage (private browsing): the link still works for this visit if it was in the URL.
  }
})();

// A link tapped while the app is already open.
if (Platform.OS !== 'web') {
  Linking.addEventListener('url', ({ url }) => {
    const found = codeFrom(url);
    if (found) remember(found);
  });
}

/** Runs `fn` when this device picks up a preview code (so a closed directory can check again). */
export function onDirectoryPreviewChanged(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** fetch for the Supabase client: adds the preview code to database requests once it's known. */
export const previewFetch: typeof fetch = async (input, init) => {
  await ready;
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!code || !url.includes('/rest/v1/')) return fetch(input, init);
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  headers.set('x-directory-preview', code);
  return fetch(input, { ...init, headers });
};
