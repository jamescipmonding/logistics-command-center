"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from "recharts";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  { auth: { persistSession: false, storageKey: "risk-estimator" } }
);

const STATES = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA",
  "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
];
const WEIGHTS = ["Light (up to 0.5 kg)", "Medium (0.5-2 kg)", "Heavy (2-10 kg)", "Very heavy (10+ kg)"];

type Estimate = {
  probability_pct: number;
  risk_band: string;
  average_late_pct: number;
  lane_orders: number;
  lane_late_pct: number;
};
type BacktestRow = { risk_band: string; orders: number; avg_predicted_pct: number; actual_late_pct: number };

const BAND_STYLE: Record<string, string> = {
  Low: "bg-green-100 text-green-800",
  Medium: "bg-amber-100 text-amber-800",
  High: "bg-red-100 text-red-800",
};

export default function RiskEstimator() {
  const [seller, setSeller] = useState("SP");
  const [customer, setCustomer] = useState("RJ");
  const [weight, setWeight] = useState(WEIGHTS[1]);
  const [est, setEst] = useState<Estimate | null>(null);
  const [backtest, setBacktest] = useState<BacktestRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from("kpi_risk_backtest")
      .select("*")
      .order("band_order")
      .then(({ data }) => setBacktest((data as BacktestRow[]) ?? []));
  }, []);

  useEffect(() => {
    let cancelled = false;
    supabase
      .rpc("risk_estimate", { p_seller_state: seller, p_customer_state: customer, p_weight_band: weight })
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) {
          setError(err.message);
        } else {
          setError(null);
          setEst(data as Estimate);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [seller, customer, weight]);

  const inputClass =
    "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";

  const chartData = backtest.map((r) => ({
    band: `${r.risk_band} risk`,
    "Predicted late %": Number(r.avg_predicted_pct),
    "Actual late %": Number(r.actual_late_pct),
  }));

  return (
    <section className="space-y-6 text-gray-900">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Late-delivery risk estimator</h2>
          <p className="mb-4 text-sm text-gray-500">
            Pick a route and package size to see how likely an order is to arrive after its estimated date.
          </p>
          <div className="flex flex-wrap gap-4">
            <label className="flex flex-col gap-1 text-sm text-gray-600">
              Seller state
              <select className={inputClass} value={seller} onChange={(e) => setSeller(e.target.value)}>
                {STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-gray-600">
              Customer state
              <select className={inputClass} value={customer} onChange={(e) => setCustomer(e.target.value)}>
                {STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm text-gray-600">
              Package weight
              <select className={inputClass} value={weight} onChange={(e) => setWeight(e.target.value)}>
                {WEIGHTS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error && <p className="mt-4 text-sm text-red-600">Could not load estimate: {error}</p>}
          {est && !error && (
            <div className="mt-5">
              <div className="flex items-center gap-3">
                <p className="text-4xl font-semibold">{est.probability_pct}%</p>
                <span className={`rounded-full px-3 py-1 text-sm font-medium ${BAND_STYLE[est.risk_band] ?? ""}`}>
                  {est.risk_band} risk
                </span>
              </div>
              <p className="mt-2 text-sm text-gray-500">
                Chance this order arrives late. The average across all orders is {est.average_late_pct}%.
              </p>
              <p className="mt-1 text-sm text-gray-500">
                {seller} to {customer} has {Number(est.lane_orders).toLocaleString()} past orders
                {Number(est.lane_orders) < 30 ? " (too few to be reliable)" : ""}.
              </p>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Does the model work?</h2>
          <p className="mb-4 text-sm text-gray-500">
            Trained on orders before 2018, then tested on 2018 orders it had never seen. Higher risk bands should
            see more late deliveries.
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="band" tick={{ fontSize: 12 }} />
                <YAxis unit="%" />
                <Tooltip />
                <Legend />
                <Bar dataKey="Predicted late %" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Actual late %" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-gray-400">
            {backtest.map((r) => `${r.risk_band}: ${Number(r.orders).toLocaleString()} orders`).join(" | ")}
          </p>
        </div>
      </div>
    </section>
  );
}
