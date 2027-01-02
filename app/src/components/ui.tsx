import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { scrollTick } from '@/components/seen';
import { Brand, Fonts, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { NotConfiguredError } from '@/lib/api';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { useUnreadCount } from '@/lib/inbox';
import { shareAppInvite } from '@/lib/invite';
import { relativeTime } from '@/lib/format';

type TextVariant = 'body' | 'small' | 'label' | 'title' | 'heading' | 'script' | 'cardTitle';

export function T({
  variant = 'body',
  color,
  style,
  ...rest
}: TextProps & { variant?: TextVariant; color?: string }) {
  const theme = useTheme();
  const styles: Record<TextVariant, TextStyle> = {
    body: { fontFamily: Fonts.body, fontSize: 15, lineHeight: 22, color: theme.text },
    small: { fontFamily: Fonts.bodySemi, fontSize: 12.5, lineHeight: 17, color: theme.textSecondary },
    label: {
      fontFamily: Fonts.display,
      fontSize: 10.5,
      letterSpacing: 1.2,
      textTransform: 'uppercase',
      color: theme.textSecondary,
    },
    title: { fontFamily: Fonts.display, fontSize: 18, lineHeight: 23, color: theme.heading },
    heading: { fontFamily: Fonts.display, fontSize: 22, lineHeight: 27, color: theme.heading },
    cardTitle: { fontFamily: Fonts.display, fontSize: 15, lineHeight: 20, color: theme.heading },
    script: { fontFamily: Fonts.script, fontSize: 34, lineHeight: 38, color: theme.script },
  };
  // A bigger size set without its own line height (an emoji used as an icon, say) drops the variant's line height
  // and lets the phone size the line to fit: iPhone cuts off the top of an emoji whose line is any tighter than that.
  const own = StyleSheet.flatten(style) as TextStyle | undefined;
  const { lineHeight, ...loose } = styles[variant];
  const base = own?.fontSize && own.lineHeight == null && lineHeight != null && own.fontSize * 1.2 > lineHeight ? loose : styles[variant];
  return <Text {...rest} style={[base, color ? { color } : null, style]} />;
}

/** Scrollable screen body with a content width cap and pull-to-refresh. */
export function Screen({
  children,
  refreshing,
  onRefresh,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      // Lets event cards count an impression once they're on screen (components/seen.tsx).
      onScroll={scrollTick}
      onMomentumScrollEnd={scrollTick}
      scrollEventThrottle={250}
      // Room at the bottom so the last lines clear the floating iPhone tab bar and home indicator.
      contentContainerStyle={[styles.screenContent, { paddingBottom: Spacing.six + insets.bottom + (Platform.OS === 'ios' ? 56 : 0) }]}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={theme.script} /> : undefined
      }>
      <View style={styles.screenInner}>{children}</View>
    </ScrollView>
  );
}

/** Orange brand bar with the WL logo, used at the top of each tab. */
export function AppHeader({ title, right }: { title: string; right?: ReactNode }) {
  const theme = useTheme();
  const track = useTrack();
  const { session, profile } = useAuth();
  // "Link copied!" on computers without a share sheet, for a moment.
  const [inviteNote, setInviteNote] = useState<string>();
  const invite = async () => {
    track('invite_shared', { from: `header:${title.toLowerCase()}`, signed_in: Boolean(session) });
    const note = await shareAppInvite(profile?.referral_code || undefined);
    if (note) {
      setInviteNote('Copied!');
      setTimeout(() => setInviteNote(undefined), 2500);
    }
  };
  const initial = (profile?.display_name || session?.user.email || '?').trim().charAt(0).toUpperCase();
  // The 🔔: everything we've sent you, with how many you haven't seen.
  const unread = useUnreadCount(session?.user.id);
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: theme.header, borderBottomWidth: 2, borderColor: theme.outline }}>
      <View style={styles.header}>
        <View style={styles.headerBrand}>
          <Image source={require('@/assets/images/logo-mark.png')} style={styles.logo} contentFit="contain" />
          <View>
            <T variant="script" style={{ fontSize: 18, lineHeight: 20 }}>
              Wichita Life
            </T>
            <T variant="title" color={theme.headerText} style={{ fontSize: 20 }}>
              {title}
            </T>
          </View>
        </View>
        <View style={styles.headerRight}>
          {right}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Invite a friend to Wichita Life"
            hitSlop={6}
            onPress={invite}
            style={[styles.avatar, { paddingHorizontal: 10, backgroundColor: Brand.orange, borderColor: theme.ink }]}>
            <Text style={[styles.signInText, { color: Brand.navy }]}>{inviteNote ?? '🎁 Invite'}</Text>
          </Pressable>
          {session ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'}
              hitSlop={8}
              onPress={() => {
                track('inbox_opened', { unread });
                router.push('/notifications');
              }}
              style={[styles.avatar, { width: 36, paddingHorizontal: 0, backgroundColor: theme.card, borderColor: theme.ink }]}>
              <Svg
                width={18}
                height={18}
                viewBox="0 0 24 24"
                fill="none"
                stroke={theme.heading}
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeLinejoin="round">
                <Path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <Path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </Svg>
              {unread ? (
                <View style={[styles.badge, { borderColor: theme.header }]}>
                  <Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text>
                </View>
              ) : null}
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search"
            hitSlop={8}
            onPress={() => router.push('/search')}
            style={[styles.avatar, { width: 36, paddingHorizontal: 0, backgroundColor: theme.card, borderColor: theme.ink }]}>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={theme.heading} strokeWidth={2.6} strokeLinecap="round">
              <Circle cx={10.5} cy={10.5} r={6.5} />
              <Path d="M15.5 15.5 21 21" />
            </Svg>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={session ? 'Your account' : 'Sign in'}
            hitSlop={8}
            onPress={() => router.push(session ? '/account' : '/sign-in')}
            style={[styles.avatar, { backgroundColor: session ? Brand.blue : theme.card, borderColor: theme.ink }]}>
            {session ? (
              <Text style={[styles.avatarText, { color: Brand.white }]}>{initial}</Text>
            ) : (
              <Text style={[styles.signInText, { color: theme.heading }]}>Sign in</Text>
            )}
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.line }, style]}>{children}</View>
  );
}

/** A place's name, bold with a pin, so where something is stands out on cards (both themes). */
export function Place({ name, lines }: { name: string; lines?: number }) {
  const theme = useTheme();
  return (
    <T numberOfLines={lines} style={{ fontFamily: Fonts.displaySemi, fontSize: 14, lineHeight: 19 }} color={theme.heading}>
      📍 {name}
    </T>
  );
}

/**
 * A small "Filter by food ▾" pill on a colored card that opens the filter chips. Shows how many
 * filters are on while closed, so a filtered pick never looks random.
 */
export function FilterToggle({ label, open, count, onPress }: { label: string; open: boolean; count: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${label}${count ? `, ${count} on` : ''}`}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.filterToggle, { opacity: pressed ? 0.7 : 1 }]}>
      <Text style={styles.filterToggleText}>
        {label}
        {count ? ` · ${count}` : ''} {open ? '▴' : '▾'}
      </Text>
    </Pressable>
  );
}

/**
 * A pill that opens a list to choose from ("📅 Any date ▾"), as a sheet from the bottom of the
 * screen. Options can carry a count ("Sat, Nov 14 · 37").
 */
export function PickerPill<T extends string>({
  icon,
  title,
  value,
  options,
  onChange,
}: {
  icon: string;
  title: string;
  value: T;
  options: { id: T; label: string; count?: number }[];
  onChange: (id: T) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.id === value) ?? options[0];
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${current?.label}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.pickerPill,
          { borderColor: theme.outline, backgroundColor: value === options[0]?.id ? theme.card : theme.chip, opacity: pressed ? 0.8 : 1 },
        ]}>
        <Text numberOfLines={1} style={[styles.pickerPillText, { color: theme.heading }]}>
          {icon} {current?.label} ▾
        </Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <Pressable
            style={[styles.sheet, { backgroundColor: theme.background, paddingBottom: Spacing.three + insets.bottom }]}
            onPress={() => {}}>
            <T variant="title" style={{ marginBottom: Spacing.two }}>
              {title}
            </T>
            <ScrollView style={{ maxHeight: 420 }}>
              {options.map((o, i) => (
                <Pressable
                  key={o.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: o.id === value }}
                  onPress={() => {
                    setOpen(false);
                    onChange(o.id);
                  }}
                  style={[styles.sheetRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }]}>
                  <Text style={[styles.sheetRowText, { color: theme.heading }, o.id === value && { fontFamily: Fonts.display }]}>
                    {o.id === value ? '✓ ' : ''}
                    {o.label}
                  </Text>
                  {o.count !== undefined ? <T variant="small">{o.count}</T> : null}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/** Which days of a list are folded away; tapping a day's heading folds or opens it. */
export function useFoldedDays() {
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const toggle = (day: string) =>
    setFolded((f) => {
      const next = new Set(f);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  return { isOpen: (day: string) => !folded.has(day), toggle };
}

/**
 * A day's heading in a list ("Friday, November 13 ▾"). Tap it to fold the day away and jump to the
 * next one; folded, it shows ▸ and how many there are.
 */
export function DayHeading({
  title,
  count,
  noun = 'event',
  open,
  onPress,
}: {
  title: string;
  count: number;
  noun?: string;
  open: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const amount = `${count} ${noun}${count === 1 ? '' : 's'}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${title}, ${amount}. ${open ? 'Tap to hide' : 'Tap to show'}`}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.dayHeading, { opacity: pressed ? 0.7 : 1 }]}>
      <T variant="cardTitle" style={{ fontSize: 16 }}>
        {title}
      </T>
      <View style={[styles.dayChevron, { borderColor: theme.line, backgroundColor: theme.card }]}>
        <Text style={[styles.dayChevronText, { color: theme.heading }]}>{open ? '▾' : '▸'}</Text>
      </View>
      {open ? null : (
        <T variant="small" style={{ marginLeft: 'auto' }}>
          {amount}
        </T>
      )}
    </Pressable>
  );
}

/** The logo's signature look: thick navy outline with a solid offset shadow. */
export function Sticker({
  children,
  color,
  shadow,
  style,
}: {
  children: ReactNode;
  color: string;
  shadow: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  // Navy vanishes against the dark background, so dark mode lifts navy stickers and gives navy
  // shadows a brand color that shows.
  const fill = dark && color === Brand.navy ? '#22396A' : color;
  const drop = dark && shadow === Brand.navy ? (color === Brand.orange ? Brand.blue : Brand.orange) : shadow;
  return (
    <View style={[styles.stickerWrap, style]}>
      <View style={[styles.stickerShadow, { backgroundColor: drop }]} />
      <View style={[styles.sticker, { backgroundColor: fill, borderColor: theme.ink }]}>{children}</View>
    </View>
  );
}

export function PressableCard({ children, style, ...rest }: PressableProps & { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <Pressable
      {...rest}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.card, borderColor: theme.line, opacity: pressed ? 0.85 : 1 },
        style,
      ]}>
      {children}
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  tone = 'navy',
  disabled,
  small,
  full,
}: {
  label: string;
  onPress?: () => void;
  tone?: 'navy' | 'red' | 'orange' | 'ghost' | 'done';
  disabled?: boolean;
  small?: boolean;
  /** Stretch across the screen instead of fitting the label. */
  full?: boolean;
}) {
  const theme = useTheme();
  const bg = { navy: Brand.navy, red: Brand.red, orange: Brand.orange, ghost: theme.card, done: Brand.green }[tone];
  const fg = tone === 'orange' ? Brand.navy : tone === 'ghost' ? theme.heading : Brand.white;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        full && { alignSelf: 'stretch', alignItems: 'center' },
        {
          backgroundColor: bg,
          borderColor: tone === 'ghost' ? theme.outline : theme.ink,
          transform: pressed ? [{ translateX: 2 }, { translateY: 2 }] : [],
          shadowColor: Brand.blue,
        },
        disabled && { opacity: 0.6 },
      ]}>
      <Text style={[styles.buttonText, small && { fontSize: 12.5 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, style, ...rest }: TextInputProps & { label: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: Spacing.one }}>
      <T variant="label">{label}</T>
      <TextInput
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={label}
        {...rest}
        style={[styles.field, { borderColor: theme.outline, backgroundColor: theme.card, color: theme.text }, style]}
      />
    </View>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: theme.outline, backgroundColor: active ? Brand.blue : theme.card },
      ]}>
      <Text style={[styles.chipText, { color: active ? Brand.white : theme.heading }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * A row of chips that scrolls sideways on phones. On a wide web screen (a mouse can't swipe, and the cut-off chips
 * gave no hint there were more) they wrap onto more lines instead.
 */
export function ChipRow({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  if (Platform.OS === 'web' && width >= 700) {
    return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingVertical: 2 }}>{children}</View>;
  }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two, paddingVertical: 2 }}>
      {children}
    </ScrollView>
  );
}

export function Tag({ label, tone = 'orange' }: { label: string; tone?: 'orange' | 'green' | 'blue' }) {
  const theme = useTheme();
  const bg = { orange: theme.orangeSoft, green: theme.greenSoft, blue: theme.blueSoft }[tone];
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      <Text style={[styles.tagText, { color: theme.text }]}>{label}</Text>
    </View>
  );
}

/** A section's title, with an optional link on the right. With `onToggle`, tapping the title folds the section (▾ open, ▸ folded). */
export function SectionHeader({
  title,
  action,
  onAction,
  open = true,
  onToggle,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  open?: boolean;
  onToggle?: () => void;
}) {
  const theme = useTheme();
  const heading = (
    <T variant="title">
      {title}
      {onToggle ? <T variant="title" color={theme.textSecondary}>{open ? ' ▾' : ' ▸'}</T> : null}
    </T>
  );
  return (
    <View style={styles.sectionHeader}>
      {onToggle ? (
        <Pressable
          onPress={onToggle}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${title}, ${open ? 'tap to fold' : 'folded, tap to open'}`}
          style={{ flexShrink: 1 }}>
          {heading}
        </Pressable>
      ) : (
        heading
      )}
      {action ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button" accessibilityLabel={`${action} ${title}`}>
          <T variant="small" color={theme.link} style={{ fontFamily: Fonts.display }}>
            {action}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Loading, empty and error states, including the "Supabase isn't connected" setup hint. With
 * `staleSince`, notes that the screen is showing a saved copy because the latest load failed.
 */
export function LoadState({
  loading,
  error,
  empty,
  staleSince,
}: {
  loading: boolean;
  error?: Error;
  empty?: string;
  staleSince?: number;
}) {
  if (loading) return <ActivityIndicator style={{ marginVertical: Spacing.four }} color={Brand.blue} />;
  if (staleSince) {
    return (
      <T variant="small" style={{ textAlign: 'center' }}>
        Offline · showing what loaded {relativeTime(new Date(staleSince).toISOString())} ago. Pull down to refresh.
      </T>
    );
  }
  if (error instanceof NotConfiguredError) {
    return (
      <Card style={{ gap: Spacing.one }}>
        <T variant="cardTitle">Connect Supabase to load content</T>
        <T variant="small">
          Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to app/.env, then restart the dev server.
        </T>
      </Card>
    );
  }
  if (error) {
    return (
      <Card style={{ gap: Spacing.one }}>
        <T variant="cardTitle">Couldn&apos;t load this right now</T>
        <T variant="small">Pull down to try again. ({error.message})</T>
      </Card>
    );
  }
  if (empty) return <T variant="small" style={{ textAlign: 'center', marginVertical: Spacing.three }}>{empty}</T>;
  return null;
}

const styles = StyleSheet.create({
  screenContent: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.six },
  screenInner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.four },
  // On a wide screen the header's contents line up with the content column below it.
  header: {
    width: '100%',
    maxWidth: MaxContentWidth + 2 * Spacing.three,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  avatar: {
    minWidth: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  avatarText: { fontFamily: Fonts.display, fontSize: 15 },
  signInText: { fontFamily: Fonts.display, fontSize: 12.5 },
  // The unread count on the 🔔.
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    backgroundColor: Brand.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: Fonts.display, fontSize: 10, lineHeight: 12, color: Brand.white },
  headerBrand: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two + 2 },
  logo: { width: 40, height: 40, borderRadius: 10 },
  card: { borderWidth: 1.5, borderRadius: Radius.card, padding: Spacing.three - 2, gap: Spacing.one },
  stickerWrap: { marginRight: 6, marginBottom: 6 },
  stickerShadow: { position: 'absolute', top: 6, left: 6, right: -6, bottom: -6, borderRadius: Radius.sticker },
  sticker: {
    borderWidth: 2,
    borderRadius: Radius.sticker,
    padding: Spacing.three + 2,
    gap: Spacing.two,
  },
  button: {
    alignSelf: 'flex-start',
    borderWidth: 2,
    borderRadius: Radius.button,
    paddingHorizontal: 18,
    paddingVertical: 9,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 0,
  },
  buttonSmall: { paddingHorizontal: 13, paddingVertical: 6 },
  buttonText: { fontFamily: Fonts.display, fontSize: 14 },
  field: { borderWidth: 2, borderRadius: Radius.button, paddingHorizontal: 12, paddingVertical: 10, fontFamily: Fonts.body, fontSize: 16 },
  chip: { borderWidth: 2, borderRadius: Radius.pill, paddingHorizontal: 13, paddingVertical: 5 },
  chipText: { fontFamily: Fonts.displaySemi, fontSize: 13 },
  tag: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, alignSelf: 'flex-start' },
  tagText: { fontFamily: Fonts.display, fontSize: 9.5, letterSpacing: 0.8, textTransform: 'uppercase' },
  sectionHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  dayHeading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pickerPill: { borderWidth: 2, borderRadius: Radius.pill, paddingHorizontal: 13, paddingVertical: 6, maxWidth: 230 },
  pickerPillText: { fontFamily: Fonts.displaySemi, fontSize: 13 },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(8,16,30,0.45)' },
  sheet: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: Spacing.three,
  },
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13 },
  sheetRowText: { fontFamily: Fonts.bodySemi, fontSize: 15 },
  dayChevron: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dayChevronText: { fontSize: 12, lineHeight: 14, fontFamily: Fonts.display },
  filterToggle: {
    alignSelf: 'flex-start',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.75)',
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  filterToggleText: { fontFamily: Fonts.displaySemi, fontSize: 13, color: Brand.white },
});

/**
 * Top bar of a screen that opens over the app (event, account, sign-in…): a roomy Close pill
 * at the right, clear of the sheet's top edge, with a big tap area.
 */
export function ModalClose({ label = 'Close', onPress }: { label?: string; onPress?: () => void }) {
  return (
    <View style={extraStyles.modalBar}>
      <ClosePill label={label} onPress={onPress} />
    </View>
  );
}

/**
 * Top bar of a pushed screen (My plans, Friends, a plan, a group…): a roomy "‹ Back" pill at the left,
 * and optionally something at the right (the map's Share pill).
 */
export function BackBar({ label = 'Back', onPress, right }: { label?: string; onPress?: () => void; right?: ReactNode }) {
  return (
    <View style={[extraStyles.modalBar, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
      <ClosePill label={`‹ ${label}`} onPress={onPress} />
      {right}
    </View>
  );
}

/** The Close pill itself, for screens that put it beside a title (games). Also the Back pill. */
export function ClosePill({ label = 'Close', onPress }: { label?: string; onPress?: () => void }) {
  const theme = useTheme();
  const close = onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={close}
      hitSlop={10}
      style={({ pressed }) => [extraStyles.modalClose, { backgroundColor: theme.card, borderColor: theme.outline, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={[extraStyles.modalCloseText, { color: theme.link }]}>{label}</Text>
    </Pressable>
  );
}

export type MoreAction = { label: string; onPress: () => void; destructive?: boolean };

/**
 * A "•••" button for the less-used actions on a screen. iPhone shows the native action sheet;
 * Android and the web open a small list right under the button.
 */
export function MoreButton({ actions, title }: { actions: MoreAction[]; title?: string }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  if (!actions.length) return null;
  const show = () => {
    if (Platform.OS === 'ios') {
      const destructive = actions.findIndex((a) => a.destructive);
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          options: [...actions.map((a) => a.label), 'Cancel'],
          cancelButtonIndex: actions.length,
          destructiveButtonIndex: destructive >= 0 ? destructive : undefined,
        },
        (i) => actions[i]?.onPress(),
      );
    } else setOpen((o) => !o);
  };
  return (
    <View>
      <Button small tone="ghost" label="•••" onPress={show} />
      {open ? (
        <View style={[extraStyles.moreList, { backgroundColor: theme.card, borderColor: theme.line }]}>
          {actions.map((a, i) => (
            <Pressable
              key={a.label}
              accessibilityRole="button"
              onPress={() => {
                setOpen(false);
                a.onPress();
              }}
              style={[extraStyles.moreRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line }]}>
              <Text style={[extraStyles.moreRowText, { color: a.destructive ? theme.link : theme.heading }]}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** A grouped list of tappable rows (Account's My plans / Friends / Feedback), instead of a stack of buttons. */
export function MenuList({ rows }: { rows: { label: string; icon?: string; onPress: () => void; tone?: 'danger' }[] }) {
  const theme = useTheme();
  return (
    <View style={[extraStyles.menu, { backgroundColor: theme.card, borderColor: theme.line }]}>
      {rows.map((r, i) => (
        <Pressable
          key={r.label}
          accessibilityRole="button"
          onPress={r.onPress}
          style={({ pressed }) => [
            extraStyles.menuRow,
            i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: theme.line },
            pressed && { opacity: 0.6 },
          ]}>
          {r.icon ? <Text style={extraStyles.menuIcon}>{r.icon}</Text> : null}
          <Text style={[extraStyles.menuText, { color: r.tone === 'danger' ? theme.link : theme.heading }]}>{r.label}</Text>
          {r.tone === 'danger' ? null : <Text style={[extraStyles.menuChevron, { color: theme.textSecondary }]}>›</Text>}
        </Pressable>
      ))}
    </View>
  );
}

const extraStyles = StyleSheet.create({
  modalBar: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.two, alignItems: 'flex-end' },
  modalClose: { minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 999, borderWidth: 2, borderColor: Brand.navy },
  modalCloseText: { fontFamily: Fonts.display, fontSize: 14 },
  moreList: { marginTop: Spacing.two, borderWidth: 1, borderRadius: 12, overflow: 'hidden', minWidth: 220 },
  moreRow: { paddingVertical: 12, paddingHorizontal: Spacing.three },
  moreRowText: { fontFamily: Fonts.displaySemi, fontSize: 15 },
  menu: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 52, paddingHorizontal: Spacing.three },
  menuIcon: { fontSize: 18, width: 26 },
  menuText: { flex: 1, fontFamily: Fonts.displaySemi, fontSize: 16 },
  menuChevron: { fontSize: 22, fontFamily: Fonts.display },
});
