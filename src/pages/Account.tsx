import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { APP_STORE_URL, fmtDay, fmtTime, supabase, useSession, type WebShow } from "../lib";

export function AuthPanel({ compact, onDone }: { compact?: boolean; onDone?: () => void }) {
  const [tab, setTab] = useState<"login" | "signup" | "link">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(""); setMsg("");
    try {
      if (tab === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
        if (error) throw error;
        onDone?.();
      } else if (tab === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password: pw, options: { data: { full_name: name }, emailRedirectTo: window.location.href } });
        if (error) throw error;
        if (data.session && data.user) {
          await supabase.from("spotters").upsert({ id: data.user.id, full_name: name || email.split("@")[0], email, auth_provider: "web" });
          onDone?.();
        } else {
          setMsg("Check your email to confirm your account, then log in. If you've reserved a ticket with this email before, use “Email me a link” instead.");
        }
      } else {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: window.location.href } });
        if (error) throw error;
        setMsg("Sign-in link sent. Open it on this device.");
      }
    } catch (e: any) {
      setErr(e.message ?? "Something went wrong");
    } finally { setBusy(false); }
  }

  return (
    <div className={compact ? "" : "card"}>
      <div className="tabs">
        <button className={tab === "login" ? "on" : ""} onClick={() => setTab("login")}>Log in</button>
        <button className={tab === "signup" ? "on" : ""} onClick={() => setTab("signup")}>Sign up</button>
        <button className={tab === "link" ? "on" : ""} onClick={() => setTab("link")}>Email me a link</button>
      </div>
      <form onSubmit={submit} className="form">
        {tab === "signup" && <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" /></label>}
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" inputMode="email" /></label>
        {tab !== "link" && <label>Password<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={6} autoComplete={tab === "signup" ? "new-password" : "current-password"} /></label>}
        {err && <p className="error">{err}</p>}
        {msg && <p className="ok">{msg}</p>}
        <button className="btn primary" disabled={busy}>{busy ? "…" : tab === "login" ? "Log in" : tab === "signup" ? "Create account" : "Send link"}</button>
        <p className="small muted">Same account as the ShowSpot app. Spotters, artists and venues all sign in here.</p>
      </form>
    </div>
  );
}

type MyTicket = { qr_code: string; ticket_status: string; show_id: string; created_at: string };

export default function Account() {
  const { session, ready } = useSession();
  const [tickets, setTickets] = useState<MyTicket[] | null>(null);
  const [shows, setShows] = useState<Record<string, WebShow>>({});

  useEffect(() => {
    if (!session) { setTickets(null); return; }
    (async () => {
      const { data } = await supabase.from("tickets").select("qr_code, ticket_status, show_id, created_at")
        .eq("purchaser_id", session.user.id).order("created_at", { ascending: false });
      setTickets((data as MyTicket[]) ?? []);
      const ids = [...new Set((data ?? []).map((t) => t.show_id))];
      if (ids.length) {
        const { data: ws } = await supabase.from("web_shows").select("*").in("show_id", ids);
        setShows(Object.fromEntries((ws ?? []).map((s) => [s.show_id, s as WebShow])));
      }
    })();
  }, [session]);

  if (!ready) return <div className="page center muted">Loading…</div>;
  if (!session) return (
    <div className="page narrow">
      <h1>Your ShowSpot</h1>
      <p className="muted">Log in to see your tickets, or sign up to follow artists and get show alerts.</p>
      <AuthPanel />
    </div>
  );

  return (
    <div className="page narrow">
      <h1>Your tickets</h1>
      <p className="muted small">Signed in as {session.user.email} · <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button></p>
      {tickets === null ? <p className="muted">Loading…</p> : tickets.length === 0 ? (
        <div className="card"><p>No tickets yet.</p><Link className="btn" to="/">Find a show</Link></div>
      ) : (
        <ul className="ticket-list">
          {tickets.map((t) => {
            const s = shows[t.show_id];
            return (
              <li key={t.qr_code}>
                <Link to={`/t/${t.qr_code}`} className="ticket-row">
                  <div>
                    <strong>{s?.headliner ?? "Show"}</strong>
                    <span className="muted small">{s ? `${s.venue_name} · ${fmtDay(s.starts_at)} · ${fmtTime(s.starts_at)}` : ""}</span>
                  </div>
                  <span className={`pill ${t.ticket_status}`}>{t.ticket_status === "used" ? "Checked in" : t.ticket_status === "valid" ? "Ready" : t.ticket_status}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <div className="card app-cta">
        <p><strong>Get the ShowSpot app</strong> to tip artists, rate shows and see who's playing near you.</p>
        <a className="btn" href={APP_STORE_URL}>Download for iPhone</a>
      </div>
    </div>
  );
}
