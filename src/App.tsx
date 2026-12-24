import { useState, useEffect, useRef, type FormEvent } from "react";
import { Moon, Sun, Ticket, ArrowUpRight, MapPin } from "lucide-react";
import { ARTIST_DATA as artist } from "./data/artistData";
import { useTheme } from "./hooks/useTheme";
import {
  formatPrice,
  getStoredCurrency,
  saveStoredCurrency,
} from "./utils/storageUtils";
import { related } from "./similar";
import "./app.css";
type Show = {
  id: string;
  title: string;
  venue: string;
  city: string;
  starts: string;
  domain: string;
  description: string;
  image: string;
  tiers: {
    id: string;
    name: string;
    capacity: number;
    left: number;
    price: number;
  }[];
};
type Booking = Pick<Show, "id" | "title" | "city" | "venue" | "starts"> & {
  seats: number[];
  quantity: number;
  name: string;
  price: number;
};
type Inquiry = {
  id: string;
  subject: string;
  email: string;
  message: string;
  resolved: boolean;
};
type User = { email: string; admin: boolean };
const domains = ["concerts", "sports", "theater", "conferences"];
const date = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
function downloadCalendar(t: Booking) {
  const clean = (s: string) =>
    s.replace(/[\\;,]/g, "\\$&").replace(/[\r\n]+/g, " ");
  const utc = (d: Date) =>
    d.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
  const data = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//K Explore//Reservations//EN",
    "BEGIN:VEVENT",
    "UID:" + t.id + "@k-explore",
    "DTSTAMP:" + utc(new Date()),
    "DTSTART:" + utc(new Date(t.starts)),
    "SUMMARY:" + clean(t.title),
    "LOCATION:" + clean(t.venue + ", " + t.city),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "text/calendar" }));
  a.download = "event.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function api(path: string, method = "GET", body?: unknown) {
  const response = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json", "X-K-Explore": "1" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Please retry");
  return data;
}
export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [currency, setCurrency] = useState(getStoredCurrency);
  const [events, setEvents] = useState<Show[]>([]),
    [tickets, setTickets] = useState<Booking[]>([]),
    [inbox, setInbox] = useState<Inquiry[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [domain, setDomain] = useState("all"),
    [city, setCity] = useState(""),
    [q, setQuery] = useState(""),
    [sort, setSort] = useState("date");
  const [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true),
    [panel, setPanel] = useState("");
  const [show, setShow] = useState<Show | null>(null),
    [tier, setTier] = useState(0),
    [qty, setQuantity] = useState(1);
  const resumeContact = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const money = (n: number) => formatPrice(n, currency);
  function open(p: string) {
    setPanel(p);
    if (!p) resumeContact.current = false;
    setError("");
    setNotice("");
    if (p) dialog.current?.showModal();
    else dialog.current?.close();
  }
  function select(e: Show) {
    setShow(e);
    setTier(0);
    setQuantity(1);
    open("Reserve");
  }
  async function refresh() {
    const me = await api("me");
    setUser(me);
    setTickets(me ? await api("bookings") : []);
    setInbox(me?.admin ? await api("inquiries") : []);
    let list: Show[] = [];
    for (;;) {
      const batch = await api("events?offset=" + list.length);
      list = list.concat(batch);
      if (batch.length < 100) break;
    }
    setEvents(list);
    setShow((old) => list.find((x) => x.id === old?.id) ?? old);
  }
  async function run(action?: () => Promise<unknown>, message = "", next = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action) {
        await action();
        open(next);
        if (next !== "Reserve") setShow(null);
        setNotice(message);
      }
      await refresh();
    } catch (e) {
      if (e instanceof Error && e.message === "Sign in first") {
        setUser(null);
        setTickets([]);
        setInbox([]);
        open("Sign in");
      }
      setError(e instanceof Error ? e.message : "Connection failed");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    run();
  }, []);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<
      string,
      string
    >;
    if (panel === "Reserve" && show)
      return run(
        () =>
          api("bookings", "POST", {
            tier: show.tiers[tier].id,
            quantity: qty,
            first: f.first ? Number(f.first) : undefined,
          }),
        "Reservation confirmed",
        "My tickets",
      );
    if (panel === "Contact")
      return run(() => api("inquiries", "POST", f), "Message sent");
    if (panel === "Manage")
      return run(
        () =>
          api("events", "POST", {
            ...f,
            price: +f.price,
            capacity: +f.capacity,
            starts: new Date(f.starts).toISOString(),
          }),
        "Event published",
      );
    run(
      () => api(panel === "Register" ? "register" : "login", "POST", f),
      "Signed in",
      show ? "Reserve" : resumeContact.current ? "Contact" : "",
    );
  }
  const hasTour = events.some(
    (e) => e.domain === "concerts" && e.title.includes("Solstice"),
  );
  const filtered = events.filter(
    (e) =>
      (domain === "all" || e.domain === domain) &&
      (!city || e.city === city) &&
      [e.title, e.description, e.venue, e.city]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  if (sort === "price")
    filtered.sort((a, b) => a.tiers[0].price - b.tiers[0].price);
  const status = (
    <div aria-live="polite">
      {busy ? "Loading…" : notice}
      {error && (
        <p role="alert">
          {error} <button onClick={() => run()}>Refresh</button>
        </p>
      )}
    </div>
  );
  const auth = panel === "Register" || panel === "Sign in";
  return (
    <>
      <header>
        <a href="#" className="brand">
          K <i>Explore</i>
        </a>
        <nav>
          <button onClick={() => open("Artist")}>Artist</button>
          <button
            onClick={() => {
              resumeContact.current = true;
              open(user ? "Contact" : "Sign in");
            }}
          >
            Contact
          </button>
          {user?.admin && (
            <button onClick={() => open("Manage")}>Manage</button>
          )}
          <button aria-label="Switch theme" onClick={toggleTheme}>
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>
          <button
            className="accent"
            disabled={busy}
            onClick={() => open(user ? "My tickets" : "Sign in")}
          >
            {user ? (
              <>
                <Ticket /> My tickets ({tickets.length})
              </>
            ) : (
              "Sign in"
            )}
          </button>
        </nav>
      </header>
      <main>
        <section className="hero">
          <small>K Explore　 /　 Artist spotlight</small>
          <h1>
            The Solstice
            <br />
            <i>World Tour</i>
          </h1>
          <p>{artist.name}</p>
          <button
            className="accent"
            onClick={() => {
              setDomain(hasTour ? "concerts" : "all");
              setCity("");
              setQuery(hasTour ? "Solstice" : "");
              document.querySelector("#events")?.scrollIntoView();
            }}
          >
            {hasTour ? "Explore dates" : "Browse events"} <ArrowUpRight />
          </button>
        </section>
        <section id="events">
          <div className="row">
            <h2>Discover events</h2>
            <select
              aria-label="Currency"
              value={currency}
              onChange={(e) => {
                const c = e.target.value as typeof currency;
                setCurrency(c);
                saveStoredCurrency(c);
              }}
            >
              {["USD", "INR", "GBP", "EUR"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
          <div className="filters">
            <input
              aria-label="Search"
              type="search"
              placeholder="Search events, artists or venues"
              value={q}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label="City"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            >
              <option value="">All cities</option>
              {[...new Set(events.map((e) => e.city))].sort().map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <select
              aria-label="Sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="date">Soonest first</option>
              <option value="price">Lowest price</option>
            </select>
          </div>
          <nav>
            {["all", ...domains].map((d) => (
              <button
                key={d}
                aria-pressed={domain === d}
                onClick={() => setDomain(d)}
              >
                {d}
              </button>
            ))}
          </nav>
          {!panel && status}
          {!busy && !filtered.length && (
            <p>
              No upcoming events found.{" "}
              <button
                onClick={() => {
                  setDomain("all");
                  setQuery("");
                  setCity("");
                }}
              >
                Clear filters
              </button>
            </p>
          )}
          <div className="grid">
            {filtered.map((e) => (
              <button key={e.id} className="card" onClick={() => select(e)}>
                <div
                  className="photo"
                  style={{
                    backgroundImage:
                      "url(" + (e.image || artist.heroImageUrl) + ")",
                  }}
                >
                  <small>{e.domain}</small>
                </div>
                <div className="body">
                  <small>{date(e.starts)}</small>
                  <h3>{e.title}</h3>
                  <p>
                    <MapPin size={15} /> {e.city} · {e.venue}
                  </p>
                  <strong>
                    From {money(e.tiers[0].price)} <ArrowUpRight />
                  </strong>
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>
      <footer>
        K Explore　 /　 Reservations only · Prices are estimates · Times in your
        timezone
      </footer>
      <dialog
        ref={dialog}
        aria-labelledby="panel"
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else {
            resumeContact.current = false;
            setPanel("");
            setShow(null);
          }
        }}
      >
        <div className="row">
          <h2 id="panel">{panel}</h2>
          <button
            disabled={busy}
            onClick={() => {
              open("");
              setShow(null);
            }}
          >
            Close
          </button>
        </div>
        {panel && status}
        {auth && (
          <form onSubmit={submit}>
            <label>
              Email
              <input name="email" type="email" required maxLength={254} />
            </label>
            <label>
              Password · 12–128 characters
              <input
                name="password"
                type="password"
                required
                minLength={12}
                maxLength={128}
              />
            </label>
            <button disabled={busy} className="accent">
              {panel}
            </button>
            <button
              type="button"
              onClick={() =>
                open(panel === "Register" ? "Sign in" : "Register")
              }
            >
              {panel === "Register" ? "Sign in" : "Create account"}
            </button>
          </form>
        )}
        {panel === "Reserve" && show && (
          <>
            <small>
              {date(show.starts)} · {show.city}
            </small>
            <h3>{show.title}</h3>
            <p>{show.venue}</p>
            <p>{show.description}</p>
            <form key={show.id} onSubmit={submit}>
              <label>
                Ticket tier
                <select
                  value={tier}
                  onChange={(e) => {
                    setTier(+e.target.value);
                    setQuantity(1);
                  }}
                >
                  {show.tiers.map((t, i) => (
                    <option key={t.id} value={i}>
                      {t.name} · {money(t.price)} · {t.left} left
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quantity
                <input
                  type="number"
                  required
                  min="1"
                  max={Math.min(8, show.tiers[tier].left)}
                  value={qty || ""}
                  onChange={(e) => setQuantity(+e.target.value)}
                />
              </label>
              <label>
                First seat (optional, consecutive within this tier)
                <input
                  key={tier}
                  type="number"
                  min="1"
                  max={show.tiers[tier].capacity - qty + 1}
                  placeholder="Automatic assignment"
                  name="first"
                />
              </label>
              <p>
                {money(qty * show.tiers[tier].price)} estimated · No online
                payment
              </p>
              {user ? (
                <button
                  className="accent"
                  disabled={busy || !show.tiers[tier].left}
                >
                  {show.tiers[tier].left ? "Confirm reservation" : "Sold out"}
                </button>
              ) : (
                <button type="button" onClick={() => open("Sign in")}>
                  Sign in to reserve
                </button>
              )}
            </form>
            {user?.admin && (
              <button
                disabled={busy}
                onClick={() =>
                  confirm("Delete this event?") &&
                  run(() => api("events/" + show.id, "DELETE"), "Event removed")
                }
              >
                Delete event
              </button>
            )}
            <hr />
            {related(show, events).map((x) => (
              <button key={x.id} onClick={() => select(x)}>
                Similar · {x.title}
              </button>
            ))}
          </>
        )}
        {panel === "My tickets" && (
          <>
            <p>{user?.email}</p>
            <button
              disabled={busy}
              onClick={() => run(() => api("logout", "POST"), "Signed out")}
            >
              Sign out
            </button>
            {!tickets.length && !busy && <p>No reservations yet.</p>}
            {tickets.map((t) => (
              <article key={t.id}>
                <small>{date(t.starts)}</small>
                <h3>{t.title}</h3>
                <p>
                  {t.venue} · {t.city}
                </p>
                <p>
                  {t.quantity} × {t.name} · {money(t.quantity * t.price)}
                </p>
                <p>Seats {t.seats.join(", ")}</p>
                <p>Reference {t.id}</p>
                <button onClick={() => downloadCalendar(t)}>
                  Add to calendar
                </button>
                {Date.parse(t.starts) > Date.now() && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      confirm("Cancel this reservation?") &&
                      run(
                        () => api("bookings/" + t.id, "DELETE"),
                        "Reservation cancelled",
                        "My tickets",
                      )
                    }
                  >
                    Cancel reservation
                  </button>
                )}
              </article>
            ))}
          </>
        )}
        {panel === "Contact" && (
          <form onSubmit={submit}>
            <label>
              Subject
              <select name="subject">
                <option>Contact</option>
                <option>Artist booking</option>
              </select>
            </label>
            <label>
              Message · Include venue, date and budget for artist bookings
              <textarea
                required
                minLength={10}
                maxLength={2000}
                name="message"
              />
            </label>
            <button disabled={busy}>Send inquiry</button>
          </form>
        )}
        {panel === "Manage" && (
          <>
            <form onSubmit={submit}>
              <label>
                Category
                <select name="domain">
                  {domains.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </label>
              {["title", "venue", "city", "description"].map((k) => (
                <label key={k}>
                  {k}
                  <input name={k} required minLength={2} maxLength={150} />
                </label>
              ))}
              <label>
                Starts
                <input type="datetime-local" required name="starts" />
              </label>
              <label>
                Price (USD)
                <input
                  required
                  type="number"
                  min="0"
                  max="100000"
                  name="price"
                />
              </label>
              <label>
                Capacity
                <input
                  type="number"
                  required
                  min="1"
                  max="100000"
                  name="capacity"
                />
              </label>
              <button disabled={busy}>Publish event</button>
            </form>
            <h3>Inbox ({inbox.length})</h3>
            {inbox.map((i) => (
              <article key={i.id}>
                {i.subject} · {i.email}
                <p>{i.message}</p>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(
                      () =>
                        api("inquiries/" + i.id, "PATCH", {
                          resolved: !i.resolved,
                        }),
                      "Updated",
                      "Manage",
                    )
                  }
                >
                  {i.resolved ? "Reopen" : "Resolve"}
                </button>
              </article>
            ))}
          </>
        )}
        {panel === "Artist" && (
          <>
            <h3>{artist.name}</h3>
            {artist.bio.map((p) => (
              <p key={p}>{p}</p>
            ))}
            <h3>Discography</h3>
            {artist.albums.map((a) => (
              <details key={a.id}>
                <summary>
                  {a.title} · {a.releaseYear}
                </summary>
                {a.tracks.map((t) => (
                  <p key={t.id}>
                    {t.title} · {t.durationFormatted}
                  </p>
                ))}
              </details>
            ))}
            <h3>Journal</h3>
            {artist.posts.map((p) => (
              <details key={p.id}>
                <summary>{p.title}</summary>
                <p>{p.content.replace(/<[^>]*>/g, "")}</p>
              </details>
            ))}
            {artist.media
              .filter((m) => m.type === "IMAGE")
              .map((m) => (
                <a key={m.id} href={m.url}>
                  <img src={m.url} alt={m.title} />
                </a>
              ))}
          </>
        )}
      </dialog>
    </>
  );
}
