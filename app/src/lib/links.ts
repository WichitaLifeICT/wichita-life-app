import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Linking } from 'react-native';

import { Brand } from '@/constants/theme';

/**
 * Open articles, tickets and job posts in an in-app browser sheet. Email and phone links (mailto:, tel:)
 * go to the phone's own apps instead: the in-app browser only opens web pages, so it did nothing.
 */
export async function openLink(url: string) {
  if (!/^https?:\/\//i.test(url)) {
    try {
      await Linking.openURL(url);
    } catch {
      const email = /^mailto:([^?]+)/i.exec(url)?.[1];
      Alert.alert(
        'Couldn’t open that',
        email ? `No email app is set up on this phone. Write to ${decodeURIComponent(email)}.` : url,
      );
    }
    return;
  }
  await WebBrowser.openBrowserAsync(url, {
    controlsColor: Brand.red,
    toolbarColor: Brand.orange,
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
  });
}

/**
 * Opens a newsletter story on the app's own reading screen. Beehiiv's page would ask app readers to
 * subscribe again, since their beehiiv login doesn't carry into the app.
 */
export function openStory(story: { id: string }) {
  router.push({ pathname: '/story/[id]', params: { id: story.id } });
}
