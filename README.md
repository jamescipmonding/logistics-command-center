# Logistics Command Center

An end-to-end analytics project that turns raw e-commerce order data into a live delivery-performance dashboard.

**Live demo: https://logistics-command-center-tau.vercel.app/**

## What it does

Analyzes about 96,000 delivered orders from a Brazilian e-commerce marketplace (2016-2018) and answers the questions a logistics team cares about: Are we delivering on time? Where are we failing? Does lateness cost us customer satisfaction?

## Key findings

- **93.2%** of orders arrive by the estimated delivery date; average delivery takes **12.5 days**.
- When an order is late, it is late by **10.6 days** on average.
- **Lateness hurts reviews badly:** orders that arrive 8+ days late average roughly 1.7 stars, versus about 4.3 for orders that arrive early.
- On-time performance dipped to roughly **81%** in early 2018, well below the overall average.
- Regional gaps are large: **Alagoas (AL)** has the lowest on-time rate (about 78%), and several Sao Paulo sellers fall below 80%.

## Architecture

Raw CSVs -> Node.js loader -> Supabase (PostgreSQL) -> SQL analytics layer -> Next.js dashboard on Vercel

| Layer | What it does |
|---|---|
| Ingestion | A Node.js script streams 9 CSV files into Postgres using COPY, and collapses 1M geolocation rows to one row per zip prefix. |
| Storage | Supabase (PostgreSQL) with typed tables, primary keys, and Row Level Security enabled on every table. |
| Analytics | A materialized view (`fact_orders`) with one clean row per order, plus five KPI views built with CTEs, joins, aggregates, and FILTER clauses. |
| Security | Raw tables are locked. The public dashboard can read only the five aggregated KPI views. |
| Frontend | Next.js (React, TypeScript, Tailwind) with Recharts, deployed on Vercel. |

## Data model

Source tables: customers, sellers, products, orders, order_items, order_payments, order_reviews, geolocation_zip, product_category_translation.

Analytics objects: `fact_orders` (materialized view), `kpi_summary`, `kpi_monthly`, `kpi_by_state`, `kpi_delay_vs_review`, `kpi_seller_performance`.

## Project structure

- `data/` - raw CSVs (not committed)
- `sql/01_schema.sql` - tables and Row Level Security
- `sql/02_analytics.sql` - fact table, KPI views, and access grants
- `scripts/load_data.js` - CSV loader
- `dashboard/` - Next.js app

## Run it yourself

1. Create a Supabase project and run `sql/01_schema.sql` in the SQL Editor.
2. Download the Olist dataset from Kaggle into `data/`.
3. Add your Supabase connection string to a `.env` file as `DATABASE_URL`, then run `node --env-file=.env scripts/load_data.js`.
4. Run `sql/02_analytics.sql` in the SQL Editor.
5. In `dashboard/`, create `.env.local` with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, then run `npm install` and `npm run dev`.

## Data source

[Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) on Kaggle. Please check the dataset page for its license terms before reusing the data.

## Possible next steps

- Add date and state filters to the dashboard.
- Schedule automatic data refreshes (for example with `pg_cron` or a GitHub Action).
- Build a simple late-delivery risk score.

## Author

James Monding
