import React, { useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  Users,
  MessagesSquare,
  Activity,
  UserRoundX,
  Flag,
} from "lucide-react";
import { Link } from "react-router-dom";
export default function Overview({ data: d }) {
  const [monthly, set] = useState(false);
  const series = Array.from({ length: monthly ? 12 : 30 }, (_, i) => {
    const dt = new Date(d.day);
    if (monthly) {
      dt.setUTCDate(1);
      dt.setUTCMonth(dt.getUTCMonth() + i - 11);
    } else dt.setUTCDate(dt.getUTCDate() + i - 29);
    const key = dt.toISOString().slice(0, monthly ? 7 : 10);
    const value = (a) => a.find((x) => x._id === key)?.count || 0;
    return {
      label: dt.toLocaleDateString("en-GB", {
        timeZone: "UTC",
        month: "short",
        ...(monthly ? { year: "2-digit" } : { day: "numeric" }),
      }),
      Messages: value(monthly ? d.monthly : d.daily),
      Registrations: value(monthly ? d.monthlyJoins : d.joins),
    };
  });
  return (
    <>
      <div className="metrics">
        {[
          ["Total users", d.users, Users],
          ["Total messages", d.messages, MessagesSquare],
          ["Active users", d.active, Activity],
          ["Blocked users", d.blocked, UserRoundX],
          ["Reported", d.reported, Flag],
        ].map(([label, n, Icon], index) => (
          <div className="card" key={label}>
            <div className="row">
              <p className="text-sm">{label}</p>
              <Icon
                size={32}
                style={{
                  padding: 7,
                  borderRadius: 10,
                  background: [
                    "#ece9ff",
                    "#e2f3ff",
                    "#daf8eb",
                    "#ffedd5",
                    "#ffe4ec",
                  ][index],
                }}
                color={
                  ["#5840c6", "#0369a1", "#047857", "#b45309", "#be123c"][index]
                }
              />
            </div>
            <b className="block text-3xl mt-3">{n.toLocaleString()}</b>
          </div>
        ))}
      </div>
      <div className="card">
        <div className="row">
          <h2>Platform activity</h2>
          <select
            aria-label="Chart interval"
            value={monthly ? "months" : "days"}
            onChange={(e) => set(e.target.value === "months")}
          >
            <option value="days">Last 30 days</option>
            <option value="months">Last 12 months</option>
          </select>
        </div>
        <div className="row text-sm my-5">
          <p>
            Messages today <b>{d.today}</b>
          </p>
          <p>
            This week <b>{d.thisWeek}</b>
          </p>
          <p>
            This month <b>{d.thisMonth}</b>
          </p>
          <Link className="tag" to="/moderation">
            {d.pending} pending reports →
          </Link>
        </div>
        <ResponsiveContainer width="100%" height={285}>
          <AreaChart data={series} margin={{ right: 15 }}>
            <CartesianGrid
              vertical={false}
              stroke="var(--line)"
              strokeDasharray="4 4"
            />
            <XAxis dataKey="label" fontSize={11} minTickGap={24} />
            <YAxis allowDecimals={false} width={36} fontSize={12} />
            <Tooltip
              contentStyle={{ background: "var(--panel)", borderRadius: 10 }}
            />
            <Legend />
            <Area
              dataKey="Messages"
              stroke="#7467fa"
              fill="#7467fa"
              strokeWidth={3}
              fillOpacity={0.14}
            />
            <Area
              dataKey="Registrations"
              stroke="#10b99b"
              fill="#10b99b"
              strokeWidth={2}
              fillOpacity={0.1}
            />
          </AreaChart>
        </ResponsiveContainer>
        <p className="text-xs mt-4">
          UTC periods · Active users received a message in the last 30 days.
        </p>
      </div>
      <Log items={d.recent} />
    </>
  );
}

import { Log } from "./Views";
