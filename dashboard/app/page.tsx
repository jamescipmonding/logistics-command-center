"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
);

type Summary = {
  delivered_orders: number;
  on_time_pct: number;
  avg_delivery_days: number;
  avg_days_late_when_late: number;
  avg_review_score: number;
};
type Monthly = { purchase_month: string; orders: number; on_time_pct: number; avg_delivery_days: number };
type StateRow = { customer_state: string; orders: number; on_time_pct: number; avg_delivery_days: number };
type Bucket = { delivery_bucket: string; orders: number; avg_review_score: number };
type Seller = {
  seller_id: string;
  seller_city: string;
  seller_state: string;
  orders: number;
  on_time_pct: number;
  avg_review_score: number;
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
  const [summary, setSummary] = useState<Summary | null>(null);
  const [monthly, setMonthly] = useState<Monthly[]>([]);
  const [states, setStates] = useState<StateRow[]>([]);
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const [s, m, st, b, sel] = await Promise.all([
        supabase.from("kpi_summary").select("*").single(),
        supabase.from("kpi_monthly").select("*").order("purchase_month"),
        supabase.from("kpi_by_state").select("*").order("on_time_pct"),
        supabase.from("kpi_delay_vs_review").select("*").order("delivery_bucket"),
        supabase.from("kpi_seller_performance").select("*").order("on_time_pct").limit(10),
      ]);
      const err = s.error || m.error || st.error || b.error || sel.error;
      if (err) {
        setError(err.message);
        return;
      }
      setSummary(s.data as Summary);
      // hide the tiny months at the start/end of the dataset
      setMonthly((m.data as Monthly[]).filter((r) => r.orders >= 100));
      setStates(st.data as StateRow[]);
      setBuckets(b.data as Bucket[]);
      setSellers(sel.data as Seller[]);
    }
    load();
  }, []);

  if (error) {
    return <main className="p-10 text-red-600">Could not load data: {error}</main>;
  }
  if (!summary) {
    return <main className="p-10 text-gray-500">Loading dashboard...</main>;
  }

  const monthlyData = monthly.map((r) => ({
    month: r.purchase_month.slice(0, 7),
    "On-time %": Number(r.on_time_pct),
  }));
  const bucketData = buckets.map((r) => ({
    bucket: r.delivery_bucket.replace(/^\d\.\s/, ""),
    "Avg review score": Number(r.avg_review_score),
  }));
  const stateData = states.map((r) => ({
    state: r.customer_state,
    "On-time %": Number(r.on_time_pct),
  }));

  return (
    <main className="mx-auto max-w-6xl space-y-6 bg-gray-50 p-6 text-gray-900">
      <header>
        <h1 className="text-3xl font-bold">Logistics Command Center</h1>
        <p className="text-gray-500">
          Delivery performance for {Number(summary.delivered_orders).toLocaleString()} delivered orders
          (Olist Brazilian e-commerce, 2016-2018).
        </p>
      </header>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="On-time delivery" value={`${summary.on_time_pct}%`} hint="Delivered by the estimated date" />
        <Kpi label="Avg delivery time" value={`${summary.avg_delivery_days} days`} hint="Purchase to doorstep" />
        <Kpi label="Avg delay when late" value={`${summary.avg_days_late_when_late} days`} hint="Past the estimate" />
        <Kpi label="Avg review score" value={`${summary.avg_review_score} / 5`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="On-time delivery by month" subtitle="Share of orders delivered by the estimated date">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis domain={[70, 100]} unit="%" />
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
                <XAxis <XAxis dataKey="bucket" tick={{ fontSize: 10 }} interval={0} /> tick={{ fontSize: 11 }} />
                <YAxis domain={[1, 5]} />
                <Tooltip />
                <Bar dataKey="Avg review score" fill="#16a34a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card title="On-time delivery by customer state" subtitle="Lowest-performing states first">
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stateData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="state" tick={{ fontSize: 11 }} />
              <YAxis domain={[60, 100]} unit="%" />
              <Tooltip />
              <Bar dataKey="On-time %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title="Sellers needing attention" subtitle="Lowest on-time rate among sellers with 30+ delivered orders">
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
              {sellers.map((s) => (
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
      </Card>
    </main>
  );
}