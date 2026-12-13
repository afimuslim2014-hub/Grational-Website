do $$
begin
  if to_regclass('public.moderation_actions') is not null then
    execute 'drop trigger if exists moderation_warning_notification on public.moderation_actions';
  end if;
  execute 'drop trigger if exists open_initial_elections_after_verification on auth.users';
end;
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
  v_display_name text;
begin
  v_username := regexp_replace(coalesce(new.raw_user_meta_data ->> 'username', ''), '[^A-Za-z0-9_]', '', 'g');
  v_display_name := left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80);
  if char_length(v_username) < 2 or char_length(v_username) > 32 then
    v_username := 'user_' || left(replace(new.id::text, '-', ''), 12);
  end if;

  begin
    insert into public.profiles(id, username, display_name, bio)
    values (new.id, v_username, v_display_name, left(coalesce(new.raw_user_meta_data ->> 'bio', ''), 1000));
  exception when unique_violation then
    insert into public.profiles(id, username, display_name, bio)
    values (
      new.id,
      'user_' || left(replace(new.id::text, '-', ''), 12),
      v_display_name,
      left(coalesce(new.raw_user_meta_data ->> 'bio', ''), 1000)
    );
  end;
  return new;
end;
$$;

create or replace function public.register_active_session()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_active_count integer;
begin
  if v_user_id is null or not exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.id = v_user_id and u.email_confirmed_at is not null
  ) then
    return 'reauth_required';
  end if;

  perform pg_advisory_xact_lock(731942);
  delete from public.active_sessions where last_seen_at <= now() - interval '45 seconds';

  if exists (select 1 from public.active_sessions where user_id = v_user_id) then
    update public.active_sessions set last_seen_at = now() where user_id = v_user_id;
    return 'admitted';
  end if;

  select count(*) into v_active_count from public.active_sessions;
  if v_active_count >= 10000 then
    return 'capacity';
  end if;

  insert into public.active_sessions(user_id, last_seen_at) values (v_user_id, now());
  return 'admitted';
end;
$$;

create or replace function public.current_user_session_is_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id
    join public.active_sessions a on a.user_id = u.id
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and a.last_seen_at > now() - interval '45 seconds'
  );
$$;

create or replace function public.current_user_is_verified_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and public.current_user_session_is_allowed()
  );
$$;

drop policy if exists "Active sessions can read visible videos" on public.videos;

drop table if exists public.notifications cascade;
drop table if exists public.moderation_actions cascade;
drop table if exists public.video_reports cascade;
drop table if exists public.staff_audit_log cascade;
drop table if exists public.owner_recall_votes cascade;
drop table if exists public.owner_election_votes cascade;
drop table if exists public.owner_election_candidates cascade;
drop table if exists public.owner_elections cascade;
drop table if exists public.owner_recall_ballots cascade;
drop table if exists public.bootstrap_owners cascade;
drop table if exists public.election_votes cascade;
drop table if exists public.election_candidates cascade;
drop table if exists public.election_cycles cascade;
drop table if exists public.elections cascade;
drop table if exists public.role_assignments cascade;
drop table if exists public.user_security cascade;

drop function if exists public.bootstrap_owner_available();
drop function if exists public.current_user_is_bootstrap_owner();
drop function if exists public.owner_start_initial_elections();
drop function if exists public.owner_governance_status();
drop function if exists public.staff_start_owner_recall();
drop function if exists public.cast_owner_recall_vote(bigint, boolean);
drop function if exists public.nominate_for_owner_election(uuid, text);
drop function if exists public.cast_owner_election_vote(uuid, uuid);
drop function if exists public.open_initial_elections(boolean);
drop function if exists public.open_initial_elections_on_verification();
drop function if exists public.current_session_is_valid();
drop function if exists public.current_user_roles();
drop function if exists public.role_seat_counts();
drop function if exists public.has_role(text);
drop function if exists public.nominate_for_election(uuid, text);
drop function if exists public.cast_election_vote(uuid, uuid);
drop function if exists public.has_voted_in_election(uuid);
drop function if exists public.election_results(uuid);
drop function if exists public.staff_update_profile(uuid, text, text, text);
drop function if exists public.staff_update_video(bigint, text, text);
drop function if exists public.staff_update_report(bigint, text, text);
drop function if exists public.staff_update_election(uuid, timestamptz, timestamptz, timestamptz);
drop function if exists public.run_election_scheduler();
drop function if exists public.create_moderation_warning_notification();

alter table public.profiles drop column if exists suspended_at;

drop policy if exists "Profiles are publicly readable" on public.profiles;
drop policy if exists "Active sessions can read profiles" on public.profiles;
drop policy if exists "Users create their own profile" on public.profiles;
drop policy if exists "Users update their own profile" on public.profiles;
drop policy if exists "Visible videos are public" on public.videos;
drop policy if exists "Verified users upload their own videos" on public.videos;
drop policy if exists "Owners manage their projects" on public.projects;
drop policy if exists "Users manage their local import markers" on public.local_imports;
drop policy if exists "Users upload videos to their folder" on storage.objects;
drop policy if exists "Public can read video files" on storage.objects;

create policy "Profiles are publicly readable" on public.profiles
  for select to anon using (true);
create policy "Signed-in users read profiles" on public.profiles
  for select to authenticated using (public.current_user_session_is_allowed());
create policy "Users create their own profile" on public.profiles
  for insert to authenticated with check (
    id = auth.uid() and public.current_user_session_is_allowed()
  );
create policy "Users update their own profile" on public.profiles
  for update to authenticated
  using (id = auth.uid() and public.current_user_session_is_allowed())
  with check (id = auth.uid() and public.current_user_session_is_allowed());

create policy "Visible videos are public" on public.videos
  for select to anon using (not is_removed);
create policy "Signed-in users read videos" on public.videos
  for select to authenticated using (
    public.current_user_session_is_allowed()
    and (not is_removed or owner_id = auth.uid())
  );
create policy "Verified users upload their own videos" on public.videos
  for insert to authenticated with check (
    owner_id = auth.uid() and public.current_user_is_verified_active()
  );

create policy "Owners manage their projects" on public.projects
  for all to authenticated
  using (owner_id = auth.uid() and public.current_user_session_is_allowed())
  with check (owner_id = auth.uid() and public.current_user_is_verified_active());
create policy "Users manage their local import markers" on public.local_imports
  for all to authenticated
  using (owner_id = auth.uid() and public.current_user_session_is_allowed())
  with check (owner_id = auth.uid() and public.current_user_session_is_allowed());

revoke all on public.profiles, public.videos, public.projects, public.active_sessions, public.local_imports
  from anon, authenticated;
grant select on public.profiles, public.videos to anon, authenticated;
grant insert (id, username, display_name, bio, discord_url, github_url, x_url, tiktok_url, youtube_url, updated_at)
  on public.profiles to authenticated;
grant update (id, username, display_name, bio, discord_url, github_url, x_url, tiktok_url, youtube_url, updated_at)
  on public.profiles to authenticated;
grant insert (owner_id, title, uploader_name, storage_path, mime_type)
  on public.videos to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, delete on public.local_imports to authenticated;

revoke all on function public.register_active_session() from public, anon;
revoke all on function public.end_active_session() from public, anon;
revoke all on function public.current_user_session_is_allowed() from public, anon;
revoke all on function public.current_user_is_verified_active() from public, anon;
revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;
grant execute on function public.register_active_session() to authenticated;
grant execute on function public.end_active_session() to authenticated;
grant execute on function public.current_user_session_is_allowed() to authenticated;
grant execute on function public.current_user_is_verified_active() to authenticated;

insert into storage.buckets(id, name, public)
values ('videos', 'videos', true)
on conflict (id) do update set public = true;
update storage.buckets set file_size_limit = 104857600 where id = 'videos';

create policy "Users upload videos to their folder" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'videos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.current_user_is_verified_active()
  );
create policy "Public can read video files" on storage.objects
  for select to anon, authenticated using (bucket_id = 'videos');
