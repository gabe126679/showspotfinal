import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import jsQR from "jsqr";
import { api, fmtTime, type WebShow } from "../lib";

type Result = { result: "ok" | "already_used" | "invalid" | "wrong_show"; name?: string; message?: string; scanned_at?: string; code?: string; stats?: Stats };
type Stats = { total: number; used: number };

export default function DoorPage() {
  const { slug = "" } = useParams();
  const key = `door-pin:${slug}`;
  const [pin, setPin] = useState(() => sessionStorage.getItem(key) ?? "");
  const [show, setShow] = useState<WebShow | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [manual, setManual] = useState("");
  const [camOn, setCamOn] = useState(false);
  const [camErr, setCamErr] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const busyRef = useRef(false);

  async function unlock(p: string) {
    setErr("");
    try {
      const r = await api<{ show: WebShow; stats: Stats }>({ action: "checkin", slug, pin: p, statsOnly: true });
      setShow(r.show); setStats(r.stats); sessionStorage.setItem(key, p);
    } catch (e: any) { setErr(e.message); sessionStorage.removeItem(key); }
  }
  useEffect(() => { if (pin) unlock(pin); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const check = useCallback(async (raw: string) => {
    if (busyRef.current) return;
    const now = Date.now();
    if (raw === lastRef.current.code && now - lastRef.current.at < 4000) return;
    lastRef.current = { code: raw, at: now };
    busyRef.current = true;
    try {
      const r = await api<Result>({ action: "checkin", slug, pin, code: raw });
      setResult(r);
      if (r.stats) setStats(r.stats);
      if (navigator.vibrate) navigator.vibrate(r.result === "ok" ? 80 : [60, 60, 60]);
    } catch (e: any) {
      setResult({ result: "invalid", message: e.message });
    } finally { busyRef.current = false; }
  }, [slug, pin]);

  useEffect(() => {
    if (!camOn) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        const v = videoRef.current!;
        v.srcObject = stream;
        await v.play();
        const tick = () => {
          const c = canvasRef.current;
          if (c && v.readyState === v.HAVE_ENOUGH_DATA) {
            const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * 480) || 480;
            c.width = w; c.height = h;
            const ctx = c.getContext("2d", { willReadFrequently: true })!;
            ctx.drawImage(v, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            const qr = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
            if (qr?.data) check(qr.data);
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch (e: any) {
        setCamErr("Couldn't open the camera. Allow camera access, or type codes below.");
        setCamOn(false);
      }
    })();
    return () => { cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [camOn, check]);

  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setResult(null), result.result === "ok" ? 2500 : 5000);
    return () => clearTimeout(t);
  }, [result]);

  if (!show) return (
    <div className="page narrow door">
      <h1>Door check-in</h1>
      <p className="muted">Enter the door PIN for this show.</p>
      <form className="form" onSubmit={(e: FormEvent) => { e.preventDefault(); unlock(pin); }}>
        <input className="pin" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" placeholder="PIN" autoFocus />
        {err && <p className="error">{err}</p>}
        <button className="btn primary big">Open scanner</button>
      </form>
    </div>
  );

  const label = result && ({
    ok: "Valid: let them in",
    already_used: "Already checked in",
    wrong_show: "Wrong show",
    invalid: "Not a valid ticket",
  } as const)[result.result];

  return (
    <div className="page narrow door">
      <div className="door-head">
        <div>
          <p className="eyebrow">Door · {show.venue_name}</p>
          <h1>{show.headliner}</h1>
        </div>
        {stats && <div className="count"><strong>{stats.used}</strong><span>/ {stats.total} in</span></div>}
      </div>

      <div className="scanner">
        <video ref={videoRef} playsInline muted className={camOn ? "" : "hidden"} />
        <canvas ref={canvasRef} className="hidden" />
        {!camOn && <button className="btn primary big" onClick={() => { setCamErr(""); setCamOn(true); }}>Start camera</button>}
        {camOn && <div className="reticle" />}
        {result && (
          <div className={`verdict ${result.result}`} onClick={() => setResult(null)}>
            <p className="big-label">{label}</p>
            {result.name && <p>{result.name}</p>}
            {result.result === "already_used" && result.scanned_at && <p className="small">at {fmtTime(result.scanned_at)}</p>}
            {result.message && result.result !== "ok" && <p className="small">{result.message}</p>}
          </div>
        )}
      </div>
      {camErr && <p className="error">{camErr}</p>}

      <form className="form row" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) { lastRef.current = { code: "", at: 0 }; check(manual.trim()); setManual(""); } }}>
        <input value={manual} onChange={(e) => setManual(e.target.value.toUpperCase())} placeholder="Type code: SS-XXXX-XXXX" autoCapitalize="characters" />
        <button className="btn">Check</button>
      </form>
      {camOn && <button className="link" onClick={() => setCamOn(false)}>Stop camera</button>}
    </div>
  );
}
