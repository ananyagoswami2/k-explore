import pg from "pg";
import { readFileSync } from "node:fs";
import { MULTI_DOMAIN_EVENTS } from "../src/data/multiDomainData.ts";
import { ARTIST_DATA } from "../src/data/artistData.ts";
const url = new URL(process.env.DATABASE_URL);
const tls =
  process.env.NODE_ENV === "production" || process.env.DB_TLS === "true";
if (url.search) throw Error("Set TLS via DB_TLS, omit URL options");
export const pool = new pg.Pool({
  connectionString: url.href,
  ssl: tls ? { rejectUnauthorized: true } : false,
  connectionTimeoutMillis: 5000,
  statement_timeout: 10000,
});
pool.on("error", (e) => console.error("Database connection lost", e.code));
export async function transaction(fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function createEvent(c, e) {
  const {
    rows: [{ id }],
  } = await c.query(
    "INSERT INTO events(title,domain,city,venue,starts,description,image) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id",
    [e.title, e.domain, e.city, e.venue, e.starts, e.description, e.image],
  );
  for (const t of e.tiers)
    await c.query(
      "INSERT INTO tiers(event,name,price,capacity) VALUES($1,$2,$3,$4)",
      [id, t.name, t.price, t.capacity],
    );
  return { id };
}
if (import.meta.main) {
  await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(4271)");
    await c.query(
      "CREATE TABLE IF NOT EXISTS migrations(version text PRIMARY KEY)",
    );
    if (
      (
        await c.query(
          "INSERT INTO migrations VALUES ('001') ON CONFLICT DO NOTHING",
        )
      ).rowCount
    )
      await c.query(
        readFileSync(new URL("./001.sql", import.meta.url), "utf8"),
      );
    if (
      (
        await c.query(
          "INSERT INTO migrations VALUES ('002') ON CONFLICT DO NOTHING",
        )
      ).rowCount
    )
      await c.query(
        readFileSync(new URL("./002.sql", import.meta.url), "utf8"),
      );
    if (
      process.env.SEED_DEMO === "true" &&
      (
        await c.query(
          "INSERT INTO migrations VALUES ('demo') ON CONFLICT DO NOTHING",
        )
      ).rowCount
    ) {
      const date = (i) => new Date(Date.now() + 86400000 * (i * 4 + 3));
      for (const [i, e] of MULTI_DOMAIN_EVENTS.entries())
        await createEvent(c, {
          ...e,
          starts: date(i),
          image: e.thumbnailUrl,
          tiers: e.ticketTiers,
        });
      for (const [i, t] of ARTIST_DATA.tours.entries())
        await createEvent(c, {
          ...t,
          title: "The Solstice World Tour • " + t.city,
          domain: "concerts",
          description: ARTIST_DATA.name + " • " + t.region,
          starts: date(i + 10),
          image: ARTIST_DATA.heroImageUrl,
          tiers: [{ name: "RSVP", price: 0, capacity: 100 }],
        });
    }
  });
  await pool.end();
}
