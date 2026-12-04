import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlanAddThings } from '@/components/plan-add-things';
import { PlanView } from '@/components/plan-view';
import { BackBar, Button, Card, Chip, ChipRow, Field, LoadState, Screen, SectionHeader, Sticker, T } from '@/components/ui';
import { Brand, Fonts, Spacing } from '@/constants/theme';
import { useQuery } from '@/hooks/use-query';
import { useTheme } from '@/hooks/use-theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { addPlanToCalendar } from '@/lib/calendar';
import { errorMessage } from '@/lib/format';
import { getFriends, sendPlan, type Friend } from '@/lib/friends';
import {
  addToPlan,
  datePresets,
  datesLabel,
  deletePlan,
  getPlan,
  goingLabel,
  planDays,
  removeFromPlan,
  setItemDay,
  setItemTime,
  setFriendsCanSee,
  setPlanPublic,
  setPlanSharing,
  sharePlan,
  shortDayName,
  updatePlan,
} from '@/lib/plans';

const START_HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6 AM to 11 PM
const END_HOURS = [...START_HOURS.slice(1), 0, 1, 2]; // 7 AM to 2 AM
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5); // any time to the 5 minutes, like 1:10
const pad = (n: number) => String(n).padStart(2, '0');
const ampm = (h: number) => (h < 12 ? 'AM' : 'PM');
const hour12 = (h: number) => h % 12 || 12;

/** An hour row, then (once an hour is picked) its minutes: "1:00 PM", "1:05 PM", … "1:55 PM". */
function TimeRows({
  value,
  hours,
  noneLabel,
  onPick,
}: {
  value: string | null;
  hours: number[];
  noneLabel: string;
  onPick: (time: string | null) => void;
}) {
  const [hour, minute] = value ? value.split(':').map(Number) : [null, null];
  return (
    <>
      <ChipRow>
        <Chip label={noneLabel} active={!value} onPress={() => onPick(null)} />
        {hours.map((h) => (
          <Chip key={h} label={`${hour12(h)} ${ampm(h)}`} active={hour === h} onPress={() => onPick(`${pad(h)}:${pad(minute ?? 0)}`)} />
        ))}
      </ChipRow>
      {hour !== null ? (
        <ChipRow>
          {MINUTES.map((m) => (
            <Chip
              key={m}
              label={`${hour12(hour)}:${pad(m)} ${ampm(hour)}`}
              active={minute === m}
              onPress={() => onPick(`${pad(hour)}:${pad(m)}`)}
            />
          ))}
        </ChipRow>
      ) : null}
    </>
  );
}

/** One of my plans: the itinerary, notes, sharing, and editing the name and dates. */
export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const track = useTrack();
  const { profile } = useAuth();
  const q = useQuery(() => getPlan(id), [id]);
  const plan = q.data;
  const [notice, setNotice] = useState<string>();
  const [note, setNote] = useState('');
  const [noteDay, setNoteDay] = useState<string | null>(null);
  // The item whose day and time are being picked; read from the plan so the chips update after each tap.
  const [movingId, setMovingId] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [friends, setFriends] = useState<Friend[]>();
  const [picked, setPicked] = useState<string[]>([]);
  const presets = useMemo(() => datePresets(), []);
  const days = plan ? planDays(plan) : [];
  const moving = plan?.items.find((i) => i.id === movingId);

  // One change at a time: a double tap on "Add note" (or any button here) shouldn't do it twice.
  const acting = useRef(false);
  const act = (fn: () => Promise<unknown>) => {
    if (acting.current) return;
    acting.current = true;
    setNotice(undefined);
    fn()
      .then(q.refresh, (e) => setNotice(errorMessage(e)))
      .finally(() => {
        acting.current = false;
      });
  };

  const share = () =>
    act(async () => {
      if (!plan) return;
      const code = plan.share_code ?? (await setPlanSharing(plan.id, true));
      if (!code) return;
      track('plan_shared', { items: plan.items.length });
      const status = await sharePlan(plan, code, profile?.referral_code);
      if (status) setNotice(status);
    });

  const back = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar label="My plans" onPress={back} />
      <Screen refreshing={q.refreshing} onRefresh={q.refresh}>
        <LoadState loading={q.loading} error={q.error} empty={q.data === null ? 'This plan isn’t here anymore.' : undefined} />
        {plan ? (
          <>
            <Sticker color={Brand.orange} shadow={Brand.navy}>
              <T variant="label" color={Brand.navy}>
                {datesLabel(plan) ?? 'Plan'}
              </T>
              <T variant="heading" color={Brand.navy}>
                {plan.title}
              </T>
              <T variant="small" color={Brand.navy} style={{ fontFamily: Fonts.display }}>
                {goingLabel(plan.going) ? `🙌 ${goingLabel(plan.going)}` : 'Share it and your friends can tap “I’m in”.'}
              </T>
              <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
                <Button small tone="red" label={plan.share_code ? 'Share link' : 'Share plan'} onPress={share} />
                <Button
                  small
                  tone="ghost"
                  label="Add to calendar"
                  onPress={() =>
                    act(async () => {
                      track('plan_calendar_added', { mine: true, items: plan.items.length });
                      await addPlanToCalendar(plan.id);
                    })
                  }
                />
                <Button
                  small
                  tone="ghost"
                  label={editing ? 'Done editing' : 'Edit name & dates'}
                  onPress={() => {
                    setTitle(plan.title);
                    setEditing(!editing);
                  }}
                />
              </View>
              {plan.share_code ? (
                <T variant="small" color={Brand.navy}>
                  Anyone with the link can see this plan.{' '}
                  <T
                    variant="small"
                    color={Brand.redText}
                    style={{ fontFamily: Fonts.display }}
                    onPress={() => act(() => setPlanSharing(plan.id, false))}>
                    Stop sharing
                  </T>
                </T>
              ) : null}
            </Sticker>


            <Card style={{ gap: Spacing.two }}>
              <T variant="cardTitle">👋 Friends</T>
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: !!plan.friends_can_see }}
                onPress={() => act(() => setFriendsCanSee(plan.id, !plan.friends_can_see))}
                style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
                <T style={{ fontSize: 18 }}>{plan.friends_can_see ? '☑️' : '⬜️'}</T>
                <T style={{ flex: 1 }}>Show this plan to all my friends</T>
              </Pressable>
              {friends ? (
                friends.length ? (
                  <>
                    <T variant="small">Pick friends to send it to. They’ll get a notification and can say they’re in.</T>
                    <ChipRow>
                      {friends.map((f) => (
                        <Chip
                          key={f.id}
                          label={f.name ?? 'Friend'}
                          active={picked.includes(f.id)}
                          onPress={() => setPicked((p) => (p.includes(f.id) ? p.filter((x) => x !== f.id) : [...p, f.id]))}
                        />
                      ))}
                    </ChipRow>
                    <Button
                      small
                      tone="red"
                      label={picked.length ? `Send to ${picked.length}` : 'Send'}
                      disabled={!picked.length}
                      onPress={() =>
                        act(async () => {
                          const n = await sendPlan(plan.id, picked);
                          track('plan_sent_to_friends', { friends: n });
                          setPicked([]);
                          setNotice(n ? `Sent to ${n} friend${n === 1 ? '' : 's'}.` : 'They already have it.');
                        })
                      }
                    />
                  </>
                ) : (
                  <T variant="small">
                    No friends yet.{' '}
                    <T variant="small" color={Brand.redText} onPress={() => router.push('/friends')}>
                      Add friends ›
                    </T>
                  </T>
                )
              ) : (
                <Button
                  small
                  tone="ghost"
                  label="Send to friends"
                  onPress={() =>
                    getFriends().then(
                      (all) => setFriends(all.filter((f) => f.status === 'friend')),
                      (e) => setNotice(errorMessage(e)),
                    )
                  }
                />
              )}
            </Card>

            <Card style={{ gap: Spacing.two }}>
              <T variant="cardTitle">
                {plan.public_status === 'approved'
                  ? '🌎 Public in Plans around Wichita'
                  : plan.public_status === 'pending'
                    ? '⏳ Waiting for a quick review'
                    : plan.public_status === 'rejected'
                      ? 'Not posted'
                      : 'Post to Plans around Wichita'}
              </T>
              <T variant="small">
                {plan.public_status === 'approved'
                  ? 'Anyone can see and copy this plan, notes included. Changing its name or adding a note sends it back for a quick review.'
                  : plan.public_status === 'pending'
                    ? 'The Wichita Life team checks posted plans, usually within a day. It shows up for everyone once it’s approved.'
                    : plan.public_status === 'rejected'
                      ? 'The team didn’t post this one. Check the name and notes, then try again.'
                      : 'Share your plan with all of Wichita. Others can browse it and copy it into their own plans. Your notes show too.'}
              </T>
              <View style={{ flexDirection: 'row' }}>
                {plan.public_status === 'approved' || plan.public_status === 'pending' ? (
                  <Button small tone="ghost" label={plan.public_status === 'approved' ? 'Take it down' : 'Cancel'} onPress={() => act(() => setPlanPublic(plan.id, false))} />
                ) : (
                  <Button
                    small
                    tone="navy"
                    label={plan.public_status === 'rejected' ? 'Try again' : 'Post publicly'}
                    disabled={!plan.items.length}
                    onPress={() =>
                      act(async () => {
                        await setPlanPublic(plan.id, true);
                        track('plan_posted', { items: plan.items.length });
                      })
                    }
                  />
                )}
              </View>
            </Card>

            {editing ? (
              <Card style={{ gap: Spacing.two }}>
                <Field label="Plan name" value={title} onChangeText={setTitle} maxLength={60} />
                <Button
                  small
                  tone="navy"
                  label="Save name"
                  disabled={!title.trim()}
                  onPress={() => act(() => updatePlan(plan.id, { title: title.trim() }))}
                />
                <T variant="label">Change dates</T>
                <ChipRow>
                  {presets.map((p) => (
                    <Chip
                      key={p.id}
                      label={p.label}
                      active={p.starts_on === plan.starts_on && p.ends_on === plan.ends_on}
                      onPress={() => act(() => updatePlan(plan.id, { starts_on: p.starts_on, ends_on: p.ends_on }))}
                    />
                  ))}
                </ChipRow>
                <Button
                  small
                  tone="ghost"
                  label={confirmDelete ? 'Tap again to delete this plan' : 'Delete plan'}
                  onPress={() => {
                    if (!confirmDelete) return setConfirmDelete(true);
                    act(async () => {
                      await deletePlan(plan.id);
                      back();
                    });
                  }}
                />
              </Card>
            ) : null}

            {notice ? <T color={Brand.redText}>{notice}</T> : null}
            {plan.items.length ? (
              <PlanView
                plan={plan}
                action={(item) => (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {['place', 'activity', 'spot', 'note', 'special'].includes(item.kind) ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Pick a day and time"
                        hitSlop={6}
                        onPress={() => setMovingId(movingId === item.id ? undefined : item.id)}
                        style={{ minHeight: 40, paddingHorizontal: Spacing.two, justifyContent: 'center' }}>
                        <T variant="small" color={Brand.blue} style={{ fontFamily: Fonts.display }}>
                          When
                        </T>
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Remove from plan"
                      hitSlop={6}
                      onPress={() => act(() => removeFromPlan(item.id))}
                      style={({ pressed }) => ({
                        width: 40,
                        height: 40,
                        borderRadius: 20,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: pressed ? '#F6D9D4' : 'transparent',
                      })}>
                      <T color={Brand.redText} style={{ fontFamily: Fonts.display, fontSize: 18, lineHeight: 22 }}>
                        ✕
                      </T>
                    </Pressable>
                  </View>
                )}
              />
            ) : (
              <Card style={{ gap: Spacing.two }}>
                <T variant="cardTitle">Nothing here yet</T>
                <T variant="small">
                  Add a place or activity below, or tap “Add to plan” on an event, a trivia night or happy hour, or a meetup.
                </T>
                <View style={{ flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' }}>
                  <Button small tone="ghost" label="Events" onPress={() => router.push('/events')} />
                  <Button
                    small
                    tone="ghost"
                    label="Happy hours"
                    onPress={() => router.push({ pathname: '/events', params: { view: 'deals' } })}
                  />
                  <Button
                    small
                    tone="ghost"
                    label="Trivia & more"
                    onPress={() => router.push({ pathname: '/events', params: { view: 'weekly' } })}
                  />
                  <Button small tone="ghost" label="Where to eat" onPress={() => router.push('/explore')} />
                </View>
              </Card>
            )}

            {moving ? (
              <Card style={{ gap: Spacing.two }}>
                <T variant="cardTitle">When?</T>
                <T variant="label">Day</T>
                <ChipRow>
                  <Chip
                    label={moving.kind === 'special' ? 'Next time it’s on' : 'Anytime'}
                    active={!moving.on_date}
                    onPress={() => act(() => setItemDay(moving.id, null))}
                  />
                  {days.map((d) => (
                    <Chip
                      key={d}
                      label={`${shortDayName(d)} ${Number(d.slice(8))}`}
                      active={moving.on_date === d}
                      onPress={() => act(() => setItemDay(moving.id, d))}
                    />
                  ))}
                </ChipRow>
                <T variant="label">Starts</T>
                <TimeRows
                  value={moving.at_time?.slice(0, 5) ?? null}
                  hours={START_HOURS}
                  noneLabel={moving.kind === 'special' ? 'Its usual time' : 'No set time'}
                  onPick={(t) => act(() => setItemTime(moving.id, { at_time: t }))}
                />
                {moving.at_time ? (
                  <>
                    <T variant="label">Ends (optional)</T>
                    <TimeRows
                      value={moving.ends_time?.slice(0, 5) ?? null}
                      hours={END_HOURS}
                      noneLabel="No end time"
                      onPick={(t) => act(() => setItemTime(moving.id, { ends_time: t }))}
                    />
                  </>
                ) : null}
                <View style={{ flexDirection: 'row' }}>
                  <Button small tone="navy" label="Done" onPress={() => setMovingId(undefined)} />
                </View>
              </Card>
            ) : null}

            <PlanAddThings planId={plan.id} startsOn={plan.starts_on} endsOn={plan.ends_on} onAdded={q.refresh} />

            <Card style={{ gap: Spacing.two }}>
              <SectionHeader title="Add a note" />
              <Field
                label="Note"
                value={note}
                onChangeText={setNote}
                placeholder="Pick up Sam at 6, reservations under Lee…"
                maxLength={300}
              />
              <ChipRow>
                <Chip label="Anytime" active={!noteDay} onPress={() => setNoteDay(null)} />
                {days.map((d) => (
                  <Chip key={d} label={`${shortDayName(d)} ${Number(d.slice(8))}`} active={noteDay === d} onPress={() => setNoteDay(d)} />
                ))}
              </ChipRow>
              <Button
                small
                tone="navy"
                label="Add note"
                disabled={!note.trim()}
                onPress={() =>
                  act(async () => {
                    await addToPlan(plan.id, { kind: 'note', note, on_date: noteDay });
                    track('plan_item_added', { kind: 'note', new_plan: false });
                    setNote('');
                  })
                }
              />
            </Card>
          </>
        ) : null}
      </Screen>
    </SafeAreaView>
  );
}
