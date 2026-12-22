import { preview } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await preview({
  preview: { host: "127.0.0.1", port: 4219, strictPort: true },
});
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.name));
  p.setDefaultTimeout(4500);
  await p.route("https://telegram.org/**", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: "window.Telegram={WebApp:{initData:'test',ready(){},expand(){},setHeaderColor(){},isVersionAtLeast(){return true},shareToStory(url,params){window.story=params},openTelegramLink(url){window.lastShared=url}}}",
    }),
  );
  await p.route("**/api/mini", (r) => {
    const { action } = r.request().postDataJSON();
    const data = {
      story: {
        media: "/test.jpg",
        link: "https://t.me/unitbot?start=example",
        widget: r.request().postDataJSON().input.design === 1,
      },
      home: {
        name: "Aziz",
        questions: [
          {
            question: "Meni uchta so‘z bilan qanday ta’riflaysiz?",
            payload: "q0_example",
          },
          {
            question: "Menga qaysi qo‘shiqni tavsiya qilasiz?",
            payload: "q1_example",
          },
        ],
        total: 0,
        design: "iris",
        link: "https://t.me/unitbot?start=example",
        days: Array.from({ length: 30 }, (_, i) => ({
          date: String(i + 1),
          n: 0,
        })),
        tier: { archive: 7, invites: 0, prices: { 30: 65 } },
      },
      archive: { items: [] },
      chats: { items: [] },
      support: [],
    };
    return r.fulfill({ json: data[action] || {} });
  });
  await p.goto("http://127.0.0.1:4219/mini/");
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.getByText("Salom, Aziz!").waitFor();
  if (process.env.PREVIEW_PATH)
    await p.screenshot({ path: process.env.PREVIEW_PATH });
  await button("Boshqasi").click();
  await button("Savolni ulashish").click();
  const shared = new URL(await p.evaluate(() => window.lastShared));
  assert.equal(
    shared.searchParams.get("url"),
    "https://t.me/unitbot?start=q1_example",
  );
  assert.match(shared.searchParams.get("text"), /qo‘shiq/);
  for (const width of [375, 320, 768]) {
    await p.setViewportSize({ width, height: 812 });
    await button("Rang rejimi").click();
    for (const name of [
      "Xabarlar",
      "Suhbatlar",
      "Statistika",
      "Premium",
      "Bosh sahifa",
    ]) {
      await p.locator("nav").getByText(name, { exact: true }).click();
      await p
        .locator("h1")
        .getByText(name === "Bosh sahifa" ? "Salom, Aziz!" : name, {
          exact: true,
        })
        .or(
          p.getByRole("heading", {
            name: name === "Bosh sahifa" ? "Salom, Aziz!" : name,
            exact: true,
          }),
        )
        .first()
        .waitFor();
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " " + width,
      );
    }
  }
  for (const design of [0, 1]) {
    await p.goto("http://127.0.0.1:4219/mini/?story=abc&design=" + design);
    await button("Storyga joylash").waitFor();
    const params = await p.evaluate(() => window.story);
    assert.match(params.text, /start=example/);
    assert.equal(
      params.widget_link?.url,
      design ? "https://t.me/unitbot?start=example" : undefined,
    );
  }
  await p.goto("http://127.0.0.1:4219/mini/?story=abc&design=1&edit=1");
  await p.locator("textarea").fill("Rahmat!");
  assert.equal(await p.evaluate(() => window.story), undefined);
  await button("Kartochkani yangilash").click();
  await button("Storyga joylash").click();
  assert.ok(await p.evaluate(() => window.story));
  assert.deepEqual(errors, []);
  console.log("Mini App mobile navigation and themes passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
