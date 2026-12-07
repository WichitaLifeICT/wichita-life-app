import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * The browser tab's title on the web app. Search engines and link previews get each page's title from
 * netlify/edge-functions/seo.ts; this keeps the tab right as people move around inside the app.
 */
export function useWebTitle(title: string | null | undefined) {
  useEffect(() => {
    if (Platform.OS === 'web' && title) document.title = `${title} | Wichita Life`;
  }, [title]);
}
