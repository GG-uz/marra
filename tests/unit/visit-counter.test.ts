import { describe, expect, it } from "vitest";
import { shouldCountVisit } from "@/lib/visit-counter";

const ORIGIN = "https://marraapp.uz";

describe("shouldCountVisit", () => {
  it.each([
    "/",
    "/rankings",
    "/tournaments",
    "/tournaments/kubok-2027",
    "/organizations/aut",
    "/matches/3f1c",
    "/for-organizations",
    "/register",
    "/privacy",
  ])("counts the public page %s", (path) => {
    expect(shouldCountVisit(path, "https://t.me/", ORIGIN)).toBe(true);
    expect(shouldCountVisit(path, "", ORIGIN)).toBe(true);
  });

  it.each([
    "/reset-password/secret",
    "/invite/secret",
    "/confirm-email/secret",
    "/forgot-password",
    "/login",
    "/dashboard/teams",
    "/admin",
    "/organizer",
    "/rankings-new",
  ])("never counts %s", (path) => {
    expect(shouldCountVisit(path, "", ORIGIN)).toBe(false);
  });

  it("does not leak a secret link through the referrer", () => {
    expect(shouldCountVisit("/", `${ORIGIN}/reset-password/secret`, ORIGIN)).toBe(false);
    expect(shouldCountVisit("/", `${ORIGIN}/rankings`, ORIGIN)).toBe(true);
    expect(shouldCountVisit("/", "not a url", ORIGIN)).toBe(false);
  });
});
