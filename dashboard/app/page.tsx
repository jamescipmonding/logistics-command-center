"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

import PipelineStatus from "./PipelineStatus";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
);

const STATES = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA",
  "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
];

type Summary = {
  delivered_orders: number;
  on_time_pct: number | null;
  avg_delivery_days: number | null;
  avg_days_late_when_late: number | null;
  avg_review_score: number | null;
};
type Monthly = { purchase_month: string; orders: number; on_time_pct: number };
type StateRow = { customer_state: string; orders: number; on_time_pct: number };
type Bucket = { delivery_bucket: string; orders: number; avg_review_score: number };
type Seller = {
  seller_id: string;
  seller_city: string;
  seller_state: string;
  orders: number;
  on_time_pct: number;
  avg_review_score: number;
};
type DashboardData = {
  summary: Summary;
  monthly: Monthly[];
  by_state: StateRow[];
  buckets: Bucket[];
  sellers: Seller[];
};

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-gray-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-gray-400">{hint}</p>}
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      {subtitle && <p className="mb-4 text-sm text-gray-500">{subtitle}</p>}
      {children}
    </section>
  );
}

export default function Home() {
  const [state, setState] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const { data: result, error: err } = await supabase.rpc("dashboard_data", {
        p_state: state || null,
        p_from: from || null,
        p_to: to || null,
      });
      if (cancelled) return;
      if (err) {
        setError(err.message);
      } else {
        setError(null);
        setData(result as DashboardData);
      }
      setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [state, from, to]);

  if (error) {
    return <main className="p-10 text-red-600">Could not load data: {error}</main>;
  }
  if (!data) {
    return <main className="p-10 text-gray-500">Loading dashboard...</main>;
  }

  const { summary } = data;
  const hasOrders = Number(summary.delivered_orders) > 0;
  const filtered = state !== "" || from !== "" || to !== "";

  const monthlyData = data.monthly
    .filter((r) => r.orders >= 30)
    .map((r) => ({ month: r.purchase_month.slice(0, 7), "On-time %": Number(r.on_time_pct) }));
  const bucketData = data.buckets.map((r) => ({
    bucket: r.delivery_bucket.replace(/^\d\.\s/, ""),
    "Avg review score": Number(r.avg_review_score),
  }));
  const stateData = data.by_state.map((r) => ({
    state: r.customer_state,
    "On-time %": Number(r.on_time_pct),
  }));

  const inputClass =
    "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 bg-gray-50 p-6 text-gray-900">
      <header>
        <h1 className="text-3xl font-bold">Logistics Command Center</h1>
        <p className="text-gray-500">
          Delivery performance for {Number(summary.delivered_orders).toLocaleString()} delivered orders
          {filtered ? " (filtered)" : ""} from the Olist Brazilian e-commerce dataset, 2016-2018.
        </p>
        <PipelineStatus />
      </header>

      <section
        className="flex flex-wrap items-end gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
        aria-label="Filters"
      >
        <label className="flex flex-col gap-1 text-sm text-gray-600">
          Customer state
          <select className={inputClass} value={state} onChange={(e) => setState(e.target.value)}>
            <option value="">All states</option>
            {STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-gray-600">
          Purchased from
          <input type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-gray-600">
          Purchased to
          <input type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button
          type="button"
          disabled={!filtered}
          onClick={() => {
            setState("");
            setFrom("");
            setTo("");
          }}
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Clear filters
        </button>
        {loading && <span className="pb-2 text-sm text-gray-400">Updating...</span>}
      </section>

      {!hasOrders ? (
        <section className="rounded-xl border border-gray-200 bg-white p-10 text-center text-gray-600">
          No delivered orders match these filters. Widen the date range or choose another state.
        </section>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi label="On-time delivery" value={`${summary.on_time_pct}%`} hint="Delivered by the estimated date" />
            <Kpi label="Avg delivery time" value={`${summary.avg_delivery_days} days`} hint="Purchase to doorstep" />
            <Kpi
              label="Avg delay when late"
              value={summary.avg_days_late_when_late === null ? "None late" : `${summary.avg_days_late_when_late} days`}
              hint="Past the estimate"
            />
            <Kpi
              label="Avg review score"
              value={summary.avg_review_score === null ? "No reviews" : `${summary.avg_review_score} / 5`}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="On-time delivery by month" subtitle="Share of orders delivered by the estimated date">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} unit="%" />
                    <Tooltip />
                    <Line type="monotone" dataKey="On-time %" stroke="#2563eb" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card title="Late deliveries hurt reviews" subtitle="Average review score by delivery timing vs. the estimate">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bucketData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 10 }} interval={0} />
                    <YAxis domain={[1, 5]} />
                    <Tooltip />
                    <Bar dataKey="Avg review score" fill="#16a34a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card
            title="On-time delivery by customer state"
            subtitle={state ? `Showing all states for the chosen dates; ${state} is highlighted` : "Lowest-performing states first"}
          >
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stateData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="state" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" />
                  <Tooltip />
                  <Bar dataKey="On-time %" radius={[4, 4, 0, 0]}>
                    {stateData.map((d) => (
                      <Cell key={d.state} fill={d.state === state ? "#dc2626" : "#f59e0b"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card title="Sellers needing attention" subtitle="Lowest on-time rate among sellers with 20+ delivered orders in this view">
            {data.sellers.length === 0 ? (
              <p className="text-sm text-gray-500">No seller has 20 or more orders for these filters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b text-gray-500">
                    <tr>
                      <th className="py-2">Seller</th>
                      <th>City</th>
                      <th>State</th>
                      <th className="text-right">Orders</th>
                      <th className="text-right">On-time %</th>
                      <th className="text-right">Avg review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.sellers.map((s) => (
                      <tr key={s.seller_id} className="border-b last:border-0">
                        <td className="py-2 font-mono text-xs">{s.seller_id.slice(0, 8)}</td>
                        <td>{s.seller_city}</td>
                        <td>{s.seller_state}</td>
                        <td className="text-right">{s.orders}</td>
                        <td className="text-right">{s.on_time_pct}%</td>
                        <td className="text-right">{s.avg_review_score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </main>
  );
}
