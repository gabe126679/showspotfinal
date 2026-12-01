import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, fmtLongDay, fmtPrice, fmtTime, supabase, useSession, type WebShow } from "../lib";
import { AuthPanel } from "./Account";

export default function ShowPage() {
  const { slug = "" } = useParams();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { session } = useSession();
  const [show, setShow] = useState<WebShow | null | undefined>(undefined);
  const [mode, setMode] = useState<"guest" | "account">("guest");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    supabase.from("web_shows").select("*").eq("slug", slug).maybeSingle().then(({ data }) => {
      setShow(data as WebShow | null);
      if (data) document.title = `${data.headliner} at ${data.venue_name} | ShowSpot`;
    });
  }, [slug]);

  useEffect(() => {
    const u = session?.user;
    if (u) {
      setEmail(u.email ?? "");
      if (!name) setName((u.user_metadata?.full_name as string) ?? "");
    }
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  if (show === undefined) return <div className="page center muted">Loading…</div>;
  if (!show) return (
    <div className="page center">
      <h1>Show not found</h1>
      <p className="muted">Check the link on the flyer, or <Link to="/">see all shows</Link>.</p>
    </div>
  );

  const past = new Date(show.starts_at).getTime() < Date.now() - 6 * 3600e3;
  const paid = show.ticket_price_cents > 0;
  const signedIn = !!session;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      if (paid) {
        const res = await api<{ url: string }>({ action: "checkout", slug, name, email, quantity: qty, origin: window.location.origin });
        window.location.href = res.url;
        return;
      }
      const res = await api<{ codes: string[]; emailed: boolean }>({
        action: "reserve", slug, name, email, quantity: qty,
      });
      const q = new URLSearchParams({ codes: res.codes.join(","), emailed: res.emailed ? "1" : "0" });
      nav(`/t/${res.codes[0]}?${q.toString()}`);
    } catch (e: any) {
      setErr(e.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="page show">
      {show.is_demo && <div className="demo-banner">Demo show for testing ShowSpot. Tickets here won't get you into the real show.</div>}

      <header className="show-hero" style={show.poster_url ? { backgroundImage: `linear-gradient(180deg, rgba(18,12,36,.2), #120c24 92%), url(${show.poster_url})` } : undefined}>
        <p className="eyebrow">{fmtLongDay(show.starts_at)}</p>
        <h1 className="headliner">{show.headliner}</h1>
        {show.supporting_acts.filter(Boolean).length > 0 && (
          <p className="support">with {show.supporting_acts.join(" · ")}</p>
        )}
        <div className="meta">
          <div><span className="k">Venue</span><span className="v">{show.venue_name}</span>
            {show.venue_address && <a className="addr" href={`https://maps.apple.com/?q=${encodeURIComponent(show.venue_address)}`}>{show.venue_address}</a>}</div>
          <div><span className="k">Doors</span><span className="v">{fmtTime(show.doors_at ?? show.starts_at)}</span></div>
          <div><span className="k">Tickets</span><span className="v">{fmtPrice(show.ticket_price_cents)}</span></div>
        </div>
      </header>

      {show.poster_url && <img className="show-flyer" src={show.poster_url} alt={`Flyer for ${show.headliner} at ${show.venue_name}`} />}

      <section className="card">
        <h2>The bill</h2>
        <ul className="bill">
          <li><span className="slot">Headliner</span><strong>{show.headliner}</strong></li>
          {show.supporting_acts.filter(Boolean).map((a) => <li key={a}><span className="slot">Support</span>{a}</li>)}
        </ul>
        {show.description && <p className="muted small">{show.description}</p>}
      </section>

      <section className="card" id="tickets">
        <h2>{paid ? "Get tickets" : "Reserve your spot"}</h2>
        {sp.get("canceled") && <p className="small muted">Checkout canceled. You weren't charged.</p>}
        {past ? <p className="muted">This show already happened.</p> : (
          <>
            {!signedIn && (
              <div className="seg" role="tablist">
                <button className={mode === "guest" ? "on" : ""} onClick={() => setMode("guest")}>Continue as guest</button>
                <button className={mode === "account" ? "on" : ""} onClick={() => setMode("account")}>Log in / sign up</button>
              </div>
            )}
            {!signedIn && mode === "account" ? (
              <AuthPanel compact onDone={() => setMode("guest")} />
            ) : (
              <form onSubmit={submit} className="form">
                {signedIn && <p className="small muted">Signed in as {session!.user.email}. <button type="button" className="link" onClick={() => supabase.auth.signOut()}>Not you?</button></p>}
                <label>Name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required placeholder="Your name" /></label>
                {!signedIn && <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="you@email.com" inputMode="email" /></label>}
                <label>Tickets
                  <div className="qty">
                    <button type="button" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Fewer">−</button>
                    <span>{qty}</span>
                    <button type="button" onClick={() => setQty(Math.min(4, qty + 1))} aria-label="More">+</button>
                  </div>
                </label>
                {err && <p className="error">{err}</p>}
                <button className="btn primary big" disabled={busy}>{busy ? (paid ? "Opening checkout…" : "Reserving…") : paid ? `Continue to payment · $${((qty * show.ticket_price_cents) / 100).toFixed(2)}` : `Reserve ${qty} ${qty > 1 ? "tickets" : "ticket"} · Free`}</button>
                <p className="small muted">{paid ? `You'll pay securely with Stripe. The charge appears from ${show.venue_name}. ` : ""}Your ticket and QR code are emailed to you and saved to your ShowSpot account. {!signedIn && "No password needed."}</p>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
