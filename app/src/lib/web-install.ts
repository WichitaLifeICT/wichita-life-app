import { Platform } from 'react-native';

/**
 * Lets people add the website to their home screen like an app: the web app manifest
 * (public/manifest.webmanifest) plus the iPhone home-screen icon and title. The manifest points
 * Android phones to the Play Store app instead (notifications only work in the store apps).
 */
export function addInstallTags() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const add = (tag: 'link' | 'meta', attrs: Record<string, string>) => {
    const key = tag === 'link' ? `link[rel="${attrs.rel}"]` : `meta[name="${attrs.name}"]`;
    if (document.head.querySelector(key)) return;
    const el = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    document.head.appendChild(el);
  };
  add('link', { rel: 'manifest', href: '/manifest.webmanifest' });
  add('link', { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' });
  add('meta', { name: 'apple-mobile-web-app-title', content: 'Wichita Life' });
  add('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'mobile-web-app-capable', content: 'yes' });
  add('meta', { name: 'theme-color', content: '#F7BC6B' });
}
