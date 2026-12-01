import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import QRCode from "qrcode";
import { api, fmtDay, fmtPrice, fmtTime, siteUrl, useSession, type WebShow } from "../lib";
import { AuthPanel } from "./Account";

type Guest = { code: string; name: string | null; email: string | null; status: string; scanned_at: string | null; created_at: string };
type MyShow = WebShow & { door_pin: string | null; stats: { sold: number; checked_in: number }; guests: Guest[] };

function MiniQR({ value }: { value: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => { QRCode.toDataURL(value, { width: 320, margin: 1 }).then(setSrc); }, [value]);
  return src ? <a href={src} download="show-qr.png" title="Download QR"><img src={src} width={96} height={96} alt="Show QR code" className="mini-qr" /></a> : null;
}


type PayStatus = { venue: { venue_id: string; venue_name: string } | null; payments_configured?: boolean; connected?: boolean; charges_enabled?: boolean; dashboard_url?: string | null };

function PaymentsCard() {
  const [st, setSt] = useState<PayStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sp] = useSearchParams();
  useEffect(() => { api<PayStatus>({ action: "connect-status" }).then(setSt).catch(() => setSt(null)); }, [sp]);
  if (!st?.venue) return null;
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<{ url: string }>({ action: "connect-onboard", venue_id: st.venue!.venue_id, return_url: `${window.location.origin}/venue?stripe=return` });
      window.location.href = r.url;
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };
  return (
    <section className={`card pay ${st.charges_enabled ? "on" : ""}`}>
      <div className="row between">
        <div>
          <p className="eyebrow">Getting paid · {st.venue.venue_name}</p>
          {st.charges_enabled ? (
            <h2>Ticket sales go straight to your bank</h2>
          ) : st.connected ? (
            <h2>Finish your Stripe setup</h2>
          ) : (
            <h2>Sell tickets and get paid directly</h2>
          )}
        </div>
        <span className={`pill ${st.charges_enabled ? "used" : ""}`}>{st.charges_enabled ? "Active" : st.connected ? "In progress" : "Not set up"}</span>
      </div>
      <p className="muted small">
        {st.charges_enabled
          ? "Buyers pay you through Stripe. Stripe's card fee (about 2.9% + 30¢) comes out of each sale; ShowSpot takes nothing. Refunds and payouts are in your Stripe dashboard."
          : "ShowSpot uses Stripe to pay venues. Takes about 5 minutes: business details and the bank account for payouts. Money from ticket sales goes to you, not through ShowSpot."}
      </p>
      {!st.payments_configured ? <p className="small muted">Payments are being switched on. Check back soon.</p> : (
        <div className="row">
          {!st.charges_enabled && <button className="btn primary" onClick={go} disabled={busy}>{busy ? "Opening Stripe…" : st.connected ? "Continue Stripe setup" : "Get paid with Stripe"}</button>}
          {st.connected && st.dashboard_url && <a className="btn" href={st.dashboard_url} target="_blank" rel="noreferrer">Open Stripe dashboard</a>}
        </div>
      )}
      {err && <p className="error">{err}</p>}
    </section>
  );
}

function PriceEditor({ s, onSaved }: { s: MyShow; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState((s.ticket_price_cents / 100).toFixed(s.ticket_price_cents % 100 ? 2 : 0));
  const [err, setErr] = useState("");
  const save = async () => {
    setErr("");
    try { await api({ action: "set-price", show_id: s.show_id, price: Number(val || 0) }); setEditing(false); onSaved(); }
    catch (e: any) { setErr(e.message); }
  };
  if (!editing) return <button className="link" onClick={() => setEditing(true)}>Change price</button>;
  return (
    <span className="price-edit">
      $<input value={val} onChange={(e) => setVal(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" />
      <button className="btn" onClick={save}>Save</button>
      <button className="link" onClick={() => setEditing(false)}>Cancel</button>
      <span className="small muted">$0 = free RSVP</span>
      {err && <span className="error small">{err}</span>}
    </span>
  );
}

function ShowCard({ s, reload }: { s: MyShow; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [copied, setCopied] = useState("");
  const showUrl = siteUrl(`/s/${s.slug}`);
  const past = new Date(s.starts_at).getTime() < Date.now() - 6 * 3600e3;
  const pct = s.capacity ? Math.min(100, Math.round((s.stats.sold / s.capacity) * 100)) : null;
  const guests = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f ? s.guests.filter((g) => `${g.name} ${g.email} ${g.code}`.toLowerCase().includes(f)) : s.guests;
  }, [s.guests, filter]);

  const copy = (text: string, what: string) => { navigator.clipboard?.writeText(text); setCopied(what); setTimeout(() => setCopied(""), 1500); };
  const csv = () => {
    const rows = [["Name", "Email", "Ticket", "Status", "Checked in", "Reserved"], ...s.guests.map((g) => [g.name ?? "", g.email ?? "", g.code, g.status, g.scanned_at ?? "", g.created_at])];
    const blob = new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${s.slug}-guests.csv`; a.click();
  };

  return (
    <article className="card vshow">
      <div className="vshow-head">
        <div className="grow">
          <p className="eyebrow">{fmtDay(s.starts_at)} · {fmtTime(s.starts_at)} {s.is_demo && <span className="tag">Demo</span>} {past && <span className="tag">Past</span>}</p>
          <h2>{s.headliner}</h2>
          <p className="muted small">{s.venue_name} · {fmtPrice(s.ticket_price_cents)} · <PriceEditor s={s} onSaved={reload} /></p>
        </div>
        <MiniQR value={showUrl} />
      </div>

      <div className="stats">
        <div><strong>{s.stats.sold}</strong><span>{s.ticket_price_cents > 0 ? "sold" : "reserved"}{s.capacity ? ` / ${s.capacity}` : ""}</span></div>
        <div><strong>{s.stats.checked_in}</strong><span>checked in</span></div>
        <div><strong>{s.ticket_price_cents > 0 ? `$${((s.stats.sold * s.ticket_price_cents) / 100).toFixed(0)}` : "—"}</strong><span>gross</span></div>
      </div>
      {pct !== null && <div className="bar"><span style={{ width: `${pct}%` }} /></div>}

      <div className="vlinks">
        <button className="btn" onClick={() => copy(showUrl, "link")}>{copied === "link" ? "Copied!" : "Copy ticket link"}</button>
        <Link className="btn" to={`/flyer/${s.slug}`}>Flyer & QR</Link>
        <Link className="btn" to={`/door/${s.slug}`}>Door check-in</Link>
        <Link className="btn" to={`/s/${s.slug}`}>View page</Link>
        {!s.is_demo && <button className="btn" onClick={async () => { await api({ action: "set-listed", show_id: s.show_id, listed: !s.is_listed }); reload(); }}>{s.is_listed ? "Hide from homepage" : "Show on homepage"}</button>}
      </div>
      {s.door_pin && (
        <p className="small muted">Door PIN: <button className="link pin-inline" onClick={() => copy(s.door_pin!, "pin")}>{s.door_pin}</button> {copied === "pin" && "copied"} · give this to whoever's working the door.</p>
      )}

      <button className="link" onClick={() => setOpen(!open)}>{open ? "Hide guest list" : `Guest list (${s.guests.length})`}</button>
      {open && (
        <div className="guests">
          <div className="row">
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search name, email or code" />
            {s.guests.length > 0 && <button className="btn" onClick={csv}>Export CSV</button>}
          </div>
          {guests.length === 0 ? <p className="muted small">No tickets yet.</p> : (
            <table>
              <thead><tr><th>Name</th><th>Ticket</th><th>Status</th></tr></thead>
              <tbody>
                {guests.map((g) => (
                  <tr key={g.code}>
                    <td><strong>{g.name ?? "—"}</strong><span className="muted small block">{g.email}</span></td>
                    <td className="mono">{g.code}</td>
                    <td><span className={`pill ${g.status}`}>{g.status === "used" ? `In ${g.scanned_at ? fmtTime(g.scanned_at) : ""}` : g.status === "valid" ? "Not yet" : g.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </article>
  );
}

type MyVenue = { venue_id: string; venue_name: string; venue_max_cap: string | null; venue_address: { formatted_address?: string } | null; stripe_charges_enabled: boolean };

function VenueSetup({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [capacity, setCapacity] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try { await api({ action: "create-venue", name, address, capacity }); onDone(); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="card">
      <p className="eyebrow">Step 1 of 2</p>
      <h2>Set up your venue</h2>
      <p className="muted small">Takes a minute. Then you can post shows, sell tickets with a flyer QR code, and check people in at the door.</p>
      <form className="form" onSubmit={submit}>
        <label>Venue name<input value={name} onChange={(e) => setName(e.target.value)} required placeholder="e.g. The Hollow" /></label>
        <label>Address<input value={address} onChange={(e) => setAddress(e.target.value)} required placeholder="Street, city, state, zip" autoComplete="street-address" /></label>
        <label>Capacity (optional)<input value={capacity} onChange={(e) => setCapacity(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="e.g. 200" /></label>
        {err && <p className="error">{err}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? "Saving…" : "Create my venue"}</button>
      </form>
    </section>
  );
}

type Extracted = { headliner: string; support: string; date: string; doors: string; start: string; price: number | null; description: string };

async function fileToPayload(file: File): Promise<{ media_type: string; data: string }> {
  const toB64 = (buf: ArrayBuffer) => {
    const bytes = new Uint8Array(buf); let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  if (file.type === "application/pdf") {
    if (file.size > 5 * 1024 * 1024) throw new Error("That PDF is over 5 MB. Try a smaller file or a screenshot of the flyer.");
    return { media_type: "application/pdf", data: toB64(await file.arrayBuffer()) };
  }
  if (!file.type.startsWith("image/")) throw new Error("Upload a JPG, PNG or PDF.");
  // shrink big photos so uploads are quick and the AI reads them reliably
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), "image/jpeg", 0.88));
  return { media_type: "image/jpeg", data: toB64(await blob.arrayBuffer()) };
}

function CreateShow({ venue, onPosted, onCancel }: { venue: MyVenue; onPosted: (slug: string, more: boolean) => void; onCancel: () => void }) {
  const [headliner, setHeadliner] = useState("");
  const [support, setSupport] = useState("");
  const [date, setDate] = useState("");
  const [doors, setDoors] = useState("19:00");
  const [start, setStart] = useState("20:00");
  const [price, setPrice] = useState("10");
  const [capacity, setCapacity] = useState(venue.venue_max_cap ?? "");
  const [description, setDescription] = useState("");
  const [poster, setPoster] = useState<string | null>(null);
  const [queue, setQueue] = useState<Extracted[]>([]);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const fill = (x: Extracted) => {
    setHeadliner(x.headliner); setSupport(x.support); setDate(x.date);
    if (x.doors) setDoors(x.doors);
    if (x.start) setStart(x.start); else if (x.doors) setStart(x.doors);
    if (x.price !== null) setPrice(String(x.price));
    setDescription(x.description);
  };

  const onFile = async (file?: File) => {
    if (!file) return;
    setErr(""); setNote(""); setReading(true);
    try {
      const payload = await fileToPayload(file);
      const r = await api<{ poster_url: string | null; shows: Extracted[]; ai: boolean; readable?: boolean; message?: string }>({ action: "extract-flyer", venue_id: venue.venue_id, ...payload });
      setPoster(r.poster_url);
      if (r.shows.length) {
        fill(r.shows[0]);
        setQueue(r.shows.slice(1));
        setNote(r.shows.length > 1
          ? `Found ${r.shows.length} shows on this flyer. Check the first one below and post it; the next one fills in automatically.`
          : "Filled in from your flyer. Double-check everything, then post.");
      } else {
        setNote(r.message ?? (r.readable === false ? "That doesn't look like a show flyer. Fill in the details below." : "Couldn't find show details. Fill them in below."));
      }
    } catch (e: any) { setErr(e.message); } finally { setReading(false); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const r = await api<{ slug: string }>({ action: "create-show", venue_id: venue.venue_id, headliner, support, date, doors, start, price: Number(price || 0), capacity, description, poster_url: poster });
      if (queue.length) {
        fill(queue[0]);
        setQueue(queue.slice(1));
        setNote(`Posted ${headliner}. ${queue.length} more from this flyer: check this one and post it.`);
        onPosted(r.slug, true);
      } else onPosted(r.slug, false);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const today = new Date().toISOString().slice(0, 10);
  return (
    <section className="card">
      <h2>Post a show at {venue.venue_name}</h2>
      <label className={`dropzone ${reading ? "busy" : ""}`}>
        <input type="file" accept="image/*,application/pdf" onChange={(e) => onFile(e.target.files?.[0])} hidden />
        {poster && <img src={poster} alt="Your flyer" />}
        <span>
          <strong>{reading ? "Reading your flyer…" : poster ? "Flyer added" : "Have a flyer already?"}</strong>
          <span className="muted small">{reading ? "This takes a few seconds." : poster ? "It'll show on the ticket page. Tap to use a different one." : "Upload a photo, image or PDF and we'll fill in the show for you."}</span>
        </span>
      </label>
      {note && <p className="small ok">{note}</p>}
      <form className="form" onSubmit={submit}>
        <label>Headliner<input value={headliner} onChange={(e) => setHeadliner(e.target.value)} required placeholder="Who's the main act?" /></label>
        <label>Supporting acts (optional)<input value={support} onChange={(e) => setSupport(e.target.value)} placeholder="Separate with commas" /></label>
        <div className="grid2">
          <label>Date<input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} required /></label>
          <label>Doors<input type="time" value={doors} onChange={(e) => setDoors(e.target.value)} required /></label>
          <label>Show starts<input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label>Ticket price ($)<input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0 = free RSVP" /></label>
          <label>Capacity<input value={capacity} onChange={(e) => setCapacity(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Optional" /></label>
        </div>
        <label>Details (optional)<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Age limit, genre, anything fans should know" /></label>
        {Number(price) > 0 && !venue.stripe_charges_enabled && <p className="small warn">You'll need to finish "Get paid with Stripe" above before paid tickets can sell. You can post the show now.</p>}
        {err && <p className="error">{err}</p>}
        <div className="row">
          <button className="btn primary" disabled={busy || reading}>{busy ? "Posting…" : queue.length ? `Post show (${queue.length} more after this)` : "Post show"}</button>
          <button type="button" className="link" onClick={onCancel}>{queue.length ? "Stop here" : "Cancel"}</button>
        </div>
      </form>
    </section>
  );
}

export default function VenuePage() {
  const { session, ready } = useSession();
  const [data, setData] = useState<{ venues: MyVenue[]; shows: MyShow[] } | null>(null);
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [justPosted, setJustPosted] = useState("");

  const load = () => api({ action: "my-shows" }).then(setData).catch((e) => setErr(e.message));
  useEffect(() => { document.title = "Your shows | ShowSpot"; if (session) load(); }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return <div className="page center muted">Loading…</div>;
  if (!session) return (
    <div className="page narrow">
      <h1>ShowSpot for venues</h1>
      <p className="muted">Post shows, sell tickets with a flyer QR code, get paid directly, and check people in from any phone. Free to use. Sign up or log in to start.</p>
      <AuthPanel />
    </div>
  );

  const venue = data?.venues?.[0];
  const upcoming = data?.shows.filter((s) => new Date(s.starts_at).getTime() >= Date.now() - 6 * 3600e3) ?? [];
  const past = data?.shows.filter((s) => new Date(s.starts_at).getTime() < Date.now() - 6 * 3600e3) ?? [];

  if (data && !venue && data.shows.length === 0) return (
    <div className="page narrow">
      <h1>Welcome to ShowSpot</h1>
      {err && <p className="error">{err}</p>}
      <VenueSetup onDone={load} />
    </div>
  );

  return (
    <div className="page">
      <div className="row between">
        <div>
          <h1>Your shows</h1>
          {data?.venues.length ? <p className="muted small">{data.venues.map((v) => v.venue_name).join(" · ")}</p> : null}
        </div>
        <div className="row">
          {venue && !creating && <button className="btn primary" onClick={() => { setCreating(true); setJustPosted(""); }}>+ Post a show</button>}
          <button className="btn" onClick={load}>Refresh</button>
        </div>
      </div>
      <PaymentsCard />
      {justPosted && <div className="success">Your show is live. Share the link, print the flyer, and you're selling. <Link to={`/s/${justPosted}`}>View the page</Link> · <Link to={`/flyer/${justPosted}`}>Flyer & QR</Link></div>}
      {creating && venue && <CreateShow venue={venue} onCancel={() => setCreating(false)} onPosted={(slug, more) => { if (!more) setCreating(false); setJustPosted(slug); load(); }} />}
      {err && <p className="error">{err}</p>}
      {!data ? <p className="muted">Loading…</p> : data.shows.length === 0 ? (
        !creating && <div className="card">
          <p><strong>No shows yet.</strong></p>
          <p className="muted small">Post your first show: it gets its own ticket page, a printable flyer with a QR code, and a door check-in page.</p>
          {venue && <button className="btn primary" onClick={() => setCreating(true)}>+ Post a show</button>}
        </div>
      ) : (
        <>
          {upcoming.map((s) => <ShowCard key={s.show_id} s={s} reload={load} />)}
          {past.length > 0 && <><h2 className="section-title">Past shows</h2>{past.map((s) => <ShowCard key={s.show_id} s={s} reload={load} />)}</>}
        </>
      )}
    </div>
  );
}
