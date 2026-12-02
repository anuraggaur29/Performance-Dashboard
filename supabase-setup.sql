-- Run this SQL in your Supabase Project -> SQL Editor
-- Creates the dashboard_state table, configures Row Level Security (RLS),
-- and enables Realtime updates for live sync across all viewers and editors.

create table if not exists public.dashboard_state (
    id text primary key,
    version integer not null default 2,
    cycle text not null default 'calendar',
    passcode_hash text not null,
    years_data jsonb not null,
    updated_at timestamptz not null default now(),
    updated_by text
);

-- Enable Row Level Security
alter table public.dashboard_state enable row level security;

-- Allow anyone (anon) to read the published dashboard state
drop policy if exists "Allow public read of dashboard_state" on public.dashboard_state;
create policy "Allow public read of dashboard_state"
    on public.dashboard_state
    for select
    to anon, authenticated
    using (id = 'main');

-- Allow inserts/updates on the main dashboard row
-- Note: Editor passcode verification is handled in the client app.
-- For stricter server-side auth, replace these with Supabase Auth policies.
drop policy if exists "Allow public insert of dashboard_state" on public.dashboard_state;
create policy "Allow public insert of dashboard_state"
    on public.dashboard_state
    for insert
    to anon, authenticated
    with check (id = 'main');

drop policy if exists "Allow public update of dashboard_state" on public.dashboard_state;
create policy "Allow public update of dashboard_state"
    on public.dashboard_state
    for update
    to anon, authenticated
    using (id = 'main')
    with check (id = 'main');

-- Enable Realtime for live updates across all open tabs/viewers
do $$
begin
    if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'dashboard_state'
    ) then
        alter publication supabase_realtime add table public.dashboard_state;
    end if;
end $$;
