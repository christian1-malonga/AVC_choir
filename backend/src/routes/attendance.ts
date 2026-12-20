import { Router } from "express";
import { z } from "zod";
import { audit, LEADERS, notify, requireAuth, requireRole } from "../auth.js";
import { config } from "../config.js";
import { transaction, type DB, type Row } from "../db.js";
import { addEntry } from "../debts.js";
import { HttpError, parse } from "../http.js";

type Status = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";
const STATUS = ["PRESENT", "ABSENT", "LATE", "EXCUSED"] as const;

/** Record (or correct) one member's attendance for a date and keep the dues ledger in sync. */
export function markAttendance(db: DB, userId: string, date: string, status: Status, markedBy: string | null, lateFee?: number) {
  const fee = status === "LATE" ? lateFee ?? config.lateFee : 0;
  db.prepare(`INSERT INTO attendance (user_id, date, status, late_fee, marked_by) VALUES (?, ?, ?, ?, ?)
              ON CONFLICT (user_id, date) DO UPDATE SET status = excluded.status, late_fee = excluded.late_fee, marked_by = excluded.marked_by`)
    .run(userId, date, status, fee, markedBy);
  const { id } = db.prepare("SELECT id FROM attendance WHERE user_id = ? AND date = ?").get(userId, date) as { id: number };
  db.prepare("DELETE FROM debt_entries WHERE attendance_id = ?").run(id); // a correction replaces the previous fee
  if (status === "ABSENT") addEntry(db, userId, "absence", config.absenceFee, `Absent from rehearsal on ${date}`, date, id);
  if (status === "LATE") addEntry(db, userId, "late", fee, `Late to rehearsal on ${date}`, date, id);
  return id;
}

const SELECT = `SELECT a.*, u.first_name || ' ' || u.last_name AS user_name, u.email AS user_email,
                       m.first_name || ' ' || m.last_name AS marked_by_name
                FROM attendance a JOIN users u ON u.id = a.user_id LEFT JOIN users m ON m.id = a.marked_by`;
const record = (r: Row) => ({ id: r.id, user_id: r.user_id, user_name: r.user_name, user_email: r.user_email, date: r.date, status: r.status, late_fee: r.late_fee, marked_by: r.marked_by_name ?? null, created_at: r.created_at });

export const attendanceRouter = Router();
attendanceRouter.use("/choir", requireAuth);

attendanceRouter.get("/choir/attendance/my/", (req, res) => {
  const rows = req.db.prepare(`${SELECT} WHERE a.user_id = ? ORDER BY a.date DESC`).all(req.user!.id) as Row[];
  const count = (s: Status) => rows.filter((r) => r.status === s).length;
  const attended = count("PRESENT") + count("LATE");
  const counted = rows.length - count("EXCUSED");
  res.json({
    present_count: count("PRESENT"), absent_count: count("ABSENT"), late_count: count("LATE"), excused_count: count("EXCUSED"),
    total_sessions: rows.length, percentage: counted ? Math.round((1000 * attended) / counted) / 10 : 0, history: rows.map(record),
  });
});

attendanceRouter.get("/choir/attendance/", requireRole(...LEADERS), (req, res) => {
  const { date } = req.query as { date?: string };
  const rows = (date ? req.db.prepare(`${SELECT} WHERE a.date = ? ORDER BY user_name`).all(date) : req.db.prepare(`${SELECT} ORDER BY a.date DESC, user_name LIMIT 1000`).all()) as Row[];
  res.json(rows.map(record));
});

const markSchema = z.object({
  date: z.iso.date(),
  records: z.array(z.object({ user_id: z.string(), status: z.enum(STATUS), late_fee: z.number().min(0).max(10_000).optional() })).min(1).max(500),
});

attendanceRouter.post("/choir/attendance/", requireRole("provost", "secretary", "president"), (req, res) => {
  const { date, records } = parse(markSchema, req.body);
  const known = new Set((req.db.prepare("SELECT id FROM users").all() as Row[]).map((r) => r.id));
  const unknown = records.find((r) => !known.has(r.user_id));
  if (unknown) throw new HttpError(400, `Unknown member: ${unknown.user_id}`);
  transaction(req.db, () => {
    for (const r of records) markAttendance(req.db, r.user_id, date, r.status, req.user!.id, r.late_fee);
  });
  const fined = records.filter((r) => r.status === "ABSENT" || r.status === "LATE").map((r) => r.user_id);
  notify(req.db, fined, "DEBT", `Attendance for ${date} was recorded and a fee was added to your dues.`);
  audit(req.db, "ATTENDANCE_MARKED", req.user!.id, records.length === 1 ? records[0].user_id : null, `${records.length} record(s) for ${date}`);
  res.json({ detail: `${records.length} attendance record(s) saved.` });
});

// ── Rehearsal sessions & self check-in ───────────────────────────────────────
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

attendanceRouter.post("/choir/sessions/", requireRole("provost", "president"), (req, res) => {
  const { starts_at } = parse(z.object({ starts_at: z.iso.datetime({ offset: true }).optional() }), req.body ?? {});
  const start = starts_at ? new Date(starts_at) : new Date();
  const date = start.toISOString().slice(0, 10);
  const suffix = Math.floor(1000 + Math.random() * 9000);
  const code = `${DAYS[start.getUTCDay()]}-${suffix}`;
  const info = req.db.prepare("INSERT INTO rehearsals (date, starts_at, code, created_by) VALUES (?, ?, ?, ?)").run(date, start.toISOString(), code, req.user!.id);
  audit(req.db, "SESSION_OPENED", req.user!.id, null, `${code} on ${date}`);
  res.status(201).json({ id: Number(info.lastInsertRowid), date, starts_at: start.toISOString(), code, closed: false });
});

attendanceRouter.get("/choir/sessions/", requireRole(...LEADERS), (req, res) => {
  res.json(req.db.prepare("SELECT * FROM rehearsals ORDER BY starts_at DESC LIMIT 50").all());
});

attendanceRouter.post("/choir/sessions/:id/close/", requireRole("provost", "president"), (req, res) => {
  const session = req.db.prepare("SELECT * FROM rehearsals WHERE id = ?").get(String(req.params.id)) as Row | undefined;
  if (!session) throw new HttpError(404, "Session not found.");
  const checkedIn = new Set((req.db.prepare("SELECT user_id FROM attendance WHERE date = ?").all(String(session.date)) as Row[]).map((r) => r.user_id));
  const absent = (req.db.prepare("SELECT id FROM users WHERE section IS NOT NULL").all() as Row[]).map((r) => String(r.id)).filter((id) => !checkedIn.has(id));
  transaction(req.db, () => {
    req.db.prepare("UPDATE rehearsals SET closed = 1 WHERE id = ?").run(Number(session.id));
    for (const id of absent) markAttendance(req.db, id, String(session.date), "ABSENT", req.user!.id);
  });
  notify(req.db, absent, "DEBT", `You were marked absent from the rehearsal of ${session.date}.`);
  res.json({ detail: `Session closed. ${absent.length} member(s) marked absent.` });
});

attendanceRouter.post("/choir/attendance/check-in/", (req, res) => {
  const { code } = parse(z.object({ code: z.string().trim().min(3).max(20) }), req.body);
  const session = req.db.prepare("SELECT * FROM rehearsals WHERE code = ? COLLATE NOCASE").get(code) as Row | undefined;
  const today = new Date().toISOString().slice(0, 10);
  if (!session || session.closed || session.date !== today) throw new HttpError(400, "This session code is not valid today.");
  if (req.db.prepare("SELECT 1 FROM attendance WHERE user_id = ? AND date = ?").get(req.user!.id, today)) throw new HttpError(400, "You are already checked in for today.");
  const minutesLate = (Date.now() - new Date(String(session.starts_at)).getTime()) / 60_000;
  const status: Status = minutesLate > config.lateAfterMinutes ? "LATE" : "PRESENT";
  markAttendance(req.db, req.user!.id, today, status, null);
  res.json({ detail: status === "LATE" ? `Checked in late — a ${config.lateFee} TL fee was added.` : "Checked in. Welcome!", status });
});
