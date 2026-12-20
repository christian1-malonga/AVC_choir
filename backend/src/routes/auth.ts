import { randomUUID } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { audit, checkPassword, createSession, endSession, hashPassword, notify, publicUser, requireAuth, requireRole, ROLES, tokenOf, type UserRow } from "../auth.js";
import { HttpError, notFound, parse } from "../http.js";

const SECTIONS = ["soprano", "alto", "tenor", "bass"] as const;
const ROLE_INFO: Record<string, string> = {
  member: "Sings in the choir; sees their attendance, dues and the music library.",
  president: "Leads the choir: manages roles and members, sees statistics and audit logs.",
  secretary: "Keeps minutes and documents, records attendance and dues, posts announcements.",
  custodian: "Looks after the music library, voice notes and payment receipts.",
  provost: "Runs rehearsals: opens check-in sessions, takes attendance, imports dues.",
};

const registerSchema = z.object({
  first_name: z.string().trim().min(1).max(60),
  last_name: z.string().trim().min(1).max(60),
  email: z.email().max(120),
  phone: z.string().trim().max(30).default(""),
  password: z.string().min(8, "must be at least 8 characters").max(128),
});
const loginSchema = z.object({ email: z.email(), password: z.string().min(1) });
const profileSchema = z.object({
  full_name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  section: z.enum(SECTIONS).optional(),
  birthday: z.iso.date().nullable().optional(),
});

export const authRouter = Router();
const limiter = rateLimit({ skip: () => process.env.NODE_ENV === "test", windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { detail: "Too many attempts. Try again in a few minutes." } });

authRouter.post("/auth/register/", limiter, async (req, res) => {
  const data = parse(registerSchema, req.body);
  if (req.db.prepare("SELECT 1 FROM users WHERE email = ?").get(data.email)) throw new HttpError(400, "An account with this email already exists.");
  const id = randomUUID();
  req.db.prepare("INSERT INTO users (id, first_name, last_name, email, phone, password_hash) VALUES (?, ?, ?, ?, ?, ?)")
    .run(id, data.first_name, data.last_name, data.email.toLowerCase(), data.phone, await hashPassword(data.password));
  const user = req.db.prepare("SELECT * FROM users WHERE id = ?").get(id) as unknown as UserRow;
  audit(req.db, "USER_REGISTERED", id, id, user.email);
  notify(req.db, [id], "WELCOME", `Welcome to AVC, ${user.first_name}! Choose your section to get started.`);
  res.status(201).json({ token: createSession(req.db, id), user: publicUser(user) });
});

authRouter.post("/auth/login/", limiter, async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const user = req.db.prepare("SELECT * FROM users WHERE email = ?").get(email) as unknown as UserRow | undefined;
  if (!user || !(await checkPassword(password, user.password_hash))) throw new HttpError(400, "Incorrect email or password.");
  res.json({ token: createSession(req.db, user.id), user: publicUser(user) });
});

authRouter.get("/auth/me/", requireAuth, (req, res) => { res.json(publicUser(req.user!)); });

authRouter.post("/auth/logout/", requireAuth, (req, res) => {
  endSession(req.db, tokenOf(req)!);
  res.json({ detail: "Signed out." });
});

authRouter.post("/auth/section/", requireAuth, (req, res) => {
  const { section } = parse(z.object({ section: z.enum(SECTIONS) }), req.body);
  req.db.prepare("UPDATE users SET section = ? WHERE id = ?").run(section, req.user!.id);
  res.json(publicUser(req.db.prepare("SELECT * FROM users WHERE id = ?").get(req.user!.id)!));
});

authRouter.patch("/accounts/profile/", requireAuth, (req, res) => {
  const data = parse(profileSchema, req.body);
  const user = req.user!;
  let [first, last] = [user.first_name, user.last_name];
  if (data.full_name) {
    const parts = data.full_name.split(/\s+/);
    first = parts.shift()!;
    last = parts.join(" ");
  }
  req.db.prepare("UPDATE users SET first_name = ?, last_name = ?, phone = ?, section = ?, birthday = ? WHERE id = ?").run(
    first, last, data.phone ?? user.phone, data.section ?? user.section, data.birthday === undefined ? user.birthday : data.birthday, user.id,
  );
  res.json(publicUser(req.db.prepare("SELECT * FROM users WHERE id = ?").get(user.id)!));
});

authRouter.get("/auth/roles/", requireAuth, (_req, res) => {
  res.json(ROLES.map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), description: ROLE_INFO[id] })));
});

authRouter.get("/auth/users/", requireAuth, requireRole("president", "secretary", "custodian", "provost"), (req, res) => {
  const { section, q, status } = req.query as Record<string, string | undefined>;
  const where: string[] = [];
  const args: string[] = [];
  if (section) { where.push("section = ?"); args.push(section); }
  if (status && status !== "approved") { where.push("status = ?"); args.push(status); }
  if (q) { where.push("(first_name || ' ' || last_name LIKE ? OR email LIKE ?)"); args.push(`%${q}%`, `%${q}%`); }
  const rows = req.db.prepare(`SELECT * FROM users ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY first_name, last_name`).all(...args);
  res.json(rows.map(publicUser));
});

authRouter.post("/auth/users/:id/role/", requireAuth, requireRole("president"), (req, res) => {
  const { role_id } = parse(z.object({ role_id: z.enum(ROLES) }), req.body);
  const target = req.db.prepare("SELECT * FROM users WHERE id = ?").get(String(req.params.id)) as unknown as UserRow | undefined;
  if (!target) throw notFound("Member not found.");
  if (target.id === req.user!.id && role_id !== "president") throw new HttpError(400, "Hand the presidency to someone else before changing your own role.");
  req.db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role_id, target.id);
  audit(req.db, "ROLE_CHANGED", req.user!.id, target.id, `${target.role} → ${role_id}`);
  notify(req.db, [target.id], "ROLE", `Your role is now ${role_id}.`);
  res.json({ detail: "Role updated." });
});

authRouter.delete("/auth/users/:id/", requireAuth, requireRole("president"), (req, res) => {
  if (String(req.params.id) === req.user!.id) throw new HttpError(400, "You cannot remove your own account.");
  const target = req.db.prepare("SELECT * FROM users WHERE id = ?").get(String(req.params.id)) as unknown as UserRow | undefined;
  if (!target) throw notFound("Member not found.");
  audit(req.db, "USER_REMOVED", req.user!.id, null, `${target.first_name} ${target.last_name} <${target.email}>`);
  req.db.prepare("DELETE FROM users WHERE id = ?").run(target.id);
  res.json({ detail: "Member removed." });
});

authRouter.get("/birthdays/", requireAuth, (req, res) => {
  const today = new Date().toISOString().slice(5, 10);
  const rows = req.db.prepare("SELECT * FROM users WHERE birthday IS NOT NULL AND substr(birthday, 6, 5) = ?").all(today);
  res.json(rows.map((r) => { const u = publicUser(r); return { id: u.id, full_name: u.full_name, birthday: u.birthday, section: u.section, role: u.role }; }));
});
