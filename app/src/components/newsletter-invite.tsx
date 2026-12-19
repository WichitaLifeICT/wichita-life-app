import { useState } from 'react';
import { View } from 'react-native';

import { SeenOnce } from '@/components/seen';
import { Button, Sticker, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { dismissNewsletterInvite, shouldInviteToNewsletter, subscribeNewsletter } from '@/lib/member';

const DAY_MS = 24 * 60 * 60_000;
/** New members just chose at the welcome screen; ask the ones who said no again after a few days. */
const ASK_AFTER_DAYS = 3;

/**
 * On Today, for signed-in members whose email isn't on the Wichita Life newsletter: join with one tap, using
 * the email they signed in with. Not now hides it for good. People who unsubscribed never see it.
 */
export function NewsletterInvite() {
  const track = useTrack();
  const { session } = useAuth();
  const userId = session?.user.id;
  const email = session?.user.email;
  const [now] = useState(() => Date.now());
  const days = session ? Math.floor((now - Date.parse(session.user.created_at)) / DAY_MS) : 0;
  const ask = !!userId && !!email && days >= ASK_AFTER_DAYS;
  const q = useQuery(() => (ask ? shouldInviteToNewsletter().catch(() => false) : Promise.resolve(false)), [userId, ask]);
  const [state, setState] = useState<'busy' | 'yes' | 'confirm' | 'hidden'>();

  if (!q.data || state === 'hidden') return null;

  const subscribe = async () => {
    setState('busy');
    try {
      const r = await subscribeNewsletter();
      track('newsletter_signup', { source: 'today', list: r.list });
      setState(r.subscribed ? 'yes' : 'confirm');
    } catch {
      setState(undefined);
    }
  };
  const notNow = () => {
    track('newsletter_invite_dismissed', { days_since_join: days });
    setState('hidden');
    dismissNewsletterInvite().catch(() => {});
  };

  return (
    <SeenOnce seenKey="newsletter-invite" onSeen={() => track('newsletter_invite_seen', { days_since_join: days })}>
      <Sticker color={Brand.blue} shadow={Brand.orange}>
        <T variant="label" color={Brand.orange}>
          The newsletter
        </T>
        <T variant="title" color={Brand.white}>
          Get Wichita Life in your inbox
        </T>
        <T color="#EAF0FA">
          45,000+ Wichitans read it. Local news Mondays and Fridays, a deep dive every Wednesday, weekend plans every
          Thursday.
        </T>
        {state === 'yes' ? (
          <Button tone="done" label="✓ You’re subscribed" disabled />
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>
            <Button
              tone="orange"
              label={state === 'busy' ? 'Subscribing…' : 'Subscribe'}
              disabled={state === 'busy'}
              onPress={subscribe}
            />
            <Button tone="ghost" label="Not now" disabled={state === 'busy'} onPress={notNow} />
          </View>
        )}
        <T variant="small" color="#EAF0FA">
          {state === 'confirm'
            ? 'Almost there: check your inbox to confirm.'
            : state === 'yes'
              ? `It’ll come to ${email}.`
              : `We’ll send it to ${email}. Unsubscribe anytime.`}
        </T>
      </Sticker>
    </SeenOnce>
  );
}
