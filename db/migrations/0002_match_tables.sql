-- Two-player card tables. The state holds both hands and the deck order, so the app role gets no
-- access to the table at all: only these functions, which need the seat's secret (stored hashed).
create table if not exists app.match_tables (
  code        text primary key check (code ~ '^[A-Z2-9]{6}$'),
  rev         integer not null default 1,
  state       jsonb not null,
  hash0       text not null,
  hash1       text,
  seen0       timestamptz not null default now(),
  seen1       timestamptz,
  presence0   jsonb,
  presence1   jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists match_tables_updated on app.match_tables (updated_at);
alter table app.match_tables enable row level security;
revoke all on app.match_tables from pokedeck_app;

create or replace function app.mesa_create(p_code text, p_state jsonb, p_hash0 text, p_hash1 text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from app.match_tables where updated_at < now() - interval '2 days';
  if (select count(*) from app.match_tables where created_at > now() - interval '1 minute') >= 30 then
    raise exception 'RATE_LIMIT' using errcode = 'P0001';
  end if;
  insert into app.match_tables (code, state, hash0, hash1) values (p_code, p_state, p_hash0, p_hash1);
end $$;

-- cheap heartbeat: returns the state only when the caller is behind
create or replace function app.mesa_poll(p_code text, p_hash text, p_rev integer, p_presence jsonb)
returns table (seat integer, rev integer, state jsonb, other_presence jsonb, other_seconds integer)
language plpgsql security definer set search_path = '' as $$
declare s integer;
begin
  select case when t.hash0 = p_hash then 0 when t.hash1 = p_hash then 1 end into s from app.match_tables t where t.code = p_code;
  if s is null then return; end if;
  if s = 0 then update app.match_tables t set seen0 = now(), presence0 = p_presence where t.code = p_code;
  else update app.match_tables t set seen1 = now(), presence1 = p_presence where t.code = p_code; end if;
  return query select s, t.rev, case when t.rev <> p_rev then t.state end,
      case when s = 0 then t.presence1 else t.presence0 end,
      extract(epoch from now() - case when s = 0 then t.seen1 else t.seen0 end)::integer
    from app.match_tables t where t.code = p_code;
end $$;

-- the row stays locked until the transaction ends, so two moves never overwrite each other
create or replace function app.mesa_lock(p_code text) returns table (rev integer, state jsonb, hash0 text, hash1 text)
language sql security definer set search_path = '' as $$
  select t.rev, t.state, t.hash0, t.hash1 from app.match_tables t where t.code = p_code for update;
$$;

create or replace function app.mesa_save(p_code text, p_state jsonb, p_hash1 text) returns integer
language sql security definer set search_path = '' as $$
  update app.match_tables t set state = p_state, rev = t.rev + 1, hash1 = coalesce(t.hash1, p_hash1),
      seen1 = case when t.hash1 is null and p_hash1 is not null then now() else t.seen1 end, updated_at = now()
    where t.code = p_code returning t.rev;
$$;

revoke all on function app.mesa_create(text, jsonb, text, text), app.mesa_poll(text, text, integer, jsonb),
  app.mesa_lock(text), app.mesa_save(text, jsonb, text) from public;
grant execute on function app.mesa_create(text, jsonb, text, text), app.mesa_poll(text, text, integer, jsonb),
  app.mesa_lock(text), app.mesa_save(text, jsonb, text) to pokedeck_app;
