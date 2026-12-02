-- 02_analytics.sql: fact table + KPI views

drop materialized view if exists fact_orders cascade;

create materialized view fact_orders as
select
  o.order_id,
  o.customer_id,
  c.customer_unique_id,
  c.customer_state,
  c.customer_city,
  o.order_status,
  o.order_purchase_timestamp                                  as purchased_at,
  o.order_delivered_carrier_date                              as shipped_at,
  o.order_delivered_customer_date                             as delivered_at,
  o.order_estimated_delivery_date                             as estimated_delivery_at,
  date_trunc('month', o.order_purchase_timestamp)::date       as purchase_month,
  -- days from purchase to delivery
  (o.order_delivered_customer_date::date
     - o.order_purchase_timestamp::date)                      as delivery_days,
  -- positive = delivered after the estimated date (late), negative = early
  (o.order_delivered_customer_date::date
     - o.order_estimated_delivery_date::date)                 as days_vs_estimate,
  (o.order_delivered_customer_date::date
     > o.order_estimated_delivery_date::date)                 as is_late,
  coalesce(i.item_count, 0)                                   as item_count,
  i.items_value,
  i.freight_value,
  r.review_score
from orders o
join customers c on c.customer_id = o.customer_id
left join (
  select order_id,
         count(*)           as item_count,
         sum(price)         as items_value,
         sum(freight_value) as freight_value
  from order_items
  group by order_id
) i on i.order_id = o.order_id
left join (
  select order_id, round(avg(review_score), 2) as review_score
  from order_reviews
  group by order_id
) r on r.order_id = o.order_id;

create unique index on fact_orders (order_id);
create index on fact_orders (purchase_month);
create index on fact_orders (customer_state);

-- KPI 1: headline numbers
create view kpi_summary as
select
  count(*)                                                       as delivered_orders,
  round(100.0 * count(*) filter (where not is_late) / count(*), 1) as on_time_pct,
  round(avg(delivery_days), 1)                                   as avg_delivery_days,
  round(avg(days_vs_estimate) filter (where is_late), 1)         as avg_days_late_when_late,
  round(avg(review_score), 2)                                    as avg_review_score
from fact_orders
where order_status = 'delivered' and delivered_at is not null;

-- KPI 2: monthly trend
create view kpi_monthly as
select
  purchase_month,
  count(*)                                                       as orders,
  round(100.0 * count(*) filter (where not is_late) / count(*), 1) as on_time_pct,
  round(avg(delivery_days), 1)                                   as avg_delivery_days,
  round(avg(review_score), 2)                                    as avg_review_score
from fact_orders
where order_status = 'delivered' and delivered_at is not null
group by purchase_month;

-- KPI 3: by customer state
create view kpi_by_state as
select
  customer_state,
  count(*)                                                       as orders,
  round(100.0 * count(*) filter (where not is_late) / count(*), 1) as on_time_pct,
  round(avg(delivery_days), 1)                                   as avg_delivery_days,
  round(avg(freight_value), 2)                                   as avg_freight,
  round(avg(review_score), 2)                                    as avg_review_score
from fact_orders
where order_status = 'delivered' and delivered_at is not null
group by customer_state;

-- KPI 4: how lateness affects customer reviews
create view kpi_delay_vs_review as
select
  case
    when days_vs_estimate <= -8 then '1. 8+ days early'
    when days_vs_estimate <= -1 then '2. 1-7 days early'
    when days_vs_estimate = 0   then '3. On the estimated day'
    when days_vs_estimate <= 7  then '4. 1-7 days late'
    else                             '5. 8+ days late'
  end                              as delivery_bucket,
  count(*)                         as orders,
  round(avg(review_score), 2)      as avg_review_score
from fact_orders
where order_status = 'delivered'
  and delivered_at is not null
  and review_score is not null
group by 1;

-- KPI 5: seller scorecard (sellers with at least 30 delivered orders)
create view kpi_seller_performance as
select
  s.seller_id,
  s.seller_city,
  s.seller_state,
  count(*)                                                       as orders,
  round(100.0 * count(*) filter (where not f.is_late) / count(*), 1) as on_time_pct,
  round(avg(f.delivery_days), 1)                                 as avg_delivery_days,
  round(avg(f.review_score), 2)                                  as avg_review_score
from (select distinct order_id, seller_id from order_items) oi
join fact_orders f on f.order_id = oi.order_id
join sellers s     on s.seller_id = oi.seller_id
where f.order_status = 'delivered' and f.delivered_at is not null
group by s.seller_id, s.seller_city, s.seller_state
having count(*) >= 30;

-- Security: the public dashboard may read ONLY the KPI views
revoke all on fact_orders from anon, authenticated;
grant select on kpi_summary, kpi_monthly, kpi_by_state,
                kpi_delay_vs_review, kpi_seller_performance
  to anon, authenticated;