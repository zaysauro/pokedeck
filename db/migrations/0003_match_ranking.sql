-- Finished matches between two signed-in players. The app cannot write here: app.mesa_result reads
-- the outcome from the table itself, so a win can only come from a match that was really played.
create table if not exists app.mesa_results (
  code       text not null,
  opened_at  timestamptz not null,
  game       integer not null,
  winner     text not null,
  loser      text not null check (loser <> winner),
  turns      integer not null,
  ended_at   timestamptz not null default now(),
  primary key (code, opened_at, game)
);
create index if not exists mesa_results_winner on app.mesa_results (winner, ended_at);
create index if not exists mesa_results_loser on app.mesa_results (loser, ended_at);
alter table app.mesa_results enable row level security;
revoke all on app.mesa_results from pokedeck_app;
grant select on app.mesa_results to pokedeck_app;
drop policy if exists mesa_results_read on app.mesa_results;
create policy mesa_results_read on app.mesa_results for select to pokedeck_app using (true);

-- Safe to call again for the same match. Not counted: matches given up before the second turn, and
-- more than 10 a day between the same two players.
create or replace function app.mesa_result(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t record; w integer; a text; b text; g integer;
begin
  select m.state, m.created_at into t from app.match_tables m where m.code = p_code for update;
  if not found or t.state->>'phase' is distinct from 'over' then return; end if;
  w := (t.state->>'winner')::integer;
  a := t.state->'users'->>w; b := t.state->'users'->>(1 - w);
  if a is null or b is null or a = b or (t.state->>'turnNo')::integer < 2 then return; end if;
  g := (t.state->'wins'->>0)::integer + (t.state->'wins'->>1)::integer;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(least(a, b) || '|' || greatest(a, b)));
  if (select count(*) from app.mesa_results r where r.ended_at > now() - interval '1 day'
        and ((r.winner = a and r.loser = b) or (r.winner = b and r.loser = a))) >= 10 then return; end if;
  insert into app.mesa_results (code, opened_at, game, winner, loser, turns)
    values (p_code, t.created_at, g, a, b, (t.state->>'turnNo')::integer) on conflict do nothing;
end $$;
revoke all on function app.mesa_result(text) from public;
grant execute on function app.mesa_result(text) to pokedeck_app;
