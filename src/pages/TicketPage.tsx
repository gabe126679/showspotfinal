import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import QRCode from "qrcode";
import { api, APP_STORE_URL, fmtLongDay, fmtTime, siteUrl, useSession, type WebShow } from "../lib";

type Ticket = { code: string; status: string; scanned_at: string | null; name: string | null };

function QR({ value, size = 260 }: { value: string; size?: number }) {
  const [src, setSrc] = useState("");
  useEffect(() => { QRCode.toDataURL(value, { width: size * 2, margin: 1 }).then(setSrc); }, [value, size]);
  return src ? <img src={src} width={size} height={size} alt={`QR code for ${value}`} className="qr" /> : <div className="qr" style={{ width: size, height: size }} />;
}

export default function TicketPage() {
  const { code = "" } = useParams();
  const [sp] = useSearchParams();
  const { session } = useSession();
  const [data, setData] = useState<{ ticket: Ticket; show: WebShow } | null>(null);
  const [err, setErr] = useState("");
  const all = (sp.get("codes") ?? "").split(",").filter(Boolean);
  const justBought = all.length > 0;
  const emailed = sp.get("emailed") === "1";

  useEffect(() => {
    setData(null);
    api<{ ticket: Ticket; show: WebShow }>({ action: "get", code }).then(setData).catch((e) => setErr(e.message));
  }, [code]);

  if (err) return <div className="page center"><h1>Ticket not found</h1><p className="muted">Double-check the link in your email.</p></div>;
  if (!data) return <div className="page center muted">Loading ticket…</div>;
  const { ticket, show } = data;
  const used = ticket.status === "used";

  return (
    <div className="page narrow">
      {justBought && (
        <div className="success">
          <strong>You're in.</strong> {emailed ? "We emailed your ticket too." : "Save this page or screenshot your QR code."}
        </div>
      )}
      {show.is_demo && <div className="demo-banner">Demo ticket. It won't get you into the real show.</div>}

      <article className={`ticket ${used ? "used" : ""}`}>
        <div className="ticket-top">
          <p className="eyebrow">ShowSpot ticket</p>
          <h1>{show.headliner}</h1>
          <p>{show.venue_name}</p>
          <p className="muted">{fmtLongDay(show.starts_at)} · Doors {fmtTime(show.doors_at ?? show.starts_at)}</p>
        </div>
        <div className="ticket-tear" />
        <div className="ticket-bottom">
          <QR value={siteUrl(`/t/${ticket.code}`)} />
          <p className="code">{ticket.code}</p>
          {ticket.name && <p className="muted">{ticket.name}</p>}
          <p className={`pill ${ticket.status}`}>{used ? `Checked in ${ticket.scanned_at ? fmtTime(ticket.scanned_at) : ""}` : "Show this at the door"}</p>
        </div>
      </article>

      {all.length > 1 && (
        <div className="card">
          <h2>Your {all.length} tickets</h2>
          <p className="small muted">Each person needs their own QR code. Send a link to each friend.</p>
          <ul className="codes">
            {all.map((c) => <li key={c}><Link to={`/t/${c}?codes=${all.join(",")}`} className={c === code ? "on" : ""}>{c}</Link></li>)}
          </ul>
        </div>
      )}

      <div className="card">
        <h2>On the bill</h2>
        <ul className="bill">
          <li><span className="slot">Headliner</span><strong>{show.headliner}</strong></li>
          {show.supporting_acts.filter(Boolean).map((a) => <li key={a}><span className="slot">Support</span>{a}</li>)}
        </ul>
        <Link className="link" to={`/s/${show.slug}`}>Show details</Link>
      </div>

      <div className="card app-cta">
        <p><strong>Want to tip the bands or rate the show?</strong> Get the ShowSpot app{session ? "" : " and sign in with the same email. This ticket will be waiting"}.</p>
        <a className="btn" href={APP_STORE_URL}>Download for iPhone</a>
        {!session && <Link className="link" to="/account">or log in here</Link>}
      </div>
    </div>
  );
}
