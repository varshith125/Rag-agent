-- RAG system database setup for Supabase.
-- Safe to run more than once. Run it in Supabase > SQL Editor > New query.

-- 1. Vector extension
create extension if not exists vector;

-- 2. Chunks table (one row per text chunk)
create table if not exists public.documents (
  id bigserial primary key,
  content text,
  metadata jsonb,
  embedding vector(1536)
);
alter table public.documents add column if not exists created_at timestamptz not null default now();
create index if not exists documents_file_id_idx on public.documents ((metadata->>'file_id'));

-- 3. Similarity search used by n8n
create or replace function public.match_documents (
  query_embedding vector(1536),
  match_count int default null,
  filter jsonb default '{}'
) returns table (id bigint, content text, metadata jsonb, similarity float)
language plpgsql as $$
#variable_conflict use_column
begin
  return query
  select id, content, metadata,
         1 - (documents.embedding <=> query_embedding) as similarity
  from documents
  where metadata @> filter
  order by documents.embedding <=> query_embedding
  limit match_count;
end;
$$;

-- 4. One row per file, used by the app's Documents page
create or replace view public.documents_summary
with (security_invoker = true) as
select
  metadata->>'file_id'                         as file_id,
  coalesce(metadata->>'file_name', 'Untitled') as file_name,
  coalesce(metadata->>'source', 'google-drive') as source,
  count(*)::int                                as chunks,
  max(created_at)                              as uploaded_at
from public.documents
group by 1, 2, 3;

-- 5. Security: only the server-side secret key can read or write
alter table public.documents enable row level security;
revoke all on public.documents from anon, authenticated;
revoke all on public.documents_summary from anon, authenticated;

grant usage on schema public to service_role;
grant all on table public.documents to service_role;
grant select on public.documents_summary to service_role;
grant usage, select on sequence public.documents_id_seq to service_role;
grant execute on function public.match_documents(vector, int, jsonb) to service_role;

-- Optional cleanup: remove duplicate chunks if a file was ingested twice
-- delete from public.documents a using public.documents b
-- where a.id > b.id and a.content = b.content;
