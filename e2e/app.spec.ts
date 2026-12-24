import { test, expect, request } from "@playwright/test";
import { randomUUID } from "node:crypto";
import pg from "pg";
const account = () => ({
  email: randomUUID() + "@example.org",
  password: randomUUID(),
});
test("discovery, responsive layout, sign-up, reservation, reload, inquiry, cancellation, logout and login", async ({
  page,
}) => {
  const user = account();
  await page.route("https://**", (r) => r.abort());
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.locator(".card").first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await button("sports").click();
  await expect(page.locator(".card")).toHaveCount(3);
  await button("all").click();
  await page.getByLabel("Search").fill("unfindable");
  await button("Clear filters").click();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator(".card").first().click();
  await button("Sign in to reserve").click();
  await button("Create account").click();
  const credentials = async () => {
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel(/Password/).fill(user.password);
  };
  await credentials();
  await button("Register").click();
  await page.getByLabel(/First seat/).fill("7");
  await button("Confirm reservation").click();
  await expect(page.getByText(/Reservation confirmed/)).toBeVisible();
  await page.reload();
  await button("My tickets (1)").click();
  await expect(page.getByText("Seats 7")).toBeVisible();
  await expect(page.getByText(/Reference/)).toBeVisible();
  await button("Close").click();
  await button("Contact").click();
  await page.locator("textarea").fill("Please confirm the schedule");
  await button("Send inquiry").click();
  await expect(page.getByText("Message sent")).toBeVisible();
  await button("My tickets (1)").click();
  page.on("dialog", (d) => d.accept());
  await button("Cancel reservation").click();
  await expect(page.getByText(/No reservations/)).toBeVisible();
  await button("Sign out").click();
  await button("Sign in").click();
  await credentials();
  await page
    .locator("dialog")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await expect(button("My tickets (0)")).toBeVisible();
});
test("permissions, validation, admin inbox, last ticket race and owner-only cancellation", async () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = () =>
    request.newContext({
      baseURL: "http://127.0.0.1:3000/api/",
      extraHTTPHeaders: { "X-K-Explore": "1" },
    });
  const a = await client(),
    b = await client(),
    admin = account();
  expect((await a.get("bookings")).status()).toBe(401);
  expect(
    (
      await a.post("register", { data: { ...admin, password: "short" } })
    ).status(),
  ).toBe(400);
  expect((await a.post("register", { data: admin })).status()).toBe(201);
  expect((await b.post("register", { data: account() })).status()).toBe(201);
  expect((await b.get("inquiries")).status()).toBe(403);
  expect(
    (
      await b.post("bookings", { data: { tier: randomUUID(), quantity: 0 } })
    ).status(),
  ).toBe(400);
  await pool.query("UPDATE users SET admin=true WHERE email=$1", [admin.email]);
  const inquiry = await (
    await b.post("inquiries", {
      data: { subject: "Contact", message: "A test message" },
    })
  ).json();
  expect(
    (
      await a.patch("inquiries/" + inquiry.id, { data: { resolved: true } })
    ).ok(),
  ).toBeTruthy();
  const title = randomUUID();
  const event = await (
    await a.post("events", {
      data: {
        title,
        city: "Delhi",
        venue: "Hall",
        domain: "sports",
        description: "Test event",
        price: 10,
        capacity: 1,
        starts: new Date(Date.now() + 86400000).toISOString(),
      },
    })
  ).json();
  const [e] = await (await a.get("events?q=" + title)).json();
  const result = await Promise.all(
    [a, b].map((c) =>
      c.post("bookings", { data: { tier: e.tiers[0].id, quantity: 1 } }),
    ),
  );
  expect(result.map((r) => r.status()).sort()).toEqual([201, 409]);
  const [winner, other] = result[0].ok() ? [a, b] : [b, a];
  const path = "bookings/" + (await result.find((r) => r.ok())!.json()).id;
  expect((await other.delete(path)).status()).toBe(404);
  expect((await a.delete("events/" + event.id)).status()).toBe(409);
  expect((await winner.delete(path)).status()).toBe(200);
  expect((await a.delete("events/" + event.id)).status()).toBe(200);
  await a.post("logout");
  expect((await a.get("bookings")).status()).toBe(401);
  await pool.end();
});
test("organizer publishes and removes an event using the dashboard", async ({
  page,
}) => {
  const user = account(),
    title = "Show " + randomUUID();
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  await page.request.post("/api/register", {
    headers: { "X-K-Explore": "1" },
    data: user,
  });
  await pool.query("UPDATE users SET admin=true WHERE email=$1", [user.email]);
  await pool.end();
  await page.route("https://**", (r) => r.abort());
  await page.goto("/");
  await page.getByText("Manage", { exact: true }).click();
  for (const [name, value] of Object.entries({
    title,
    venue: "Great hall",
    city: "Pune",
    description: "Campus show",
    starts: "2099-12-01T19:00",
    capacity: "20",
    price: "0",
  }))
    await page.locator("input[name=" + name + "]").fill(value);
  await page.getByText("Publish event").click();
  await expect(page.getByText("Event published")).toBeVisible();
  await page.getByLabel("Search").fill(title);
  await page.locator(".card").click();
  page.on("dialog", (d) => d.accept());
  await page.getByText("Delete event").click();
  await expect(page.getByText("Event removed")).toBeVisible();
  await expect(page.locator(".card")).toHaveCount(0);
});
