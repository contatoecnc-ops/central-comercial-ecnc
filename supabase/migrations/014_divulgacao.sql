-- Divulgação: campanhas e materiais de marketing prontos para os vendedores usarem.
-- Idempotente. Requer as migrações 001 a 013 (auth_role, touch_updated_at, papéis analista e financeiro).
-- Execute inteira no SQL Editor do Supabase.
--
-- Regras:
--  • admin e marketing leem tudo; vendedor e analista só o publicado (campanha publicada e já iniciada; as encerradas
--    continuam visíveis). Financeiro e anônimo: nada.
--  • NENHUMA policy de escrita: quem grava é o servidor (service role), depois de conferir o papel.
--  • Bucket privado "divulgacao" (50 MB), sem policies: upload e download só por URL assinada gerada pelo servidor.
--  • Funções novas: execute só para service_role.

begin;

-- ═════════════════════════════════════════════════════════════════════════
-- 1. Tabelas
-- ═════════════════════════════════════════════════════════════════════════
create table if not exists public.divulgacao_campanhas (
  id            uuid primary key default gen_random_uuid(),
  titulo        text not null check (length(btrim(titulo)) between 1 and 160),
  descricao     text check (descricao is null or length(descricao) <= 2000),
  capa_path     text,
  inicio        date,
  fim           date,
  status        text not null default 'rascunho' check (status in ('rascunho', 'publicada', 'arquivada')),
  destaque      boolean not null default false,
  ordem         int not null default 0,
  publicada_em  timestamptz, -- quando foi publicada (selo "Novo")
  created_by    uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (inicio is null or fim is null or fim >= inicio)
);

create table if not exists public.divulgacao_materiais (
  id              uuid primary key default gen_random_uuid(),
  campanha_id     uuid references public.divulgacao_campanhas(id) on delete cascade, -- nulo = institucional
  tipo            text not null check (tipo in ('imagem', 'pdf', 'video_link', 'link', 'arquivo', 'texto')),
  titulo          text not null check (length(btrim(titulo)) between 1 and 160),
  descricao       text check (descricao is null or length(descricao) <= 2000),
  url             text check (url is null or (url ~* '^https://[^[:space:]/]+[^[:space:]]*$' and length(url) <= 2000)),
  arquivo_path    text,
  arquivo_nome    text,
  mime            text,
  tamanho_bytes   bigint check (tamanho_bytes is null or (tamanho_bytes > 0 and tamanho_bytes <= 52428800)),
  thumb_path      text,
  canal           text check (canal is null or canal in ('whatsapp', 'instagram', 'facebook', 'email', 'impresso', 'site', 'outro')),
  formato         text check (formato is null or length(formato) <= 40),
  texto_sugerido  text check (texto_sugerido is null or length(texto_sugerido) <= 5000),
  status          text not null default 'rascunho' check (status in ('rascunho', 'publicado')),
  ordem           int not null default 0,
  publicado_em    timestamptz,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint divulgacao_materiais_consistencia check (
    (tipo in ('imagem', 'pdf', 'arquivo') and arquivo_path is not null and url is null)
    or (tipo in ('video_link', 'link') and url is not null and arquivo_path is null)
    or (tipo = 'texto' and texto_sugerido is not null and length(btrim(texto_sugerido)) > 0
        and url is null and arquivo_path is null)
  )
);
create index if not exists divulgacao_materiais_campanha_idx on public.divulgacao_materiais (campanha_id, ordem);

-- uso pelos vendedores (sem texto livre)
create table if not exists public.divulgacao_eventos (
  id           bigserial primary key,
  material_id  uuid not null references public.divulgacao_materiais(id) on delete cascade,
  user_id      uuid not null,
  acao         text not null check (acao in ('baixou', 'abriu', 'copiou_link', 'copiou_texto')),
  em           timestamptz not null default now()
);
create index if not exists divulgacao_eventos_material_idx on public.divulgacao_eventos (material_id, em desc);
create index if not exists divulgacao_eventos_usuario_idx on public.divulgacao_eventos (user_id, em desc);

drop trigger if exists divulgacao_campanhas_touch on public.divulgacao_campanhas;
create trigger divulgacao_campanhas_touch before update on public.divulgacao_campanhas
  for each row execute function public.touch_updated_at();
drop trigger if exists divulgacao_materiais_touch on public.divulgacao_materiais;
create trigger divulgacao_materiais_touch before update on public.divulgacao_materiais
  for each row execute function public.touch_updated_at();

-- ═════════════════════════════════════════════════════════════════════════
-- 2. RLS: só SELECT; escrita nenhuma
-- ═════════════════════════════════════════════════════════════════════════
alter table public.divulgacao_campanhas enable row level security;
alter table public.divulgacao_materiais enable row level security;
alter table public.divulgacao_eventos enable row level security;

drop policy if exists divulgacao_campanhas_select on public.divulgacao_campanhas;
create policy divulgacao_campanhas_select on public.divulgacao_campanhas for select to authenticated
  using (
    public.auth_role() in ('admin', 'marketing')
    or (
      public.auth_role() in ('vendedor', 'analista')
      and status = 'publicada'
      and (inicio is null or inicio <= (now() at time zone 'America/Sao_Paulo')::date)
    )
  );

drop policy if exists divulgacao_materiais_select on public.divulgacao_materiais;
create policy divulgacao_materiais_select on public.divulgacao_materiais for select to authenticated
  using (
    public.auth_role() in ('admin', 'marketing')
    or (
      public.auth_role() in ('vendedor', 'analista')
      and status = 'publicado'
      and (
        campanha_id is null
        or exists (
          select 1 from public.divulgacao_campanhas c
          where c.id = campanha_id
            and c.status = 'publicada'
            and (c.inicio is null or c.inicio <= (now() at time zone 'America/Sao_Paulo')::date)
        )
      )
    )
  );

drop policy if exists divulgacao_eventos_select on public.divulgacao_eventos;
create policy divulgacao_eventos_select on public.divulgacao_eventos for select to authenticated
  using (public.auth_role() in ('admin', 'marketing'));

revoke all on public.divulgacao_campanhas, public.divulgacao_materiais, public.divulgacao_eventos from public, anon;
revoke insert, update, delete, truncate, references, trigger
  on public.divulgacao_campanhas, public.divulgacao_materiais, public.divulgacao_eventos from authenticated;
grant select on public.divulgacao_campanhas, public.divulgacao_materiais, public.divulgacao_eventos to authenticated;
revoke all on sequence public.divulgacao_eventos_id_seq from public, anon, authenticated;

-- ═════════════════════════════════════════════════════════════════════════
-- 3. Funções (só service_role)
-- ═════════════════════════════════════════════════════════════════════════
-- Registra um evento respeitando o limite por hora; a trava por usuário impede que chamadas paralelas furem o limite.
create or replace function public.divulgacao_registrar_evento(p_material uuid, p_user uuid, p_acao text, p_limite int)
returns boolean
language plpgsql security invoker set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('divulgacao_evento:' || p_user::text, 0));
  if (select count(*) from public.divulgacao_eventos where user_id = p_user and em > now() - interval '1 hour') >= p_limite then
    return false;
  end if;
  insert into public.divulgacao_eventos (material_id, user_id, acao) values (p_material, p_user, p_acao);
  return true;
end; $$;

-- Resumo de uso por material, vendedor e ação (agregado no banco: a API devolve no máximo 1000 linhas cruas).
create or replace function public.divulgacao_uso(p_campanha uuid)
returns table (material_id uuid, user_id uuid, acao text, qtd bigint, ultima timestamptz)
language sql security invoker stable set search_path = public as $$
  select e.material_id, e.user_id, e.acao, count(*), max(e.em)
  from public.divulgacao_eventos e
  join public.divulgacao_materiais m on m.id = e.material_id
  where m.campanha_id is not distinct from p_campanha
  group by e.material_id, e.user_id, e.acao;
$$;

revoke execute on function public.divulgacao_registrar_evento(uuid, uuid, text, int) from public, anon, authenticated;
revoke execute on function public.divulgacao_uso(uuid) from public, anon, authenticated;
grant execute on function public.divulgacao_registrar_evento(uuid, uuid, text, int) to service_role;
grant execute on function public.divulgacao_uso(uuid) to service_role;

-- ═════════════════════════════════════════════════════════════════════════
-- 4. Bucket privado (sem policies)
-- ═════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'divulgacao', 'divulgacao', false, 52428800,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf',
    'video/mp4', 'video/quicktime', 'video/webm', 'application/zip'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ═════════════════════════════════════════════════════════════════════════
-- 5. Policies restritivas dos papéis analista e financeiro (mesma lógica da 011/013, agora com as tabelas novas)
-- ═════════════════════════════════════════════════════════════════════════
do $$
declare t text; papel text;
begin
  for t in
    select format('%I.%I', n.nspname, c.relname)
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and c.relrowsecurity
      and (n.nspname = 'public' or (n.nspname = 'storage' and c.relname = 'objects'))
  loop
    foreach papel in array array['analista', 'financeiro'] loop
      execute format('drop policy if exists %I on %s', papel || '_no_insert', t);
      execute format('drop policy if exists %I on %s', papel || '_no_update', t);
      execute format('drop policy if exists %I on %s', papel || '_no_delete', t);
      execute format(
        'create policy %I on %s as restrictive for insert to authenticated
           with check (public.auth_role() is distinct from %L)', papel || '_no_insert', t, papel);
      execute format(
        'create policy %I on %s as restrictive for update to authenticated
           using (public.auth_role() is distinct from %L)
           with check (public.auth_role() is distinct from %L)', papel || '_no_update', t, papel, papel);
      execute format(
        'create policy %I on %s as restrictive for delete to authenticated
           using (public.auth_role() is distinct from %L)', papel || '_no_delete', t, papel);
    end loop;
  end loop;
end $$;

-- TRUNCATE/REFERENCES/TRIGGER não passam por RLS
do $$
declare t text;
begin
  for t in
    select format('%I.%I', n.nspname, c.relname)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('revoke truncate, references, trigger on %s from anon, authenticated', t);
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;

notify pgrst, 'reload schema';
