import type { NextFunction, Request, Response } from "express";
import { ZodError, type ZodType } from "zod";

/** An error with an HTTP status, rendered as `{ detail }` — the shape the frontend displays. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const notFound = (what = "Not found") => new HttpError(404, what);
export const forbidden = () => new HttpError(403, "You do not have permission to do this.");

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue.path.join(".");
    throw new HttpError(400, field ? `${field}: ${issue.message}` : issue.message);
  }
  return result.data;
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof HttpError) return res.status(error.status).json({ detail: error.message });
  if (error instanceof ZodError) return res.status(400).json({ detail: error.issues[0]?.message ?? "Invalid data" });
  const message = error instanceof Error ? error.message : String(error);
  if (/File too large|Unexpected field|Unsupported file/.test(message)) return res.status(400).json({ detail: message });
  console.error(error);
  return res.status(500).json({ detail: "Something went wrong on the server." });
}
