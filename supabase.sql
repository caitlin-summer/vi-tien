-- Đã chạy trên project caitlin. Chỉ tài khoản chủ (role 'owner') dùng được ví.
create table public.wallet_data (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.wallet_data enable row level security;
create policy "vi cua minh: xem" on public.wallet_data for select to authenticated using (auth.uid() = user_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'));
create policy "vi cua minh: tao" on public.wallet_data for insert to authenticated with check (auth.uid() = user_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'));
create policy "vi cua minh: sua" on public.wallet_data for update to authenticated using (auth.uid() = user_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner')) with check (auth.uid() = user_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner'));
revoke all on public.wallet_data from anon;
