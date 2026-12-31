-- Campanhas sazonais por cima da loja do dia a dia (etapa 1: estrutura)
create table if not exists public.campanhas(
  id bigint generated always as identity primary key,
  nome text not null check (char_length(nome) between 2 and 60),
  prefixo text not null default 'CMP' check (prefixo ~ '^[A-Z]{2,5}$'),
  vitrine_de timestamptz,
  vitrine_ate timestamptz,
  prazo_em timestamptz,
  datas_retirada date[] not null default '{}',
  destaque_titulo text check (char_length(destaque_titulo) <= 80),
  destaque_texto text check (char_length(destaque_texto) <= 240),
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  check (vitrine_ate is null or vitrine_de is null or vitrine_ate > vitrine_de));
alter table public.campanhas enable row level security;
create policy "publico le campanhas ativas" on public.campanhas for select to anon, authenticated using (ativa or (select privado.eh_equipe()));
create policy "equipe altera campanhas" on public.campanhas for insert to authenticated with check ((select privado.eh_equipe()) and (select privado.pode('aba_config')));
create policy "equipe edita campanhas" on public.campanhas for update to authenticated using ((select privado.eh_equipe()) and (select privado.pode('aba_config'))) with check ((select privado.eh_equipe()) and (select privado.pode('aba_config')));
create policy "equipe apaga campanhas" on public.campanhas for delete to authenticated using ((select privado.eh_equipe()) and (select privado.pode('aba_config')));
grant select on public.campanhas to anon, authenticated;
grant insert, update, delete on public.campanhas to authenticated;
alter table public.categorias add column if not exists campanha_id bigint references public.campanhas(id) on delete set null;
alter table public.pedidos add column if not exists campanha_id bigint references public.campanhas(id) on delete set null;
create index if not exists pedidos_campanha_idx on public.pedidos(campanha_id);
create trigger backup_incremental after insert or update or delete on public.campanhas for each row execute function privado.registrar_alteracao();
