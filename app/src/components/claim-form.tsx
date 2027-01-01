import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, ChipRow, Field, T } from '@/components/ui';
import { Brand, Spacing } from '@/constants/theme';
import { useTrack } from '@/lib/analytics';
import { useAuth } from '@/lib/auth';
import { CLAIM_ROLES, type ClaimRole, sendClaim } from '@/lib/claims';

/** What a business gets for claiming (free while Featured is off). */
export function ClaimPerks() {
  return (
    <Card style={{ gap: Spacing.one }}>
      <T variant="cardTitle">What you get, free</T>
      {[
        'A ✓ Claimed check on your listing, so people know it’s right',
        'Your hours, phone, website and address kept up to date',
        'Your photos, description, menu or booking link, and deals',
        'A direct line to us whenever something changes',
      ].map((line) => (
        <T key={line}>✓ {line}</T>
      ))}
    </Card>
  );
}

/** The three steps, so nobody wonders what happens after they tap Send. */
export function ClaimSteps() {
  return (
    <Card style={{ gap: Spacing.one }}>
      <T variant="cardTitle">How it works</T>
      <T>1. Send this short form (a minute, tops).</T>
      <T>2. We confirm you’re with the business with a quick call or email, usually within two business days.</T>
      <T>3. Your listing shows ✓ Claimed, and you tell us what to update.</T>
    </Card>
  );
}

/** Signed out: claiming needs a Wichita Life account, so we know who to follow up with. */
export function ClaimSignIn({ next, what }: { next: string; what: string }) {
  return (
    <Card style={{ gap: Spacing.two }}>
      <T variant="cardTitle">Sign in to {what}</T>
      <T variant="small">It’s free and takes a few seconds. We use your account to follow up with you about the listing.</T>
      <Button label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { reason: `Sign in to ${what}`, next } })} />
    </Card>
  );
}

type Props =
  | { kind: 'claim'; placeId: string; name: string; locations: number; from: string; onSent: () => void }
  | { kind: 'add'; from: string; onSent: () => void };

/**
 * Claim a listing, or add a business that isn't listed: who you are, how to reach you, and (to add one) what and
 * where the business is. Goes to staff to approve; they also see it in the Feedback inbox.
 */
export function ClaimForm(props: Props) {
  const { session, profile } = useAuth();
  const track = useTrack();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [role, setRole] = useState<ClaimRole>();
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(session?.user.email ?? '');
  const [note, setNote] = useState('');
  const [all, setAll] = useState(true);
  const [business, setBusiness] = useState('');
  const [what, setWhat] = useState('');
  const [address, setAddress] = useState('');
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const missing =
    (props.kind === 'add' && business.trim().length < 2 && 'the business’s name') ||
    (name.trim().length < 2 && 'your name') ||
    (!role && 'your role') ||
    (!phone.trim() && !email.trim() && 'a phone number or email') ||
    null;

  const send = async () => {
    if (missing) return setError(`Add ${missing}.`);
    setBusy(true);
    setError(undefined);
    const who = { contact_name: name, role: role!, phone, email, note };
    try {
      await sendClaim(
        props.kind === 'claim'
          ? { ...who, kind: 'claim', place_id: props.placeId, all_locations: props.locations > 1 && all }
          : { ...who, kind: 'add', business_name: business, business_kind: what, address, website },
      );
      track('directory_claim_sent', { kind: props.kind, role: role!, from: props.from });
      props.onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t send. Try again.');
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: Spacing.three }}>
      {props.kind === 'add' ? (
        <>
          <Field label="Business name" value={business} onChangeText={setBusiness} placeholder="What it’s called" autoCapitalize="words" />
          <Field label="What kind of business" value={what} onChangeText={setWhat} placeholder="Bakery, dentist, plumber…" />
          <Field
            label="Address (optional for mobile businesses)"
            value={address}
            onChangeText={setAddress}
            placeholder="Street address, Wichita"
            autoCapitalize="words"
          />
          <Field
            label="Website or social page (optional)"
            value={website}
            onChangeText={setWebsite}
            placeholder="yourbusiness.com"
            autoCapitalize="none"
            keyboardType="url"
            autoCorrect={false}
          />
        </>
      ) : null}
      <Field label="Your name" value={name} onChangeText={setName} placeholder="First and last name" autoCapitalize="words" />
      <View style={{ gap: Spacing.one }}>
        <T variant="label">Your role</T>
        <ChipRow>
          {CLAIM_ROLES.map((r) => (
            <Chip key={r.id} label={r.label} active={role === r.id} onPress={() => setRole(r.id)} />
          ))}
        </ChipRow>
      </View>
      <Field label="Business phone" value={phone} onChangeText={setPhone} placeholder="(316) 555-0123" keyboardType="phone-pad" />
      <Field
        label="Your work email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@yourbusiness.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {props.kind === 'claim' && props.locations > 1 ? (
        <View style={{ gap: Spacing.one }}>
          <T variant="label">Which locations?</T>
          <ChipRow>
            <Chip label={`All ${props.locations} locations`} active={all} onPress={() => setAll(true)} />
            <Chip label="Just this one" active={!all} onPress={() => setAll(false)} />
          </ChipRow>
        </View>
      ) : null}
      <Field
        label={props.kind === 'claim' ? 'What should we update? (optional)' : 'Anything else? (optional)'}
        value={note}
        onChangeText={setNote}
        placeholder={props.kind === 'claim' ? 'New hours, photos, your menu or booking link…' : 'Hours, what makes you special, when you opened…'}
        multiline
        style={{ minHeight: 90, textAlignVertical: 'top' }}
      />
      <T variant="small">We only use this to confirm you’re with the business and to reach you about your listing.</T>
      {error ? <T color={Brand.redText}>{error}</T> : null}
      <Button
        label={busy ? 'Sending…' : props.kind === 'claim' ? 'Send claim' : 'Send'}
        disabled={busy}
        onPress={send}
      />
    </Card>
  );
}
