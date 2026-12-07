import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Sticker, T } from '@/components/ui';
import { LinkedText } from '@/components/linked-text';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useTrack } from '@/lib/analytics';
import { openLink } from '@/lib/links';
import type { Announcement } from '@/lib/types';

const KEY = 'wl:announcement-closed';

/**
 * A staff message at the top of Today (Staff tools → Announcements). Nothing shows unless one is live.
 * The ✕ hides that announcement on this phone or browser; a new one shows again.
 */
export function AnnouncementCard({ announcement: a }: { announcement: Announcement }) {
  const track = useTrack();
  // Unknown until storage answers, so a closed one never flashes on screen.
  const [closedId, setClosedId] = useState<string | null>();
  useEffect(() => {
    AsyncStorage.getItem(KEY).then(setClosedId, () => setClosedId(null));
  }, []);
  if (closedId === undefined || closedId === a.id) return null;

  const close = () => {
    setClosedId(a.id);
    track('announcement_dismissed', { announcement_id: a.id });
    AsyncStorage.setItem(KEY, a.id).catch(() => {});
  };
  const go = () => {
    if (!a.cta_url) return;
    track('announcement_clicked', { announcement_id: a.id, headline: a.headline });
    if (a.cta_url.startsWith('/')) router.push(a.cta_url as Href);
    else openLink(a.cta_url);
  };

  return (
    <Sticker color={Brand.skyBlue} shadow={Brand.navy}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two }}>
        <View style={{ flex: 1, gap: Spacing.one }}>
          <T variant="label" color={Brand.navy}>
            From Wichita Life
          </T>
          <T variant="title" color={Brand.navy}>
            {a.headline}
          </T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close this message"
          hitSlop={10}
          onPress={close}
          style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}>
          <T color={Brand.navy} style={{ fontFamily: Fonts.display, fontSize: 18, lineHeight: 22 }}>
            ✕
          </T>
        </Pressable>
      </View>
      {a.body ? <LinkedText color={Brand.navy}>{a.body}</LinkedText> : null}
      {a.cta_url ? (
        <View style={{ flexDirection: 'row' }}>
          <Button tone="navy" label={a.cta_label || 'Learn more'} onPress={go} />
        </View>
      ) : null}
    </Sticker>
  );
}
