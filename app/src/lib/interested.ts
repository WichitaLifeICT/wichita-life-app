import { useTrack } from '@/lib/analytics';
import { useRequireSignIn } from '@/lib/auth';
import { bumpInterest } from '@/lib/interest';
import { setEventSaved } from '@/lib/member';
import { enablePush, getPushPermission } from '@/lib/push';

/**
 * "Interested" on an event: saves it to the member's account (with a reminder the evening before) and
 * adds them to the public count. Returns false when they need to sign in first. `undo` runs if the save
 * doesn't go through, so the button can flip back.
 */
export function useToggleInterested() {
  const track = useTrack();
  const requireSignIn = useRequireSignIn();
  return (eventId: string, next: boolean, undo: () => void) => {
    if (!requireSignIn('Sign in to mark events you’re interested in')) return false;
    bumpInterest(eventId, next ? 1 : -1);
    track('event_saved', { event_id: eventId, saved: next });
    setEventSaved(eventId, next).catch(() => {
      undo();
      bumpInterest(eventId, next ? -1 : 1);
    });
    // Reminders go out the evening before; ask for notifications the first time someone saves.
    if (next)
      getPushPermission().then((p) => {
        if (p === 'undetermined') enablePush('save_event');
      });
    return true;
  };
}
