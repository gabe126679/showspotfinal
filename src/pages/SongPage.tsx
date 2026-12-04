import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, APP_STORE_URL, supabase, useSession } from "../lib";
import { AuthPanel } from "./Account";

type SongInfo = {
  song: { id: string; title: string; kind: string; artist: string | null; image_url: string | null; preview_url: string | null; price_cents: number };
  for_sale: boolean;
  seller_ready: boolean;
  fee_cents: number;
  buyer_total_cents: number;
  preview_seconds: number;
  owned: boolean;
  signed_in_email: string | null;
};

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

// Fans buy songs here (opened from the app with a sign-in handoff). The artist gets their full price;
// ShowSpot's flat fee and the card processing fee are added on top for the buyer.
export default function SongPage() {
  const { id = "" } = useParams();
  const [sp] = useSearchParams();
  const { session, ready } = useSession();
  const [info, setInfo] = useState<SongInfo | null | undefined>(undefined);
  const [mode, setMode] = useState<"guest" | "account">("guest");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!ready) return;
    api<SongInfo>({ action: "song-info", song_id: id })
      .then((r) => { setInfo(r); document.title = `${r.song.title}${r.song.artist ? ` by ${r.song.artist}` : ""} | ShowSpot`; })
      .catch(() => setInfo(null));
  }, [id, ready, session?.user.id]);

  useEffect(() => {
    const u = session?.user;
    if (u) { setEmail(u.email ?? ""); if (!name) setName((u.user_metadata?.full_name as string) ?? ""); }
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  if (info === undefined) return <div className="page center muted">Loading…</div>;
  if (!info) return (
    <div className="page center">
      <h1>Song not found</h1>
      <p className="muted">It may have been removed by the artist. <Link to="/">Go home</Link></p>
    </div>
  );

  const { song } = info;
  const limitPreview = !info.owned && song.price_cents > 0;
  const onTime = () => {
    const a = audio.current;
    if (a && limitPreview && a.currentTime >= info.preview_seconds) { a.pause(); a.currentTime = 0; }
  };

  async function buy(e: FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const r = await api<{ url: string }>({ action: "song-checkout", song_id: id, name, email, origin: window.location.origin });
      window.location.href = r.url;
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <div className="page narrow song-page">
      <section className="card song-card">
        {song.image_url && <img className="song-art" src={song.image_url} alt={`Art for ${song.title}`} />}
        <p className="eyebrow">{song.kind === "sample" ? "Sample" : "Song"}</p>
        <h1>{song.title}</h1>
        {song.artist && <p className="muted">by {song.artist}</p>}
        {song.preview_url && (
          <>
            <audio ref={audio} controls preload="none" src={song.preview_url} onTimeUpdate={onTime} className="song-audio" />
            {limitPreview && <p className="small muted">{info.preview_seconds}-second preview</p>}
          </>
        )}
      </section>

      <section className="card">
        {sp.get("canceled") && <p className="small muted">Checkout canceled. You weren't charged.</p>}
        {info.owned ? (
          <>
            <h2>You own this song</h2>
            <p className="muted">Open ShowSpot to hear the full track any time.</p>
            <a className="btn primary" href={APP_STORE_URL}>Open ShowSpot</a>
          </>
        ) : song.price_cents <= 0 ? (
          <>
            <h2>Free to stream</h2>
            <p className="muted">Listen to the full song in the ShowSpot app.</p>
            <a className="btn primary" href={APP_STORE_URL}>Get ShowSpot</a>
          </>
        ) : !info.for_sale || !info.seller_ready ? (
          <>
            <h2>Coming soon</h2>
            <p className="muted">{song.artist ?? "This artist"} hasn't switched on sales yet. Check back soon.</p>
          </>
        ) : (
          <>
            <h2>Buy this song</h2>
            <table className="price-table">
              <tbody>
                <tr><td>Song (goes to {song.artist ?? "the artist"})</td><td>{money(song.price_cents)}</td></tr>
                <tr><td>Service fee</td><td>{money(info.buyer_total_cents - song.price_cents)}</td></tr>
                <tr className="total"><td>Total</td><td>{money(info.buyer_total_cents)}</td></tr>
              </tbody>
            </table>
            {!session && (
              <div className="seg" role="tablist">
                <button className={mode === "guest" ? "on" : ""} onClick={() => setMode("guest")}>Continue as guest</button>
                <button className={mode === "account" ? "on" : ""} onClick={() => setMode("account")}>Log in / sign up</button>
              </div>
            )}
            {!session && mode === "account" ? <AuthPanel compact onDone={() => setMode("guest")} /> : (
              <form className="form" onSubmit={buy}>
                {session && <p className="small muted">Signed in as {session.user.email}. <button type="button" className="link" onClick={() => supabase.auth.signOut()}>Not you?</button></p>}
                <label>Name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required placeholder="Your name" /></label>
                {!session && <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="you@email.com" inputMode="email" /></label>}
                {err && <p className="error">{err}</p>}
                <button className="btn primary big" disabled={busy}>{busy ? "Opening checkout…" : `Buy · ${money(info.buyer_total_cents)}`}</button>
                <p className="small muted">You'll pay securely with Stripe. The full song unlocks in the ShowSpot app for {session ? "your account" : "the email you enter"}.</p>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
