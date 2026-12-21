// רץ ב-GitHub Actions כל כמה דקות. מחליט אם הגיע זמן לשאלה, ואם כן – שולח הקפצה.
// לא יודע ולא שומר שום תשובה. רק את הזמן של השאלה הבאה.
import fs from "fs";
import webpush from "web-push";

const START_HOUR = 8, END_HOUR = 22, MIN_GAP = 15, MAX_GAP = 180; // דקות
const GRACE_MIN = 45; // אם GitHub איחר – עדיין שולחים עד 45 דקות אחרי הזמן המתוכנן

const statePath = process.argv[2];
const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, "utf8") || "{}") : {};
const now = new Date();
const force = process.env.FORCE === "true";

const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const inWindow = (d) => d.getHours() >= START_HOUR && d.getHours() < END_HOUR;
function nextPromptAfter(t) {
  const n = new Date(t.getTime() + randInt(MIN_GAP, MAX_GAP) * 60000);
  if (inWindow(n) && n.toDateString() === t.toDateString()) return n;
  const s = new Date(t);
  s.setHours(START_HOUR, 0, 0, 0);
  if (s <= t) s.setDate(s.getDate() + 1);
  return new Date(s.getTime() + randInt(MIN_GAP, MAX_GAP) * 60000);
}

let send = false;
if (force) {
  send = true;
} else if (!state.next || now - state.next > 6 * 3600e3) {
  state.next = nextPromptAfter(now).getTime(); // התחלה חדשה
} else if (now >= state.next) {
  const planned = new Date(state.next);
  send = inWindow(planned) && now - planned < GRACE_MIN * 60000;
  state.next = nextPromptAfter(now).getTime();
}

const phones = [];
for (let k = 1; k <= 6; k++) {
  const raw = process.env["PHONE_" + k];
  if (!raw) continue;
  try { phones.push({ name: "PHONE_" + k, ...JSON.parse(raw.trim()) }); }
  catch (e) { console.log(`PHONE_${k}: הקוד לא תקין – כדאי להעתיק אותו שוב`); }
}

if (send) {
  if (!phones.length) console.log("אין טלפונים מחוברים עדיין (חסר סוד PHONE_1)");
  for (const p of phones) {
    try {
      await webpush.sendNotification(p.sub, JSON.stringify({ t: Date.now() }), {
        TTL: 3600,
        urgency: "high",
        vapidDetails: { subject: "https://github.com/" + (process.env.GITHUB_REPOSITORY || ""), publicKey: p.pub, privateKey: p.priv },
      });
      console.log(`${p.name}: נשלחה שאלה ✅`);
    } catch (e) {
      console.log(`${p.name}: השליחה נכשלה (${e.statusCode || ""}) ${e.statusCode === 410 ? "– צריך קוד חיבור חדש מהטלפון" : e.body || e.message}`);
    }
  }
}

fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
console.log("השאלה הבאה מתוכננת ל:", new Date(state.next).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" }));
