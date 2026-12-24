import express from "express";
import helmet from "helmet";
import cookies from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { pool, transaction, createEvent } from "./db.js";
const app = express(),
  api = express.Router();
const secure = process.env.NODE_ENV === "production";
if (process.env.PROXY_HOPS)
  app.set(
    "trust proxy",
    z.coerce.number().int().min(1).max(3).parse(process.env.PROXY_HOPS),
  );
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "img-src": ["'self'", "data:", "https://images.unsplash.com"],
        "connect-src": ["'self'"],
      },
    },
    strictTransportSecurity: secure ? undefined : false,
  }),
);
app.use("/api", api);
const fail = (status, message) => {
  throw Object.assign(new Error(message), { http: status });
};
const limit = (n) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    message: { error: "Too many requests. Try again in a minute." },
  });
api.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.on("finish", () =>
    console.log(req.method, req.route?.path || "api", res.statusCode),
  );
  if (req.method !== "GET" && req.get("X-K-Explore") !== "1")
    fail(403, "Missing request header");
  next();
});
api.get("/health", async (req, res) => {
  await pool.query("SELECT id FROM events LIMIT 1");
  res.json({ ok: true });
});
const digest = (t) => createHash("sha256").update(t).digest("hex");
api.use(
  limit(180),
  express.json({ limit: "12kb" }),
  cookies(),
  async (req, res, next) => {
    req.token = digest(String(req.cookies.sid || ""));
    req.user = (
      await pool.query(
        "SELECT id,email,admin FROM users JOIN sessions ON owner=id WHERE token=$1 AND expires>now()",
        [req.token],
      )
    ).rows[0];
    next();
  },
);
api.get("/me", (req, res) => res.json(req.user || null));
api.post("/logout", async (req, res) => {
  await pool.query("DELETE FROM sessions WHERE token=$1", [req.token]);
  res.clearCookie("sid").json({ ok: true });
});
api.post(["/login", "/register"], limit(10), async (req, res) => {
  const { email, password } = z
    .object({
      email: z.email().max(254).toLowerCase(),
      password: z.string().min(12).max(128),
    })
    .strict()
    .parse(req.body);
  const login = req.path === "/login";
  let user = login
    ? (await pool.query("SELECT * FROM users WHERE email=$1", [email])).rows[0]
    : null;
  const salt = user?.password.split(":")[0] ?? randomBytes(16).toString("hex");
  const key = await promisify(scrypt)(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 67108864,
  });
  if (login) {
    if (
      !user ||
      !timingSafeEqual(key, Buffer.from(user.password.split(":")[1], "hex"))
    )
      fail(401, "Invalid credentials");
  } else {
    user = (
      await pool.query(
        "INSERT INTO users(email,password) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING *",
        [email, salt + ":" + key.toString("hex")],
      )
    ).rows[0];
    if (!user) fail(409, "Email already registered");
  }
  const token = randomBytes(32).toString("hex");
  await pool.query("DELETE FROM sessions WHERE expires<=now() OR token=$1", [
    req.token,
  ]);
  await pool.query(
    "INSERT INTO sessions VALUES($1,$2,now()+interval '1 day')",
    [digest(token), user.id],
  );
  res
    .cookie("sid", token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      maxAge: 86400000,
    })
    .status(login ? 200 : 201)
    .json({ id: user.id, email, admin: user.admin });
});
api.get("/events", async (req, res) => {
  const { q, offset } = z
    .object({
      q: z.string().max(100).default(""),
      offset: z.coerce.number().int().nonnegative().default(0),
    })
    .parse(req.query);
  const { rows } = await pool.query(
    `SELECT e.*,json_agg(json_build_object('id',t.id,'name',t.name,'price',t.price,'capacity',t.capacity,'left',t.capacity-coalesce((SELECT sum(quantity) FROM bookings WHERE tier=t.id),0)) ORDER BY t.price) tiers
 FROM events e JOIN tiers t ON e.id=t.event WHERE starts>now() AND strpos(lower(concat_ws(' ',title,city,venue,domain,description)),lower($1))>0 GROUP BY e.id ORDER BY starts,e.id LIMIT 100 OFFSET $2`,
    [q, offset],
  );
  res.json(rows);
});
api.use((req, res, next) => {
  if (!req.user) fail(401, "Sign in first");
  next();
});
api.get("/bookings", async (req, res) =>
  res.json(
    (
      await pool.query(
        "SELECT b.id,ARRAY(SELECT number FROM seats WHERE booking=b.id ORDER BY number) seats,quantity,title,starts,city,venue,name,price FROM bookings b JOIN tiers t ON b.tier=t.id JOIN events e ON e.id=t.event WHERE owner=$1 ORDER BY starts",
        [req.user.id],
      )
    ).rows,
  ),
);
api.post("/bookings", async (req, res) => {
  const { tier, quantity, first } = z
    .object({
      tier: z.uuid(),
      first: z.int().positive().optional(),
      quantity: z.int().min(1).max(8),
    })
    .strict()
    .parse(req.body);
  res.status(201).json(
    await transaction(async (c) => {
      const t = (
        await c.query(
          "SELECT capacity FROM tiers JOIN events ON event=events.id WHERE tiers.id=$1 AND starts>now() FOR UPDATE OF tiers",
          [tier],
        )
      ).rows[0];
      if (!t) fail(404, "Event unavailable");
      const used = (
        await c.query(
          "SELECT coalesce(sum(quantity),0) n FROM bookings WHERE tier=$1",
          [tier],
        )
      ).rows[0].n;
      if (t.capacity - used < quantity)
        fail(409, "Insufficient tickets. Refresh availability.");
      const booking = (
        await c.query(
          "INSERT INTO bookings(owner,tier,quantity) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id",
          [req.user.id, tier, quantity],
        )
      ).rows[0];
      if (!booking) fail(409, "You already reserved this tier");
      // The tier lock serializes seat assignment even across app instances.
      const occupied = new Set(
        (
          await c.query("SELECT number FROM seats WHERE tier=$1", [tier])
        ).rows.map((r) => r.number),
      );
      const seats = [];
      for (
        let n = first ?? 1;
        n <= t.capacity && seats.length < quantity;
        n++
      ) {
        if (!occupied.has(n)) seats.push(n);
        else if (first) break;
      }
      if (seats.length !== quantity)
        fail(
          409,
          "Seats unavailable. Choose another start or use automatic assignment.",
        );
      await c.query(
        "INSERT INTO seats(booking,tier,number) SELECT $1,$2,unnest($3::int[])",
        [booking.id, tier, seats],
      );
      return { ...booking, seats };
    }),
  );
});
api.delete("/bookings/:id", async (req, res) => {
  if (
    !(
      await pool.query(
        "DELETE FROM bookings USING tiers,events WHERE bookings.id=$1 AND owner=$2 AND tier=tiers.id AND event=events.id AND starts>now()",
        [z.uuid().parse(req.params.id), req.user.id],
      )
    ).rowCount
  )
    fail(404, "Reservation unavailable");
  res.json({ ok: true });
});
const field = z.string().trim().min(2).max(150);
api.post("/inquiries", limit(8), async (req, res) => {
  const { subject, message } = z
    .object({
      subject: z.enum(["Contact", "Artist booking"]),
      message: z.string().trim().min(10).max(2000),
    })
    .parse(req.body);
  res
    .status(201)
    .json(
      (
        await pool.query(
          "INSERT INTO inquiries(owner,subject,message) VALUES($1,$2,$3) RETURNING id",
          [req.user.id, subject, message],
        )
      ).rows[0],
    );
});
api.use((req, res, next) => {
  if (!req.user.admin) fail(403, "Admin access required");
  next();
});
api.get("/inquiries", async (req, res) =>
  res.json(
    (
      await pool.query(
        "SELECT i.*,email FROM inquiries i JOIN users ON owner=users.id ORDER BY resolved,created DESC",
      )
    ).rows,
  ),
);
api.patch("/inquiries/:id", async (req, res) => {
  if (
    !(
      await pool.query("UPDATE inquiries SET resolved=$1 WHERE id=$2", [
        z.boolean().parse(req.body?.resolved),
        z.uuid().parse(req.params.id),
      ])
    ).rowCount
  )
    fail(404, "Unknown inquiry");
  res.json({ ok: true });
});
api.post("/events", async (req, res) => {
  const e = z
    .object({
      title: field,
      city: field,
      venue: field,
      description: field,
      domain: z.enum(["concerts", "sports", "theater", "conferences"]),
      starts: z.iso.datetime().refine((x) => Date.parse(x) > Date.now()),
      price: z.int().min(0).max(100000),
      capacity: z.int().min(1).max(100000),
    })
    .parse(req.body);
  res
    .status(201)
    .json(
      await transaction((c) =>
        createEvent(c, { ...e, tiers: [{ ...e, name: "General admission" }] }),
      ),
    );
});
api.delete("/events/:id", async (req, res) => {
  if (
    !(
      await pool.query("DELETE FROM events WHERE id=$1", [
        z.uuid().parse(req.params.id),
      ])
    ).rowCount
  )
    fail(404, "Unknown event");
  res.json({ ok: true });
});
api.use((req, res) => res.status(404).json({ error: "Unknown endpoint" }));
app.use(express.static("dist"));
app.use((err, req, res, _next) => {
  if (err.http) return res.status(err.http).json({ error: err.message });
  if (err.code === "23503")
    return res.status(409).json({ error: "Event has reservations" });
  if (
    err instanceof z.ZodError ||
    err.type === "entity.parse.failed" ||
    err.status === 413
  )
    return res
      .status(400)
      .json({ error: "Check all fields and date. Use a future event time." });
  console.error("Request error", err.code || err.name);
  res.status(500).json({ error: "Service unavailable" });
});
app.listen(process.env.PORT || 3000, () => console.log("K Explore listening"));
