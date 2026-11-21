import { withTenantTransaction, type DbClient } from "@/lib/db/client";
import {
  computeGroupStandings,
  resolveKnockoutMatch,
  type GroupMatchInput,
  type GroupTeamInput,
} from "@/lib/domain/tournament-engine";
import {
  computeTournamentRankingAwards,
  normalizeRankingPolicy,
  type TournamentParticipantPlacement,
} from "@/lib/domain/ranking-engine";
import { writeAuditLog } from "@/lib/security/audit";
import { HttpError } from "@/lib/http";
import { assertTournamentManager } from "@/lib/auth/session";
import { slugify } from "@/lib/format";
import type {
  MatchStage,
  MatchStatus,
  RankingPolicy,
  SessionUser,
} from "@/types/domain";

/**
 * Atomically approves or rejects a bank verification application.
 * Approval creates the verified bank record and activates the representative's BANK_MANAGER account.
 */
export async function reviewBankApplicationTx(params: {
  applicationId: string;
  decision: "APPROVED" | "REJECTED";
  reviewNotes: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const appRes = await tx.query<{
      id: string;
      bank_name: string;
      short_name: string;
      bank_slug: string;
      license_number: string | null;
      city: string;
      website_url: string | null;
      description: string;
      applicant_name: string;
      applicant_email: string;
      applicant_phone: string;
      applicant_title: string;
      password_hash: string;
      status: string;
    }>("SELECT * FROM bank_applications WHERE id = $1 FOR UPDATE", [
      params.applicationId,
    ]);

    const app = appRes.rows[0];
    if (!app) {
      throw new HttpError("Bank application not found", 404);
    }
    if (app.status !== "PENDING") {
      throw new HttpError("Application has already been reviewed", 409);
    }

    if (params.decision === "REJECTED") {
      await tx.query(
        `UPDATE bank_applications
         SET status = 'REJECTED', review_notes = $2, reviewed_by = $3, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [app.id, params.reviewNotes, params.actor.id]
      );
      await writeAuditLog(
        {
          actorUserId: params.actor.id,
          actorRole: params.actor.role,
          action: "BANK_APPLICATION_REJECTED",
          entityType: "bank_application",
          entityId: app.id,
          before: { status: "PENDING" },
          after: { status: "REJECTED", reviewNotes: params.reviewNotes },
          ipAddress: params.ipAddress,
        },
        tx
      );
      return { status: "REJECTED" as const, bankId: null, userId: null };
    }

    // Check email uniqueness before creating manager account
    const existingUser = await tx.query<{ id: string }>(
      "SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1",
      [app.applicant_email]
    );
    if (existingUser.rows.length > 0) {
      throw new HttpError(
        "A user account with this applicant email already exists",
        409
      );
    }

    const roleRes = await tx.query<{ id: string }>(
      "SELECT id FROM roles WHERE code = 'BANK_MANAGER' LIMIT 1"
    );
    const managerRoleId = roleRes.rows[0]?.id;
    if (!managerRoleId) {
      throw new Error("BANK_MANAGER role missing in database");
    }

    // Ensure unique slug
    let slug = app.bank_slug || slugify(app.bank_name);
    const slugCheck = await tx.query<{ id: string }>(
      "SELECT id FROM banks WHERE slug = $1 LIMIT 1",
      [slug]
    );
    if (slugCheck.rows.length > 0) {
      slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    }

    const bankInsert = await tx.query<{ id: string }>(
      `INSERT INTO banks (
         name, short_name, slug, license_number, city, website_url,
         description_ru, description_uz, status, verified_at, verified_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7, 'VERIFIED', NOW(), $8)
       RETURNING id`,
      [
        app.bank_name,
        app.short_name,
        slug,
        app.license_number || null,
        app.city,
        app.website_url || null,
        app.description || "",
        params.actor.id,
      ]
    );
    const bankId = bankInsert.rows[0]!.id;

    const userInsert = await tx.query<{ id: string }>(
      `INSERT INTO users (
         email, password_hash, full_name, phone, job_title,
         role_id, bank_id, is_active, email_verified_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, NOW())
       RETURNING id`,
      [
        app.applicant_email.toLowerCase(),
        app.password_hash,
        app.applicant_name,
        app.applicant_phone,
        app.applicant_title,
        managerRoleId,
        bankId,
      ]
    );
    const userId = userInsert.rows[0]!.id;

    await tx.query(
      `UPDATE bank_applications
       SET status = 'APPROVED',
           review_notes = $2,
           reviewed_by = $3,
           reviewed_at = NOW(),
           approved_bank_id = $4,
           approved_user_id = $5,
           updated_at = NOW()
       WHERE id = $1`,
      [app.id, params.reviewNotes, params.actor.id, bankId, userId]
    );

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "BANK_APPLICATION_APPROVED",
        entityType: "bank",
        entityId: bankId,
        before: { applicationId: app.id, status: "PENDING" },
        after: {
          bankId,
          bankSlug: slug,
          managerUserId: userId,
          status: "VERIFIED",
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return { status: "APPROVED" as const, bankId, userId, bankSlug: slug };
  });
}

/**
 * Recomputes and persists group_memberships standings inside a transaction.
 */
async function syncGroupStandingsTx(tx: DbClient, groupId: string) {
  const [teamsRes, matchesRes] = await Promise.all([
    tx.query<{
      team_id: string;
      team_name: string;
      short_code: string;
      bank_id: string;
      bank_name: string;
      bank_slug: string;
      manual_tiebreak_rank: number | null;
    }>(
      `SELECT gm.team_id, tm.name AS team_name, tm.short_code,
              b.id AS bank_id, b.name AS bank_name, b.slug AS bank_slug,
              gm.manual_tiebreak_rank
       FROM group_memberships gm
       JOIN teams tm ON tm.id = gm.team_id
       JOIN banks b ON b.id = tm.bank_id
       WHERE gm.group_id = $1`,
      [groupId]
    ),
    tx.query<{
      id: string;
      home_team_id: string | null;
      away_team_id: string | null;
      status: MatchStatus;
      home_score: number | null;
      away_score: number | null;
      result_confirmed_at: string | null;
    }>(
      `SELECT id, home_team_id, away_team_id, status, home_score, away_score, result_confirmed_at
       FROM matches
       WHERE group_id = $1 AND stage = 'GROUP'`,
      [groupId]
    ),
  ]);

  const groupTeams: GroupTeamInput[] = teamsRes.rows.map((r) => ({
    teamId: r.team_id,
    teamName: r.team_name,
    shortCode: r.short_code,
    bankId: r.bank_id,
    bankName: r.bank_name,
    bankSlug: r.bank_slug,
    manualTiebreakRank: r.manual_tiebreak_rank,
  }));

  const groupMatches: GroupMatchInput[] = matchesRes.rows.map((m) => ({
    id: m.id,
    homeTeamId: m.home_team_id,
    awayTeamId: m.away_team_id,
    status: m.status,
    homeScore: m.home_score,
    awayScore: m.away_score,
    resultConfirmedAt: m.result_confirmed_at
      ? new Date(m.result_confirmed_at).toISOString()
      : null,
  }));

  const standings = computeGroupStandings(groupTeams, groupMatches);

  for (const row of standings) {
    await tx.query(
      `UPDATE group_memberships
       SET played = $3,
           won = $4,
           drawn = $5,
           lost = $6,
           goals_for = $7,
           goals_against = $8,
           goal_difference = $9,
           points = $10,
           updated_at = NOW()
       WHERE group_id = $1 AND team_id = $2`,
      [
        groupId,
        row.teamId,
        row.played,
        row.won,
        row.drawn,
        row.lost,
        row.goalsFor,
        row.goalsAgainst,
        row.goalDifference,
        row.points,
      ]
    );
  }

  return standings;
}

/**
 * Transactionally confirms a match result, recomputes group standings OR advances knockout bracket,
 * updates champion if Final is confirmed, and writes an immutable audit log entry.
 */
export async function confirmMatchResultTx(params: {
  matchId: string;
  homeScore: number;
  awayScore: number;
  homePenalties?: number | null;
  awayPenalties?: number | null;
  notes?: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{
      id: string;
      tournament_organizer_id: string | null;
    }>(
      `SELECT m.id, t.organizer_id AS tournament_organizer_id
       FROM matches m
       JOIN tournaments t ON t.id = m.tournament_id
       WHERE m.id = $1`,
      [params.matchId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Match not found", 404);
    }
    assertTournamentManager(params.actor, scope.tournament_organizer_id);

    const matchRes = await tx.query<{
      id: string;
      tournament_id: string;
      tournament_organizer_id: string | null;
      tournament_status: string;
      tournament_archived_at: string | null;
      group_id: string | null;
      stage: MatchStage;
      home_team_id: string | null;
      away_team_id: string | null;
      status: MatchStatus;
      home_score: number | null;
      away_score: number | null;
      home_penalties: number | null;
      away_penalties: number | null;
      winner_team_id: string | null;
      result_confirmed_at: string | null;
      next_match_id: string | null;
      next_match_slot: "HOME" | "AWAY" | null;
      loser_next_match_id: string | null;
      loser_next_match_slot: "HOME" | "AWAY" | null;
    }>(
      `SELECT m.*, t.organizer_id AS tournament_organizer_id,
              t.status AS tournament_status, t.archived_at AS tournament_archived_at
       FROM matches m
       JOIN tournaments t ON t.id = m.tournament_id
       WHERE m.id = $1
       FOR UPDATE OF m`,
      [params.matchId]
    );

    const match = matchRes.rows[0];
    if (!match) {
      throw new HttpError("Match not found", 404);
    }

    if (
      match.tournament_status === "COMPLETED" ||
      match.tournament_status === "CANCELLED"
    ) {
      throw new HttpError(
        "Cannot modify results of a completed or cancelled tournament",
        409
      );
    }
    if (match.tournament_archived_at !== null) {
      throw new HttpError(
        "Cannot modify results of an archived tournament until restored",
        409
      );
    }
    if (match.status === "CANCELLED") {
      throw new HttpError(
        "Cannot confirm result for a cancelled match; reschedule it first",
        409
      );
    }
    if (!match.home_team_id || !match.away_team_id) {
      throw new HttpError(
        "Both teams must be assigned before confirming a match result",
        400
      );
    }

    const rawHomePenalties = params.homePenalties ?? null;
    const rawAwayPenalties = params.awayPenalties ?? null;

    if (
      match.stage === "GROUP" &&
      (rawHomePenalties !== null || rawAwayPenalties !== null)
    ) {
      throw new HttpError(
        "Penalty shootout scores are only permitted in knockout stage matches",
        400
      );
    }

    // Clear stale shootout scores when a knockout match is decided in regulation time
    const homePenalties =
      match.stage !== "GROUP" && params.homeScore === params.awayScore
        ? rawHomePenalties
        : null;
    const awayPenalties =
      match.stage !== "GROUP" && params.homeScore === params.awayScore
        ? rawAwayPenalties
        : null;

    let winnerTeamId: string | null = null;
    let knockoutAdvance: ReturnType<typeof resolveKnockoutMatch> | null = null;

    if (match.stage === "GROUP") {
      if (params.homeScore > params.awayScore) {
        winnerTeamId = match.home_team_id;
      } else if (params.awayScore > params.homeScore) {
        winnerTeamId = match.away_team_id;
      }
    } else {
      try {
        knockoutAdvance = resolveKnockoutMatch({
          id: match.id,
          stage: match.stage,
          homeTeamId: match.home_team_id,
          awayTeamId: match.away_team_id,
          homeScore: params.homeScore,
          awayScore: params.awayScore,
          homePenalties,
          awayPenalties,
          nextMatchId: match.next_match_id,
          nextMatchSlot: match.next_match_slot,
          loserNextMatchId: match.loser_next_match_id,
          loserNextMatchSlot: match.loser_next_match_slot,
        });
      } catch (err) {
        throw new HttpError(
          err instanceof Error ? err.message : "Invalid knockout result",
          400
        );
      }
      winnerTeamId = knockoutAdvance.winnerTeamId;

      // Guard: amending a knockout winner/loser must NOT corrupt an already LIVE or FINISHED downstream match
      const winnerChanged =
        match.winner_team_id !== null && match.winner_team_id !== winnerTeamId;
      if (winnerChanged) {
        const downstreamIds = [
          match.next_match_id,
          match.loser_next_match_id,
        ].filter((id): id is string => Boolean(id));

        if (downstreamIds.length > 0) {
          const dsRes = await tx.query<{ id: string; status: MatchStatus }>(
            "SELECT id, status FROM matches WHERE id = ANY($1::uuid[]) FOR UPDATE",
            [downstreamIds]
          );
          const lockedDownstream = dsRes.rows.find(
            (r) => r.status === "LIVE" || r.status === "FINISHED"
          );
          if (lockedDownstream) {
            throw new HttpError(
              "Cannot change knockout winner because a downstream match has already started or finished",
              409
            );
          }
        }
      }
    }

    const isAmendment = match.result_confirmed_at !== null;
    const beforeSnapshot = {
      status: match.status,
      homeScore: match.home_score,
      awayScore: match.away_score,
      homePenalties: match.home_penalties,
      awayPenalties: match.away_penalties,
      winnerTeamId: match.winner_team_id,
    };

    await tx.query(
      `UPDATE matches
       SET status = 'FINISHED',
           home_score = $2,
           away_score = $3,
           home_penalties = $4,
           away_penalties = $5,
           winner_team_id = $6,
           result_confirmed_by = $7,
           result_confirmed_at = NOW(),
           notes = COALESCE($8, notes),
           updated_at = NOW()
       WHERE id = $1`,
      [
        match.id,
        params.homeScore,
        params.awayScore,
        homePenalties,
        awayPenalties,
        winnerTeamId,
        params.actor.id,
        params.notes || null,
      ]
    );

    if (match.stage === "GROUP" && match.group_id) {
      await syncGroupStandingsTx(tx, match.group_id);
    }

    if (knockoutAdvance?.winnerAdvance) {
      const col =
        knockoutAdvance.winnerAdvance.slot === "HOME"
          ? "home_team_id"
          : "away_team_id";
      await tx.query(
        `UPDATE matches SET ${col} = $2, updated_at = NOW() WHERE id = $1`,
        [
          knockoutAdvance.winnerAdvance.matchId,
          knockoutAdvance.winnerAdvance.teamId,
        ]
      );
    }

    if (knockoutAdvance?.loserAdvance) {
      const col =
        knockoutAdvance.loserAdvance.slot === "HOME"
          ? "home_team_id"
          : "away_team_id";
      await tx.query(
        `UPDATE matches SET ${col} = $2, updated_at = NOW() WHERE id = $1`,
        [
          knockoutAdvance.loserAdvance.matchId,
          knockoutAdvance.loserAdvance.teamId,
        ]
      );
    }

    if (match.stage === "FINAL" && winnerTeamId) {
      await tx.query(
        `UPDATE tournaments SET champion_team_id = $2, updated_at = NOW() WHERE id = $1`,
        [match.tournament_id, winnerTeamId]
      );
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: isAmendment
          ? "MATCH_RESULT_AMENDED"
          : "MATCH_RESULT_CONFIRMED",
        entityType: "match",
        entityId: match.id,
        before: beforeSnapshot,
        after: {
          status: "FINISHED",
          homeScore: params.homeScore,
          awayScore: params.awayScore,
          homePenalties,
          awayPenalties,
          winnerTeamId,
          advancedTo: knockoutAdvance?.winnerAdvance ?? null,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      matchId: match.id,
      winnerTeamId,
      advancedTo: knockoutAdvance?.winnerAdvance ?? null,
    };
  });
}

/**
 * Officially closes a tournament, validates all required matches are finished,
 * determines placements (1st, 2nd, 3rd, 4th, participants), and atomically awards
 * season bank ranking points using the tournament's immutable policy snapshot.
 */
export async function completeTournamentTx(params: {
  tournamentId: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ id: string; organizer_id: string | null }>(
      "SELECT id, organizer_id FROM tournaments WHERE id = $1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const trnRes = await tx.query<{
      id: string;
      season_id: string;
      sport_id: string;
      organizer_id: string | null;
      status: string;
      archived_at: string | null;
      format: string;
      ranking_policy_json: Partial<RankingPolicy> | null;
      champion_team_id: string | null;
    }>("SELECT * FROM tournaments WHERE id = $1 FOR UPDATE", [
      params.tournamentId,
    ]);

    const tournament = trnRes.rows[0];
    if (!tournament) {
      throw new HttpError("Tournament not found", 404);
    }

    if (tournament.status === "COMPLETED") {
      throw new HttpError("Tournament is already officially completed", 409);
    }
    if (tournament.status === "CANCELLED") {
      throw new HttpError("Cancelled tournament cannot be completed", 409);
    }
    if (tournament.archived_at !== null) {
      throw new HttpError(
        "Archived tournament cannot be completed until restored",
        409
      );
    }

    const matchesRes = await tx.query<{
      id: string;
      stage: MatchStage;
      status: MatchStatus;
      home_team_id: string | null;
      away_team_id: string | null;
      winner_team_id: string | null;
      result_confirmed_at: string | null;
    }>(
      `SELECT id, stage, status, home_team_id, away_team_id, winner_team_id, result_confirmed_at
       FROM matches
       WHERE tournament_id = $1`,
      [tournament.id]
    );

    if (matchesRes.rows.length === 0) {
      throw new HttpError(
        "Tournament has no scheduled matches to finalize",
        400
      );
    }

    const unfinished = matchesRes.rows.filter(
      (m) => m.status !== "CANCELLED" && (m.status !== "FINISHED" || !m.result_confirmed_at)
    );
    if (unfinished.length > 0) {
      throw new HttpError(
        `Cannot complete tournament: ${unfinished.length} match(es) are not confirmed finished`,
        400
      );
    }

    const confirmedFinished = matchesRes.rows.filter(
      (m) => m.status === "FINISHED" && m.result_confirmed_at !== null
    );
    if (confirmedFinished.length === 0) {
      throw new HttpError(
        "Cannot complete tournament: at least one confirmed finished match is required",
        400
      );
    }

    const entriesRes = await tx.query<{
      team_id: string;
      bank_id: string;
    }>(
      `SELECT team_id, bank_id
       FROM tournament_entries
       WHERE tournament_id = $1 AND status = 'APPROVED'`,
      [tournament.id]
    );

    if (entriesRes.rows.length === 0) {
      throw new HttpError("No approved participating teams in tournament", 400);
    }

    const teamToBank = new Map<string, string>();
    for (const entry of entriesRes.rows) {
      teamToBank.set(entry.team_id, entry.bank_id);
    }

    const placements: TournamentParticipantPlacement[] = [];
    const placedTeamIds = new Set<string>();

    const finalMatch = matchesRes.rows.find(
      (m) => m.stage === "FINAL" && m.status === "FINISHED"
    );
    const thirdPlaceMatch = matchesRes.rows.find(
      (m) => m.stage === "THIRD_PLACE" && m.status === "FINISHED"
    );
    const semifinalMatches = matchesRes.rows.filter(
      (m) => m.stage === "SEMIFINAL" && m.status === "FINISHED"
    );

    let championTeamId: string | null = null;

    if (finalMatch && finalMatch.winner_team_id) {
      const winnerId = finalMatch.winner_team_id;
      const runnerUpId =
        finalMatch.home_team_id === winnerId
          ? finalMatch.away_team_id
          : finalMatch.home_team_id;

      championTeamId = winnerId;

      if (teamToBank.has(winnerId)) {
        placements.push({
          teamId: winnerId,
          bankId: teamToBank.get(winnerId)!,
          placement: 1,
        });
        placedTeamIds.add(winnerId);
      }
      if (runnerUpId && teamToBank.has(runnerUpId)) {
        placements.push({
          teamId: runnerUpId,
          bankId: teamToBank.get(runnerUpId)!,
          placement: 2,
        });
        placedTeamIds.add(runnerUpId);
      }

      if (thirdPlaceMatch && thirdPlaceMatch.winner_team_id) {
        const thirdId = thirdPlaceMatch.winner_team_id;
        const fourthId =
          thirdPlaceMatch.home_team_id === thirdId
            ? thirdPlaceMatch.away_team_id
            : thirdPlaceMatch.home_team_id;
        if (teamToBank.has(thirdId) && !placedTeamIds.has(thirdId)) {
          placements.push({
            teamId: thirdId,
            bankId: teamToBank.get(thirdId)!,
            placement: 3,
          });
          placedTeamIds.add(thirdId);
        }
        if (fourthId && teamToBank.has(fourthId) && !placedTeamIds.has(fourthId)) {
          placements.push({
            teamId: fourthId,
            bankId: teamToBank.get(fourthId)!,
            placement: 4,
          });
          placedTeamIds.add(fourthId);
        }
      } else if (semifinalMatches.length > 0) {
        // Without a dedicated 3rd-place playoff match, semifinal losers tie fairly at 3rd place
        for (const sf of semifinalMatches) {
          const loserId =
            sf.home_team_id === sf.winner_team_id
              ? sf.away_team_id
              : sf.home_team_id;
          if (loserId && teamToBank.has(loserId) && !placedTeamIds.has(loserId)) {
            placements.push({
              teamId: loserId,
              bankId: teamToBank.get(loserId)!,
              placement: 3,
            });
            placedTeamIds.add(loserId);
          }
        }
      }
    } else if (tournament.format === "LEAGUE") {
      // Derive final placements directly from league group standings
      const groupRes = await tx.query<{ id: string }>(
        `SELECT id FROM tournament_groups WHERE tournament_id = $1 ORDER BY display_order ASC LIMIT 1`,
        [tournament.id]
      );
      const primaryGroupId = groupRes.rows[0]?.id;
      if (!primaryGroupId) {
        throw new HttpError("League tournament has no standings group", 400);
      }
      const standings = await syncGroupStandingsTx(tx, primaryGroupId);
      if (standings.some((s) => s.needsOrganizerTiebreak)) {
        throw new HttpError(
          "Resolve group tie-breakers before completing the tournament",
          409
        );
      }
      standings.forEach((row, index) => {
        if (index === 0) championTeamId = row.teamId;
        if (teamToBank.has(row.teamId)) {
          placements.push({
            teamId: row.teamId,
            bankId: teamToBank.get(row.teamId)!,
            placement: index + 1,
          });
          placedTeamIds.add(row.teamId);
        }
      });
    } else {
      throw new HttpError(
        "A confirmed FINAL match is required to complete this tournament",
        400
      );
    }

    // Remaining participating teams receive participant placement (>= 5)
    let nextParticipantPlacement = Math.max(5, placements.length + 1);
    for (const entry of entriesRes.rows) {
      if (placedTeamIds.has(entry.team_id)) continue;
      placements.push({
        teamId: entry.team_id,
        bankId: entry.bank_id,
        placement: nextParticipantPlacement,
      });
      placedTeamIds.add(entry.team_id);
      nextParticipantPlacement += 1;
    }

    const policy = normalizeRankingPolicy(tournament.ranking_policy_json);
    const awards = computeTournamentRankingAwards(placements, policy);

    for (const award of awards) {
      await tx.query(
        `INSERT INTO ranking_awards (
           season_id, tournament_id, sport_id, bank_id, team_id,
           placement, points_awarded, policy_snapshot_json, awarded_by
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
         ON CONFLICT (tournament_id, bank_id) DO NOTHING`,
        [
          tournament.season_id,
          tournament.id,
          tournament.sport_id,
          award.bankId,
          award.teamId,
          award.placement,
          award.pointsAwarded,
          JSON.stringify(award.policySnapshot),
          params.actor.id,
        ]
      );
    }

    await tx.query(
      `UPDATE tournaments
       SET status = 'COMPLETED',
           champion_team_id = COALESCE($2, champion_team_id),
           completed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [tournament.id, championTeamId]
    );

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_COMPLETED_AND_RANKED",
        entityType: "tournament",
        entityId: tournament.id,
        before: { status: tournament.status },
        after: {
          status: "COMPLETED",
          championTeamId,
          awardsCount: awards.length,
          policySnapshot: policy,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      tournamentId: tournament.id,
      championTeamId,
      awards,
    };
  });
}

export async function updateManualTiebreakTx(params: {
  tournamentId: string;
  groupId: string;
  orderedTeamIds: string[];
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) throw new HttpError("Tournament not found", 404);
    assertTournamentManager(params.actor, scope.organizer_id);

    const trnRes = await tx.query<{
      organizer_id: string | null;
      status: string;
      archived_at: string | null;
    }>(
      "SELECT organizer_id, status, archived_at FROM tournaments WHERE id = $1 FOR UPDATE",
      [params.tournamentId]
    );
    const trn = trnRes.rows[0];
    if (!trn) throw new HttpError("Tournament not found", 404);
    if (trn.status === "COMPLETED" || trn.status === "CANCELLED") {
      throw new HttpError(
        "Cannot update tie-breakers for a closed tournament",
        409
      );
    }
    if (trn.archived_at !== null) {
      throw new HttpError(
        "Cannot update tie-breakers for an archived tournament until restored",
        409
      );
    }

    const groupRes = await tx.query<{ id: string }>(
      "SELECT id FROM tournament_groups WHERE id = $1 AND tournament_id = $2 LIMIT 1",
      [params.groupId, params.tournamentId]
    );
    if (groupRes.rows.length === 0) {
      throw new HttpError("Group does not belong to this tournament", 400);
    }

    for (let i = 0; i < params.orderedTeamIds.length; i += 1) {
      await tx.query(
        `UPDATE group_memberships
         SET manual_tiebreak_rank = $3, updated_at = NOW()
         WHERE group_id = $1 AND team_id = $2 AND tournament_id = $4`,
        [params.groupId, params.orderedTeamIds[i], i + 1, params.tournamentId]
      );
    }

    const updatedStandings = await syncGroupStandingsTx(tx, params.groupId);

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "GROUP_TIEBREAK_RESOLVED",
        entityType: "tournament_group",
        entityId: params.groupId,
        after: { orderedTeamIds: params.orderedTeamIds },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return updatedStandings;
  });
}

/**
 * Safely hard-deletes a clean DRAFT tournament ONLY when it has zero entries,
 * zero matches, zero ranking awards, is not archived, and is in UPCOMING/REGISTRATION_OPEN state.
 * Active, completed, or dependency-bearing tournaments are strictly blocked with a clear 409 explanation.
 */
export async function deleteDraftTournamentTx(params: {
  tournamentId: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const trnRes = await tx.query<{
      id: string;
      name: string;
      slug: string;
      status: string;
      format: string;
      organizer_id: string | null;
      archived_at: string | null;
    }>(
      `SELECT id, name, slug, status, format, organizer_id, archived_at
       FROM tournaments
       WHERE id = $1
       FOR UPDATE`,
      [params.tournamentId]
    );
    const trn = trnRes.rows[0];
    if (!trn) {
      throw new HttpError("Tournament not found", 404);
    }

    if (trn.status === "COMPLETED") {
      throw new HttpError(
        "Completed tournaments preserve match history, final scores, and rankings and cannot be deleted. Use Archive instead.",
        409
      );
    }
    if (trn.archived_at !== null) {
      throw new HttpError(
        "Archived tournaments cannot be permanently deleted.",
        409
      );
    }
    if (trn.status !== "UPCOMING" && trn.status !== "REGISTRATION_OPEN") {
      throw new HttpError(
        `Only draft tournaments (UPCOMING or REGISTRATION_OPEN) without historical dependencies can be deleted (current status: ${trn.status}). Cancel or archive this tournament instead.`,
        409
      );
    }

    const depRes = await tx.query<{
      entries_count: string;
      matches_count: string;
      awards_count: string;
    }>(
      `SELECT
         (SELECT COUNT(*)::text FROM tournament_entries WHERE tournament_id = $1) AS entries_count,
         (SELECT COUNT(*)::text FROM matches WHERE tournament_id = $1) AS matches_count,
         (SELECT COUNT(*)::text FROM ranking_awards WHERE tournament_id = $1) AS awards_count`,
      [trn.id]
    );
    const entriesCount = Number(depRes.rows[0]?.entries_count ?? 0);
    const matchesCount = Number(depRes.rows[0]?.matches_count ?? 0);
    const awardsCount = Number(depRes.rows[0]?.awards_count ?? 0);

    if (entriesCount > 0 || matchesCount > 0 || awardsCount > 0) {
      throw new HttpError(
        `Draft tournament cannot be deleted because it has existing records (${entriesCount} entries, ${matchesCount} matches, ${awardsCount} awards). Cancel or archive it instead.`,
        409
      );
    }

    const deleted = await tx.query<{ id: string }>(
      "DELETE FROM tournaments WHERE id = $1 RETURNING id",
      [trn.id]
    );
    if (deleted.rows.length === 0) {
      throw new HttpError("Tournament not found", 404);
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_DELETED",
        entityType: "tournament",
        entityId: trn.id,
        before: {
          name: trn.name,
          slug: trn.slug,
          status: trn.status,
          format: trn.format,
        },
        after: { deleted: true },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return { deletedId: trn.id, name: trn.name };
  });
}

/**
 * Safely cancels, archives, or restores a tournament while preserving completed match
 * history, final scores, bank ranking awards, and append-only audit trails.
 */
export async function transitionTournamentLifecycleTx(params: {
  tournamentId: string;
  action: "CANCEL" | "ARCHIVE" | "RESTORE";
  reason?: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const trnRes = await tx.query<{
      id: string;
      name: string;
      status: string;
      archived_at: string | null;
      archive_reason: string | null;
    }>(
      `SELECT id, name, status, archived_at, archive_reason
       FROM tournaments
       WHERE id = $1
       FOR UPDATE`,
      [params.tournamentId]
    );
    const trn = trnRes.rows[0];
    if (!trn) {
      throw new HttpError("Tournament not found", 404);
    }

    const cleanReason = params.reason?.trim() || null;

    if (params.action === "CANCEL") {
      if (trn.status === "COMPLETED") {
        throw new HttpError(
          "Completed tournaments preserve final scores and rankings and cannot be cancelled. Use Archive instead.",
          409
        );
      }
      if (trn.archived_at !== null) {
        throw new HttpError(
          "Restore the archived tournament before cancelling it.",
          409
        );
      }
      if (trn.status === "CANCELLED") {
        throw new HttpError("Tournament is already cancelled", 409);
      }

      await tx.query(
        `UPDATE tournaments
         SET status = 'CANCELLED', updated_at = NOW()
         WHERE id = $1`,
        [trn.id]
      );

      // Cancel only unplayed matches; preserve any FINISHED match scores intact
      const cancelledMatchesRes = await tx.query<{ id: string }>(
        `UPDATE matches
         SET status = 'CANCELLED', updated_at = NOW()
         WHERE tournament_id = $1 AND status IN ('SCHEDULED', 'POSTPONED')
         RETURNING id`,
        [trn.id]
      );

      await writeAuditLog(
        {
          actorUserId: params.actor.id,
          actorRole: params.actor.role,
          action: "TOURNAMENT_CANCELLED",
          entityType: "tournament",
          entityId: trn.id,
          before: { status: trn.status },
          after: {
            status: "CANCELLED",
            reason: cleanReason,
            cancelledUnplayedMatches: cancelledMatchesRes.rows.length,
          },
          ipAddress: params.ipAddress,
        },
        tx
      );

      return {
        id: trn.id,
        status: "CANCELLED",
        archivedAt: null as string | null,
        cancelledUnplayedMatches: cancelledMatchesRes.rows.length,
      };
    }

    if (params.action === "ARCHIVE") {
      if (trn.archived_at !== null) {
        throw new HttpError("Tournament is already archived", 409);
      }

      const archivedRes = await tx.query<{ archived_at: string }>(
        `UPDATE tournaments
         SET archived_at = NOW(),
             archived_by = $2,
             archive_reason = $3,
             updated_at = NOW()
         WHERE id = $1
         RETURNING archived_at`,
        [trn.id, params.actor.id, cleanReason]
      );

      const archivedAt = new Date(
        archivedRes.rows[0]!.archived_at
      ).toISOString();

      await writeAuditLog(
        {
          actorUserId: params.actor.id,
          actorRole: params.actor.role,
          action: "TOURNAMENT_ARCHIVED",
          entityType: "tournament",
          entityId: trn.id,
          before: { status: trn.status, archivedAt: null },
          after: {
            status: trn.status,
            archivedAt,
            reason: cleanReason,
          },
          ipAddress: params.ipAddress,
        },
        tx
      );

      return { id: trn.id, status: trn.status, archivedAt };
    }

    // RESTORE
    if (trn.archived_at === null) {
      throw new HttpError("Tournament is not archived", 409);
    }

    await tx.query(
      `UPDATE tournaments
       SET archived_at = NULL,
           archived_by = NULL,
           archive_reason = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [trn.id]
    );

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_RESTORED",
        entityType: "tournament",
        entityId: trn.id,
        before: {
          status: trn.status,
          archivedAt: trn.archived_at,
          reason: trn.archive_reason,
        },
        after: { status: trn.status, archivedAt: null },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return { id: trn.id, status: trn.status, archivedAt: null as string | null };
  });
}

/**
 * Removes a team entry and its tournament-scoped roster/group assignment from a single
 * tournament WITHOUT deleting or altering the bank, global team, or global active squad.
 * Blocked if the tournament is closed/archived or if the team has non-cancelled matches,
 * recorded match events, or ranking awards in this tournament.
 */
export async function removeTeamFromTournamentTx(params: {
  tournamentId: string;
  entryId: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const entryRes = await tx.query<{
      id: string;
      tournament_id: string;
      team_id: string;
      bank_id: string;
      status: string;
      tournament_status: string;
      tournament_archived_at: string | null;
    }>(
      `SELECT te.id, te.tournament_id, te.team_id, te.bank_id, te.status,
              t.status AS tournament_status, t.archived_at AS tournament_archived_at
       FROM tournament_entries te
       JOIN tournaments t ON t.id = te.tournament_id
       WHERE te.id = $1 AND te.tournament_id = $2
       FOR UPDATE OF te`,
      [params.entryId, params.tournamentId]
    );
    const entry = entryRes.rows[0];
    if (!entry) {
      throw new HttpError("Tournament entry not found", 404);
    }

    if (
      entry.tournament_status === "COMPLETED" ||
      entry.tournament_status === "CANCELLED" ||
      entry.tournament_archived_at !== null
    ) {
      throw new HttpError(
        "Cannot remove teams from a completed, cancelled, or archived tournament.",
        409
      );
    }

    const blockersRes = await tx.query<{
      active_matches: string;
      event_count: string;
      award_count: string;
    }>(
      `SELECT
         (SELECT COUNT(*)::text FROM matches m
          WHERE m.tournament_id = $1
            AND m.status <> 'CANCELLED'
            AND (m.home_team_id = $2 OR m.away_team_id = $2)) AS active_matches,
         (SELECT COUNT(*)::text FROM match_events me
          JOIN matches m ON m.id = me.match_id
          WHERE m.tournament_id = $1 AND me.team_id = $2) AS event_count,
         (SELECT COUNT(*)::text FROM ranking_awards ra
          WHERE ra.tournament_id = $1 AND (ra.team_id = $2 OR ra.bank_id = $3)) AS award_count`,
      [params.tournamentId, entry.team_id, entry.bank_id]
    );
    const activeMatches = Number(blockersRes.rows[0]?.active_matches ?? 0);
    const eventCount = Number(blockersRes.rows[0]?.event_count ?? 0);
    const awardCount = Number(blockersRes.rows[0]?.award_count ?? 0);

    if (activeMatches > 0 || eventCount > 0 || awardCount > 0) {
      throw new HttpError(
        "Cannot remove team from tournament because it has scheduled, live, or finished matches or recorded historical results. Cancel unplayed matches first or preserve completed history.",
        409
      );
    }

    await tx.query(
      "DELETE FROM group_memberships WHERE tournament_id = $1 AND team_id = $2",
      [params.tournamentId, entry.team_id]
    );

    const removedRosterRes = await tx.query<{ id: string }>(
      `DELETE FROM team_rosters
       WHERE tournament_id = $1 AND team_id = $2
       RETURNING id`,
      [params.tournamentId, entry.team_id]
    );

    const deletedEntry = await tx.query<{ id: string }>(
      `DELETE FROM tournament_entries
       WHERE id = $1 AND tournament_id = $2
       RETURNING id`,
      [entry.id, params.tournamentId]
    );
    if (deletedEntry.rows.length === 0) {
      throw new HttpError("Tournament entry not found", 404);
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_TEAM_REMOVED",
        entityType: "tournament_entry",
        entityId: entry.id,
        before: {
          tournamentId: params.tournamentId,
          teamId: entry.team_id,
          bankId: entry.bank_id,
          status: entry.status,
          removedTournamentRosterRows: removedRosterRes.rows.length,
        },
        after: { removedFromTournament: true, globalTeamPreserved: true },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      removedEntryId: entry.id,
      teamId: entry.team_id,
      removedRosterCount: removedRosterRes.rows.length,
    };
  });
}

/**
 * Removes a single participant (player) from a team's tournament-scoped roster WITHOUT
 * deleting or altering the bank's global player record or active team squad.
 * Blocked when:
 *  - tournament is COMPLETED, CANCELLED, or archived
 *  - team already has LIVE or FINISHED matches (confirmed historical roster lock)
 *  - player already has recorded match_events in this tournament
 *  - removing the player would reduce the roster below tournament min_roster_size
 */
export async function removeParticipantFromTournamentTx(params: {
  tournamentId: string;
  entryId: string;
  playerId: string;
  actor: SessionUser;
  ipAddress?: string | null;
}) {
  return withTenantTransaction(params.actor, async (tx) => {
    const scopeRes = await tx.query<{ organizer_id: string | null }>(
      "SELECT organizer_id FROM tournaments WHERE id = $1 LIMIT 1",
      [params.tournamentId]
    );
    const scope = scopeRes.rows[0];
    if (!scope) {
      throw new HttpError("Tournament not found", 404);
    }
    assertTournamentManager(params.actor, scope.organizer_id);

    const entryRes = await tx.query<{
      id: string;
      team_id: string;
      bank_id: string;
      status: string;
      tournament_status: string;
      tournament_archived_at: string | null;
      min_roster_size: number;
    }>(
      `SELECT te.id, te.team_id, te.bank_id, te.status,
              t.status AS tournament_status,
              t.archived_at AS tournament_archived_at,
              t.min_roster_size
       FROM tournament_entries te
       JOIN tournaments t ON t.id = te.tournament_id
       WHERE te.id = $1 AND te.tournament_id = $2
       FOR UPDATE OF te`,
      [params.entryId, params.tournamentId]
    );
    const entry = entryRes.rows[0];
    if (!entry) {
      throw new HttpError("Tournament entry not found", 404);
    }

    if (
      entry.tournament_status === "COMPLETED" ||
      entry.tournament_status === "CANCELLED" ||
      entry.tournament_archived_at !== null
    ) {
      throw new HttpError(
        "Historical rosters of completed, cancelled, or archived tournaments cannot be modified.",
        409
      );
    }
    if (entry.status === "REJECTED" || entry.status === "WITHDRAWN") {
      throw new HttpError(
        `Cannot modify roster of a ${entry.status} tournament entry.`,
        409
      );
    }

    // Confirmed historical roster lock: once team starts or completes any match in this tournament
    const lockedMatchesRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM matches
       WHERE tournament_id = $1
         AND status IN ('LIVE', 'FINISHED')
         AND (home_team_id = $2 OR away_team_id = $2)`,
      [params.tournamentId, entry.team_id]
    );
    if (Number(lockedMatchesRes.rows[0]?.cnt ?? 0) > 0) {
      throw new HttpError(
        "Cannot modify confirmed tournament roster after the team has started or completed matches.",
        409
      );
    }

    const playerEventsRes = await tx.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM match_events me
       JOIN matches m ON m.id = me.match_id
       WHERE m.tournament_id = $1 AND me.player_id = $2`,
      [params.tournamentId, params.playerId]
    );
    if (Number(playerEventsRes.rows[0]?.cnt ?? 0) > 0) {
      throw new HttpError(
        "Cannot remove participant who has recorded match events in this tournament.",
        409
      );
    }

    const rosterRowsRes = await tx.query<{ id: string; player_id: string }>(
      `SELECT id, player_id
       FROM team_rosters
       WHERE tournament_id = $1 AND team_id = $2 AND status = 'ACTIVE'`,
      [params.tournamentId, entry.team_id]
    );
    const targetRow = rosterRowsRes.rows.find(
      (r) => r.player_id === params.playerId
    );
    if (!targetRow) {
      throw new HttpError("Participant not found in tournament roster", 404);
    }

    const remainingCount = rosterRowsRes.rows.length - 1;
    if (remainingCount < entry.min_roster_size) {
      throw new HttpError(
        `Cannot remove participant: remaining roster (${remainingCount}) would fall below tournament minimum (${entry.min_roster_size}). Remove the entire team entry if it cannot meet minimum squad rules.`,
        409
      );
    }

    const deletedRow = await tx.query<{ id: string }>(
      `DELETE FROM team_rosters
       WHERE id = $1 AND tournament_id = $2 AND team_id = $3 AND player_id = $4
       RETURNING id`,
      [targetRow.id, params.tournamentId, entry.team_id, params.playerId]
    );
    if (deletedRow.rows.length === 0) {
      throw new HttpError("Participant not found in tournament roster", 404);
    }

    await writeAuditLog(
      {
        actorUserId: params.actor.id,
        actorRole: params.actor.role,
        action: "TOURNAMENT_PARTICIPANT_REMOVED",
        entityType: "team_roster",
        entityId: targetRow.id,
        before: {
          tournamentId: params.tournamentId,
          entryId: entry.id,
          teamId: entry.team_id,
          playerId: params.playerId,
        },
        after: {
          removedFromTournamentRoster: true,
          remainingRosterCount: remainingCount,
          globalPlayerPreserved: true,
        },
        ipAddress: params.ipAddress,
      },
      tx
    );

    return {
      removedPlayerId: params.playerId,
      remainingRosterCount: remainingCount,
    };
  });
}
