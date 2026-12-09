import fs from "node:fs";
import path from "node:path";

export const PUBLIC_DEMO_PASSWORD = "BslDemo2026!";

/**
 * Demo password: DEMO_USER_PASSWORD from the environment, else from the
 * git-ignored `.env.local` (only that one key is read), else the public default.
 * Shared by the demo seeder and the E2E suite so they always agree.
 */
export function resolveDemoPassword(): string {
  const fromEnv = process.env.DEMO_USER_PASSWORD?.trim();
  if (fromEnv) return fromEnv;
  try {
    const local = fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
    const match = local.match(/^\s*DEMO_USER_PASSWORD\s*=\s*["']?([^"'\r\n]+)["']?\s*$/m);
    if (match?.[1]?.trim()) return match[1].trim();
  } catch {
    // no .env.local — fall through to the default
  }
  return PUBLIC_DEMO_PASSWORD;
}

/** What to print next to demo logins: the public default, or where the custom one lives. */
export function demoPasswordLabel(): string {
  return resolveDemoPassword() === PUBLIC_DEMO_PASSWORD
    ? PUBLIC_DEMO_PASSWORD
    : "<DEMO_USER_PASSWORD>";
}
