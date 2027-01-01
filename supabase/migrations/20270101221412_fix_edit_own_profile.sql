-- Fix: since Dec 28 members couldn't save their own profile (name, interests, onboarding): the "edit own
-- profile" rule read profiles.beta_tester, which members aren't allowed to read, so every save failed with
-- "permission denied for table profiles". The stored values are now read by a helper that runs with its own
-- rights. Members still can't change their role, test or tester flags.
create or replace function private.own_profile_flags_unchanged(p_role text, p_test boolean, p_beta boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid()
    and p.role = p_role and p.test_account = p_test and p.beta_tester = p_beta);
$$;
revoke all on function private.own_profile_flags_unchanged(text, boolean, boolean) from public;
grant execute on function private.own_profile_flags_unchanged(text, boolean, boolean) to authenticated;

drop policy "edit own profile" on public.profiles;
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and private.own_profile_flags_unchanged(role, test_account, beta_tester));
