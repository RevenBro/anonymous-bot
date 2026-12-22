import React, { useState } from "react";
import { api } from "./api";

import { Link } from "react-router-dom";
const date = (v) =>
  new Date(v).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export function Log({ items }) {
  return (
    <div className="card">
      <h2>Recent activity</h2>
      {items.map((x) => (
        <div key={x._id} className="row py-3 text-sm">
          <div>
            <strong>{x.action}</strong>
            <p className="break-all">
              {x.actor} · {x.target || "Console"}
            </p>
          </div>
          <p>{new Date(x.createdAt).toLocaleString()}</p>
        </div>
      ))}
    </div>
  );
}
export function UsersTable({ items, run, owner }) {
  const [detail, set] = useState();
  return (
    <>
      <div className="card overflow-auto">
        <table>
          <thead>
            <tr>
              {[
                "User ID",
                "Username",
                "Registered",
                "Received",
                "Plan",
                "Status",
                "Actions",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((u) => (
              <tr key={u._id}>
                <td>{u._id}</td>
                <td>{u.username ? "@" + u.username : u.firstName || "—"}</td>
                <td>{date(u.createdAt)}</td>
                <td>{u.received}</td>
                <td>
                  {new Date(u.premiumUntil) > new Date() ? (
                    <span className="tag">
                      Premium · {date(u.premiumUntil)}
                    </span>
                  ) : (
                    "Free"
                  )}
                </td>
                <td>
                  <span className="tag">
                    {u.isBlocked ? "Blocked" : "Active"}
                  </span>
                </td>
                <td>
                  <button className="btn mr-2" onClick={() => set(u)}>
                    Details
                  </button>
                  <button
                    className="danger"
                    onClick={() => {
                      if (
                        confirm(
                          (u.isBlocked ? "Unblock" : "Block") +
                            " this link owner?",
                        )
                      )
                        run("patch", "/users/" + u._id, {
                          isBlocked: !u.isBlocked,
                        });
                    }}
                  >
                    {u.isBlocked ? "Unblock" : "Block"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {detail && (
        <div className="card row">
          <div>
            <h2>{detail.firstName}</h2>
            <p>Invites · {detail.invites || 0}</p>
            {owner && (
              <form
                className="flex gap-2 mt-3 flex-wrap"
                onSubmit={(e) => {
                  e.preventDefault();
                  const days = Number(new FormData(e.target).get("days"));
                  if (
                    confirm(
                      days
                        ? "Extend Premium by " + days + " days?"
                        : "Remove all remaining Premium time?",
                    )
                  ) {
                    run("patch", "/users/" + detail._id + "/premium", { days });
                    set(null);
                  }
                }}
              >
                <select
                  name="days"
                  aria-label="Premium duration"
                  defaultValue="30"
                >
                  {[7, 30, 90, 180, 365, 0].map((d) => (
                    <option value={d} key={d}>
                      {d ? "Add " + d + " days" : "Revoke Premium"}
                    </option>
                  ))}
                </select>
                <button className="primary">Update Premium</button>
              </form>
            )}
            <p>
              {detail._id} · {detail.received} received
            </p>
          </div>
          <Link className="btn" to={"/messages?recipient=" + detail._id}>
            Reports for this recipient
          </Link>
          <button className="btn" onClick={() => set(null)}>
            Close
          </button>
        </div>
      )}
    </>
  );
}
export function Reports({ items, run }) {
  return items.map((m) => (
    <article className="card grid gap-4" key={m._id}>
      <div className="row">
        <strong>Reported for {m.reason}</strong>
        <span className="tag">{m.moderationStatus}</span>
        <p>{date(m.createdAt)}</p>
      </div>
      <div className="whitespace-pre-wrap wrap-anywhere" dir="auto">
        {m.content}
      </div>
      {m.thumbnail && (
        <details>
          <summary className="cursor-pointer">View reported photo</summary>
          <img
            alt="Reported attachment"
            src={"data:image/jpeg;base64," + m.thumbnail}
          />
        </details>
      )}
      <p className="text-sm break-all">Recipient · {m.recipientId}</p>
      <div className="flex flex-wrap gap-2">
        {m.flags.map((f) => (
          <span className="tag" key={f}>
            {f}
          </span>
        ))}
      </div>
      <div className="flex gap-2 flex-wrap">
        {["reviewed", "inappropriate", "pending"]
          .filter((s) => s !== m.moderationStatus)
          .map((s) => (
            <button
              key={s}
              className="btn"
              onClick={() => run("patch", "/messages/" + m._id, { status: s })}
            >
              Mark {s}
            </button>
          ))}
        <button
          className="danger"
          onClick={() =>
            confirm(
              "Permanently remove this report and message from the database? Telegram copies will remain.",
            ) && run("delete", "/messages/" + m._id)
          }
        >
          Delete
        </button>
      </div>
    </article>
  ));
}
function StarsPanel({ billing, run }) {
  const [balance, setBalance] = useState("…");
  function refresh() {
    setBalance("…");
    api
      .get("/stars")
      .then((b) => setBalance(b.amount + " ⭐"))
      .catch(() => setBalance("Unavailable"));
  }
  React.useEffect(refresh, []);
  return (
    <section className="card grid gap-4">
      <h2>Telegram Stars</h2>
      <div>
        Bot balance · <strong>{balance}</strong>{" "}
        <button onClick={refresh}>Refresh</button>
      </div>
      <p>
        Gross sales · {billing.total} ⭐ across {billing.count} payments
      </p>
      <form
        className="grid gap-4"
        key={JSON.stringify(billing.prices)}
        onSubmit={(e) => {
          e.preventDefault();
          run(
            "patch",
            "/prices",
            Object.fromEntries(
              [...new FormData(e.currentTarget)].map(([k, v]) => [
                k,
                Number(v),
              ]),
            ),
          );
        }}
      >
        <h2>Premium prices (Stars)</h2>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {Object.entries(billing.prices || {}).map(([days, value]) => (
            <label key={days}>
              {days} days
              <input
                className="w-full"
                type="number"
                required
                min="1"
                max="10000"
                name={days}
                defaultValue={value}
              />
            </label>
          ))}
        </div>
        <p>
          New invoices use the updated prices. Existing invoices keep their
          original price until expiry.
        </p>
        <button className="primary">Save prices</button>
      </form>
    </section>
  );
}
export function Settings({ config, admins, promos, billing, run }) {
  const keys = ["maxLength", "maxMessages", "intervalSeconds"];
  function save(e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const body = {
      enabled: form.has("enabled"),
      maintenance: form.has("maintenance"),
      welcome: form.get("welcome"),
    };
    keys.forEach((k) => (body[k] = Number(form.get(k))));
    run("patch", "/settings", body);
  }
  return (
    <>
      <StarsPanel billing={billing} run={run} />
      <form className="grid gap-4" onSubmit={save}>
        <section className="card grid gap-4">
          <h2>General settings</h2>
          <label>
            <input
              type="checkbox"
              name="maintenance"
              defaultChecked={config.maintenance}
            />{" "}
            Maintenance mode
          </label>
        </section>
        <section className="card grid gap-4">
          <h2>Bot settings</h2>
          <label>
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={config.enabled}
            />{" "}
            Enable bot
          </label>
          <label>
            Welcome message
            <textarea
              required
              maxLength={800}
              name="welcome"
              defaultValue={config.welcome}
            />
          </label>
        </section>
        <section className="card grid gap-4">
          <h2>Message settings</h2>
          <div className="grid sm:grid-cols-3 gap-4">
            {keys.map((k, i) => (
              <label key={k}>
                {
                  [
                    "Maximum length",
                    "Messages per interval",
                    "Interval (seconds)",
                  ][i]
                }
                <input
                  type="number"
                  required
                  min={i === 2 ? 2 : 1}
                  max={[3500, 1000, 86400][i]}
                  name={k}
                  defaultValue={config[k]}
                />
              </label>
            ))}
          </div>
          <button className="primary justify-self-start">Save settings</button>
        </section>
      </form>
      <section className="card">
        <h2>Payment support</h2>
        <p>
          Users can read answers in /paysupport. The bot displays the latest
          five requests.
        </p>
        {!billing.tickets.length && <p>No requests yet.</p>}
        {billing.tickets.map((t) => (
          <details key={t._id} className="py-2">
            <summary className="cursor-pointer break-all">
              {t.answer ? "Answered" : "Open"} · {date(t.createdAt)} ·{" "}
              {t.account}
            </summary>
            <p className="break-all">{t.question}</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run("patch", "/tickets/" + t._id, {
                  answer: new FormData(e.target).get("answer"),
                });
              }}
            >
              <label>
                Answer
                <textarea
                  required
                  maxLength={800}
                  name="answer"
                  defaultValue={t.answer}
                />
              </label>
              <button className="primary mt-2">Publish reply</button>
            </form>
          </details>
        ))}
      </section>
      <section className="card overflow-auto">
        <h2>Recent Stars payments</h2>
        {!billing.orders.length ? (
          <p>No payments yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Account</th>
                <th>Days</th>
                <th>Stars</th>
              </tr>
            </thead>
            <tbody>
              {billing.orders.map((o) => (
                <tr key={o._id}>
                  <td>{date(o.paidAt)}</td>
                  <td>{o.account}</td>
                  <td>{o.days}</td>
                  <td>{o.stars}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="card">
        <h2>Premium promo codes</h2>
        <form
          className="grid gap-3 sm:grid-cols-2 my-4"
          onSubmit={(e) => {
            e.preventDefault();
            const { code, days, remaining, validDays } = Object.fromEntries(
              new FormData(e.target),
            );
            run("post", "/promos", {
              code,
              days: +days,
              remaining: +remaining,
              validDays: +validDays,
            });
          }}
        >
          <label>
            Code
            <input
              name="code"
              required
              minLength={4}
              maxLength={32}
              placeholder="Example: SPRING26"
            />
          </label>
          <label>
            Premium days
            <input
              required
              type="number"
              name="days"
              defaultValue={7}
              min={1}
              max={365}
            />
          </label>
          <label>
            Redemptions
            <input
              required
              type="number"
              name="remaining"
              defaultValue={1}
              min={1}
              max={10000}
            />
          </label>
          <label>
            Valid for (days)
            <input
              required
              type="number"
              name="validDays"
              defaultValue={30}
              min={1}
              max={365}
            />
          </label>
          <button className="primary">Create code</button>
        </form>
        {promos.length === 0 && <p>No promo codes yet.</p>}
        {promos.map((p) => (
          <div className="row py-2" key={p._id}>
            <div>
              <strong className="break-all">{p.code}</strong>
              <p>
                {p.days} days · {p.remaining} left · expires {date(p.expiresAt)}
              </p>
            </div>
            {p.active &&
            p.remaining > 0 &&
            new Date(p.expiresAt) > new Date() ? (
              <button
                className="danger"
                onClick={() =>
                  confirm("Disable " + p.code + "?") &&
                  run("delete", "/promos/" + p._id)
                }
              >
                Disable
              </button>
            ) : (
              <span className="tag">Inactive</span>
            )}
          </div>
        ))}
      </section>
      <section className="card">
        <h2>Security settings</h2>
        <p className="my-2">
          Sign-in is limited to 10 attempts per 15 minutes per IP. Sign out to
          revoke all sessions for this account.
        </p>
        <button className="btn" onClick={() => run("post", "/logout")}>
          Sign out everywhere
        </button>
      </section>
      <section className="card grid gap-4">
        <h2>Admin management</h2>
        {admins.map((a) => (
          <div className="row" key={a._id}>
            <div>
              <strong>
                {a.username} · {a.role}
              </strong>
              <p className="break-all">{a.email}</p>
            </div>
            {a.role !== "owner" && (
              <button
                className="btn"
                onClick={() =>
                  run("patch", "/admins/" + a._id, { isActive: !a.isActive })
                }
              >
                {a.isActive ? "Disable" : "Enable"}
              </button>
            )}
          </div>
        ))}
        <form
          className="grid gap-3 md:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run("post", "/admins", Object.fromEntries(new FormData(e.target)));
          }}
        >
          <label>
            Username
            <input required name="username" pattern="[a-z0-9_\-]{3,32}" />
          </label>
          <label>
            Email
            <input required type="email" name="email" />
          </label>
          <label>
            Password (12–72 bytes)
            <input
              required
              minLength={12}
              type="password"
              autoComplete="new-password"
              name="password"
            />
          </label>
          <button className="primary self-end">Add moderator</button>
        </form>
      </section>
    </>
  );
}
