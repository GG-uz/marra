import { describe, expect, it } from "vitest";
import { applyTournamentSchema, bankApplicationSchema } from "@/lib/validation/schemas";

const application = {
  organizationType: "UNIVERSITY",
  bankName: "Test University",
  shortName: "TU",
  city: "Tashkent",
  applicantName: "Alisher",
  applicantEmail: "rep@tu.uz",
  applicantPhone: "+998901234567",
  applicantTitle: "Lead",
  password: "Password2026!",
};

const entry = {
  teamId: "00000000-0000-4000-8000-000000000001",
  playerIds: ["00000000-0000-4000-8000-000000000002"],
};

describe("consent is enforced on the server, not only by the checkbox", () => {
  it("organization application requires acceptedLegal: true", () => {
    expect(bankApplicationSchema.safeParse({ ...application, acceptedLegal: true }).success).toBe(true);
    expect(bankApplicationSchema.safeParse(application).success).toBe(false);
    expect(bankApplicationSchema.safeParse({ ...application, acceptedLegal: false }).success).toBe(false);
  });

  it("tournament entry requires the organization to confirm player consent", () => {
    expect(applyTournamentSchema.safeParse({ ...entry, playersConsent: true }).success).toBe(true);
    expect(applyTournamentSchema.safeParse(entry).success).toBe(false);
    expect(applyTournamentSchema.safeParse({ ...entry, playersConsent: false }).success).toBe(false);
  });
});
