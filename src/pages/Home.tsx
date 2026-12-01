import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { APP_STORE_URL, fmtDay, fmtPrice, fmtTime, supabase, type WebShow } from "../lib";

export default function Home() {
  const [shows, setShows] = useState<WebShow[] | null>(null);
  useEffect(() => {
    document.title = "ShowSpot · Live shows, straight from the artists";
    const since = new Date(Date.now() - 6 * 3600e3).toISOString();
    supabase.from("web_shows").select("*").eq("is_listed", true).gte("starts_at", since).order("starts_at")
      .then(({ data }) => setShows((data as WebShow[]) ?? []));
  }, []);

  return (
    <div className="page">
      <section className="hero">
        <h1>Live music, <span className="grad">straight from the artists.</span></h1>
        <p className="lead">Find shows in the Capital Region, grab tickets in seconds, and tip the bands you love. No middleman, no app download needed.</p>
      </section>

      <section>
        <h2 className="section-title">Upcoming shows</h2>
        {shows === null ? <p className="muted">Loading…</p> : shows.length === 0 ? (
          <div className="card"><p>No shows on sale right now. Check back soon, or get the app to follow artists and get alerts.</p></div>
        ) : (
          <ul className="show-list">
            {shows.map((s) => (
              <li key={s.show_id}>
                <Link to={`/s/${s.slug}`} className="show-row">
                  <div className="date-chip"><span>{fmtDay(s.starts_at).split(",")[0]}</span><strong>{new Date(s.starts_at).toLocaleDateString("en-US", { timeZone: "America/New_York", day: "numeric" })}</strong></div>
                  <div className="grow"><strong>{s.headliner}</strong><span className="muted small">{s.venue_name} · {fmtTime(s.starts_at)}</span></div>
                  <span className="price">{fmtPrice(s.ticket_price_cents)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid3">
        <div className="card"><h3>Fans</h3><p className="muted small">Scan a flyer, reserve a ticket as a guest or with your account, walk in with a QR code.</p></div>
        <div className="card"><h3>Artists</h3><p className="muted small">Get on bills, sell your own songs and keep the money, and get tipped by the crowd.</p></div>
        <div className="card"><h3>Venues</h3><p className="muted small">Fill your calendar with shows that bring their own crowd. Check people in with any phone.</p></div>
      </section>

      <div className="card app-cta">
        <p><strong>ShowSpot for iPhone</strong>: tips, ratings, show alerts and the full artist marketplace.</p>
        <a className="btn" href={APP_STORE_URL}>Download on the App Store</a>
      </div>
    </div>
  );
}
