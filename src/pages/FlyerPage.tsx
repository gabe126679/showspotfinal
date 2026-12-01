import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import QRCode from "qrcode";
import { fmtLongDay, fmtPrice, fmtTime, siteUrl, supabase, type WebShow } from "../lib";

export default function FlyerPage() {
  const { slug = "" } = useParams();
  const [show, setShow] = useState<WebShow | null>(null);
  const [qr, setQr] = useState("");
  const link = siteUrl(`/s/${slug}`);

  useEffect(() => {
    supabase.from("web_shows").select("*").eq("slug", slug).maybeSingle().then(({ data }) => setShow(data as WebShow));
    QRCode.toDataURL(link, { width: 1200, margin: 2, errorCorrectionLevel: "M" }).then(setQr);
  }, [slug, link]);

  if (!show) return <div className="page center muted">Loading…</div>;

  return (
    <div className="flyer-wrap">
      <div className="no-print flyer-tools">
        <p>Print this page, or download just the QR code to drop into your own flyer design.</p>
        <div className="row">
          <button className="btn primary" onClick={() => window.print()}>Print flyer</button>
          <a className="btn" href={qr} download={`${slug}-qr.png`}>Download QR (PNG)</a>
        </div>
        <p className="small muted">QR opens: <a href={link}>{link}</a></p>
      </div>

      <article className="flyer">
        {show.is_demo && <p className="flyer-demo">DEMO</p>}
        <p className="flyer-date">{fmtLongDay(show.starts_at)}</p>
        <h1 className="flyer-head">{show.headliner}</h1>
        {show.supporting_acts.filter(Boolean).length > 0 && <p className="flyer-support">with {show.supporting_acts.join(" · ")}</p>}
        <p className="flyer-venue">{show.venue_name}</p>
        {show.venue_address && <p className="flyer-addr">{show.venue_address}</p>}
        <p className="flyer-time">Doors {fmtTime(show.doors_at ?? show.starts_at)} · {fmtPrice(show.ticket_price_cents)}</p>
        {qr && <img className="flyer-qr" src={qr} alt="Scan for tickets" />}
        <p className="flyer-cta">Scan for tickets. No app needed.</p>
        <p className="flyer-brand"><img src="/icon.png" alt="" /> ShowSpot</p>
      </article>
    </div>
  );
}
