import React, { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Send,
  LayoutDashboard,
  Users,
  MessagesSquare,
  ShieldCheck,
  Settings,
  History,
  Sun,
  Moon,
  Menu,
  X,
  LogOut,
  Eye,
  EyeOff,
  ArrowRight,
  LockKeyhole,
  UserRound,
} from "lucide-react";
function Logo() {
  return (
    <div className="flex gap-2 items-center font-bold text-2xl tracking-tight">
      <span className="logo">
        <Send size={21} />
      </span>
      Veil
    </div>
  );
}
export function Theme() {
  const [dark, set] = useState(
    document.documentElement.classList.contains("dark"),
  );
  return (
    <button
      className="icon"
      aria-label="Toggle theme"
      onClick={() => {
        set(!dark);
        document.documentElement.classList.toggle("dark", !dark);
        localStorage.theme = dark ? "light" : "dark";
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
function Sky() {
  return (
    <svg aria-hidden="true" className="sky" viewBox="0 0 640 640">
      <defs>
        <linearGradient id="wing" x2=".6" y2="1">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#b4c6ff" />
        </linearGradient>
      </defs>
      {Array.from({ length: 64 }, (_, i) => (
        <circle
          key={i}
          cx={(i * 139) % 640}
          cy={(i * i * 37) % 600}
          r={(i % 3) * 0.55 + 0.45}
          fill="white"
          opacity=".55"
        />
      ))}
      {[185, 240, 295].map((r) => (
        <circle
          key={r}
          cx="320"
          cy="310"
          r={r}
          fill="none"
          stroke="#fff"
          opacity=".11"
        />
      ))}
      <path
        d="M-15 507 C168 533 316 384 193 372 C93 363 167 561 327 318"
        stroke="white"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeDasharray="8 10"
        fill="none"
        opacity=".8"
      />
      <g style={{ filter: "drop-shadow(0 26px 28px #1f157555)" }}>
        <path d="M163 263 503 139 300 301Z" fill="white" />
        <path d="M300 301 503 139 313 388Z" fill="#8299ed" />
        <path d="M313 388 340 314 390 333Z" fill="#5262cb" />
        <path d="M335 313 503 139 432 384Z" fill="url(#wing)" />
      </g>
      {[
        [145, 185],
        [439, 443],
        [519, 281],
        [279, 123],
        [93, 340],
      ].map(([x, y], i) => (
        <path
          key={x}
          transform={
            "translate(" + x + " " + y + ") scale(" + (i % 2 ? 1 : 0.65) + ")"
          }
          d="M0-19Q2-2 16 0Q2 2 0 19Q-2 2-16 0Q-2-2 0-19"
          fill="#e6edff"
        />
      ))}
    </svg>
  );
}
export function Login({ signIn }) {
  const [visible, toggle] = useState(false),
    [busy, set] = useState(false),
    [error, fail] = useState("");
  async function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    set(true);
    fail("");
    try {
      await signIn({
        login: form.get("login"),
        password: form.get("password"),
        remember: form.has("remember"),
      });
    } catch (e) {
      fail(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <main className="login">
      <div className="art">
        <Logo />
        <Sky />
        <div className="intro">
          <h2>Anonymous messaging</h2>
          <p>Manage your community and keep conversations safe.</p>
        </div>
      </div>
      <section className="relative flex items-center justify-center p-7">
        <div className="absolute top-7 right-7">
          <Theme />
        </div>
        <form className="w-full max-w-100 grid gap-5" onSubmit={submit}>
          <div className="mobile">
            <Logo />
          </div>
          <div className="mb-3">
            <div className="eyebrow mb-3">Admin console</div>
            <h1>Welcome back</h1>
            <p className="mt-2">Sign in to your Veil administrator account.</p>
          </div>
          <label>
            Email or username
            <div className="field">
              <UserRound />
              <input
                autoComplete="username"
                name="login"
                placeholder="Enter email or username"
                required
              />
            </div>
          </label>
          <label>
            Password
            <div className="field">
              <LockKeyhole />
              <input
                autoComplete="current-password"
                name="password"
                type={visible ? "text" : "password"}
                placeholder="Enter password"
                required
              />
              <button
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => toggle(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          <label className="flex items-center gap-2">
            <input name="remember" type="checkbox" />
            Remember me for 7 days
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary py-3!" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
            <ArrowRight />
          </button>
          <p className="flex justify-center items-center gap-2 text-xs mt-3">
            <ShieldCheck size={16} />
            Authorized administrators only
          </p>
        </form>
      </section>
    </main>
  );
}
const links = [
  ["/", "Overview", LayoutDashboard],
  ["/users", "Users", Users],
  ["/messages", "Messages", MessagesSquare],
  ["/moderation", "Moderation", ShieldCheck],
  ["/logs", "Activity logs", History],
  ["/settings", "Settings", Settings],
];
export function Shell({ me, logout, children }) {
  const [open, set] = useState(false),
    path = useLocation().pathname;
  return (
    <div className="shell">
      {open && (
        <button
          aria-label="Close"
          className="fixed inset-0 bg-black/40 z-10"
          onClick={() => set(false)}
        />
      )}
      <aside className={open ? "open" : ""}>
        <div className="flex items-center justify-between mb-12">
          <Logo />
          <button className="mobile" onClick={() => set(false)}>
            <X />
          </button>
        </div>
        <p className="eyebrow px-3 mb-3">Workspace</p>
        {links.map(([url, title, Icon]) =>
          url === "/settings" && me.role !== "owner" ? null : (
            <NavLink key={url} to={url} onClick={() => set(false)}>
              <Icon />
              {title}
            </NavLink>
          ),
        )}
        <div className="mt-auto flex items-center gap-3">
          <b className="avatar">{me.username[0].toUpperCase()}</b>
          <div className="min-w-0 flex-1">
            <strong className="block truncate">{me.username}</strong>
            <p className="capitalize text-xs">{me.role}</p>
          </div>
          <button aria-label="Sign out" onClick={logout}>
            <LogOut />
          </button>
        </div>
      </aside>
      <div className="min-w-0">
        <header>
          <button
            className="mobile"
            aria-label="Menu"
            onClick={() => set(true)}
          >
            <Menu />
          </button>
          <span className="flex-1 font-semibold">Admin console</span>
          <Theme />
        </header>
        <main className="content">
          <h1>{links.find((l) => l[0] === path)?.[1]}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}
