import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib";

// Stripe sends buyers here after paying. We confirm the payment server-side and swap in their tickets.
export default function OrderPage() {
  const { sessionId = "" } = useParams();
  const [sp] = useSearchParams();
  const slug = sp.get("show") ?? "";
  const nav = useNavigate();
  const [state, setState] = useState<"working" | "slow" | "error">("working");
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    let tries = 0;
    const tick = async () => {
      tries++;
      try {
        const r = await api<{ codes?: string[]; emailed?: boolean; pending?: boolean }>({ action: "claim", slug, session_id: sessionId });
        if (!alive) return;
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
  }, [sessionId, slug, nav]);

  return (
    <div className="page narrow center">
      {state === "error" ? (
        <>
          <h1>We couldn't confirm your order</h1>
          <p className="muted">{err}</p>
          <p className="muted small">If you were charged, your tickets will still arrive by email. Questions? <a href="mailto:gabe@albanyfirst.org">gabe@albanyfirst.org</a></p>
        </>
      ) : (
        <>
          <div className="spinner" />
          <h1>Getting your tickets…</h1>
          <p className="muted">{state === "slow" ? "Payment is still confirming. This can take a minute. You can also close this page; your tickets will be emailed and saved to your account." : "Confirming your payment."}</p>
        </>
      )}
      {slug && <p><Link className="link" to={`/s/${slug}`}>Back to the show</Link></p>}
    </div>
  );
}
