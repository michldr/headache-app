// =====================================================================
//  יומן כאבי ראש – שולח השאלות (Cloudflare Worker)
//  רץ כל דקה. בכל יום מוגרלות שאלות בהפרש של 15 דקות עד 3 שעות,
//  בין 8:00 ל-22:00 (שעון ישראל). כשמגיעה דקה של שאלה – נשלחת הקפצה.
//  לא נשמרת ולא עוברת כאן אף תשובה.
// =====================================================================
const START_HOUR = 8, END_HOUR = 22, MIN_GAP = 15, MAX_GAP = 180;

function israelNow(date) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute) };
}

// מחולל אקראי קבוע לכל יום (כך שכל ריצה יודעת מה הלוח של היום, בלי לשמור כלום)
function seedFrom(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
function rng(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function scheduleFor(day, secret) {
  const r = rng(seedFrom(day + "|" + secret));
  const out = [];
  let m = START_HOUR * 60;
  for (;;) {
    m += MIN_GAP + Math.floor(r() * (MAX_GAP - MIN_GAP + 1));
    if (m >= END_HOUR * 60) break;
    out.push(m);
  }
  return out;
}

// ---- Web Push (בלי תוכן – הטלפון עצמו מציג "כואב לך הראש עכשיו?") ----
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export async function vapidJWT(aud, pub, priv) {
  const raw = unb64u(pub);
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33, 65)), d: priv, ext: true },
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]
  );
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = enc({ typ: "JWT", alg: "ES256" }) + "." +
    enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://michldr.github.io/headache-app/" });
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned)));
  return unsigned + "." + b64u(sig);
}

function phones(env) {
  const list = [];
  for (let k = 1; k <= 6; k++) {
    const raw = env["PHONE_" + k];
    if (!raw) continue;
    try { list.push({ name: "PHONE_" + k, ...JSON.parse(String(raw).trim()) }); }
    catch (e) { console.log(`PHONE_${k}: הקוד לא תקין`); }
  }
  return list;
}

async function sendAll(env) {
  const results = [];
  for (const p of phones(env)) {
    try {
      const jwt = await vapidJWT(new URL(p.sub.endpoint).origin, p.pub, p.priv);
      const res = await fetch(p.sub.endpoint, {
        method: "POST",
        headers: { TTL: "3600", Urgency: "high", Authorization: `vapid t=${jwt}, k=${p.pub}`, "Content-Length": "0" },
      });
      results.push(`${p.name}: ${res.status}`);
    } catch (e) {
      results.push(`${p.name}: שגיאה ${e.message}`);
    }
  }
  console.log(results.join(" | ") || "אין טלפונים מחוברים");
  return results;
}

const secretOf = (env) => { const p = phones(env)[0]; return p ? p.priv : "headache"; };

export default {
  async scheduled(event, env, ctx) {
    const { day, minute } = israelNow(new Date(event.scheduledTime));
    if (scheduleFor(day, secretOf(env)).includes(minute)) ctx.waitUntil(sendAll(env));
  },
  async fetch(request, env) {
    const { day } = israelNow(new Date());
    const n = scheduleFor(day, secretOf(env)).length;
    return new Response(`יומן כאבי ראש – פעיל ✅\nטלפונים מחוברים: ${phones(env).length}\nשאלות מתוכננות היום: ${n}`,
      { headers: { "content-type": "text/plain; charset=utf-8" } });
  },
};
