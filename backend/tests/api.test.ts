import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/auth.js";
import { openDatabase, type DB } from "../src/db.js";

const PASSWORD = "a-long-test-pass-42";
let db: DB;
let app: ReturnType<typeof createApp>;

async function account(role: string, first = role, section: string | null = "tenor") {
  const id = randomUUID();
  db.prepare("INSERT INTO users (id, first_name, last_name, email, password_hash, role, section) VALUES (?, ?, 'Test', ?, ?, ?, ?)")
    .run(id, first, `${first}@avc.test`, await hashPassword(PASSWORD), role, section);
  const res = await request(app).post("/auth/login/").send({ email: `${first}@avc.test`, password: PASSWORD });
  return { id, auth: { Authorization: `Bearer ${res.body.token}` } };
}

beforeEach(() => {
  db = openDatabase(":memory:");
  app = createApp(db);
});
afterAll(() => rmSync("tests/.uploads", { recursive: true, force: true }));

describe("accounts", () => {
  it("registers, chooses a section, reads and ends the session", async () => {
    const res = await request(app).post("/auth/register/").send({ first_name: "Esther", last_name: "Kabeya", email: "esther@avc.test", phone: "", password: PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ full_name: "Esther Kabeya", role: "member", section: null });
    expect(res.body.user.password_hash).toBeUndefined();
    const auth = { Authorization: `Bearer ${res.body.token}` };
    expect((await request(app).post("/auth/section/").set(auth).send({ section: "alto" })).body.section).toBe("alto");
    expect((await request(app).get("/auth/me/").set(auth)).body.email).toBe("esther@avc.test");
    await request(app).post("/auth/logout/").set(auth);
    expect((await request(app).get("/auth/me/").set(auth)).status).toBe(401);
  });

  it("rejects duplicates, weak passwords and wrong credentials with a readable message", async () => {
    const body = { first_name: "A", last_name: "B", email: "a@avc.test", phone: "", password: PASSWORD };
    await request(app).post("/auth/register/").send(body);
    expect((await request(app).post("/auth/register/").send(body)).body.detail).toMatch(/already exists/);
    expect((await request(app).post("/auth/register/").send({ ...body, email: "b@avc.test", password: "short" })).status).toBe(400);
    const bad = await request(app).post("/auth/login/").send({ email: "a@avc.test", password: "wrong-password" });
    expect(bad.status).toBe(400);
    expect(bad.body.detail).toBe("Incorrect email or password.");
  });
});

describe("roles", () => {
  it("only the president manages roles; members cannot see the member list", async () => {
    const president = await account("president");
    const member = await account("member");
    expect((await request(app).get("/auth/users/").set(member.auth)).status).toBe(403);
    expect((await request(app).post(`/auth/users/${member.id}/role/`).set(member.auth).send({ role_id: "president" })).status).toBe(403);
    expect((await request(app).post(`/auth/users/${member.id}/role/`).set(president.auth).send({ role_id: "secretary" })).status).toBe(200);
    expect((await request(app).get("/auth/me/").set(member.auth)).body.role).toBe("secretary");
    const log = await request(app).get("/audit-logs/").set(president.auth);
    expect(log.body[0]).toMatchObject({ action: "ROLE_CHANGED", target_user_name: "member Test" });
  });
});

describe("attendance and dues", () => {
  it("absences and lateness add fees; correcting a record replaces the fee", async () => {
    const provost = await account("provost");
    const member = await account("member");
    await request(app).post("/choir/attendance/").set(provost.auth).send({ date: "2026-05-07", records: [{ user_id: member.id, status: "ABSENT" }] });
    await request(app).post("/choir/attendance/").set(provost.auth).send({ date: "2026-05-14", records: [{ user_id: member.id, status: "LATE" }] });
    let debt = (await request(app).get("/debts/my/").set(member.auth)).body;
    expect(debt).toMatchObject({ total_absence_debt: 50, total_late_debt: 25, total_debt: 75 });
    await request(app).post("/choir/attendance/").set(provost.auth).send({ date: "2026-05-07", records: [{ user_id: member.id, status: "EXCUSED" }] });
    debt = (await request(app).get("/debts/my/").set(member.auth)).body;
    expect(debt).toMatchObject({ total_absence_debt: 0, total_debt: 25 });
    const mine = (await request(app).get("/choir/attendance/my/").set(member.auth)).body;
    expect(mine).toMatchObject({ late_count: 1, total_sessions: 2, percentage: 100 });
    expect((await request(app).get("/notifications/").set(member.auth)).body.some((n: { type: string }) => n.type === "DEBT")).toBe(true);
  });

  it("members cannot mark attendance", async () => {
    const member = await account("member");
    expect((await request(app).post("/choir/attendance/").set(member.auth).send({ date: "2026-05-07", records: [{ user_id: member.id, status: "PRESENT" }] })).status).toBe(403);
  });

  it("self check-in with a session code, then closing marks the others absent", async () => {
    const provost = await account("provost");
    const singer = await account("member", "singer");
    const missing = await account("member", "missing");
    const session = (await request(app).post("/choir/sessions/").set(provost.auth).send({})).body;
    expect(session.code).toMatch(/^[A-Z]{3}-\d{4}$/);
    expect((await request(app).post("/choir/attendance/check-in/").set(singer.auth).send({ code: "NOPE-0000" })).status).toBe(400);
    const ok = await request(app).post("/choir/attendance/check-in/").set(singer.auth).send({ code: session.code.toLowerCase() });
    expect(ok.body.status).toBe("PRESENT");
    expect((await request(app).post("/choir/attendance/check-in/").set(singer.auth).send({ code: session.code })).body.detail).toMatch(/already/);
    await request(app).post(`/choir/sessions/${session.id}/close/`).set(provost.auth);
    expect((await request(app).get("/debts/my/").set(missing.auth)).body.total_absence_debt).toBe(50);
    expect((await request(app).get("/debts/my/").set(singer.auth)).body.total_debt).toBe(0);
  });

  it("setting totals keeps a ledger, receipts record payments, CSV import adds dues", async () => {
    const secretary = await account("secretary");
    const member = await account("member");
    const set = await request(app).post(`/debts/user/${member.id}/`).set(secretary.auth).send({ total_absence_debt: 100, total_late_debt: 50, total_paid: 30 });
    expect(set.body).toMatchObject({ total_debt: 120 });
    expect(set.body.details).toHaveLength(3);
    const receipt = await request(app).post("/receipts/").set(secretary.auth)
      .field("user_id", member.id).field("amount", "20").attach("file", Buffer.from("%PDF-1.4"), "receipt.pdf");
    expect(receipt.status).toBe(201);
    expect(receipt.body.debt.total_debt).toBe(100);
    const csv = `email,amount,reason\nmember@avc.test,15,Uniform\nnobody@avc.test,10,\n`;
    const bulk = await request(app).post("/debts/bulk/").set(secretary.auth).attach("file", Buffer.from(csv), "dues.csv");
    expect(bulk.body).toMatchObject({ imported: 1, skipped: ["nobody@avc.test"] });
    expect((await request(app).get("/debts/my/").set(member.auth)).body.total_debt).toBe(115);
  });
});

describe("library, announcements and statistics", () => {
  it("custodian uploads music, everyone can read it, files are type-checked", async () => {
    const custodian = await account("custodian");
    const member = await account("member");
    expect((await request(app).post("/music/").set(member.auth).field("title", "X")).status).toBe(403);
    const bad = await request(app).post("/music/").set(custodian.auth).field("title", "Virus").attach("pdf_file", Buffer.from("MZ"), "song.exe");
    expect(bad.status).toBe(400);
    const song = await request(app).post("/music/").set(custodian.auth).field("title", "Amazing Grace").field("category", "Hymn")
      .attach("pdf_file", Buffer.from("%PDF-1.4"), "grace.pdf");
    expect(song.status).toBe(201);
    expect(song.body.pdf_file).toMatch(/\/media\/.+\.pdf$/);
    const list = await request(app).get("/music/?q=grace").set(member.auth);
    expect(list.body.map((s: { title: string }) => s.title)).toEqual(["Amazing Grace"]);
    const file = await request(app).get(new URL(song.body.pdf_file).pathname);
    expect(file.status).toBe(200);
  });

  it("announcements reach every member; stats summarise the choir", async () => {
    const president = await account("president", "president", "soprano");
    const member = await account("member", "member", "bass");
    expect((await request(app).post("/notifications/announcements/").set(member.auth).send({ message: "hi" })).status).toBe(403);
    await request(app).post("/notifications/announcements/").set(president.auth).send({ message: "Rehearsal moved to Friday" });
    const inbox = (await request(app).get("/notifications/").set(member.auth)).body;
    expect(inbox[0]).toMatchObject({ type: "ANNOUNCEMENT", message: "Rehearsal moved to Friday", is_read: false });
    await request(app).post(`/notifications/${inbox[0].id}/read/`).set(member.auth);
    expect((await request(app).get("/notifications/").set(member.auth)).body[0].is_read).toBe(true);
    const stats = (await request(app).get("/analytics/stats/").set(president.auth)).body;
    expect(stats).toMatchObject({ member_count: 2, section_distribution: { soprano: 1, bass: 1, alto: 0, tenor: 0 } });
  });
});

describe("AVC Bot", () => {
  it("answers from the member's own data", async () => {
    const provost = await account("provost");
    const member = await account("member");
    await request(app).post("/choir/attendance/").set(provost.auth).send({ date: "2026-05-07", records: [{ user_id: member.id, status: "ABSENT" }] });
    const dues = await request(app).post("/api/chatbot/message/").set(member.auth).send({ message: "How much do I owe?" });
    expect(dues.body.message).toContain("50 TL");
    expect(dues.body.conversation_id).toBeTruthy();
    const leaders = await request(app).post("/api/chatbot/message/").set(member.auth).send({ message: "who is the provost?" });
    expect(leaders.body.message).toContain("Provost");
    expect((await request(app).post("/api/chatbot/message/").send({ message: "hi" })).status).toBe(401);
  });
});
