-- Delta Oyun veritabanı kurulumu
-- Supabase Dashboard > SQL Editor > New query içine yapıştırıp Run'a bas.
create table if not exists public.delta_games (
  id bigint primary key,
  data jsonb not null
);

alter table public.delta_games enable row level security;

-- Yalnızca sunucudaki SERVICE_ROLE anahtarı bu tabloya erişir.
-- Tarayıcıdaki anon/publishable anahtara erişim verilmez.
grant all on table public.delta_games to service_role;
revoke all on table public.delta_games from anon, authenticated;

-- Oyun dosyalarının saklanacağı public bucket (ziyaretçiler oyun dosyalarını açıp indirebilir).
insert into storage.buckets (id, name, public, file_size_limit)
values ('delta-game-files', 'delta-game-files', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;
