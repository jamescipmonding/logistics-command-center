-- 04_pipeline.sql: automated daily refresh + a log of every run

-- 1. Run log (locked down; only the pipeline writes to it)
create table if not exists pipeline_runs (
  id              bigserial primary key,
  ran_at          timestamptz not null default now(),
  status          text not null,
  orders_rows     bigint,
  fact_rows       bigint,
  delivered_rows  bigint,
  duration_ms     integer,
  message         text
);
alter table pipeline_runs enable row level security;
revoke all on pipeline_runs from anon, authenticated;

-- 2. The refresh job: rebuild fact_orders, check the row counts, log the result
create or replace function refresh_analytics()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t0       timestamptz := clock_timestamp();
  n_orders bigint;
  n_fact   bigint;
  n_deliv  bigint;
  ok       boolean;
begin
  refresh materialized view concurrently fact_orders;

  select count(*) into n_orders from orders;
  select count(*),
         count(*) filter (where order_status = 'delivered' and delivered_at is not null)
    into n_fact, n_deliv
  from fact_orders;

  ok := (n_orders = n_fact);

  insert into pipeline_runs (status, orders_rows, fact_rows, delivered_rows, duration_ms, message)
  values (
    case when ok then 'success' else 'warning' end,
    n_orders, n_fact, n_deliv,
    (extract(epoch from clock_timestamp() - t0) * 1000)::int,
    case when ok then 'fact_orders refreshed; row counts match orders'
         else 'Row count mismatch between orders and fact_orders' end
  );
end;
$$;
revoke all on function refresh_analytics() from public;

-- 3. Tiny public function: when did the pipeline last run?
create or replace function pipeline_status()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select to_jsonb(t) from (
      select ran_at, status, delivered_rows, duration_ms
      from pipeline_runs
      order by ran_at desc
      limit 1
    ) t
  ), '{}'::jsonb);
$$;
revoke all on function pipeline_status() from public;
grant execute on function pipeline_status() to anon, authenticated;

-- 4. Schedule it: every day at 18:00 UTC
create extension if not exists pg_cron;
select cron.schedule('refresh-analytics-daily', '0 18 * * *', $$select refresh_analytics()$$);

-- 5. Run it once now so the log has a first entry
select refresh_analytics();
