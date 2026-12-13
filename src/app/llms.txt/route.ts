import { getMarraRankings, listStandaloneMatches } from "@/lib/db/queries";
import { absoluteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * /llms.txt — a plain summary of MARRA for AI assistants and answer engines
 * (https://llmstxt.org). Facts only: what the league is, how the M-rating is
 * computed (same rules as the rankings page), the current university table and
 * recent results straight from the database.
 */
export async function GET() {
  const lines: string[] = [
    "# MARRA",
    "",
    "> MARRA (marraapp.uz) is a league of universities, companies and schools in Uzbekistan: sports tournaments and academic olympiads with one season rating, the M-rating. The name means \"finish line\". The site is in Russian (default) and Uzbek (add ?lang=uz to any URL).",
    "",
    "## Divisions",
    "",
    "- University division: active. Universities of Uzbekistan play rated football matches; for now their rating is sports only (olympiads will be added later).",
    "- Corporate division: banks and large companies, turnkey tournaments by application.",
    "- School division: active, by application. Schools play matches and olympiads in their own division with their own rating.",
    "",
    "## How the M-rating works",
    "",
    "- Universities, companies and banks: 100% sports. Schools: 50% sports + 50% olympiads.",
    "- 60% of the weight is the average M-rating of the organization's active disciplines (quality) and 40% is the share of the disciplines played this season that it takes part in (breadth).",
    "- Every new discipline starts at 2000 M; a discipline rating never falls below 1000 M. The overall M-rating is a weighted score, so it can be lower.",
    "- Rated matches: a win is worth about +300 M (up to +375 against a stronger side, down to +125 against a weaker one), a draw about +80 M, a loss about -150 M (more against a weaker side). Gains shrink above 4000, 7000 and 9000 M; losses never do. No goal bonuses. In friendly matches (challenges) a repeat match between the same two opponents counts only after both have played 2 rated matches against other organizations; MARRA tournament matches always count.",
    "- A tournament played for match points adds a placement bonus at the end: champion +600 M, runner-up +400, third +250, every other participant +100.",
    "- Between academic years everyone loses the same 15% of their points above 2000 M.",
    "- Qualification matches never change the rating. A sport counts toward the overall rating after its first rated match; for schools, an olympiad discipline after its first completed olympiad.",
    "- Tiers: Bronze, Silver, Gold, Platinum, Diamond, Legend.",
    "",
  ];

  try {
    const [rankings, matches] = await Promise.all([
      getMarraRankings({ mode: "overall", orgType: "UNIVERSITY" }),
      listStandaloneMatches({ limit: 20 }),
    ]);

    const ranked = rankings.rankings;
    if (ranked.length > 0) {
      lines.push(
        `## University rankings${rankings.season ? ` (${rankings.season.name})` : ""}`,
        ""
      );
      for (const entry of ranked.slice(0, 20)) {
        const score =
          "overallScore" in entry ? entry.overallScore : entry.ratingM;
        lines.push(
          `${entry.rank}. [${entry.organizationName}](${absoluteUrl(`/organizations/${entry.organizationSlug}`)}) (${entry.shortName}) — ${score} M`
        );
      }
      lines.push("");
    }

    const finished = matches.filter(
      (m) =>
        m.status === "FINISHED" && m.homeScore !== null && m.awayScore !== null
    );
    if (finished.length > 0) {
      lines.push("## Recent results", "");
      for (const m of finished.slice(0, 10)) {
        const date = m.scheduledAt ? m.scheduledAt.slice(0, 10) : "";
        lines.push(
          `- ${date} ${m.disciplineNameRu}: [${m.homeTeamName} ${m.homeScore}:${m.awayScore} ${m.awayTeamName}](${absoluteUrl(`/matches/${m.id}`)})`
        );
      }
      lines.push("");
    }
  } catch {
    // The static part above is still useful if the database is unreachable.
  }

  lines.push(
    "## Pages",
    "",
    `- [Rankings](${absoluteUrl("/rankings")}): university and corporate tables, rules of the M-rating`,
    `- [Tournaments](${absoluteUrl("/tournaments")}): tournaments and olympiads, schedule and results`,
    `- [Organizations](${absoluteUrl("/organizations")}): participating universities and companies`,
    `- [For organizations](${absoluteUrl("/for-organizations")}): how universities and companies join`,
    ""
  );

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600",
    },
  });
}
