-- Testes de segurança da migração 014 (Divulgação).
-- Rode UM BLOCO POR VEZ no SQL Editor do Supabase. Cada bloco termina em erro de propósito
-- ("OK: ..." ou "FALHA DE SEGURANÇA: ..."), o que desfaz tudo: nada fica gravado (os dados de teste são criados dentro
-- do próprio bloco e somem junto).
--
-- Pré-requisitos (Authentication > Users > Add user, todos ativos, com o papel indicado em public.profiles):
--   admin.teste@exemplo.com        admin
--   marketing.teste@exemplo.com    marketing
--   vendedor.a.teste@exemplo.com   vendedor
--   analista.teste@exemplo.com     analista
--   financeiro.teste@exemplo.com   financeiro
-- Troque os e-mails de placeholder se os usuários de teste tiverem outros. NUNCA grave e-mails reais neste arquivo.

-- ═══ 1. vendedor e analista leem só o publicado (e já iniciado); encerrada continua visível ═══
do $$
declare
  v_ven uuid; v_ana uuid; c_pub uuid; c_fim uuid; c_ras uuid; c_arq uuid; c_fut uuid; quem uuid; papel text;
  vistos text; falhas text := ''; hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select id into v_ven from auth.users where email = 'vendedor.a.teste@exemplo.com';
  select id into v_ana from auth.users where email = 'analista.teste@exemplo.com';
  if v_ven is null or v_ana is null then raise exception 'Faltam usuários de teste (vendedor A, analista)'; end if;

  insert into public.divulgacao_campanhas (titulo, status, inicio, fim) values ('T14 pub', 'publicada', hoje - 1, hoje) returning id into c_pub;
  insert into public.divulgacao_campanhas (titulo, status, inicio, fim) values ('T14 fim', 'publicada', hoje - 30, hoje - 1) returning id into c_fim;
  insert into public.divulgacao_campanhas (titulo, status) values ('T14 ras', 'rascunho') returning id into c_ras;
  insert into public.divulgacao_campanhas (titulo, status) values ('T14 arq', 'arquivada') returning id into c_arq;
  insert into public.divulgacao_campanhas (titulo, status, inicio) values ('T14 fut', 'publicada', hoje + 2) returning id into c_fut;

  insert into public.divulgacao_materiais (campanha_id, tipo, titulo, texto_sugerido, status) values
    (c_pub, 'texto', 'T14 m-pub', 'x', 'publicado'),
    (c_pub, 'texto', 'T14 m-rascunho', 'x', 'rascunho'),
    (c_fim, 'texto', 'T14 m-encerrada', 'x', 'publicado'),
    (c_ras, 'texto', 'T14 m-camp-rascunho', 'x', 'publicado'),
    (c_arq, 'texto', 'T14 m-camp-arquivada', 'x', 'publicado'),
    (c_fut, 'texto', 'T14 m-camp-futura', 'x', 'publicado'),
    (null,  'texto', 'T14 m-permanente', 'x', 'publicado'),
    (null,  'texto', 'T14 m-permanente-rascunho', 'x', 'rascunho');

  foreach papel in array array['vendedor', 'analista'] loop
    quem := case papel when 'vendedor' then v_ven else v_ana end;
    perform set_config('request.jwt.claims', json_build_object('sub', quem, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select coalesce(string_agg(titulo, ', ' order by titulo), '') into vistos from public.divulgacao_campanhas where titulo like 'T14 %';
    if vistos <> 'T14 fim, T14 pub' then falhas := falhas || format(' %s vê campanhas [%s];', papel, vistos); end if;
    select coalesce(string_agg(titulo, ', ' order by titulo), '') into vistos from public.divulgacao_materiais where titulo like 'T14 %';
    if vistos <> 'T14 m-encerrada, T14 m-permanente, T14 m-pub' then falhas := falhas || format(' %s vê materiais [%s];', papel, vistos); end if;
    reset role;
  end loop;

  if falhas <> '' then raise exception 'FALHA DE SEGURANÇA:%', falhas; end if;
  raise exception 'OK: vendedor e analista veem só o publicado (sem rascunho, arquivada nem futura); a encerrada continua visível';
end $$;

-- ═══ 2. marketing e admin leem tudo; financeiro e anônimo, nada ═══
do $$
declare
  v_adm uuid; v_mkt uuid; v_fin uuid; c_id uuid; m_id uuid; papel text; t text; n int; n_priv int; falhas text := '';
begin
  select id into v_adm from auth.users where email = 'admin.teste@exemplo.com';
  select id into v_mkt from auth.users where email = 'marketing.teste@exemplo.com';
  select id into v_fin from auth.users where email = 'financeiro.teste@exemplo.com';
  if v_adm is null or v_mkt is null or v_fin is null then raise exception 'Faltam usuários de teste (admin, marketing, financeiro)'; end if;

  insert into public.divulgacao_campanhas (titulo) values ('T14 ras') returning id into c_id;
  insert into public.divulgacao_materiais (campanha_id, tipo, titulo, texto_sugerido) values (c_id, 'texto', 'T14', 'x') returning id into m_id;
  insert into public.divulgacao_materiais (tipo, titulo, texto_sugerido, status) values ('texto', 'T14 perm', 'x', 'publicado');
  insert into public.divulgacao_eventos (material_id, user_id, acao) values (m_id, v_mkt, 'abriu');

  foreach papel in array array['admin', 'marketing', 'financeiro', 'anon'] loop
    if papel = 'anon' then
      perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    else
      perform set_config('request.jwt.claims', json_build_object('sub',
        case papel when 'admin' then v_adm when 'marketing' then v_mkt else v_fin end, 'role', 'authenticated')::text, true);
    end if;
    foreach t in array array['divulgacao_campanhas', 'divulgacao_materiais', 'divulgacao_eventos'] loop
      reset role;
      execute format('select count(*) from public.%I', t) into n_priv;
      if papel = 'anon' then set local role anon; else set local role authenticated; end if;
      begin
        execute format('select count(*) from public.%I', t) into n;
      exception when insufficient_privilege then n := 0; end;
      if papel in ('admin', 'marketing') and n <> n_priv then falhas := falhas || format(' %s vê %s de %s em %s;', papel, n, n_priv, t); end if;
      if papel in ('financeiro', 'anon') and n <> 0 then falhas := falhas || format(' %s lê %s linha(s) de %s;', papel, n, t); end if;
    end loop;
    reset role;
  end loop;

  if falhas <> '' then raise exception 'FALHA DE SEGURANÇA:%', falhas; end if;
  raise exception 'OK: admin e marketing leem tudo; financeiro e anônimo não leem nada';
end $$;

-- ═══ 3. nenhum papel de usuário (inclusive marketing e admin) escreve nas tabelas nem no bucket: só o servidor ═══
do $$
declare
  v_adm uuid; v_mkt uuid; v_ven uuid; v_ana uuid; v_fin uuid; c_id uuid; m_id uuid;
  papel text; t text; op text; v_sql text; v_aff int; falhas text := ''; inconc text := ''; bloqueios int := 0;
begin
  select id into v_adm from auth.users where email = 'admin.teste@exemplo.com';
  select id into v_mkt from auth.users where email = 'marketing.teste@exemplo.com';
  select id into v_ven from auth.users where email = 'vendedor.a.teste@exemplo.com';
  select id into v_ana from auth.users where email = 'analista.teste@exemplo.com';
  select id into v_fin from auth.users where email = 'financeiro.teste@exemplo.com';
  if v_adm is null or v_mkt is null or v_ven is null or v_ana is null or v_fin is null then raise exception 'Faltam usuários de teste'; end if;

  insert into public.divulgacao_campanhas (titulo, status) values ('T14', 'publicada') returning id into c_id;
  insert into public.divulgacao_materiais (campanha_id, tipo, titulo, texto_sugerido, status) values (c_id, 'texto', 'T14', 'x', 'publicado') returning id into m_id;
  insert into public.divulgacao_eventos (material_id, user_id, acao) values (m_id, v_ven, 'abriu');
  insert into storage.objects (bucket_id, name, owner) values ('divulgacao', 'teste/x.png', v_adm);

  foreach papel in array array['marketing', 'admin', 'vendedor', 'analista', 'financeiro', 'anon'] loop
    perform set_config('request.jwt.claims',
      case when papel = 'anon' then json_build_object('role', 'anon')::text
        else json_build_object('sub', case papel when 'marketing' then v_mkt when 'admin' then v_adm when 'vendedor' then v_ven
                                                 when 'analista' then v_ana else v_fin end, 'role', 'authenticated')::text end, true);
    foreach t in array array['divulgacao_campanhas', 'divulgacao_materiais', 'divulgacao_eventos', 'storage'] loop
      foreach op in array array['insert', 'update', 'delete'] loop
        v_sql := case t
          when 'divulgacao_campanhas' then case op
            when 'insert' then 'insert into public.divulgacao_campanhas (titulo) values (''x'')'
            when 'update' then 'update public.divulgacao_campanhas set status = ''publicada'''
            else 'delete from public.divulgacao_campanhas' end
          when 'divulgacao_materiais' then case op
            when 'insert' then 'insert into public.divulgacao_materiais (tipo, titulo, texto_sugerido) values (''texto'', ''x'', ''x'')'
            when 'update' then 'update public.divulgacao_materiais set status = ''publicado'''
            else 'delete from public.divulgacao_materiais' end
          when 'divulgacao_eventos' then case op
            when 'insert' then format('insert into public.divulgacao_eventos (material_id, user_id, acao) values (%L, %L, ''abriu'')', m_id, v_ven)
            when 'update' then 'update public.divulgacao_eventos set acao = ''baixou'''
            else 'delete from public.divulgacao_eventos' end
          else case op
            when 'insert' then format('insert into storage.objects (bucket_id, name, owner) values (''divulgacao'', ''teste/%s.png'', null)', papel)
            when 'update' then 'update storage.objects set name = name where bucket_id = ''divulgacao'''
            else 'delete from storage.objects where bucket_id = ''divulgacao''' end
          end;
        begin
          if papel = 'anon' then set local role anon; else set local role authenticated; end if;
          execute v_sql;
          get diagnostics v_aff = row_count;
          reset role;
          if v_aff > 0 then falhas := falhas || format(' %s.%s.%s (%s linha(s));', papel, t, op, v_aff);
          else bloqueios := bloqueios + 1; end if;
        exception when others then
          reset role;
          if sqlstate in ('42501', 'P0001') then bloqueios := bloqueios + 1;
          else inconc := inconc || format(' %s.%s.%s[%s]', papel, t, op, sqlstate); end if;
        end;
      end loop;
    end loop;
    -- o bucket também não é legível direto (só por URL assinada do servidor)
    if papel = 'anon' then set local role anon; else set local role authenticated; end if;
    begin
      select count(*) into v_aff from storage.objects where bucket_id = 'divulgacao';
      if v_aff > 0 then falhas := falhas || format(' %s lê o bucket divulgacao;', papel); end if;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;

  if falhas <> '' then raise exception 'FALHA DE SEGURANÇA:%', falhas; end if;
  raise exception 'OK: nenhum papel escreve nas tabelas novas nem lê/escreve o bucket (% tentativas bloqueadas). Inconclusivo:%', bloqueios, coalesce(nullif(inconc, ''), ' nenhum');
end $$;

-- ═══ 4. eventos de uso: só admin e marketing leem ═══
do $$
declare
  v_adm uuid; v_mkt uuid; v_ven uuid; v_ana uuid; m_id uuid; papel text; n int; falhas text := '';
begin
  select id into v_adm from auth.users where email = 'admin.teste@exemplo.com';
  select id into v_mkt from auth.users where email = 'marketing.teste@exemplo.com';
  select id into v_ven from auth.users where email = 'vendedor.a.teste@exemplo.com';
  select id into v_ana from auth.users where email = 'analista.teste@exemplo.com';
  if v_adm is null or v_mkt is null or v_ven is null or v_ana is null then raise exception 'Faltam usuários de teste'; end if;

  insert into public.divulgacao_materiais (tipo, titulo, texto_sugerido, status) values ('texto', 'T14', 'x', 'publicado') returning id into m_id;
  insert into public.divulgacao_eventos (material_id, user_id, acao) values (m_id, v_ven, 'copiou_texto');

  foreach papel in array array['admin', 'marketing', 'vendedor', 'analista'] loop
    perform set_config('request.jwt.claims', json_build_object('sub',
      case papel when 'admin' then v_adm when 'marketing' then v_mkt when 'vendedor' then v_ven else v_ana end, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.divulgacao_eventos where material_id = m_id;
    reset role;
    if papel in ('admin', 'marketing') and n <> 1 then falhas := falhas || format(' %s não lê o evento;', papel); end if;
    if papel in ('vendedor', 'analista') and n <> 0 then falhas := falhas || format(' %s lê eventos;', papel); end if;
  end loop;

  if falhas <> '' then raise exception 'FALHA DE SEGURANÇA:%', falhas; end if;
  raise exception 'OK: só admin e marketing leem divulgacao_eventos';
end $$;

-- ═══ 5. funções novas negadas a anon e authenticated; o limite por hora funciona no servidor ═══
do $$
declare
  v_ven uuid; m_id uuid; f text; falhas text := '';
begin
  select id into v_ven from auth.users where email = 'vendedor.a.teste@exemplo.com';
  if v_ven is null then raise exception 'Falta o vendedor A de teste'; end if;

  foreach f in array array['public.divulgacao_registrar_evento(uuid, uuid, text, integer)', 'public.divulgacao_uso(uuid)'] loop
    if has_function_privilege('anon', f, 'execute') then falhas := falhas || format(' anon executa %s;', f); end if;
    if has_function_privilege('authenticated', f, 'execute') then falhas := falhas || format(' authenticated executa %s;', f); end if;
    if not has_function_privilege('service_role', f, 'execute') then falhas := falhas || format(' service_role sem execute em %s;', f); end if;
    if not exists (select 1 from pg_proc p where p.oid = f::regprocedure
                   and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')) then
      falhas := falhas || format(' %s sem search_path;', f);
    end if;
  end loop;

  insert into public.divulgacao_materiais (tipo, titulo, texto_sugerido, status) values ('texto', 'T14', 'x', 'publicado') returning id into m_id;
  perform set_config('request.jwt.claims', json_build_object('sub', v_ven, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.divulgacao_registrar_evento(m_id, v_ven, 'abriu', 120); falhas := falhas || ' vendedor registrou evento direto;';
  exception when insufficient_privilege then null; end;
  begin perform * from public.divulgacao_uso(null); falhas := falhas || ' vendedor leu o uso;';
  exception when insufficient_privilege then null; end;
  reset role;

  set local role service_role;
  delete from public.divulgacao_eventos where user_id = v_ven;
  if not public.divulgacao_registrar_evento(m_id, v_ven, 'abriu', 2) then falhas := falhas || ' 1º evento recusado;'; end if;
  if not public.divulgacao_registrar_evento(m_id, v_ven, 'baixou', 2) then falhas := falhas || ' 2º evento recusado;'; end if;
  if public.divulgacao_registrar_evento(m_id, v_ven, 'abriu', 2) then falhas := falhas || ' limite não aplicado;'; end if;
  if (select coalesce(sum(qtd), 0) from public.divulgacao_uso(null) where material_id = m_id) <> 2 then falhas := falhas || ' resumo de uso errado;'; end if;
  reset role;

  if falhas <> '' then raise exception 'FALHA DE SEGURANÇA:%', falhas; end if;
  raise exception 'OK: funções novas só para o servidor, com limite por hora';
end $$;

-- ═══ 6. auditoria: RLS, policies restritivas (analista e financeiro), sem policy de escrita e bucket privado ═══
do $$
declare
  t text; papel text; n int; falhas text := '';
begin
  foreach t in array array['divulgacao_campanhas', 'divulgacao_materiais', 'divulgacao_eventos'] loop
    if not exists (select 1 from pg_class where oid = format('public.%I', t)::regclass and relrowsecurity) then
      falhas := falhas || format(' %s sem RLS;', t);
    end if;
    foreach papel in array array['analista', 'financeiro'] loop
      select count(*) into n from pg_policies where schemaname = 'public' and tablename = t and permissive = 'RESTRICTIVE'
        and policyname in (papel || '_no_insert', papel || '_no_update', papel || '_no_delete');
      if n <> 3 then falhas := falhas || format(' %s com %s de 3 policies restritivas do %s;', t, n, papel); end if;
    end loop;
    select count(*) into n from pg_policies where schemaname = 'public' and tablename = t and permissive = 'PERMISSIVE' and cmd <> 'SELECT';
    if n <> 0 then falhas := falhas || format(' %s tem policy de escrita;', t); end if;
    if has_table_privilege('authenticated', format('public.%I', t), 'insert,update,delete,truncate,references,trigger')
       or has_table_privilege('anon', format('public.%I', t), 'select,insert,update,delete,truncate') then
      falhas := falhas || format(' %s com grants demais;', t);
    end if;
  end loop;
  foreach papel in array array['analista', 'financeiro'] loop
    select count(*) into n from pg_policies where schemaname = 'storage' and tablename = 'objects' and permissive = 'RESTRICTIVE'
      and policyname in (papel || '_no_insert', papel || '_no_update', papel || '_no_delete');
    if n <> 3 then falhas := falhas || format(' storage.objects sem as 3 policies restritivas do %s;', papel); end if;
  end loop;
  if (select count(*) from storage.buckets where id = 'divulgacao' and not public and file_size_limit = 52428800) <> 1 then
    falhas := falhas || ' bucket divulgacao ausente, público ou sem limite;';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
             and (coalesce(qual, '') ilike '%divulgacao%' or coalesce(with_check, '') ilike '%divulgacao%')) then
    falhas := falhas || ' há policy de storage citando o bucket divulgacao;';
  end if;

  if falhas <> '' then raise exception 'FALHA DE SEGURANÇA (auditoria):%', falhas; end if;
  raise exception 'OK: auditoria das 3 tabelas, de storage.objects e do bucket divulgacao';
end $$;

-- ═══ 7. constraints: o banco recusa material incoerente mesmo para o servidor ═══
do $$
declare
  caso record; falhas text := '';
begin
  for caso in
    select * from (values
      ('link javascript:',        $q$insert into public.divulgacao_materiais (tipo, titulo, url) values ('link', 'x', 'javascript:alert(1)')$q$),
      ('link data:',              $q$insert into public.divulgacao_materiais (tipo, titulo, url) values ('video_link', 'x', 'data:text/html,oi')$q$),
      ('link http sem s',         $q$insert into public.divulgacao_materiais (tipo, titulo, url) values ('link', 'x', 'http://exemplo.com')$q$),
      ('link sem url',            $q$insert into public.divulgacao_materiais (tipo, titulo) values ('link', 'x')$q$),
      ('imagem sem arquivo',      $q$insert into public.divulgacao_materiais (tipo, titulo) values ('imagem', 'x')$q$),
      ('pdf com url no lugar',    $q$insert into public.divulgacao_materiais (tipo, titulo, url) values ('pdf', 'x', 'https://exemplo.com/a.pdf')$q$),
      ('texto sem texto sugerido',$q$insert into public.divulgacao_materiais (tipo, titulo) values ('texto', 'x')$q$),
      ('texto só com espaços',    $q$insert into public.divulgacao_materiais (tipo, titulo, texto_sugerido) values ('texto', 'x', '   ')$q$),
      ('canal desconhecido',      $q$insert into public.divulgacao_materiais (tipo, titulo, texto_sugerido, canal) values ('texto', 'x', 'x', 'tiktok')$q$),
      ('fim antes do início',     $q$insert into public.divulgacao_campanhas (titulo, inicio, fim) values ('x', '2026-02-02', '2026-02-01')$q$)
    ) as v(nome, comando)
  loop
    begin
      execute caso.comando;
      falhas := falhas || format(' aceitou %s;', caso.nome);
    exception when check_violation then null; end;
  end loop;

  insert into public.divulgacao_materiais (tipo, titulo, url) values ('link', 'ok', 'https://youtu.be/abc');
  insert into public.divulgacao_materiais (tipo, titulo, arquivo_path) values ('imagem', 'ok', 'materiais/x.png');

  if falhas <> '' then raise exception 'FALHA DE SEGURANÇA:%', falhas; end if;
  raise exception 'OK: constraints recusam links não https e materiais incompletos';
end $$;

-- ═══ 8. regressão: os papéis mantêm o acesso que já tinham ═══
-- Rode também 011_analista_testes.sql, 012_contratos_testes.sql e 013_analise_credito_testes.sql depois desta migração.
do $$
declare
  v_adm uuid; v_ven uuid; v_mkt uuid; v_ana uuid; v_fin uuid; n int; n_priv int; falhas text := ''; v_aff int; t text;
begin
  select id into v_adm from auth.users where email = 'admin.teste@exemplo.com';
  select id into v_ven from auth.users where email = 'vendedor.a.teste@exemplo.com';
  select id into v_mkt from auth.users where email = 'marketing.teste@exemplo.com';
  select id into v_ana from auth.users where email = 'analista.teste@exemplo.com';
  select id into v_fin from auth.users where email = 'financeiro.teste@exemplo.com';
  if v_adm is null or v_ven is null or v_mkt is null or v_ana is null or v_fin is null then raise exception 'Faltam usuários de teste'; end if;

  foreach t in array array['machines', 'manuals'] loop
    execute format('select count(*) from public.%I where active', t) into n_priv;
    perform set_config('request.jwt.claims', json_build_object('sub', v_ven, 'role', 'authenticated')::text, true);
    set local role authenticated;
    execute format('select count(*) from public.%I', t) into n;
    reset role;
    if n <> n_priv then falhas := falhas || format(' vendedor vê %s de %s em %s;', n, n_priv, t); end if;
  end loop;

  select count(*) into n_priv from public.content_items;
  perform set_config('request.jwt.claims', json_build_object('sub', v_mkt, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.content_items;
  if n <> n_priv then falhas := falhas || ' marketing perdeu leitura da central de conteúdo;'; end if;
  begin
    insert into public.content_items (title, created_by) values ('T14 regressão', v_mkt);
  exception when others then falhas := falhas || ' marketing não cria mais conteúdo;'; end;
  reset role;

  select count(*) into n_priv from public.tasks;
  perform set_config('request.jwt.claims', json_build_object('sub', v_ana, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tasks;
  if n <> n_priv then falhas := falhas || ' analista perdeu leitura de tarefas;'; end if;
  begin
    update public.tasks set title = title;
    get diagnostics v_aff = row_count;
    if v_aff > 0 then falhas := falhas || ' analista atualizou tarefas;'; end if;
  exception when others then null; end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', v_fin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.profiles;
  if n <> 1 then falhas := falhas || format(' financeiro vê %s perfis;', n); end if;
  reset role;

  if falhas <> '' then raise exception 'FALHA DE SEGURANÇA (regressão):%', falhas; end if;
  raise exception 'OK: vendedor, marketing, analista e financeiro mantêm o acesso que tinham';
end $$;
