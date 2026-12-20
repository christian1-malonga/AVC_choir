import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import type { DB, Row } from "../db.js";
import { debtSummary } from "../debts.js";
import { parse } from "../http.js";

/**
 * AVC Bot: answers members' everyday questions from the choir's own data (dues, attendance,
 * music, announcements, leaders). Deterministic — no external AI service, so it never invents a figure.
 */
type Topic = { name: string; pattern: RegExp; answer: (db: DB, userId: string) => string };

const TOPICS: Topic[] = [
  {
    name: "dues", pattern: /\b(due|dues|debt|owe|fee|fine|pay|paid|payment|balance|money|lira|tl)\b/i,
    answer: (db, id) => {
      const d = debtSummary(db, id);
      if (!d.details.length) return "You have **no dues** recorded. 🎉";
      return `Your balance is **${d.total_debt} TL**.\n\n- Absences: ${d.total_absence_debt} TL\n- Lateness: ${d.total_late_debt} TL\n- Other: ${d.total_other_debt} TL\n- Paid so far: ${d.total_paid} TL\n\nPayments are recorded by the custodian or secretary when you hand in a receipt.`;
    },
  },
  {
    name: "attendance", pattern: /\b(attendance|absent|absence|present|late|missed|rehearsals? attended|check.?in)\b/i,
    answer: (db, id) => {
      const rows = db.prepare("SELECT date, status FROM attendance WHERE user_id = ? ORDER BY date DESC").all(id) as Row[];
      if (!rows.length) return "No attendance recorded for you yet. At rehearsal, ask the provost for the **session code** and enter it on the *Check-in* page.";
      const attended = rows.filter((r) => r.status === "PRESENT" || r.status === "LATE").length;
      const counted = rows.filter((r) => r.status !== "EXCUSED").length;
      const last = rows.slice(0, 3).map((r) => `- ${r.date}: ${String(r.status).toLowerCase()}`).join("\n");
      return `You attended **${attended} of ${counted}** rehearsals (${counted ? Math.round((100 * attended) / counted) : 0} %).\n\nMost recent:\n${last}`;
    },
  },
  {
    name: "rehearsal", pattern: /\b(rehearsal|practice|next|when|session|code)\b/i,
    answer: (db) => {
      const open = db.prepare("SELECT * FROM rehearsals WHERE closed = 0 ORDER BY starts_at DESC LIMIT 1").get() as Row | undefined;
      const note = db.prepare("SELECT message FROM notifications WHERE type = 'ANNOUNCEMENT' AND message LIKE '%rehearsal%' ORDER BY id DESC LIMIT 1").get() as Row | undefined;
      const parts = [];
      if (open) parts.push(`A rehearsal session is **open** (${open.date}). Ask the provost for the code, then check in on the *Check-in* page.`);
      if (note) parts.push(`Latest rehearsal announcement: “${note.message}”`);
      return parts.join("\n\n") || "No rehearsal announced yet — keep an eye on *Notifications*.";
    },
  },
  {
    name: "music", pattern: /\b(music|song|songs|hymn|score|sheet|lyrics|audio|library|repertoire)\b/i,
    answer: (db) => {
      const songs = db.prepare("SELECT title, composer, category FROM files WHERE kind = 'music' ORDER BY uploaded_at DESC LIMIT 5").all() as Row[];
      if (!songs.length) return "The music library is empty for now.";
      return `Latest in the **music library**:\n${songs.map((s) => `- *${s.title}*${s.composer ? ` — ${s.composer}` : ""} (${s.category})`).join("\n")}\n\nOpen *Music* to download scores and practice tracks.`;
    },
  },
  {
    name: "announcements", pattern: /\b(announcement|announcements|news|notice|update)\b/i,
    answer: (db, id) => {
      const rows = db.prepare("SELECT message, created_at FROM notifications WHERE user_id = ? AND type = 'ANNOUNCEMENT' ORDER BY id DESC LIMIT 3").all(id) as Row[];
      return rows.length ? `Latest announcements:\n${rows.map((r) => `- ${String(r.created_at).slice(0, 10)}: ${r.message}`).join("\n")}` : "No announcement yet.";
    },
  },
  {
    name: "leaders", pattern: /\b(president|secretary|custodian|provost|leader|leaders|committee|who)\b/i,
    answer: (db) => {
      const rows = db.prepare("SELECT first_name, last_name, role FROM users WHERE role != 'member' ORDER BY role").all() as Row[];
      return rows.length ? `The choir leadership:\n${rows.map((r) => `- **${String(r.role)[0].toUpperCase()}${String(r.role).slice(1)}**: ${r.first_name} ${r.last_name}`).join("\n")}` : "No leaders are assigned yet.";
    },
  },
];

const HELP = "I'm **AVC Bot** 🎶 — I can tell you about:\n- your **dues** and payments\n- your **attendance**\n- the next **rehearsal**\n- the **music** library\n- the latest **announcements**\n- who the **leaders** are\n\nTry *“How much do I owe?”*";

export function reply(db: DB, userId: string, message: string): string {
  const matched = TOPICS.filter((t) => t.pattern.test(message));
  if (/^\s*(hi|hello|hey|bonjour|salut)\b/i.test(message) && !matched.length) return `Hello! ${HELP}`;
  if (!matched.length) return `I'm not sure about that one. ${HELP}`;
  return matched.slice(0, 2).map((t) => t.answer(db, userId)).join("\n\n---\n\n");
}

export const chatbotRouter = Router();
chatbotRouter.post("/api/chatbot/message/", requireAuth, (req, res) => {
  const { message, conversation_id } = parse(z.object({ message: z.string().trim().min(1).max(1000), conversation_id: z.string().nullish() }), req.body);
  res.json({ conversation_id: conversation_id ?? randomUUID(), message: reply(req.db, req.user!.id, message) });
});
