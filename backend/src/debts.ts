import type { DB, Row } from "./db.js";

const round = (n: number) => Math.round(n * 100) / 100;

/** The `Debt` shape the frontend expects, computed from the ledger of entries. */
export function debtSummary(db: DB, userId: string) {
  const user = db.prepare("SELECT first_name, last_name FROM users WHERE id = ?").get(userId) as Row | undefined;
  const entries = db.prepare("SELECT * FROM debt_entries WHERE user_id = ? ORDER BY date DESC, id DESC").all(userId) as Row[];
  const sum = (kind: string) => round(entries.filter((e) => e.kind === kind).reduce((total, e) => total + Number(e.amount), 0));
  const absence = sum("absence"), late = sum("late"), other = sum("other"), paid = sum("payment");
  return {
    id: userId,
    user: userId,
    user_name: user ? `${user.first_name} ${user.last_name}` : "",
    total_absence_debt: absence,
    total_late_debt: late,
    total_other_debt: other,
    total_paid: paid,
    total_debt: round(Math.max(absence + late + other - paid, 0)),
    updated_at: (entries[0]?.created_at as string) ?? null,
    details: entries.map((e) => ({ id: String(e.id), kind: e.kind, amount: Number(e.amount), reason: e.reason, date: e.date, created_at: e.created_at })),
  };
}

export function addEntry(db: DB, userId: string, kind: "absence" | "late" | "other" | "payment", amount: number, reason: string, date: string, attendanceId: number | null = null) {
  if (!amount) return;
  db.prepare("INSERT INTO debt_entries (user_id, kind, amount, reason, date, attendance_id) VALUES (?, ?, ?, ?, ?, ?)")
    .run(userId, kind, round(amount), reason, date, attendanceId);
}
