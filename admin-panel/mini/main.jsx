import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Home,
  Inbox,
  MessagesSquare,
  ChartNoAxesColumn,
  Crown,
  Copy,
  Send,
  Moon,
  Sun,
  RefreshCw,
  ChevronRight,
  ArrowLeft,
  Check,
  Flag,
  Palette,
  Lock,
  Image,
  Link2,
  Ticket,
  LifeBuoy,
} from "lucide-react";
import "./mini.css";
import { Daily, Mascot } from "./Daily";
function share(url, text) {
  const query = new URLSearchParams({ url, text });
  tg.openTelegramLink("https://t.me/share/url?" + query);
}
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
const pages = [
  ["Bosh sahifa", Home],
  ["Xabarlar", Inbox],
  ["Suhbatlar", MessagesSquare],
  ["Statistika", ChartNoAxesColumn],
  ["Premium", Crown],
];
const colors = [
  ["iris", "Binafsha", "#5333d8", "#966afe"],
  ["sea", "Okean", "#035597", "#00b4b0"],
  ["sunset", "Shafaq", "#b12657", "#fc8143"],
  ["rose", "Atirgul", "#9f124e", "#ff64af"],
  ["night", "Tun", "#18204a", "#5661cb"],
  ["forest", "O‘rmon", "#035249", "#36aa73"],
];
const errors = {
  expired: "Sessiya yoki suhbat muddati tugadi. Ilovani qayta oching.",
  slow: "Limitga yetdingiz. Keyinroq urinib ko‘ring.",
  blocked: "Hisobingiz bloklangan.",
  offline: "Bot vaqtincha ishlamayapti.",
  promo: "Promokod yaroqsiz yoki avval ishlatilgan.",
  delivery: "Javob yetib bormadi.",
  length: "Xabar juda uzun.",
  missing: "Xabar topilmadi.",
  spam: "Xabar spamga o‘xshaydi.",
};
const date = (d) =>
  new Date(d).toLocaleDateString("en-GB", { timeZone: "Asia/Tashkent" });
async function api(action, input = {}) {
  const res = await fetch("/api/mini", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ init: tg.initData, action, input }),
    signal: AbortSignal.timeout(25000),
  });
  const data = await res.json();
  if (!res.ok) throw Error(errors[data.error] || "So‘rovni bajarib bo‘lmadi.");
  return data;
}
function Logo() {
  return (
    <div className="brand">
      <span>
        <Send size={18} />
      </span>
      Anonim Suhbat
    </div>
  );
}
function App() {
  const [data, set] = useState(),
    [page, show] = useState(0),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [note, say] = useState(""),
    [dark, theme] = useState((localStorage.mode || tg?.colorScheme) === "dark");
  const [list, update] = useState({ items: [] }),
    [thread, open] = useState(),
    [range, period] = useState(7),
    [tickets, inquiries] = useState([]);
  const [plan, select] = useState(30),
    [palette, choose] = useState(false);
  const guest = !tg?.initData;
  async function run(fn) {
    if (busy) return;
    wait(true);
    fail("");
    say("");
    try {
      await fn();
    } catch (e) {
      fail(
        Object.values(errors).includes(e.message)
          ? e.message
          : "Amal bajarilmadi. Qayta urinib ko‘ring.",
      );
    } finally {
      wait(false);
    }
  }
  async function home() {
    set(await api("home"));
  }
  async function go(n, more = false) {
    const key = n === 1 ? "archive" : "chats";
    if (n === 1 || n === 2) {
      const last = list.items.at(-1);
      const response = await api(
        key,
        more ? { before: last._id || last.id } : {},
      );
      update({
        ...response,
        items: more ? [...list.items, ...response.items] : response.items,
      });
    } else if (n === 5) inquiries(await api("support"));
    else await home();
    open(null);
    show(n);
    choose(false);
    if (!more) window.scrollTo(0, 0);
  }
  useEffect(() => {
    if (!guest) run(home);
  }, []);
  useEffect(() => {
    const back = tg?.BackButton;
    if (!back || !tg.isVersionAtLeast("6.1")) return;
    if (!thread && !page && !palette) {
      back.hide();
      return;
    }
    const handle = () => {
      if (!busy) run(() => go(thread ? 2 : page === 5 ? 4 : 0));
    };
    back.show();
    back.onClick(handle);
    return () => back.offClick(handle);
  }, [page, thread, palette, busy]);
  useEffect(() => {
    document.documentElement.dataset.mode = dark ? "dark" : "light";
    if (tg?.isVersionAtLeast?.("6.9"))
      tg.setHeaderColor(dark ? "#101123" : "#f5f6fc");
  }, [dark]);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => say(""), 3000);
    return () => clearTimeout(id);
  }, [note]);
  const click = (fn) => () => run(fn);
  if (guest || !data || data.register)
    return (
      <main className="gate">
        <Logo />
        <section>
          <div className="stamp">
            <MessagesSquare size={42} />
          </div>
          <h1>
            {guest
              ? "Telegram orqali kiring"
              : error || (!data ? "Yuklanmoqda…" : "Havolangizni yarating")}
          </h1>
          <p>
            {guest
              ? "Shaxsiy xabarlaringizni ko‘rish uchun bot menyusida «Ilovani ochish» tugmasini bosing."
              : data?.register
                ? "Bot sizga doimiy anonim havola yaratadi. Telegram profilingiz xabar yuborganingizda ko‘rsatilmaydi."
                : ""}
          </p>
          {guest ? (
            <a className="primary" href="https://t.me/anonimsuxbat_app">
              Botni ochish <Send />
            </a>
          ) : data?.register ? (
            <button
              disabled={busy}
              className="primary"
              onClick={click(async () => {
                await api("register");
                await home();
              })}
            >
              Shaxsiy havola olish
            </button>
          ) : (
            error && <button onClick={click(home)}>Qayta urinish</button>
          )}
        </section>
      </main>
    );
  const { name, link, tier: t, total, days } = data;
  const design =
    colors.find((c, i) => c[0] === data.design && (i < 3 || t.premium)) ||
    colors[0];
  const visible = days.slice(-range),
    sum = (a) => a.reduce((n, d) => n + d.n, 0);
  async function report(id) {
    if (
      !confirm(
        "Xabar moderatorga yuboriladi va suhbat tugaydi. Davom etasizmi?",
      )
    )
      return;
    await api("report", { id, reason: "other" });
    await go(page);
    say("Shikoyat yuborildi");
  }
  function form(fn) {
    return (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      const text = f.elements.text.value.trim();
      if (text)
        run(async () => {
          await fn(text);
          f.reset();
        });
    };
  }
  const stats = (
    <div className="metrics">
      {[
        ["Jami xabar", total],
        ["Bugun", days.at(-1).n],
        ["7 kunda", sum(days.slice(-7))],
      ].map(([label, n]) => (
        <section key={label}>
          <small>{label}</small>
          <strong>{n}</strong>
        </section>
      ))}
    </div>
  );
  return (
    <main style={{ "--a": design[2], "--b": design[3] }}>
      <header>
        <Logo />
        <div className="line">
          <button
            disabled={busy}
            aria-label="Yangilash"
            onClick={click(async () =>
              thread
                ? open(await api("thread", { id: thread.last }))
                : go(page),
            )}
          >
            <RefreshCw />
          </button>
          <button
            aria-label="Rang rejimi"
            onClick={() => {
              localStorage.mode = dark ? "light" : "dark";
              theme(!dark);
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </div>
      </header>
      {busy && (
        <div className="loading" role="status">
          Yuklanmoqda…
        </div>
      )}
      {(note || error) && (
        <div
          className="toast"
          role="status"
          onClick={() => {
            say("");
            fail("");
          }}
        >
          {note || error}
        </div>
      )}
      <fieldset disabled={busy}>
        {page === 0 ? (
          <>
            <div className="row">
              <div className="line">
                <b className="avatar">{Array.from(name)[0]}</b>
                <div>
                  <h1>Salom, {name}!</h1>
                  <small>{t.premium ? "💎 Premium" : "Oddiy tarif"}</small>
                </div>
              </div>
              <button
                className="icon"
                aria-label="Profil dizayni"
                onClick={() => choose(!palette)}
              >
                <Palette />
              </button>
            </div>
            {palette && (
              <section>
                <h3>Profil dizayni</h3>
                <div className="swatches">
                  {colors.map(([id, title, a, b], i) => (
                    <button
                      key={id}
                      onClick={click(async () => {
                        if (i >= 3 && !t.premium) return go(4);
                        await api("design", { design: id });
                        set({ ...data, design: id });
                      })}
                    >
                      <span
                        style={{
                          background:
                            "linear-gradient(135deg," + a + "," + b + ")",
                        }}
                      >
                        {i >= 3 && !t.premium ? (
                          <Lock />
                        ) : (
                          id === design[0] && <Check />
                        )}
                      </span>
                      {title}
                    </button>
                  ))}
                </div>
              </section>
            )}
            <section className="hero inboxHero">
              <Mascot />
              <div className="line">
                <Link2 /> Shaxsiy havolam
              </div>
              <h2>
                Menga anonim
                <br />
                xabar yozing
              </h2>
              <div className="url">{link}</div>
              <div className="actions">
                <button
                  onClick={click(async () => {
                    try {
                      await navigator.clipboard.writeText(link);
                      say("Havola nusxalandi");
                    } catch {
                      prompt("Havolani nusxalang", link);
                    }
                  })}
                >
                  <Copy /> Nusxalash
                </button>
                <button
                  onClick={() => share(link, "Menga anonim xabar yozing!")}
                >
                  <Send /> Ulashish
                </button>
              </div>
            </section>
            {stats}
            <Daily items={data.questions} link={link} onShare={share} />
            {[
              [1, "Xabarlar arxivi", t.archive + " kun"],
              [2, "Anonim suhbatlar", "Javob berish"],
              [
                4,
                "Premium",
                t.premium
                  ? date(t.until) + " gacha"
                  : Math.min(...Object.values(t.prices)) + " ⭐ dan",
              ],
            ].map(([n, label, detail]) => {
              const Icon = pages[n][1];
              return (
                <button
                  key={n}
                  className="card row"
                  onClick={click(() => go(n))}
                >
                  <span className="line">
                    <Icon />
                    {label}
                  </span>
                  <small>{detail}</small>
                  <ChevronRight />
                </button>
              );
            })}
          </>
        ) : (
          <h1>{page === 5 ? "To‘lov bo‘yicha yordam" : pages[page][0]}</h1>
        )}
        {(page === 1 || page === 2) && !thread && (
          <>
            <p>
              {page === 1
                ? "Oxirgi " +
                  t.archive +
                  " kun. Rasmlarni Telegram botida oching."
                : "Suhbatlar 24 soatgacha yoki server qayta ishga tushguncha saqlanadi."}
            </p>
            {!list.items.length && (
              <section className="empty">
                <Inbox size={36} />
                <h3>Hozircha hech narsa yo‘q</h3>
                <p>Shaxsiy havolangizni do‘stlaringizga ulashing.</p>
              </section>
            )}
            {list.items.map((m) =>
              page === 1 ? (
                <section key={m._id}>
                  <div className="row">
                    <small>{date(m.createdAt)}</small>
                    {m.photo && <Image />}
                  </div>
                  {m.question && <h3 className="asked">{m.question}</h3>}
                  <article dir="auto">{m.content}</article>
                  {!m.isReported && m.content !== "📷 Rasm" && (
                    <button
                      onClick={() =>
                        (location.search = "?story=" + m._id + "&design=0")
                      }
                    >
                      <Palette />
                      Storyga joylash
                    </button>
                  )}
                  <button
                    disabled={m.isReported}
                    onClick={click(() => report(m._id))}
                  >
                    <Flag />
                    {m.isReported ? "Yuborilgan" : "Shikoyat"}
                  </button>
                </section>
              ) : (
                <button
                  className="card row"
                  key={m.id}
                  onClick={click(async () =>
                    open(await api("thread", { id: m.id })),
                  )}
                >
                  <div>
                    <small>
                      {m.turn ? "Javob berish" : "Javob kutilmoqda"}
                    </small>
                    <article>{m.preview}</article>
                  </div>
                  <ChevronRight />
                </button>
              ),
            )}
            {list.more && (
              <button onClick={click(() => go(page, true))}>
                Yana ko‘rsatish
              </button>
            )}
          </>
        )}
        {thread && (
          <>
            <button onClick={() => open(null)}>
              <ArrowLeft /> Orqaga
            </button>
            {thread.items.map((m, i) => (
              <section className={m.mine ? "mine" : "their"} key={i}>
                <small>{m.mine ? "Siz" : "Anonim"}</small>
                <article dir="auto">{m.text}</article>
              </section>
            ))}
            {thread.turn ? (
              <>
                <form
                  onSubmit={form(async (content) => {
                    await api("reply", { id: thread.last, content });
                    open(await api("thread", { id: thread.last }));
                  })}
                >
                  <textarea
                    maxLength={t.maxLength}
                    required
                    name="text"
                    placeholder="Anonim javob yozing…"
                  />
                  <button className="primary">
                    Yuborish <Send />
                  </button>
                </form>
                <button onClick={click(() => report(thread.last))}>
                  <Flag /> Shikoyat
                </button>
              </>
            ) : (
              <p>Javob kutilmoqda</p>
            )}
            <button
              onClick={click(async () => {
                if (confirm("Suhbat ikkala tomon uchun ham tugatilsinmi?")) {
                  await api("thread", { id: thread.last, close: true });
                  await go(2);
                }
              })}
            >
              Suhbatni tugatish
            </button>
          </>
        )}
        {page === 3 && (
          <>
            {stats}
            <section>
              <div className="row">
                <h3>{sum(visible)} ta xabar</h3>
                <div className="line">
                  {[7, 30].map((n) => (
                    <button
                      key={n}
                      className={range === n ? "active" : ""}
                      onClick={() => period(n)}
                    >
                      {n} kun
                    </button>
                  ))}
                </div>
              </div>
              <div className="bars">
                {visible.map((d) => (
                  <button
                    key={d.date}
                    aria-label={d.date + " · " + d.n}
                    onClick={() => say(d.date + " · " + d.n + " ta xabar")}
                  >
                    <i
                      style={{
                        height:
                          Math.max(
                            2,
                            (100 * d.n) /
                              Math.max(1, ...visible.map((x) => x.n)),
                          ) + "%",
                      }}
                    />
                  </button>
                ))}
              </div>
              <div className="row">
                <small>{visible[0].date}</small>
                <small>Bugun</small>
              </div>
            </section>
            <p>Vaqt Toshkent bo‘yicha. Sanani ko‘rish uchun ustunni bosing.</p>
            <section>
              Taklif orqali qo‘shilganlar <b>{t.invites}</b>
              <p>
                Story havolasi ochilishi <b>{t.storyOpens || 0}</b>
              </p>
              <p>
                Story orqali yangi hisoblar <b>{t.storySignups || 0}</b>
              </p>
            </section>
          </>
        )}
        {page === 4 && (
          <>
            <section className="hero">
              <Crown />
              <h2>{t.premium ? "Premium faol" : "Premium"}</h2>
              {t.premium && <div>{date(t.until)} gacha</div>}Kuniga 200 ta xabar
              · 30 ta rasm
              <br />
              90 kunlik arxiv · 38 ta Stories dizayni · Shaxsiy nom /nom
            </section>
            {Object.entries(t.prices).map(([n, price]) => (
              <button
                className={"card row " + (plan === +n ? "selected" : "")}
                key={n}
                onClick={() => select(+n)}
              >
                <span>{n} kun</span>
                <b>{price} ⭐</b>
              </button>
            ))}
            <p>
              Bir martalik to‘lov. Muddat faol Premium tugaganidan keyin davom
              etadi. Avtomatik uzaymaydi. Shartlar botda /terms orqali mavjud.
            </p>
            <button
              className="primary"
              onClick={click(async () => {
                const { url } = await api("invoice", { days: plan });
                tg.openInvoice(url, (status) => {
                  if (status === "paid") {
                    say("To‘lov qabul qilindi.");
                    setTimeout(() => run(home), 1500);
                  }
                });
              })}
            >
              Hisobni ochish · {t.prices[plan]} ⭐
            </button>
            <form
              onSubmit={form(async (code) => {
                await api("promo", { code });
                await home();
                say("Promokod faollashdi");
              })}
            >
              <input
                name="text"
                maxLength={32}
                placeholder="Promokod"
                required
              />
              <button>
                <Ticket /> Faollashtirish
              </button>
            </form>
            <button onClick={click(() => go(5))}>
              <LifeBuoy /> To‘lov bo‘yicha yordam
            </button>
          </>
        )}
        {page === 5 && (
          <>
            <p>
              Admin savolingiz va hisobingizni ko‘radi. Maxfiy ma’lumot
              yubormang.
            </p>
            <form
              onSubmit={form(async (question) => {
                inquiries(await api("support", { question }));
                say("Savol yuborildi");
              })}
            >
              <textarea
                name="text"
                required
                maxLength={800}
                placeholder="Savolingiz"
              />
              <button className="primary">Yuborish</button>
            </form>
            {tickets.map((t) => (
              <section key={t._id}>
                <article>{t.question}</article>
                <p>{t.answer || "Javob kutilmoqda"}</p>
              </section>
            ))}
          </>
        )}
      </fieldset>
      <nav>
        {pages.map(([title, Icon], i) => (
          <button
            key={title}
            disabled={busy}
            className={page === i ? "active" : ""}
            onClick={click(() => go(i))}
          >
            <Icon />
            {title}
          </button>
        ))}
      </nav>
    </main>
  );
}
function StoryPage({ id, design }) {
  const [answer, write] = useState("");
  const [saved, save] = useState("");
  const [busy, lock] = useState(false);
  const changed = answer.trim() !== saved;
  async function preview() {
    lock(true);
    try {
      setCard(await api("story", { id, design, answer: answer.trim() }));
      save(answer.trim());
      setNote("Kartochkani tekshiring. Javob faqat rasmga qo‘shildi.");
    } catch {
      setNote("Kartochka yangilanmadi. Birozdan so‘ng qayta urinib ko‘ring.");
    } finally {
      lock(false);
    }
  }
  const [card, setCard] = useState(null);
  const [note, setNote] = useState("Kartochka tayyorlanmoqda…");
  function open(data) {
    try {
      if (!tg.isVersionAtLeast("7.8") || !tg.shareToStory) throw Error();
      const params = { text: "Menga anonim yozing 👇\n" + data.link };
      if (data.widget)
        params.widget_link = { url: data.link, name: "Anonim yozing" };
      tg.shareToStory(data.media, params);
      setNote("Ulashishdan oldin matn va havolani tekshiring.");
    } catch {
      setNote(
        "Telegramni yangilang yoki rasmni saqlab, hikoyaga qo‘lda qo‘shing.",
      );
    }
  }
  useEffect(() => {
    api("story", { id, design })
      .then((data) => {
        setCard(data);
        if (query.get("edit") === "1")
          setNote("Javobingiz hikoyada ko‘rinadi. U suhbatga yuborilmaydi.");
        else open(data);
      })
      .catch(() =>
        setNote(
          "Kartochka ochilmadi. Botdagi arxiv va tarifingizni tekshiring.",
        ),
      );
  }, [id, design]);
  return (
    <main>
      <section style={{ display: "grid", gap: 12, overflowWrap: "anywhere" }}>
        <h1>Telegram hikoyasi</h1>
        <p role="status">{note}</p>
        {card && (
          <>
            <img
              style={{ width: "100%", maxHeight: "44vh", objectFit: "contain" }}
              alt="QR-kodli kartochka"
              src={card.media}
            />
            <label>
              Javobingiz · {answer.length}/160
              <textarea
                style={{
                  display: "block",
                  width: "100%",
                  padding: 12,
                  borderRadius: 14,
                  font: "inherit",
                }}
                disabled={busy}
                rows={3}
                maxLength={160}
                placeholder="Javob yozing…"
                value={answer}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            {changed ? (
              <button disabled={busy} onClick={preview}>
                {busy ? "Tayyorlanmoqda…" : "Kartochkani yangilash"}
              </button>
            ) : (
              <button onClick={() => open(card)}>Storyga joylash</button>
            )}
            <p>
              {card.widget
                ? "Havola stikeri qo‘shiladi."
                : "Havola matnga qo‘shiladi. Bosiladigan stiker uchun Telegram Premium kerak."}
            </p>
            <span>{card.link}</span>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(card.link);
                  setNote("Havola nusxalandi.");
                } catch {
                  setNote("Yuqoridagi havolani belgilab nusxalang.");
                }
              }}
            >
              <Copy />
              Havolani nusxalash
            </button>
            <a hidden={changed} download="story.jpg" href={card.media}>
              Rasmni saqlash
            </a>
          </>
        )}
        <button onClick={() => (location.search = "")}>Bosh sahifa</button>
      </section>
    </main>
  );
}
const query = new URLSearchParams(location.search);
createRoot(document.getElementById("root")).render(
  tg?.initData && query.has("story") ? (
    <StoryPage id={query.get("story")} design={Number(query.get("design"))} />
  ) : (
    <App />
  ),
);
