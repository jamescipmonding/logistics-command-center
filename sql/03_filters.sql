-- 03_filters.sql: one function that powers the dashboard filters
-- Optional filters: customer state, purchase date range (all default to "no filter")

create or replace function dashboard_data(
  p_state text default null,
  p_from  date default null,
  p_to    date default null
) returns jsonb
language sql
stable
security definer
set search_path = public
as $$
with in_range as (
  select * from fact_orders
  where order_status = 'delivered'
    and delivered_at is not null
    and (p_from is null or purchased_at::date >= p_from)
    and (p_to   is null or purchased_at::date <= p_to)
),
base as (
  select * from in_range
  where p_state is null or customer_state = p_state
)
select jsonb_build_object(
  'summary', (
    select to_jsonb(t) from (
      select
        count(*) as delivered_orders,
        round(100.0 * count(*) filter (where not is_late) / nullif(count(*), 0), 1) as on_time_pct,
        round(avg(delivery_days), 1) as avg_delivery_days,
        round(avg(days_vs_estimate) filter (where is_late), 1) as avg_days_late_when_late,
        round(avg(review_score), 2) as avg_review_score
      from base
    ) t
  ),
  'monthly', coalesce((
    select jsonb_agg(to_jsonb(t) order by t.purchase_month) from (
      select purchase_month, count(*) as orders,
             round(100.0 * count(*) filter (where not is_late) / count(*), 1) as on_time_pct
      from base
      group by purchase_month
    ) t
  ), '[]'::jsonb),
  -- the state comparison ignores the state filter so you can still compare states
  'by_state', coalesce((
    select jsonb_agg(to_jsonb(t) order by t.on_time_pct) from (
      select customer_state, count(*) as orders,
             round(100.0 * count(*) filter (where not is_late) / count(*), 1) as on_time_pct
      from in_range
      group by customer_state
    ) t
  ), '[]'::jsonb),
  'buckets', coalesce((
    select jsonb_agg(to_jsonb(t) order by t.delivery_bucket) from (
      select
        case
          when days_vs_estimate <= -8 then '1. 8+ days early'
          when days_vs_estimate <= -1 then '2. 1-7 days early'
          when days_vs_estimate = 0   then '3. On the estimated day'
          when days_vs_estimate <= 7  then '4. 1-7 days late'
          else                             '5. 8+ days late'
        end as delivery_bucket,
        count(*) as orders,
        round(avg(review_score), 2) as avg_review_score
      from base
      where review_score is not null
      group by 1
    ) t
  ), '[]'::jsonb),
  'sellers', coalesce((
    select jsonb_agg(to_jsonb(t) order by t.on_time_pct) from (
      select s.seller_id, s.seller_city, s.seller_state,
             count(*) as orders,
             round(100.0 * count(*) filter (where not b.is_late) / count(*), 1) as on_time_pct,
             round(avg(b.review_score), 2) as avg_review_score
      from (select distinct order_id, seller_id from order_items) oi
      join base b    on b.order_id = oi.order_id
      join sellers s on s.seller_id = oi.seller_id
      group by s.seller_id, s.seller_city, s.seller_state
      having count(*) >= 20
      order by on_time_pct, orders desc
      limit 10
    ) t
  ), '[]'::jsonb)
);
$$;

-- Only this function is public; the raw tables and fact_orders stay locked
revoke all on function dashboard_data(text, date, date) from public;
grant execute on function dashboard_data(text, date, date) to anon, authenticated;
