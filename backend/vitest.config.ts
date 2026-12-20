import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { env: { UPLOAD_DIR: "tests/.uploads", ABSENCE_FEE: "50", LATE_FEE: "25" }, testTimeout: 20_000 },
});
