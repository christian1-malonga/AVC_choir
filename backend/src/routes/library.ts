import { randomUUID } from "node:crypto";
import { Router, type Request } from "express";
import { z } from "zod";
import { audit, LEADERS, notify, requireAuth, requireRole } from "../auth.js";
import type { Row } from "../db.js";
import { addEntry, debtSummary } from "../debts.js";
import { HttpError, notFound, parse } from "../http.js";
import { fileUrl, removeStored, uploader } from "../uploads.js";

export const libraryRouter = Router();
const SELECT = "SELECT f.*, u.first_name || ' ' || u.last_name AS uploaded_by_name, o.first_name || ' ' || o.last_name AS owner_name FROM files f LEFT JOIN users u ON u.id = f.uploaded_by LEFT JOIN users o ON o.id = f.owner_id";
const allUserIds = (req: Request) => (req.db.prepare("SELECT id FROM users").all() as Row[]).map((r) => String(r.id));
const filesOf = (req: Request) => (req.files ?? {}) as Record<string, Express.Multer.File[]>;

// ── Music library ────────────────────────────────────────────────────────────
const song = (req: Request, r: Row) => ({
  id: r.id, title: r.title, composer: r.composer, category: r.category,
  pdf_file: fileUrl(req, r.pdf_path as string), docx_file: fileUrl(req, r.docx_path as string), audio_file: fileUrl(req, r.audio_path as string),
  upload_date: r.uploaded_at, uploaded_by_name: r.uploaded_by_name,
});

libraryRouter.get("/music/", requireAuth, (req, res) => {
  const { q, category } = req.query as Record<string, string | undefined>;
  const rows = req.db.prepare(`${SELECT} WHERE f.kind = 'music' AND (? IS NULL OR f.category = ?) AND (? IS NULL OR f.title LIKE ? OR f.composer LIKE ?) ORDER BY f.title`)
    .all(category ?? null, category ?? null, q ?? null, `%${q}%`, `%${q}%`) as Row[];
  res.json(rows.map((r) => song(req, r)));
});

libraryRouter.get("/music/:id/", requireAuth, (req, res) => {
  const row = req.db.prepare(`${SELECT} WHERE f.kind = 'music' AND f.id = ?`).get(String(req.params.id)) as Row | undefined;
  if (!row) throw notFound("Song not found.");
  res.json(song(req, row));
});

const musicUpload = uploader("music", 40).fields([{ name: "pdf_file", maxCount: 1 }, { name: "docx_file", maxCount: 1 }, { name: "audio_file", maxCount: 1 }]);
libraryRouter.post("/music/", requireAuth, requireRole("custodian", "president"), musicUpload, (req, res) => {
  const files = filesOf(req);
  const stored = (field: string) => files[field]?.[0]?.filename ?? null;
  try {
    const data = parse(z.object({ title: z.string().trim().min(1).max(150), composer: z.string().trim().max(120).optional(), category: z.string().trim().min(1).max(60).default("General") }), req.body);
    if (!stored("pdf_file") && !stored("docx_file") && !stored("audio_file")) throw new HttpError(400, "Attach at least one file (PDF, Word or audio).");
    const id = randomUUID();
    const size = Object.values(files).flat().reduce((total, f) => total + f.size, 0);
    req.db.prepare("INSERT INTO files (id, kind, title, category, composer, pdf_path, docx_path, audio_path, size, uploaded_by) VALUES (?, 'music', ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, data.title, data.category, data.composer ?? null, stored("pdf_file"), stored("docx_file"), stored("audio_file"), size, req.user!.id);
    audit(req.db, "MUSIC_UPLOADED", req.user!.id, null, data.title);
    notify(req.db, allUserIds(req).filter((u) => u !== req.user!.id), "MUSIC", `New music in the library: ${data.title}`);
    res.status(201).json(song(req, req.db.prepare(`${SELECT} WHERE f.id = ?`).get(id) as Row));
  } catch (error) {
    removeStored(stored("pdf_file"), stored("docx_file"), stored("audio_file"));
    throw error;
  }
});

// ── Documents (meeting minutes & general) and voice notes ────────────────────
const doc = (req: Request, r: Row) => ({
  id: r.id, title: r.title, category: r.kind === "minutes" ? "minutes" : r.category, file: fileUrl(req, r.path as string),
  uploaded_by_name: r.uploaded_by_name, uploaded_at: r.uploaded_at, size: r.size,
});

function fileRoutes(path: string, kind: "minutes" | "general" | "voice", canUpload: Parameters<typeof requireRole>, upload: ReturnType<typeof uploader>) {
  libraryRouter.get(path, requireAuth, (req, res) => {
    res.json((req.db.prepare(`${SELECT} WHERE f.kind = ? ORDER BY f.uploaded_at DESC`).all(kind) as Row[]).map((r) => doc(req, r)));
  });
  libraryRouter.post(path, requireAuth, requireRole(...canUpload), upload.single("file"), (req, res) => {
    const file = req.file;
    try {
      if (!file) throw new HttpError(400, "Attach a file.");
      const data = parse(z.object({ title: z.string().trim().max(150).optional(), category: z.string().trim().max(60).optional() }), req.body);
      const id = randomUUID();
      const title = data.title || file.originalname.replace(/\.[^.]+$/, "");
      req.db.prepare("INSERT INTO files (id, kind, title, category, path, size, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(id, kind, title, data.category ?? (kind === "voice" ? "Rehearsal" : "general"), file.filename, file.size, req.user!.id);
      audit(req.db, "FILE_UPLOADED", req.user!.id, null, `${kind}: ${title}`);
      res.status(201).json(doc(req, req.db.prepare(`${SELECT} WHERE f.id = ?`).get(id) as Row));
    } catch (error) {
      removeStored(file?.filename);
      throw error;
    }
  });
}
fileRoutes("/documents/meetings/", "minutes", ["secretary", "president"], uploader("document"));
fileRoutes("/documents/general/", "general", ["secretary", "president"], uploader("document"));
fileRoutes("/voice-notes/", "voice", ["custodian", "president", "provost"], uploader("audio", 50));

function removeFile(kinds: string[], roles: Parameters<typeof requireRole>) {
  return [requireAuth, requireRole(...roles), (req: Request, res: import("express").Response) => {
    const row = req.db.prepare(`SELECT * FROM files WHERE id = ? AND kind IN (${kinds.map(() => "?").join(",")})`).get(String(req.params.id), ...kinds) as Row | undefined;
    if (!row) throw notFound("File not found.");
    req.db.prepare("DELETE FROM files WHERE id = ?").run(String(row.id));
    removeStored(row.path as string, row.pdf_path as string, row.docx_path as string, row.audio_path as string);
    audit(req.db, "FILE_DELETED", req.user!.id, null, `${row.kind}: ${row.title}`);
    res.json({ detail: "Deleted." });
  }] as const;
}
libraryRouter.delete("/documents/:id/", ...removeFile(["minutes", "general"], ["secretary", "president"]));
libraryRouter.delete("/voice-notes/:id/", ...removeFile(["voice"], ["custodian", "president", "provost"]));
libraryRouter.delete("/music/:id/", ...removeFile(["music"], ["custodian", "president"]));

// ── Payment receipts: uploading one records the payment in the member's dues ─
const receipt = (req: Request, r: Row) => ({
  id: r.id, user_id: r.owner_id, user_name: r.owner_name, title: r.title, file_path: fileUrl(req, r.path as string),
  amount: r.amount, uploaded_by: r.uploaded_by_name, uploaded_at: r.uploaded_at,
});

libraryRouter.get("/receipts/", requireAuth, (req, res) => {
  const everyone = ["president", "secretary", "custodian"].includes(req.user!.role);
  const rows = (everyone ? req.db.prepare(`${SELECT} WHERE f.kind = 'receipt' ORDER BY f.uploaded_at DESC`).all()
    : req.db.prepare(`${SELECT} WHERE f.kind = 'receipt' AND f.owner_id = ? ORDER BY f.uploaded_at DESC`).all(req.user!.id)) as Row[];
  res.json(rows.map((r) => receipt(req, r)));
});

libraryRouter.post("/receipts/", requireAuth, requireRole("custodian", "secretary", "president"), uploader("receipt", 10).single("file"), (req, res) => {
  const file = req.file;
  try {
    if (!file) throw new HttpError(400, "Attach the receipt (PDF or photo).");
    const data = parse(z.object({ user_id: z.string(), amount: z.coerce.number().positive().max(1_000_000), title: z.string().trim().max(150).optional() }), req.body);
    if (!req.db.prepare("SELECT 1 FROM users WHERE id = ?").get(data.user_id)) throw notFound("Member not found.");
    const id = randomUUID();
    const today = new Date().toISOString().slice(0, 10);
    req.db.prepare("INSERT INTO files (id, kind, title, path, size, amount, owner_id, uploaded_by) VALUES (?, 'receipt', ?, ?, ?, ?, ?, ?)")
      .run(id, data.title || `Payment of ${data.amount} TL`, file.filename, file.size, data.amount, data.user_id, req.user!.id);
    addEntry(req.db, data.user_id, "payment", data.amount, data.title || "Payment (receipt)", today);
    notify(req.db, [data.user_id], "PAYMENT", `Your payment of ${data.amount} TL was recorded. Thank you!`);
    audit(req.db, "PAYMENT_RECORDED", req.user!.id, data.user_id, `${data.amount} TL`);
    res.status(201).json({ ...receipt(req, req.db.prepare(`${SELECT} WHERE f.id = ?`).get(id) as Row), debt: debtSummary(req.db, data.user_id) });
  } catch (error) {
    removeStored(file?.filename);
    throw error;
  }
});

export const LEADER_ROLES = LEADERS;
