import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, useSession } from "../lib";
import { AuthPanel } from "./Account";

type Status = {
  artist: { artist_id: string; artist_name: string } | null;
  bands_paid_here?: string[];
  payments_configured?: boolean;
  connected?: boolean;
  charges_enabled?: boolean;
  dashboard_url?: string | null;
};

// Artists connect Stripe here to get paid for songs (and for songs of bands they created).
export default function ArtistPage() {
  const { session, ready } = useSession();
  const [sp] = useSearchParams();
  const [st, setSt] = useState<Status | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    document.title = "Get paid for your music | ShowSpot";
    if (!ready || !session) return;
    api<Status>({ action: "artist-connect-status" }).then(setSt).catch((e) => { setErr(e.message); setSt(null); });
  }, [ready, session?.user.id, sp]);

  if (!ready) return <div className="page center muted">Loading…</div>;
  if (!session) return (
    <div className="page narrow">
      <h1>Get paid for your music</h1>
      <p className="muted">Log in with the account you use in the ShowSpot app.</p>
      <AuthPanel />
    </div>
  );
  if (st === undefined) return <div className="page center muted">Loading…</div>;
  if (!st?.artist) return (
    <div className="page narrow center">
      <h1>No artist profile yet</h1>
      <p className="muted">Create your artist profile in the ShowSpot app, then come back here to get paid.</p>
      {err && <p className="error">{err}</p>}
    </div>
  );

  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api<{ url: string }>({ action: "artist-connect-onboard", artist_id: st.artist!.artist_id, return_url: `${window.location.origin}/artist?stripe=return` });
      window.location.href = r.url;
    } catch (e: any) { setErr(e.message); setBusy(false); }
  };

  return (
    <div className="page narrow">
      <section className={`card pay ${st.charges_enabled ? "on" : ""}`}>
        <div className="row between">
          <div>
            <p className="eyebrow">Getting paid · {st.artist.artist_name}</p>
            <h2>{st.charges_enabled ? "Song sales go straight to your bank" : st.connected ? "Finish your Stripe setup" : "Sell your songs and get paid directly"}</h2>
          </div>
          <span className={`pill ${st.charges_enabled ? "used" : ""}`}>{st.charges_enabled ? "Active" : st.connected ? "In progress" : "Not set up"}</span>
        </div>
        <p className="muted small">
          You keep 100% of the price you set. Fans pay a small service fee on top (ShowSpot's flat 50¢ plus card processing).
          Set prices on your songs in the ShowSpot app; leave most free and charge for the ones you want.
        </p>
        {!!st.bands_paid_here?.length && (
          <p className="small muted">You created {st.bands_paid_here.join(", ")}, so sales of {st.bands_paid_here.length > 1 ? "those bands'" : "that band's"} songs are paid to this account too.</p>
        )}
        {!st.payments_configured ? <p className="small muted">Payments are being switched on. Check back soon.</p> : (
          <div className="row">
            {!st.charges_enabled && <button className="btn primary" onClick={go} disabled={busy}>{busy ? "Opening Stripe…" : st.connected ? "Continue Stripe setup" : "Get paid with Stripe"}</button>}
            {st.connected && st.dashboard_url && <a className="btn" href={st.dashboard_url} target="_blank" rel="noreferrer">Open Stripe dashboard</a>}
          </div>
        )}
        {err && <p className="error">{err}</p>}
      </section>
    </div>
  );
}
