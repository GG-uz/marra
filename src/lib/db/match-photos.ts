/**
 * SQL condition: photos of this match must not be shown. True when a school in
 * the match has not allowed them (or withdrew its consent). An organization the
 * reader cannot see (e.g. suspended) counts as "not allowed": its consent is
 * unknown here, and pupils may be on the photo.
 */
export function matchPhotosBlockedSql(matchId: string): string {
  return `EXISTS (
    SELECT 1
    FROM matches pm
    CROSS JOIN LATERAL (VALUES (pm.home_team_id), (pm.away_team_id)) AS side(team_id)
    LEFT JOIN teams pt ON pt.id = side.team_id
    LEFT JOIN organizations po ON po.id = pt.organization_id
    WHERE pm.id = ${matchId}
      AND side.team_id IS NOT NULL
      AND (po.id IS NULL OR (po.type = 'SCHOOL' AND po.match_photos_consent_at IS NULL))
  )`;
}
