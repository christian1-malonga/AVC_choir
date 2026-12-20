import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.js";
import type { DB, Row } from "./db.js";
import { forbidden, HttpError } from "./http.js";

export const ROLES = ["member", "president", "secretary", "custodian", "provost"] as const;
export type Role = (typeof ROLES)[number];
export const LEADERS: Role[] = ["president", "secretary", "custodian", "provost"];

export interface UserRow {
  id: string; first_name: string; last_name: string; email: string; phone: string; password_hash: string;
  role: Role; section: string | null; birthday: string | null; status: string; date_joined: string;
}

declare module "express-serve-static-core" {
  interface Request { user?: UserRow; db: DB }
}

export const hashPassword = (password: string) => bcrypt.hash(password, 10);
export const checkPassword = (password: string, hash: string) => bcrypt.compare(password, hash);
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Opaque bearer token; only its hash is stored, so a leaked database cannot be used to log in. */
export function createSession(db: DB, userId: string): string {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + config.sessionDays * 86_400_000).toISOString();
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), userId, expires);
  return token;
}

export function endSession(db: DB, token: string) {
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

function bearer(req: Request): string | null {
  const header = req.headers.authorization ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = bearer(req);
  if (!token) return next(new HttpError(401, "Please sign in."));
  const row = req.db.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).get(sha256(token), new Date().toISOString()) as UserRow | undefined;
  if (!row) return next(new HttpError(401, "Your session has expired. Please sign in again."));
  req.user = row;
  next();
}

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) =>
  req.user && roles.includes(req.user.role) ? next() : next(forbidden());

export const tokenOf = bearer;

/** The user shape the frontend expects (`AuthUser`). */
export function publicUser(row: UserRow | Row) {
  const u = row as UserRow;
  return {
    id: u.id, full_name: `${u.first_name} ${u.last_name}`.trim(), first_name: u.first_name, last_name: u.last_name,
    email: u.email, phone: u.phone, role: u.role, section: u.section, birthday: u.birthday,
    status: u.status, date_joined: u.date_joined, avatar: null,
  };
}

export function audit(db: DB, action: string, by: string | undefined, target: string | null, details = "") {
  db.prepare("INSERT INTO audit_logs (action, performed_by, target_user, details) VALUES (?, ?, ?, ?)").run(action, by ?? null, target, details);
}

export function notify(db: DB, userIds: string[], type: string, message: string) {
  const insert = db.prepare("INSERT INTO notifications (user_id, type, message) VALUES (?, ?, ?)");
  for (const id of userIds) insert.run(id, type, message);
}
