-- Batwara schema (Neon Postgres). Idempotent: safe to run again.
-- One expense = one JSON document (validated by zod in src/lib/types.ts) plus a full
-- version history, so every edit (voice, manual, scan) is auditable and undoable.
create table if not exists bw_expenses (
  id uuid primary key,
  doc jsonb not null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists bw_activity (
  id bigserial primary key,
  expense_id uuid not null references bw_expenses(id) on delete cascade,
  version int not null,
  source text not null check (source in ('scan', 'sample', 'manual', 'voice', 'text', 'undo', 'settle')),
  summary text not null,
  doc jsonb not null, -- snapshot after this change
  created_at timestamptz not null default now(),
  unique (expense_id, version)
);
create index if not exists bw_activity_expense on bw_activity (expense_id, version desc);

create table if not exists bw_ai_log (
  id bigserial primary key,
  kind text not null,
  model text not null,
  ms int not null,
  ok boolean not null,
  error text,
  created_at timestamptz not null default now()
);

create table if not exists bw_rate (
  key text not null,
  win bigint not null,
  n int not null,
  primary key (key, win)
);

-- Bill photos, kept so the history page can show past uploads. Reached only by unguessable id.
create table if not exists bw_receipts (
  id uuid primary key,
  expense_id uuid references bw_expenses(id) on delete cascade,
  mime text not null,
  data bytea not null,
  bytes int not null,
  created_at timestamptz not null default now()
);
create index if not exists bw_receipts_expense on bw_receipts (expense_id);
