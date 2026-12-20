import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import type { DB } from "./db.js";
import { errorHandler, HttpError } from "./http.js";
import { adminRouter } from "./routes/admin.js";
import { attendanceRouter } from "./routes/attendance.js";
import { authRouter } from "./routes/auth.js";
import { chatbotRouter } from "./routes/chatbot.js";
import { libraryRouter } from "./routes/library.js";

export function createApp(db: DB) {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: "200kb" }));
  app.use((req, _res, next) => { req.db = db; next(); });

  app.get("/health/", (_req, res) => { res.json({ status: "ok" }); });
  app.use("/media", express.static(config.uploadDir, { maxAge: "7d", index: false }));
  app.use(authRouter, attendanceRouter, libraryRouter, adminRouter, chatbotRouter);
  app.use((_req, _res, next) => next(new HttpError(404, "Not found.")));
  app.use(errorHandler);
  return app;
}
