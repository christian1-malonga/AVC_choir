import { Router } from "express";
import { z } from "zod";
import { audit, LEADERS, notify, requireAuth, requireRole } from "../auth.js";
import { transaction, type Row } from "../db.js";
import { addEntry, debtSummary } from "../debts.js";
import { HttpError, notFound, parse } from "../http.js";
import { uploader } from "../uploads.js";

export const adminRouter = Router();

// ── Dues ─────────────────────────────────────────────────────────────────────
adminRouter.get("/debts/my/", requireAuth, (req, res) => { res.json(debtSummary(req.db, req.user!.id)); });

adminRouter.get("/debts/list/", requireAuth, requireRole(...LEADERS), (req, res) => {
  const ids = req.db.prepare("SELECT id FROM users ORDER BY first_name, last_name").all() as Row[];
  res.json(ids.map((r) => { const { details: _details, ...summary } = debtSummary(req.db, String(r.id)); return summary; }));
});

/** Set a member's totals: the difference is written to the ledger as dated adjustments, so history is kept. */
adminRouter.post("/debts/user/:id/", requireAuth, requireRole("secretary", "president", "provost", "custodian"), (req, res) => {
  const target = String(req.params.id);
  if (!req.db.prepare("SELECT 1 FROM users WHERE id = ?").get(target)) throw notFound("Member not found.");
  const money = z.coerce.number().min(0).max(1_000_000).optional();
  const data = parse(z.object({ total_absence_debt: money, total_late_debt: money, total_paid: money }), req.body);
  const current = debtSummary(req.db, target);
  const today = new Date().toISOString().slice(0, 10);
  const by = `${req.user!.first_name} ${req.user!.last_name}`;
  transaction(req.db, () => {
    if (data.total_absence_debt !== undefined) addEntry(req.db, target, "absence", data.total_absence_debt - current.total_absence_debt, `Adjustment by ${by}`, today);
    if (data.total_late_debt !== undefined) addEntry(req.db, target, "late", data.total_late_debt - current.total_late_debt, `Adjustment by ${by}`, today);
    if (data.total_paid !== undefined) addEntry(req.db, target, "payment", data.total_paid - current.total_paid, `Payment recorded by ${by}`, today);
  });
  const updated = debtSummary(req.db, target);
  audit(req.db, "DEBT_UPDATED", req.user!.id, target, `balance ${current.total_debt} → ${updated.total_debt} TL`);
  notify(req.db, [target], "DEBT", `Your dues were updated. Balance: ${updated.total_debt} TL.`);
  res.json(updated);
});

/** CSV import — columns: email, amount, reason (optional). */
adminRouter.post("/debts/bulk/", requireAuth, requireRole("provost", "secretary", "president"), uploader("csv", 2).single("file"), (req, res) => {
  if (!req.file) throw new HttpError(400, "Attach a CSV file.");
  const lines = req.file.buffer.toString("utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const header = lines.shift()?.toLowerCase().split(",").map((h) => h.trim()) ?? [];
  const [iEmail, iAmount, iReason] = ["email", "amount", "reason"].map((h) => header.indexOf(h));
  if (iEmail < 0 || iAmount < 0) throw new HttpError(400, "The CSV needs 'email' and 'amount' columns.");
  const today = new Date().toISOString().slice(0, 10);
  const skipped: string[] = [];
  let imported = 0;
  transaction(req.db, () => {
    for (const line of lines) {
      const cells = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
      const user = req.db.prepare("SELECT id FROM users WHERE email = ?").get(cells[iEmail]) as Row | undefined;
      const amount = Number(cells[iAmount]);
      if (!user || !Number.isFinite(amount) || amount <= 0) { skipped.push(cells[iEmail] || line); continue; }
      addEntry(req.db, String(user.id), "other", amount, (iReason >= 0 && cells[iReason]) || "Imported dues", today);
      imported++;
    }
  });
  audit(req.db, "DEBT_IMPORTED", req.user!.id, null, `${imported} line(s) imported, ${skipped.length} skipped`);
  res.json({ detail: `${imported} line(s) imported${skipped.length ? `, ${skipped.length} skipped (${skipped.slice(0, 3).join(", ")})` : ""}.`, imported, skipped });
});

// ── Notifications & announcements ────────────────────────────────────────────
adminRouter.get("/notifications/", requireAuth, (req, res) => {
  const rows = req.db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 100").all(req.user!.id) as Row[];
  res.json(rows.map((n) => ({ id: String(n.id), type: n.type, title: n.type === "ANNOUNCEMENT" ? "Announcement" : undefined, message: n.message, is_read: Boolean(n.is_read), created_at: n.created_at })));
});

adminRouter.post("/notifications/:id/read/", requireAuth, (req, res) => {
  req.db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?").run(String(req.params.id), req.user!.id);
  res.json({ detail: "Marked as read." });
});

adminRouter.post("/notifications/read-all/", requireAuth, (req, res) => {
  req.db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ?").run(req.user!.id);
  res.json({ detail: "All marked as read." });
});

adminRouter.post("/notifications/announcements/", requireAuth, requireRole("president", "secretary"), (req, res) => {
  const { message } = parse(z.object({ message: z.string().trim().min(1).max(2000) }), req.body);
  const ids = (req.db.prepare("SELECT id FROM users").all() as Row[]).map((r) => String(r.id));
  notify(req.db, ids, "ANNOUNCEMENT", message);
  audit(req.db, "ANNOUNCEMENT_POSTED", req.user!.id, null, message.slice(0, 120));
  res.status(201).json({ detail: `Announcement sent to ${ids.length} member(s).` });
});

// ── Statistics & audit log ───────────────────────────────────────────────────
adminRouter.get("/analytics/stats/", requireAuth, requireRole("president", "secretary", "provost"), (req, res) => {
  const one = (sql: string, ...args: string[]) => Number((req.db.prepare(sql).get(...args) as Row).n ?? 0);
  const sections = Object.fromEntries(["soprano", "alto", "tenor", "bass"].map((s) => [s, one("SELECT COUNT(*) n FROM users WHERE section = ?", s)]));
  const userIds = (req.db.prepare("SELECT id FROM users").all() as Row[]).map((r) => String(r.id));
  const debtTotal = userIds.reduce((total, id) => total + debtSummary(req.db, id).total_debt, 0);
  const monthly = (req.db.prepare(`SELECT substr(date, 1, 7) month, ROUND(100.0 * SUM(status IN ('PRESENT','LATE')) / SUM(status != 'EXCUSED')) attendance
                                   FROM attendance GROUP BY month ORDER BY month DESC LIMIT 6`).all() as Row[]).reverse();
  const counted = one("SELECT SUM(status != 'EXCUSED') n FROM attendance");
  res.json({
    member_count: userIds.length, total_members: userIds.length,
    active_members: one("SELECT COUNT(DISTINCT user_id) n FROM attendance WHERE date >= date('now', '-60 days')"),
    attendance_rate: counted ? Math.round((100 * one("SELECT SUM(status IN ('PRESENT','LATE')) n FROM attendance")) / counted) : 0,
    debt_total: Math.round(debtTotal * 100) / 100, total_debt: Math.round(debtTotal * 100) / 100,
    document_count: one("SELECT COUNT(*) n FROM files WHERE kind IN ('minutes','general')"),
    music_count: one("SELECT COUNT(*) n FROM files WHERE kind = 'music'"),
    notification_count: one("SELECT COUNT(*) n FROM notifications WHERE type = 'ANNOUNCEMENT' AND user_id = ?", req.user!.id),
    section_distribution: sections,
    monthly_attendance: monthly.map((m) => ({ month: new Date(`${m.month}-01T00:00:00Z`).toLocaleString("en", { month: "short", timeZone: "UTC" }), attendance: Number(m.attendance) })),
  });
});

adminRouter.get("/audit-logs/", requireAuth, requireRole("president"), (req, res) => {
  const rows = req.db.prepare(`SELECT l.*, p.first_name || ' ' || p.last_name AS performed_by_name, t.first_name || ' ' || t.last_name AS target_user_name
                               FROM audit_logs l LEFT JOIN users p ON p.id = l.performed_by LEFT JOIN users t ON t.id = l.target_user
                               ORDER BY l.id DESC LIMIT 300`).all();
  res.json(rows);
});
