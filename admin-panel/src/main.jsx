import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  useSearchParams,
} from "react-router-dom";
import { api } from "./api";
import { Shell, Login } from "./Shell";
const Overview = React.lazy(() => import("./Overview"));
import { UsersTable, Reports, Log, Settings } from "./Views";
import "./style.css";
document.documentElement.classList.toggle(
  "dark",
  localStorage.theme === "dark",
);
function Resource({ path, children }) {
  const [version, reload] = useState(0),
    [result, set] = useState({}),
    [busy, lock] = useState(false),
    [notice, say] = useState("");
  const key = path + "#" + version;
  const polling = path.startsWith("/users?") || path === "/dashboard";
  useEffect(() => {
    if (!polling || busy) return;
    let live = true;
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const data = await api.get(path);
        if (live) set({ key, data });
      } catch {
        if (live) say("Refresh failed. Try again.");
      }
    };
    const timer = setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [path, key, busy, polling]);
  useEffect(() => {
    let live = true;
    const request =
      path === "/settings"
        ? Promise.all([
            api.get(path),
            api.get("/admins"),
            api.get("/promos"),
            api.get("/billing"),
          ])
        : api.get(path);
    request
      .then((data) => live && set({ key, data }))
      .catch((e) => live && set({ key, error: e.message }));
    return () => {
      live = false;
    };
  }, [key, path]);
  async function run(method, url, data) {
    if (busy) return;
    lock(true);
    say("");
    try {
      await api.request({ method, url, data });
      if (url === "/logout") window.dispatchEvent(new Event("expired"));
      else {
        say("Changes saved");
        reload((n) => n + 1);
      }
    } catch (e) {
      say(e.message);
    } finally {
      lock(false);
    }
  }
  if (result.key !== key) return <p role="status">Loading…</p>;
  if (result.error)
    return (
      <div role="alert">
        {result.error}{" "}
        <button className="btn" onClick={() => reload(version + 1)}>
          Retry
        </button>
      </div>
    );
  return (
    <>
      {notice && (
        <div role="status" className="card">
          {notice}
        </div>
      )}
      <fieldset disabled={busy} className="grid gap-4 min-w-0">
        {children(result.data, run)}
      </fieldset>
    </>
  );
}
function Listing({ kind, owner }) {
  const [params, update] = useSearchParams();
  const moderation = kind === "moderation",
    history = moderation && params.has("history"),
    users = kind === "users",
    logs = kind === "logs" || history;
  const page = Number(params.get("page")) || 1;
  const query = new URLSearchParams(params);
  query.delete("history");
  if (history) query.set("moderation", "1");
  if (moderation && !history && !query.has("status"))
    query.set("status", "pending");
  const path =
    "/" + (logs ? "logs" : users ? "users" : "messages") + "?" + query;
  function apply(e) {
    e.preventDefault();
    const next = new URLSearchParams();
    for (const [k, v] of new FormData(e.target)) if (v) next.set(k, v);
    update(next);
  }
  function jump(n) {
    params.set("page", n);
    update(params);
  }
  return (
    <>
      {moderation && (
        <div className="row">
          <Link
            className="btn"
            to={history ? "/moderation" : "/moderation?history=1"}
          >
            {history ? "Pending reports" : "Moderation history"}
          </Link>
          <Link className="btn" to="/users">
            Manage user blocks
          </Link>
        </div>
      )}
      {!logs && (
        <>
          <p>
            {users
              ? "Registered link owners · Refreshes every 20 seconds. Anonymous visitors are not listed."
              : "Only recipient-reported messages are shown. Flags are automated suggestions."}
          </p>
          <form
            key={params.toString()}
            className="flex gap-2 flex-wrap"
            onSubmit={apply}
          >
            <input
              name={users ? "q" : "recipient"}
              aria-label={users ? "Search users" : "Recipient ID"}
              defaultValue={params.get(users ? "q" : "recipient") || ""}
              placeholder={users ? "Search users" : "Recipient ID"}
            />
            <input
              type="date"
              aria-label="UTC date"
              name="date"
              defaultValue={params.get("date") || ""}
            />
            {!users && (
              <>
                <select
                  aria-label="Status"
                  name="status"
                  defaultValue={query.get("status") || ""}
                >
                  {!moderation && <option value="">All reports</option>}
                  <option value="pending">Pending</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="inappropriate">Inappropriate</option>
                </select>
                <select
                  name="flag"
                  aria-label="Detection"
                  defaultValue={query.get("flag") || ""}
                >
                  <option value="">All flags</option>
                  <option value="spam">Possible spam</option>
                  <option value="abuse">Possible abuse</option>
                </select>
              </>
            )}
            <button className="primary">Apply</button>
            <button type="button" className="btn" onClick={() => update({})}>
              Clear
            </button>
          </form>
        </>
      )}
      <Resource path={path}>
        {({ items, total }, run) => (
          <>
            {!items.length ? (
              <p className="card">No matching records.</p>
            ) : logs ? (
              <Log items={items} />
            ) : users ? (
              <UsersTable items={items} run={run} owner={owner} />
            ) : (
              <Reports items={items} run={run} />
            )}
            <div className="row">
              <button
                className="btn"
                disabled={page <= 1}
                onClick={() => jump(page - 1)}
              >
                Previous
              </button>
              <p>
                Page {page} · {total} records
              </p>
              <button
                className="btn"
                disabled={page * 15 >= total}
                onClick={() => jump(page + 1)}
              >
                Next
              </button>
            </div>
          </>
        )}
      </Resource>
    </>
  );
}
function App() {
  const [me, set] = useState(),
    [error, fail] = useState("");
  useEffect(() => {
    const expired = () => set(null);
    window.addEventListener("expired", expired);
    api
      .get("/me")
      .then(set)
      .catch((e) => {
        if (e.message !== "Sign in required") fail(e.message);
      });
    return () => window.removeEventListener("expired", expired);
  }, []);
  if (me === undefined)
    return (
      <main className="p-8">
        {error ? (
          <button className="btn" onClick={() => location.reload()}>
            {error} Retry
          </button>
        ) : (
          "Loading…"
        )}
      </main>
    );
  if (!me)
    return (
      <Login
        signIn={async (body) => {
          fail("");
          set(await api.post("/login", body));
        }}
      />
    );
  return (
    <Shell
      me={me}
      logout={() =>
        api
          .post("/logout")
          .then(() => set(null))
          .catch((e) => fail(e.message))
      }
    >
      {error && <p role="alert">{error}</p>}
      <Routes>
        <Route
          path="/"
          element={
            <Resource path="/dashboard">
              {(d) => (
                <React.Suspense fallback={<p>Loading charts…</p>}>
                  <Overview data={d} />
                </React.Suspense>
              )}
            </Resource>
          }
        />
        {["users", "messages", "moderation", "logs"].map((k) => (
          <Route
            key={k}
            path={"/" + k}
            element={<Listing key={k} kind={k} owner={me.role === "owner"} />}
          />
        ))}
        {me.role === "owner" && (
          <Route
            path="/settings"
            element={
              <Resource path="/settings">
                {([config, admins, promos, billing], run) => (
                  <Settings {...{ config, admins, promos, billing, run }} />
                )}
              </Resource>
            }
          />
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
