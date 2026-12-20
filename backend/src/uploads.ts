import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { extname, join } from "node:path";
import type { Request } from "express";
import multer from "multer";
import { config } from "./config.js";

const ALLOWED: Record<string, RegExp> = {
  document: /\.(pdf|docx?|xlsx?|pptx?|txt|png|jpe?g)$/i,
  music: /\.(pdf|docx?|mp3|m4a|wav|ogg)$/i,
  audio: /\.(mp3|m4a|wav|ogg|webm|aac)$/i,
  receipt: /\.(pdf|png|jpe?g|webp)$/i,
  csv: /\.csv$/i,
};

/** Disk upload with a random file name, an extension whitelist and a size limit. */
export function uploader(kind: keyof typeof ALLOWED, maxMb = 25) {
  mkdirSync(config.uploadDir, { recursive: true });
  return multer({
    storage: kind === "csv" ? multer.memoryStorage() : multer.diskStorage({
      destination: config.uploadDir,
      filename: (_req, file, done) => done(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: maxMb * 1024 * 1024 },
    fileFilter: (_req, file, done) =>
      ALLOWED[kind].test(file.originalname) ? done(null, true) : done(new Error(`Unsupported file type: ${file.originalname}`)),
  });
}

export const fileUrl = (req: Request, stored: string | null | undefined) =>
  stored ? `${req.protocol}://${req.get("host")}/media/${stored}` : null;

export function removeStored(...names: (string | null | undefined)[]) {
  for (const name of names) if (name) rmSync(join(config.uploadDir, name), { force: true });
}
