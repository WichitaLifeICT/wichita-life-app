import { MemberGameFrame } from '@/components/member-game-frame';
import { track } from '@/lib/analytics';
import { WEB_URL } from '@/lib/referral';

export const GOLF_URL = `${WEB_URL}/golf/`;

/**
 * Wichita Mini Golf inside the app (see MemberGameFrame). `path` is the golf page to open, like
 * /golf/3/?c=2&n=Ana%20L. (a shared challenge); /golf/ by default.
 */
export function GolfFrame({ path = '/golf/' }: { path?: string }) {
  return (
    <MemberGameFrame
      base="/golf"
      path={path}
      name="Wichita Mini Golf"
      background="#2D7045"
      onShare={(msg) =>
        Number(msg.strokes) > 0
          ? track('golf_challenge_shared', { hole: Number(msg.hole) || 0, strokes: Number(msg.strokes) })
          : track('game_shared', { game: 'golf' })
      }
    />
  );
}
