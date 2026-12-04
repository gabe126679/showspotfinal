import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, APP_STORE_URL } from "../lib";

// Stripe sends buyers here after paying. We confirm the payment server-side and swap in their tickets.
export default function OrderPage() {
  const { sessionId = "" } = useParams();
  const [sp] = useSearchParams();
  const slug = sp.get("show") ?? "";
  const songId = sp.get("song") ?? "";
  const docId = sp.get("doc") ?? "";
  const [docFiles, setDocFiles] = useState<{ label: string; url: string }[] | null>(null);
  const [songDone, setSongDone] = useState(false);
  const nav = useNavigate();
  const [state, setState] = useState<"working" | "slow" | "error">("working");
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    let tries = 0;
    const tick = async () => {
      tries++;
      try {
        const r = await api<{ codes?: string[]; emailed?: boolean; pending?: boolean; owned?: boolean }>(
          songId ? { action: "song-claim", song_id: songId, session_id: sessionId }
          : docId ? { action: "doc-claim", doc_id: docId, session_id: sessionId }
          : { action: "claim", slug, session_id: sessionId });
        if (!alive) return;
        if (songId && r.owned) { setSongDone(true); return; }
        if (docId && r.owned) { setDocFiles((r as any).files ?? []); return; }
        if (r.codes?.length) {
          const q = new URLSearchParams({ codes: r.codes.join(","), emailed: r.emailed ? "1" : "0" });
          nav(`/t/${r.codes[0]}?${q.toString()}`, { replace: true });
          return;
        }
      } catch (e: any) {
        if (tries > 3 && alive) { setErr(e.message); setState("error"); return; }
      }
      if (tries === 8 && alive) setState("slow");
      if (tries < 40 && alive) setTimeout(tick, 1500);
    };
    tick();
    return () => { alive = false; };
  }, [sessionId, slug, songId, docId, nav]);

  if (docFiles) return (
    <div className="page narrow center">
      <h1>Thanks for supporting the artist</h1>
      <p className="muted">Your score is unlocked. A receipt with a link back to it is on its way to your email.</p>
      <div className="row center">{docFiles.map((f) => <a key={f.url} className="btn primary" href={f.url}>Download {f.label}</a>)}</div>
      <p><Link className="link" to={`/score/${docId}`}>Back to the score</Link></p>
    </div>
  );

  if (songDone) return (
    <div className="page narrow center">
      <h1>Thanks for supporting the artist</h1>
      <p className="muted">The full song is unlocked in the ShowSpot app. A receipt is on its way to your email.</p>
      <p><a className="btn primary" href={APP_STORE_URL}>Open ShowSpot</a></p>
      <p><Link className="link" to={`/song/${songId}`}>Back to the song</Link></p>
    </div>
  );

  return (
    <div className="page narrow center">
      {state === "error" ? (
        <>
          <h1>We couldn't confirm your order</h1>
          <p className="muted">{err}</p>
          <p className="muted small">If you were charged, your purchase will still be saved and emailed. Questions? <a href="mailto:gabe@albanyfirst.org">gabe@albanyfirst.org</a></p>
        </>
      ) : (
        <>
          <div className="spinner" />
          <h1>{songId ? "Unlocking your song…" : docId ? "Unlocking your score…" : "Getting your tickets…"}</h1>
          <p className="muted">{state === "slow" ? "Payment is still confirming. This can take a minute. You can also close this page; your purchase is saved to your account and emailed to you." : "Confirming your payment."}</p>
        </>
      )}
      {slug && <p><Link className="link" to={`/s/${slug}`}>Back to the show</Link></p>}
    </div>
  );
}
