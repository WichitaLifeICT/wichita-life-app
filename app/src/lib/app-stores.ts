/** Where to get the app, shared by the /get page and the website's "Get the free app" bar. */
export const APP_STORE_ID = '6829788602';
// App Store Connect → Analytics → Campaigns shows this "provider token" (pt=…) in any campaign link it makes.
// Without it, App Store Connect can't credit installs to a campaign; the link still works.
const APPLE_PROVIDER_TOKEN = '129726418';
// On since Google Play approved the app (Nov 19, 2026). Set to false to offer Android visitors the web app instead.
export const ON_GOOGLE_PLAY = true;
const ANDROID_PACKAGE = 'com.wichitalifeict.app';

export type Device = 'ios' | 'android' | 'desktop';

export const appStoreUrl = (from: string) =>
  `https://apps.apple.com/app/apple-store/id${APP_STORE_ID}?${APPLE_PROVIDER_TOKEN ? `pt=${APPLE_PROVIDER_TOKEN}&` : ''}ct=${from}&mt=8`;
export const playUrl = (from: string) =>
  `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}&referrer=${encodeURIComponent(
    `utm_source=${from}&utm_medium=link&utm_campaign=${from}`,
  )}`;

/** The link to share for the app, tagged with where it was shared. Phones go straight to their store. */
export const getAppLink = (from: string) => `https://app.wichitalifeict.com/get?from=${from}`;

/**
 * Sends a phone's web visitor straight to their store (a computer gets the /get page, with a code to scan).
 * Same tab: in-app browsers like Instagram's often block a new window.
 */
export function openStoreForThisDevice(from: string): 'app_store' | 'google_play' | 'get_page' {
  const device = webDevice();
  const store = device === 'ios' ? 'app_store' : device === 'android' && ON_GOOGLE_PLAY ? 'google_play' : 'get_page';
  const url = store === 'app_store' ? appStoreUrl(from) : store === 'google_play' ? playUrl(from) : getAppLink(from);
  if (typeof window !== 'undefined') window.location.href = url;
  return store;
}

/**
 * iPhone Safari shows its own App Store banner (the apple-itunes-app tag), so the website doesn't add one there.
 * Chrome on iPhone and the browsers inside Instagram, Facebook and TikTok don't, so they get ours.
 */
export function hasOwnAppBanner() {
  if (typeof navigator === 'undefined' || webDevice() !== 'ios') return false;
  const ua = navigator.userAgent;
  return /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|Instagram|FBAN|FBAV|TikTok|musical_ly|Snapchat|Line\//.test(ua);
}

/** Which store a web visitor's device uses; anything that isn't a phone or tablet is a computer. */
export function webDevice(): Device {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  // iPads say "Macintosh" now; a Mac with a touch screen is an iPad.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}
