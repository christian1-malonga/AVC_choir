import "dotenv/config";

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseFile: process.env.DATABASE_FILE ?? "data/avc.sqlite",
  uploadDir: process.env.UPLOAD_DIR ?? "uploads",
  corsOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:8080,http://localhost:5173").split(",").filter(Boolean),
  sessionDays: Number(process.env.SESSION_DAYS ?? 7),
  /** Dues in Turkish lira, applied automatically when attendance is marked. */
  absenceFee: Number(process.env.ABSENCE_FEE ?? 50),
  lateFee: Number(process.env.LATE_FEE ?? 25),
  /** Minutes after a rehearsal starts before a self check-in counts as late. */
  lateAfterMinutes: Number(process.env.LATE_AFTER_MINUTES ?? 15),
};
