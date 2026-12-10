import { defineConfig } from "@playwright/test";

const db = process.env.TEST_DATABASE_URL ?? "postgresql+psycopg://studio@127.0.0.1:5433/studio_test";
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  outputDir: "../.data/e2e",
  use: { baseURL: "http://127.0.0.1:3100", channel: "chrome", viewport: { width: 1280, height: 800 } },
  webServer: [
    { command: "uv run uvicorn app:app --port 8100", cwd: "../backend", url: "http://127.0.0.1:8100/api/projects", env: { DATABASE_URL: db, DATA_DIR: "../.data/e2e-files" } },
    { command: `"${process.execPath}" node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3100`, url: "http://127.0.0.1:3100", env: { API_URL: "http://127.0.0.1:8100" } },
  ],
});
