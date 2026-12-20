/**
 * Demo data: one account per role plus members across the four sections, three weeks of rehearsals,
 * dues, music and an announcement.   Usage:  npm run seed -- <password-for-all-demo-accounts>
 */
import { randomUUID } from "node:crypto";
import { hashPassword, notify } from "./auth.js";
import { config } from "./config.js";
import { openDatabase, transaction } from "./db.js";
import { addEntry } from "./debts.js";
import { markAttendance } from "./routes/attendance.js";

const password = process.argv[2];
if (!password || password.length < 8) {
  console.error("Usage: npm run seed -- <password of at least 8 characters>");
  process.exit(1);
}

const PEOPLE: [string, string, string, string][] = [
  ["Grace", "Mbuyi", "president", "soprano"], ["Daniel", "Kasongo", "secretary", "tenor"], ["Ruth", "Ilunga", "custodian", "alto"],
  ["Joseph", "Mutombo", "provost", "bass"], ["Esther", "Kabeya", "member", "soprano"], ["Samuel", "Tshibangu", "member", "tenor"],
  ["Naomi", "Mwamba", "member", "alto"], ["David", "Lukusa", "member", "bass"], ["Miriam", "Banza", "member", "soprano"], ["Caleb", "Ngoy", "member", "bass"],
];

const db = openDatabase(config.databaseFile);
const hash = await hashPassword(password);
transaction(db, () => {
  for (const table of ["notifications", "audit_logs", "debt_entries", "attendance", "rehearsals", "files", "sessions", "users"]) db.exec(`DELETE FROM ${table}`);
  const ids: string[] = [];
  for (const [first, last, role, section] of PEOPLE) {
    const id = randomUUID();
    ids.push(id);
    db.prepare("INSERT INTO users (id, first_name, last_name, email, phone, password_hash, role, section) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, first, last, `${first.toLowerCase()}@avc.example`, "", hash, role, section);
  }
  const statuses = ["PRESENT", "PRESENT", "PRESENT", "LATE", "PRESENT", "ABSENT", "PRESENT", "EXCUSED", "PRESENT", "PRESENT"] as const;
  for (let week = 3; week >= 1; week--) {
    const date = new Date(Date.now() - week * 7 * 86_400_000).toISOString().slice(0, 10);
    ids.forEach((id, i) => markAttendance(db, id, date, statuses[(i + week) % statuses.length], ids[3]));
  }
  addEntry(db, ids[4], "payment", 50, "Cash payment", new Date().toISOString().slice(0, 10));
  for (const [title, composer, category] of [["Amazing Grace", "John Newton", "Hymn"], ["Be Thou My Vision", "Traditional Irish", "Hymn"], ["Hallelujah Chorus", "G. F. Handel", "Anthem"]]) {
    db.prepare("INSERT INTO files (id, kind, title, category, composer, uploaded_by) VALUES (?, 'music', ?, ?, ?, ?)").run(randomUUID(), title, category, composer, ids[2]);
  }
  notify(db, ids, "ANNOUNCEMENT", "Rehearsal this Thursday at 18:00 in the main hall. Please bring your folders.");
});
console.log(`Demo choir ready: ${PEOPLE.length} accounts (e.g. grace@avc.example = president, esther@avc.example = member).`);
