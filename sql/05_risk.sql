-- 05_risk.sql: late-delivery risk model (route + package weight), backtest, estimator

-- 1. One row per delivered order with the features the model uses
drop materialized view if exists risk_features cascade;

create materialized view risk_features as
select
  f.order_id,
  f.purchased_at,
  f.is_late,
  s.seller_state,
  f.customer_state,
  case
    when w.total_g <= 500   then 'Light (up to 0.5 kg)'
    when w.total_g <= 2000  then 'Medium (0.5-2 kg)'
    when w.total_g <= 10000 then 'Heavy (2-10 kg)'
    else                         'Very heavy (10+ kg)'
  end as weight_band
from fact_orders f
join (
  select distinct on (order_id) order_id, seller_id
  from order_items
  order by order_id, order_item_id
) oi on oi.order_id = f.order_id
join sellers s on s.seller_id = oi.seller_id
join (
  select i.order_id, sum(coalesce(p.product_weight_g, 0)) as total_g
  from order_items i
  left join products p on p.product_id = i.product_id
  group by i.order_id
) w on w.order_id = f.order_id
where f.order_status = 'delivered' and f.delivered_at is not null;

create unique index on risk_features (order_id);
create index on risk_features (seller_state, customer_state);
create index on risk_features (purchased_at);
revoke all on risk_features from anon, authenticated;

-- 2. Backtest: learn from orders before 2018, score the 2018 orders it has never seen
--    predicted chance = route late rate x weight late rate / overall late rate
--    (each rate is pulled toward the overall rate when it rests on few orders)
create view kpi_risk_backtest as
with train as (
  select * from risk_features where purchased_at < '2018-01-01'
),
test as (
  select * from risk_features where purchased_at >= '2018-01-01'
),
b as (
  select avg(is_late::int)::numeric as r from train
),
lane as (
  select seller_state, customer_state,
         count(*)::numeric as n, sum(is_late::int)::numeric as l
  from train group by 1, 2
),
wt as (
  select weight_band, count(*)::numeric as n, sum(is_late::int)::numeric as l
  from train group by 1
),
scored as (
  select t.is_late,
         ((coalesce(la.l, 0) + 20 * b.r) / (coalesce(la.n, 0) + 20))
       * ((coalesce(w.l, 0)  + 20 * b.r) / (coalesce(w.n, 0)  + 20)) / b.r as p,
         b.r as base
  from test t
  cross join b
  left join lane la on la.seller_state = t.seller_state and la.customer_state = t.customer_state
  left join wt w    on w.weight_band = t.weight_band
)
select
  case when p < base then 'Low' when p < 2 * base then 'Medium' else 'High' end as risk_band,
  case when p < base then 1     when p < 2 * base then 2        else 3      end as band_order,
  count(*)                                   as orders,
  round(100 * avg(least(p, 0.95)), 1)        as avg_predicted_pct,
  round(100.0 * avg(is_late::int), 1)        as actual_late_pct
from scored
group by 1, 2;

-- 3. Live estimator used by the dashboard (trained on all history)
create or replace function risk_estimate(
  p_seller_state   text,
  p_customer_state text,
  p_weight_band    text
) returns jsonb
language sql
stable
security definer
set search_path = public
as $$
with b as (
  select avg(is_late::int)::numeric as r from risk_features
),
lane as (
  select count(*)::numeric as n, coalesce(sum(is_late::int), 0)::numeric as l
  from risk_features
  where seller_state = p_seller_state and customer_state = p_customer_state
),
wt as (
  select count(*)::numeric as n, coalesce(sum(is_late::int), 0)::numeric as l
  from risk_features
  where weight_band = p_weight_band
),
calc as (
  select b.r as base,
         (lane.l + 20 * b.r) / (lane.n + 20) as lane_rate,
         (wt.l   + 20 * b.r) / (wt.n   + 20) as wt_rate,
         lane.n as lane_orders
  from b, lane, wt
)
select jsonb_build_object(
  'probability_pct', round(100 * least(0.95, lane_rate * wt_rate / base), 1),
  'risk_band', case
                 when lane_rate * wt_rate / base < base     then 'Low'
                 when lane_rate * wt_rate / base < 2 * base then 'Medium'
                 else 'High'
               end,
  'average_late_pct', round(100 * base, 1),
  'lane_orders', lane_orders,
  'lane_late_pct', round(100 * lane_rate, 1)
)
from calc;
$$;

revoke all on function risk_estimate(text, text, text) from public;
grant execute on function risk_estimate(text, text, text) to anon, authenticated;
grant select on kpi_risk_backtest to anon, authenticated;

-- 4. The daily refresh job now rebuilds the model features too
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
  refresh materialized view concurrently risk_features;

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
    case when ok then 'fact_orders and risk_features refreshed; row counts match orders'
         else 'Row count mismatch between orders and fact_orders' end
  );
end;
$$;
revoke all on function refresh_analytics() from public;

-- 5. Run once to confirm the refresh still works
select refresh_analytics();
