-- Avaliação de movimento: banco na nuvem (Supabase, região São Paulo).
-- Cada profissional só vê os próprios pacientes, avaliações e arquivos, e só depois de o administrador
-- liberar o acesso. O app guarda tudo também no aparelho e sincroniza quando há internet.
-- Pode ser rodado de novo: cria o que falta e atualiza funções e regras.

create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------------ tabelas
-- um perfil por conta de login (criado sozinho no cadastro)
create table if not exists public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  nome text not null default '',
  registro text not null default '',
  ajustes jsonb not null default '{}'::jsonb,
  aprovado boolean not null default false,
  admin boolean not null default false,
  criado timestamptz not null default now(),
  aprovado_em timestamptz,
  ultimo_acesso timestamptz
);

-- o registro inteiro do app vai em "dados"; "atualizado" é a hora da última mudança no aparelho;
-- "servidor" é a hora em que chegou aqui (o app busca só o que mudou desde a última vez)
create table if not exists public.pacientes (
  dono uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  dados jsonb not null default '{}'::jsonb,
  atualizado timestamptz not null,
  apagado boolean not null default false,
  servidor timestamptz not null default clock_timestamp(),
  primary key (dono, id)
);
create table if not exists public.avaliacoes (
  dono uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  paciente text,
  dados jsonb not null default '{}'::jsonb,
  atualizado timestamptz not null,
  apagado boolean not null default false,
  servidor timestamptz not null default clock_timestamp(),
  primary key (dono, id)
);
create index if not exists pacientes_servidor on public.pacientes (dono, servidor);
create index if not exists avaliacoes_servidor on public.avaliacoes (dono, servidor);

-- configuração que ninguém lê pelo app (código de uso único do primeiro administrador)
create table if not exists public.config_privada (chave text primary key, valor text not null);

-- ------------------------------------------------------------------ gatilhos
-- a versão mais nova vence: um aparelho que ficou sem internet não desfaz uma mudança mais recente
create or replace function public.antes_de_gravar() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.atualizado < old.atualizado then
    return null;
  end if;
  new.servidor := clock_timestamp();
  return new;
end $$;
drop trigger if exists antes_de_gravar on public.pacientes;
create trigger antes_de_gravar before insert or update on public.pacientes for each row execute function public.antes_de_gravar();
drop trigger if exists antes_de_gravar on public.avaliacoes;
create trigger antes_de_gravar before insert or update on public.avaliacoes for each row execute function public.antes_de_gravar();

-- cadastro novo: cria o perfil, ainda sem acesso
create or replace function public.novo_usuario() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, email, nome, registro)
  values (new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data ->> 'nome', ''), 120),
          left(coalesce(new.raw_user_meta_data ->> 'registro', ''), 60))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users for each row execute function public.novo_usuario();

-- ------------------------------------------------------------------ quem pode o quê
create or replace function public.eh_aprovado() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.aprovado from public.perfis p where p.id = auth.uid()), false)
$$;
create or replace function public.eh_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.admin and p.aprovado from public.perfis p where p.id = auth.uid()), false)
$$;

alter table public.perfis enable row level security;
alter table public.pacientes enable row level security;
alter table public.avaliacoes enable row level security;
alter table public.config_privada enable row level security;

drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated
  using (id = (select auth.uid()) or (select public.eh_admin()));
drop policy if exists perfis_mudar on public.perfis;
create policy perfis_mudar on public.perfis for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists pacientes_dono on public.pacientes;
create policy pacientes_dono on public.pacientes for all to authenticated
  using (dono = (select auth.uid()) and (select public.eh_aprovado()))
  with check (dono = (select auth.uid()) and (select public.eh_aprovado()));
drop policy if exists avaliacoes_dono on public.avaliacoes;
create policy avaliacoes_dono on public.avaliacoes for all to authenticated
  using (dono = (select auth.uid()) and (select public.eh_aprovado()))
  with check (dono = (select auth.uid()) and (select public.eh_aprovado()));

revoke all on public.perfis, public.pacientes, public.avaliacoes, public.config_privada from anon, authenticated;
grant select on public.perfis to authenticated;
grant update (nome, registro, ajustes) on public.perfis to authenticated;   -- "aprovado" e "admin" só pelas funções abaixo
grant select, insert, update, delete on public.pacientes, public.avaliacoes to authenticated;

-- ------------------------------------------------------------------ funções do administrador
create or replace function public.aprovar_acesso(alvo uuid, liberar boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Só o administrador pode liberar acessos.'; end if;
  if alvo = auth.uid() and not liberar then raise exception 'Você não pode tirar o seu próprio acesso.'; end if;
  update public.perfis set aprovado = liberar, aprovado_em = case when liberar then now() else aprovado_em end,
    admin = case when liberar then admin else false end
  where id = alvo;
  if not found then raise exception 'Conta não encontrada.'; end if;
end $$;

create or replace function public.definir_admin(alvo uuid, sim boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Só o administrador pode fazer isso.'; end if;
  if alvo = auth.uid() and not sim then raise exception 'Você não pode tirar o seu próprio papel de administrador.'; end if;
  update public.perfis set admin = sim, aprovado = (aprovado or sim),
    aprovado_em = coalesce(aprovado_em, case when sim then now() end)
  where id = alvo;
  if not found then raise exception 'Conta não encontrada.'; end if;
end $$;

-- apaga um cadastro que nunca teve acesso (o e-mail fica livre para um novo cadastro); quem já teve acesso pode ter
-- pacientes na nuvem: para esses, só tirar o acesso
create or replace function public.recusar_acesso(alvo uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Só o administrador pode fazer isso.'; end if;
  if exists (select 1 from public.perfis where id = alvo and (aprovado or admin or aprovado_em is not null)) then
    raise exception 'Esta conta já teve acesso e pode ter dados de pacientes: só dá para tirar o acesso.';
  end if;
  delete from auth.users where id = alvo;
end $$;

-- senha temporária para quem esqueceu (o app não manda e-mail para todos); devolve a senha uma vez
create or replace function public.senha_temporaria(alvo uuid) returns text language plpgsql security definer set search_path = '' as $$
declare s text;
begin
  if not public.eh_admin() then raise exception 'Só o administrador pode fazer isso.'; end if;
  s := translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/=0OIl', 'abcdefg');
  update auth.users set encrypted_password = extensions.crypt(s, extensions.gen_salt('bf', 10)), updated_at = now()
  where id = alvo;
  if not found then raise exception 'Conta não encontrada.'; end if;
  return s;
end $$;

-- o primeiro administrador entra com um código de uso único (guardado só como hash)
create or replace function public.reivindicar_admin(codigo text) returns boolean language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if exists (select 1 from public.perfis where admin) then raise exception 'O administrador já foi definido.'; end if;
  select valor into h from public.config_privada where chave = 'codigo_admin';
  if h is null or h <> encode(extensions.digest(upper(trim(codigo)), 'sha256'), 'hex') then
    raise exception 'Código inválido.';
  end if;
  update public.perfis set admin = true, aprovado = true, aprovado_em = now() where id = auth.uid();
  delete from public.config_privada where chave = 'codigo_admin';
  return true;
end $$;

-- se já existe administrador (a tela de espera só oferece o código antes disso)
create or replace function public.ha_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis where admin)
$$;

create or replace function public.marcar_acesso() returns void language sql security definer set search_path = '' as $$
  update public.perfis set ultimo_acesso = now() where id = auth.uid();
$$;

revoke execute on function public.eh_aprovado(), public.eh_admin(), public.aprovar_acesso(uuid, boolean),
  public.definir_admin(uuid, boolean), public.recusar_acesso(uuid), public.senha_temporaria(uuid),
  public.reivindicar_admin(text), public.ha_admin(), public.marcar_acesso(), public.novo_usuario(), public.antes_de_gravar() from public, anon;
grant execute on function public.eh_aprovado(), public.eh_admin(), public.aprovar_acesso(uuid, boolean),
  public.definir_admin(uuid, boolean), public.recusar_acesso(uuid), public.senha_temporaria(uuid),
  public.reivindicar_admin(text), public.ha_admin(), public.marcar_acesso() to authenticated;

-- ------------------------------------------------------------------ arquivos (imagens e vídeos)
-- pasta privada por pessoa: arquivos/<id da conta>/<id do arquivo>
insert into storage.buckets (id, name, public, file_size_limit)
values ('arquivos', 'arquivos', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists arquivos_ler on storage.objects;
create policy arquivos_ler on storage.objects for select to authenticated
  using (bucket_id = 'arquivos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.eh_aprovado()));
drop policy if exists arquivos_criar on storage.objects;
create policy arquivos_criar on storage.objects for insert to authenticated
  with check (bucket_id = 'arquivos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.eh_aprovado()));
drop policy if exists arquivos_mudar on storage.objects;
create policy arquivos_mudar on storage.objects for update to authenticated
  using (bucket_id = 'arquivos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.eh_aprovado()))
  with check (bucket_id = 'arquivos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.eh_aprovado()));
drop policy if exists arquivos_apagar on storage.objects;
create policy arquivos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'arquivos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.eh_aprovado()));

notify pgrst, 'reload schema';
