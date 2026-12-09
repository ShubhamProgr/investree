-- Investree Supabase schema.
-- Run this in the Supabase SQL editor. Market data, models, and predictions
-- live in S3; only user-specific records live here.

create table if not exists users (
    id text primary key,
    email text unique,
    created_at timestamptz not null default now()
);

create table if not exists portfolios (
    id text primary key,
    user_id text not null references users(id) on delete cascade,
    name text not null,
    starting_cash numeric not null default 0,
    created_at timestamptz not null default now()
);

create table if not exists holdings (
    id text primary key,
    portfolio_id text not null references portfolios(id) on delete cascade,
    ticker text not null,
    allocation numeric not null,
    entry_price numeric not null,
    quantity numeric not null,
    entry_date date not null,
    created_at timestamptz not null default now()
);

create table if not exists portfolio_snapshots (
    id text primary key,
    portfolio_id text not null references portfolios(id) on delete cascade,
    snapshot_date date not null,
    total_value numeric not null,
    cash numeric not null default 0,
    created_at timestamptz not null default now(),
    unique (portfolio_id, snapshot_date)
);

create index if not exists idx_holdings_portfolio on holdings(portfolio_id);
create index if not exists idx_snapshots_portfolio on portfolio_snapshots(portfolio_id);
create index if not exists idx_portfolios_user on portfolios(user_id);

-- Optional row-level security. The Flask backend uses the service key, so RLS
-- can be enabled once user authentication is wired up.
-- alter table users enable row level security;
-- alter table portfolios enable row level security;
-- alter table holdings enable row level security;
-- alter table portfolio_snapshots enable row level security;
