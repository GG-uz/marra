import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, ensureDbReady, query } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import {
  completeAcademicCompetitionTx,
  createMatchChallengeTx,
  createStandaloneMatchTx,
  submitTournamentEntryTx,
} from "@/lib/db/tournament-ops";
import {
  divisionAcceptsOrganization,
  isCrossDivisionMatch,
  resolveTournamentIsRated,
} from "@/lib/domain/divisions";
import type { SessionUser } from "@/types/domain";

describe("MARRA divisions — university vs corporate separation", () => {
  it("division rules: same-type only, OPEN accepts all and is never rated", () => {
    expect(divisionAcceptsOrganization("UNIVERSITY", "UNIVERSITY")).toBe(true);
    expect(divisionAcceptsOrganization("UNIVERSITY", "CORPORATE")).toBe(false);
    expect(divisionAcceptsOrganization("CORPORATE", "UNIVERSITY")).toBe(false);
    expect(divisionAcceptsOrganization("CORPORATE", "CORPORATE")).toBe(true);
    expect(divisionAcceptsOrganization("OPEN", "UNIVERSITY")).toBe(true);
    expect(divisionAcceptsOrganization("OPEN", "CORPORATE")).toBe(true);

    expect(resolveTournamentIsRated("OPEN", true)).toBe(false);
    expect(resolveTournamentIsRated("UNIVERSITY", true)).toBe(true);
    expect(resolveTournamentIsRated("CORPORATE", false)).toBe(false);

    expect(isCrossDivisionMatch("UNIVERSITY", "CORPORATE")).toBe(true);
    expect(isCrossDivisionMatch("CORPORATE", "CORPORATE")).toBe(false);
  });

  describe("database enforcement (PGlite + RLS)", () => {
    let organizer: SessionUser;
    let uniManager: SessionUser;
    let corpManager: SessionUser;
    let uniPlayerIds: string[];
    let corpPlayerIds: string[];
    let footballId: string;
    let mathId: string;
    let seasonId: string;
    let uniOrgId: string;
    let uniOrg2Id: string;
    let corpOrgId: string;
    let uniTeamId: string;
    let uniTeam2Id: string;
    let corpTeamId: string;

    beforeAll(async () => {
      delete process.env.DATABASE_URL;
      process.env.BSL_PGLITE_DIR = "memory://";
      await closeDb();
      await ensureDbReady();

      const roles = new Map(
        (await query<{ id: string; code: string }>("SELECT id, code FROM roles")).rows.map(
          (r) => [r.code, r.id]
        )
      );
      const discs = new Map(
        (await query<{ id: string; slug: string }>("SELECT id, slug FROM disciplines")).rows.map(
          (d) => [d.slug, d.id]
        )
      );
      footballId = discs.get("football")!;
      mathId = discs.get("mathematics")!;
      const passHash = hashPassword("MarraDivisions1!");

      const adminId = (
        await query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
           VALUES ('admin.div@marra.test', $1, 'Admin', $2, TRUE, NOW()) RETURNING id`,
          [passHash, roles.get("SUPER_ADMIN")]
        )
      ).rows[0]!.id;
      const organizerId = (
        await query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, role_id, is_active, email_verified_at)
           VALUES ('ref.div@marra.test', $1, 'Referee', $2, TRUE, NOW()) RETURNING id`,
          [passHash, roles.get("ORGANIZER")]
        )
      ).rows[0]!.id;

      seasonId = (
        await query<{ id: string }>(
          `INSERT INTO seasons (name, slug, year, starts_at, ends_at, is_active)
           VALUES ('Div Season', 'div-season-2026', 2026, '2026-01-01T00:00:00Z', '2026-12-31T23:59:59Z', TRUE)
           RETURNING id`
        )
      ).rows[0]!.id;

      const insertOrg = async (
        name: string,
        slug: string,
        type: "UNIVERSITY" | "CORPORATE",
        corporateKind: "BANK" | "COMPANY" | null
      ) =>
        (
          await query<{ id: string }>(
            `INSERT INTO organizations (name, short_name, slug, type, corporate_kind, city, status, verified_at, verified_by)
             VALUES ($1, $1, $2, $3, $4, 'Tashkent', 'VERIFIED', NOW(), $5) RETURNING id`,
            [name, slug, type, corporateKind, adminId]
          )
        ).rows[0]!.id;
      uniOrgId = await insertOrg("Uni One", "uni-one-div", "UNIVERSITY", null);
      uniOrg2Id = await insertOrg("Uni Two", "uni-two-div", "UNIVERSITY", null);
      corpOrgId = await insertOrg("Test Bank", "test-bank-div", "CORPORATE", "BANK");

      const uniMgrId = (
        await query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
           VALUES ('mgr.uni@div.test', $1, 'Uni Manager', $2, $3, TRUE, NOW()) RETURNING id`,
          [passHash, roles.get("ORG_MANAGER"), uniOrgId]
        )
      ).rows[0]!.id;

      const insertTeam = async (orgId: string, name: string, code: string) =>
        (
          await query<{ id: string }>(
            `INSERT INTO teams (organization_id, discipline_id, name, short_code)
             VALUES ($1, $2, $3, $4) RETURNING id`,
            [orgId, footballId, name, code]
          )
        ).rows[0]!.id;
      const corpMgrId = (
        await query<{ id: string }>(
          `INSERT INTO users (email, password_hash, full_name, role_id, organization_id, is_active, email_verified_at)
           VALUES ('mgr.bank@div.test', $1, 'Bank Manager', $2, $3, TRUE, NOW()) RETURNING id`,
          [passHash, roles.get("ORG_MANAGER"), corpOrgId]
        )
      ).rows[0]!.id;
      corpManager = {
        id: corpMgrId,
        email: "mgr.bank@div.test",
        fullName: "Bank Manager",
        role: "ORG_MANAGER",
        organizationId: corpOrgId,
        bankId: corpOrgId,
        bankName: "Test Bank",
        bankSlug: "test-bank-div",
        bankStatus: "VERIFIED",
      };

      uniTeamId = await insertTeam(uniOrgId, "Uni One FC", "U1");
      uniTeam2Id = await insertTeam(uniOrg2Id, "Uni Two FC", "U2");
      corpTeamId = await insertTeam(corpOrgId, "Bank FC", "BFC");

      const insertPlayers = async (orgId: string, teamId: string, prefix: string) => {
        const ids: string[] = [];
        for (let i = 1; i <= 5; i += 1) {
          ids.push(
            (
              await query<{ id: string }>(
                `INSERT INTO players (organization_id, primary_team_id, full_name, position, jersey_number)
                 VALUES ($1, $2, $3, 'MIDFIELDER', $4) RETURNING id`,
                [orgId, teamId, `${prefix} Player ${i}`, i]
              )
            ).rows[0]!.id
          );
        }
        return ids;
      };
      uniPlayerIds = await insertPlayers(uniOrgId, uniTeamId, "Uni");
      corpPlayerIds = await insertPlayers(corpOrgId, corpTeamId, "Bank");

      organizer = {
        id: organizerId,
        email: "ref.div@marra.test",
        fullName: "Referee",
        role: "ORGANIZER",
        organizationId: null,
        bankId: null,
        bankName: null,
        bankSlug: null,
        bankStatus: null,
      };
      uniManager = {
        id: uniMgrId,
        email: "mgr.uni@div.test",
        fullName: "Uni Manager",
        role: "ORG_MANAGER",
        organizationId: uniOrgId,
        bankId: uniOrgId,
        bankName: "Uni One",
        bankSlug: "uni-one-div",
        bankStatus: "VERIFIED",
      };
    });

    afterAll(async () => {
      await closeDb();
    });

    it("existing tournaments default to the UNIVERSITY division and corporate_kind is stored", async () => {
      const col = await query<{ column_default: string }>(
        `SELECT column_default FROM information_schema.columns
         WHERE table_name = 'tournaments' AND column_name = 'division'`
      );
      expect(col.rows[0]?.column_default).toContain("UNIVERSITY");

      const org = await query<{ corporate_kind: string }>(
        "SELECT corporate_kind FROM organizations WHERE id = $1",
        [corpOrgId]
      );
      expect(org.rows[0]?.corporate_kind).toBe("BANK");

      await expect(
        query("UPDATE organizations SET corporate_kind = 'SCHOOL' WHERE id = $1", [corpOrgId])
      ).rejects.toThrow();
    });

    it("same-division standalone match stays rated; university vs company is forced unrated", async () => {
      const sameDivision = await createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId: uniTeamId,
        awayTeamId: uniTeam2Id,
        isRated: true,
        actor: organizer,
      });
      expect(sameDivision.isRated).toBe(true);

      const crossDivision = await createStandaloneMatchTx({
        disciplineId: footballId,
        homeTeamId: uniTeamId,
        awayTeamId: corpTeamId,
        isRated: true,
        actor: organizer,
      });
      expect(crossDivision.isRated).toBe(false);
    });

    it("a cross-division challenge is stored as unrated", async () => {
      const challenge = await createMatchChallengeTx({
        disciplineId: footballId,
        challengerTeamId: uniTeamId,
        opponentOrgId: corpOrgId,
        isRated: true,
        proposedAt: "2026-06-01T12:00:00Z",
        actor: uniManager,
      });
      expect(challenge.isRated).toBe(false);
    });

    it("org managers can submit entries under RLS, and only into their own division or OPEN", async () => {
      const createTournament = async (slug: string, division: string) =>
        (
          await query<{ id: string }>(
            `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status,
                                      scoring_mode, tier, is_rated, division, min_roster_size, max_roster_size)
             VALUES ($1, $2, $3, $4, $4, 'LEAGUE', 'REGISTRATION_OPEN', 'ELO', 'LOCAL', $5, $6, 5, 18)
             RETURNING id`,
            [seasonId, footballId, organizer.id, slug, division !== "OPEN", division]
          )
        ).rows[0]!.id;
      const uniCupId = await createTournament("uni-cup-div", "UNIVERSITY");
      const openCupId = await createTournament("open-cup-div", "OPEN");

      // Regression: previously a `FOR UPDATE` read on tournaments returned zero rows under
      // RLS for ORG_MANAGER, so every entry failed with "Tournament not found".
      const uniEntry = await submitTournamentEntryTx({
        tournamentId: uniCupId,
        teamId: uniTeamId,
        playerIds: uniPlayerIds,
        actor: uniManager,
      });
      expect(uniEntry.status).toBe("PENDING");

      await expect(
        submitTournamentEntryTx({
          tournamentId: uniCupId,
          teamId: corpTeamId,
          playerIds: corpPlayerIds,
          actor: corpManager,
        })
      ).rejects.toMatchObject({ statusCode: 403 });

      const openEntry = await submitTournamentEntryTx({
        tournamentId: openCupId,
        teamId: corpTeamId,
        playerIds: corpPlayerIds,
        actor: corpManager,
      });
      expect(openEntry.status).toBe("PENDING");

      // Duplicate submission is a clean 409, not a unique-constraint crash
      await expect(
        submitTournamentEntryTx({
          tournamentId: uniCupId,
          teamId: uniTeamId,
          playerIds: uniPlayerIds,
          actor: uniManager,
        })
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    it("olympiad placements reject organizations from another division", async () => {
      const trnId = (
        await query<{ id: string }>(
          `INSERT INTO tournaments (season_id, discipline_id, organizer_id, name, slug, format, status,
                                    scoring_mode, tier, is_rated, division)
           VALUES ($1, $2, $3, 'Uni Math Olympiad', 'uni-math-div', 'LEAGUE', 'ACTIVE',
                   'NON_ELO', 'LOCAL', TRUE, 'UNIVERSITY')
           RETURNING id`,
          [seasonId, mathId, organizer.id]
        )
      ).rows[0]!.id;

      await expect(
        completeAcademicCompetitionTx({
          tournamentId: trnId,
          placements: [
            { organizationId: uniOrgId, placement: 1 },
            { organizationId: corpOrgId, placement: 2 },
          ],
          actor: organizer,
        })
      ).rejects.toMatchObject({ statusCode: 400 });
    });
  });
});
