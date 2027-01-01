import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { addMonths, monthOf, MonthCalendar } from '@/components/month-calendar';
import { Button, Card, Chip, ChipRow, Field, T, Tag } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth, useRequireSignIn } from '@/lib/auth';
import {
  dayLabel,
  deleteReview,
  type DirBusiness,
  PRICES,
  priceSign,
  type Review,
  saveReview,
  setReviewHidden,
  shiftDay,
  todayCentral,
} from '@/lib/directory';

const FIRST = 5;

/** "★★★★☆" for a rating out of 5. */
const stars = (n: number) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));

/** "4.6 ★ · 12 reviews" */
export function ratingText(rating: number | null, count: number) {
  if (!count || rating === null) return null;
  return `${Number(rating).toFixed(1)} ★ · ${count} review${count === 1 ? '' : 's'}`;
}

const posted = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Chicago', month: 'short', year: 'numeric' });
/** "Went Sat, Dec 27", "Went a while ago", or when it was posted if they didn't say. */
const when = (r: Pick<Review, 'visited_on' | 'visited_while_ago' | 'created_at'>) =>
  r.visited_on ? `Went ${dayLabel(r.visited_on, { weekday: true })}` : r.visited_while_ago ? 'Went a while ago' : posted(r.created_at);

/**
 * Members' reviews of a place to eat or drink: the star average, the dishes people recommend most, your own
 * review (write, change or delete it), and everyone else's. Staff can hide a review.
 */
export function ReviewsSection({ b, onChanged }: { b: DirBusiness; onChanged: () => void }) {
  const theme = useTheme();
  const { session, profile } = useAuth();
  const isStaff = !!profile && profile.role !== 'member';
  const requireSignIn = useRequireSignIn();
  const track = useTrack();
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  const mine = b.review_list.find((r) => r.mine);
  const others = b.review_list.filter((r) => !r.mine);
  const shown = all ? others : others.slice(0, FIRST);
  const summary = ratingText(b.rating, b.reviews);

  return (
    <View style={{ gap: Spacing.two }}>
      <T variant="title">Reviews</T>
      {summary ? (
        <T style={{ fontFamily: Fonts.display }}>
          <T style={{ color: Brand.orange, fontFamily: Fonts.display }}>{stars(b.rating ?? 0)}</T> {summary}
        </T>
      ) : (
        <T variant="small">No reviews yet. Been here? Be the first to say what to order.</T>
      )}

      {b.dishes.length ? (
        <Card style={{ gap: Spacing.one }}>
          <T variant="label">What people recommend</T>
          {b.dishes.map((d) => (
            <T key={d.dish}>
              🍽️ {d.dish}
              {d.count > 1 ? <T variant="small"> · {d.count} people</T> : null}
            </T>
          ))}
        </Card>
      ) : null}

      {editing ? (
        <ReviewForm
          b={b}
          mine={mine}
          onDone={(saved) => {
            setEditing(false);
            if (saved) onChanged();
          }}
        />
      ) : mine ? (
        <ReviewCard r={mine} actions={
          <View style={styles.row}>
            <Button small tone="ghost" label="Edit" onPress={() => setEditing(true)} />
            <Button
              small
              tone="ghost"
              label="Delete"
              onPress={async () => {
                try {
                  await deleteReview(mine.id);
                  track('review_deleted', { slug: b.slug });
                  onChanged();
                } catch {
                  // Stays on screen; pulling to refresh shows whether it went.
                }
              }}
            />
          </View>
        } />
      ) : (
        <Button
          tone="orange"
          label="★ Write a review"
          onPress={() => {
            if (!requireSignIn('Sign in to review places')) return;
            setEditing(true);
          }}
        />
      )}

      {shown.map((r) => (
        <ReviewCard
          key={r.id}
          r={r}
          actions={
            <View style={styles.row}>
              {isStaff ? (
                <Button
                  small
                  tone="ghost"
                  label={r.hidden ? 'Unhide' : 'Hide'}
                  onPress={async () => {
                    try {
                      await setReviewHidden(r.id, !r.hidden);
                      onChanged();
                    } catch {
                      // Nothing changed.
                    }
                  }}
                />
              ) : session ? (
                <T
                  variant="small"
                  accessibilityRole="link"
                  style={{ color: theme.link }}
                  onPress={() =>
                    router.push({
                      pathname: '/feedback',
                      params: { from: `review:report:${r.id}`, ask: `What’s wrong with this review of ${b.name}?` },
                    })
                  }>
                  Report
                </T>
              ) : null}
            </View>
          }
        />
      ))}
      {others.length > FIRST ? (
        <Button tone="ghost" label={all ? 'Show fewer' : `Show all ${others.length} reviews`} onPress={() => setAll((a) => !a)} />
      ) : null}
    </View>
  );
}

export function ReviewCard({ r, actions }: { r: Review; actions?: React.ReactNode }) {
  return (
    <Card style={{ gap: Spacing.one, opacity: r.hidden ? 0.6 : 1 }}>
      <View style={styles.top}>
        <T style={{ color: Brand.orange, fontFamily: Fonts.display }}>{stars(r.rating)}</T>
        <T variant="small" style={{ flexShrink: 1 }} numberOfLines={1}>
          {r.mine ? 'Your review' : r.name} · {when(r)}
          {r.price ? ` · ${priceSign(r.price)}` : ''}
        </T>
        {r.hidden ? <Tag label="Hidden" tone="blue" /> : null}
      </View>
      {r.dish ? (
        <T>
          <T style={{ fontFamily: Fonts.display }}>Get the </T>
          {r.dish}
        </T>
      ) : null}
      {r.body ? <T>{r.body}</T> : null}
      {actions}
    </Card>
  );
}

export function ReviewForm({ b, mine, onDone }: { b: DirBusiness; mine?: Review; onDone: (saved: boolean) => void }) {
  const theme = useTheme();
  const { session } = useAuth();
  const track = useTrack();
  const [rating, setRating] = useState(mine?.rating ?? 0);
  const [dish, setDish] = useState(mine?.dish ?? '');
  const [body, setBody] = useState(mine?.body ?? '');
  // Fixed when the form opens, so a re-render doesn't move "today".
  const [{ today, yesterday }] = useState(() => {
    const t = todayCentral();
    return { today: t, yesterday: shiftDay(t, -1) };
  });
  const [visited, setVisited] = useState<string | null>(mine ? mine.visited_on : today);
  const [whileAgo, setWhileAgo] = useState(!!mine?.visited_while_ago);
  /** A day they went (or none, for "Rather not say"); either way it's not "a while ago". */
  const pickDay = (d: string | null) => (setVisited(d), setWhileAgo(false));
  const [picking, setPicking] = useState(false);
  const [month, setMonth] = useState(monthOf(mine?.visited_on ?? today));
  const [price, setPrice] = useState<number | null>(mine?.price ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const save = async () => {
    if (!session) return;
    if (!rating) return setError('Tap the stars to rate it.');
    setBusy(true);
    setError(undefined);
    try {
      await saveReview(b.id, session.user.id, { rating, body, dish, visited_on: whileAgo ? null : visited, visited_while_ago: whileAgo, price });
      track('review_saved', {
        slug: b.slug,
        rating,
        dish: !!dish.trim(),
        words: !!body.trim(),
        edit: !!mine,
        dated: !whileAgo && !!visited,
        while_ago: whileAgo,
        price: !!price,
      });
      onDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t save. Try again.');
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: Spacing.three }}>
      <View style={{ gap: Spacing.one }}>
        <T variant="label">Your rating</T>
        <View style={styles.row} accessibilityRole="radiogroup">
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityLabel={`${n} star${n === 1 ? '' : 's'}`}
              accessibilityState={{ checked: rating === n }}
              hitSlop={6}
              onPress={() => setRating(n)}>
              <T style={{ fontSize: 32, lineHeight: 38, color: n <= rating ? Brand.orange : theme.outline }}>★</T>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ gap: Spacing.one }}>
        <T variant="label">When did you go?</T>
        <ChipRow>
          <Chip label="Today" active={!whileAgo && visited === today} onPress={() => (pickDay(today), setPicking(false))} />
          <Chip label="Yesterday" active={!whileAgo && visited === yesterday} onPress={() => (pickDay(yesterday), setPicking(false))} />
          <Chip
            label={!whileAgo && visited && visited !== today && visited !== yesterday ? dayLabel(visited, { weekday: true }) : 'Pick a day'}
            active={picking || (!whileAgo && !!visited && visited !== today && visited !== yesterday)}
            onPress={() => setPicking((p) => !p)}
          />
          <Chip label="A while ago" active={whileAgo} onPress={() => (setVisited(null), setWhileAgo(true), setPicking(false))} />
          <Chip label="Rather not say" active={!whileAgo && !visited} onPress={() => (pickDay(null), setPicking(false))} />
        </ChipRow>
        {picking ? (
          <MonthCalendar
            month={month}
            onMonth={setMonth}
            selected={whileAgo ? null : visited}
            maxDay={today}
            minMonth={addMonths(monthOf(today), -36)}
            onSelect={(d) => {
              pickDay(d);
              setPicking(false);
            }}
          />
        ) : null}
      </View>
      <View style={{ gap: Spacing.one }}>
        <T variant="label">Price per person (optional)</T>
        <ChipRow>
          {PRICES.map((p) => (
            <Chip
              key={p.level}
              label={`${p.sign}  ${p.label}`}
              active={price === p.level}
              onPress={() => setPrice(price === p.level ? null : p.level)}
            />
          ))}
        </ChipRow>
      </View>
      <Field
        label="What should people order? (optional)"
        placeholder="The dish or drink you’d tell a friend to get"
        value={dish}
        onChangeText={setDish}
        maxLength={80}
      />
      <Field
        label="Your review (optional)"
        placeholder="What was it like?"
        value={body}
        onChangeText={setBody}
        maxLength={1000}
        multiline
        style={{ minHeight: 90, textAlignVertical: 'top' }}
      />
      {error ? <T variant="small" style={{ color: Brand.red }}>{error}</T> : null}
      <T variant="small">Your first name and last initial show with your review.</T>
      <View style={styles.row}>
        <Button label={busy ? 'Saving…' : mine ? 'Save changes' : 'Post review'} disabled={busy} onPress={save} />
        <Button tone="ghost" label="Cancel" disabled={busy} onPress={() => onDone(false)} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  top: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
