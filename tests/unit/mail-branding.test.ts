import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (message: Record<string, unknown>) => {
        sent.push(message);
      },
    }),
  },
}));

import { sendInvitationEmail, sendPasswordResetEmail } from "@/lib/mail/mailer";

type Attachment = { cid: string; path: string };

// 12:24 UTC is 17:24 in Tashkent.
const expiresAt = new Date("2026-12-23T12:24:43.205Z");

function useSmtp() {
  vi.stubEnv("MAIL_TRANSPORT", "smtp");
  vi.stubEnv("SMTP_HOST", "smtp.example.test");
}

afterEach(() => {
  sent.length = 0;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const sendReset = () =>
  sendPasswordResetEmail({
    to: "user@example.test",
    fullName: "Test User",
    resetUrl: "https://marraapp.uz/reset-password?token=abc",
    expiresAt,
  });

describe("email branding", () => {
  it("carries the MARRA logo inside the message, so it shows while the site sleeps", async () => {
    useSmtp();
    await sendReset();
    const [logo] = sent[0]!.attachments as Attachment[];
    expect(sent[0]!.html).toContain(`src="cid:${logo!.cid}"`);
    expect(fs.existsSync(logo!.path)).toBe(true);
  });

  it("still sends the email when the logo file is missing", async () => {
    useSmtp();
    vi.spyOn(fs, "existsSync").mockReturnValue(false);
    await sendReset();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.html).not.toContain("cid:");
    expect(sent[0]!.attachments).toEqual([]);
  });

  it("shows link expiry in Tashkent time", async () => {
    useSmtp();
    await sendReset();
    await sendInvitationEmail({
      to: "user@example.test",
      fullName: "Test User",
      roleCode: "ORGANIZER",
      inviteUrl: "https://marraapp.uz/invite?token=abc",
      expiresAt,
    });
    for (const message of sent) {
      for (const body of [message.html, message.text]) {
        expect(body).toContain("23.12.2026, 17:24 (Ташкент)");
        expect(body).not.toContain("205Z");
      }
    }
  });
});
