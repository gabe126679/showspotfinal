import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, APP_STORE_URL, supabase, useSession } from "../lib";
import { AuthPanel } from "./Account";

type DocInfo = {
  doc: { id: string; kind: string; title: string; description: string | null; artist: string | null; image_url: string | null; preview_url: string | null; has_guitar_pro: boolean; price_cents: number; linked_song: { id: string; title: string } | null };
  files: { label: string; url: string }[];
  for_sale: boolean;
  seller_ready: boolean;
  fee_cents: number;
  buyer_total_cents: number;
  owned: boolean;
  signed_in_email: string | null;
};

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

// Scores (sheet music, tabs, Guitar Pro) are bought here like songs; Scripts are free to read.
export default function ScorePage() {
  const { id = "" } = useParams();
  const [sp] = useSearchParams();
  const { session, ready } = useSession();
  const [info, setInfo] = useState<DocInfo | null | undefined>(undefined);
  const [mode, setMode] = useState<"guest" | "account">("guest");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!ready) return;
    api<DocInfo>({ action: "doc-info", doc_id: id })
      .then((r) => { setInfo(r); document.title = `${r.doc.title}${r.doc.artist ? ` by ${r.doc.artist}` : ""} | ShowSpot`; })
      .catch(() => setInfo(null));
  }, [id, ready, session?.user.id]);

  useEffect(() => {
    const u = session?.user;
    if (u) { setEmail(u.email ?? ""); if (!name) setName((u.user_metadata?.full_name as string) ?? ""); }
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  if (info === undefined) return <div className="page center muted">Loading…</div>;
  if (!info) return (
    <div className="page center">
      <h1>Not found</h1>
      <p className="muted">It may have been removed by the artist. <Link to="/">Go home</Link></p>
    </div>
  );

  const { doc } = info;
  const noun = doc.kind === "script" ? "script" : "score";

  async function buy(e: FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const r = await api<{ url: string }>({ action: "doc-checkout", doc_id: id, name, email, origin: window.location.origin });
      window.location.href = r.url;
    } catch (e: any) { setErr(e.message); setBusy(false); }
  }

  return (
    <div className="page narrow song-page">
      <section className="card song-card">
        {doc.image_url && <img className="song-art" src={doc.image_url} alt={`Cover for ${doc.title}`} />}
        <p className="eyebrow">{doc.kind === "script" ? "Script" : "Score"}{doc.has_guitar_pro ? " · includes Guitar Pro file" : ""}</p>
        <h1>{doc.title}</h1>
        {doc.artist && <p className="muted">by {doc.artist}</p>}
        {doc.linked_song && <p className="small muted">For the song <Link to={`/song/${doc.linked_song.id}`}>{doc.linked_song.title}</Link></p>}
        {doc.description && <p>{doc.description}</p>}
        {!info.owned && doc.preview_url && (
          <>
            <img className="doc-preview" src={doc.preview_url} alt="Preview of the first page" />
            <p className="small muted">Preview</p>
          </>
        )}
      </section>

      <section className="card">
        {sp.get("canceled") && <p className="small muted">Checkout canceled. You weren't charged.</p>}
        {info.owned ? (
          <>
            <h2>{doc.price_cents > 0 ? `You own this ${noun}` : `Free ${noun}`}</h2>
            {info.files.length ? (
              <div className="row">{info.files.map((f) => <a key={f.url} className="btn primary" href={f.url}>Download {f.label}</a>)}</div>
            ) : <p className="muted">Open it in the ShowSpot app.</p>}
            <p className="small muted">Download links work for 24 hours. You can always open it again from this page or the ShowSpot app.</p>
          </>
        ) : !info.for_sale || !info.seller_ready ? (
          <>
            <h2>Coming soon</h2>
            <p className="muted">{doc.artist ?? "This artist"} hasn't switched on sales yet. Check back soon.</p>
          </>
        ) : (
          <>
            <h2>Buy this {noun}</h2>
            <table className="price-table">
              <tbody>
                <tr><td>Score (goes to {doc.artist ?? "the artist"})</td><td>{money(doc.price_cents)}</td></tr>
                <tr><td>Service fee</td><td>{money(info.buyer_total_cents - doc.price_cents)}</td></tr>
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
                <p className="small muted">You'll pay securely with Stripe. You can download it right after paying, and it stays unlocked in the ShowSpot app for {session ? "your account" : "the email you enter"}.</p>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
