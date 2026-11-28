import { NextResponse } from "next/server";
import { listDisciplines } from "@/lib/db/queries";
import { handleApiError, HttpError } from "@/lib/http";
import type { DisciplineCategory } from "@/types/domain";

const VALID_CATEGORIES = new Set<DisciplineCategory>(["SPORTS", "ACADEMICS"]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawCategory = searchParams.get("category")?.trim().toUpperCase();
    let category: DisciplineCategory | undefined;
    if (rawCategory && rawCategory !== "ALL") {
      if (!VALID_CATEGORIES.has(rawCategory as DisciplineCategory)) {
        throw new HttpError(
          "Invalid category parameter. Expected SPORTS or ACADEMICS",
          400
        );
      }
      category = rawCategory as DisciplineCategory;
    }

    const includeInactive = searchParams.get("includeInactive") === "true";
    const data = await listDisciplines({
      category,
      onlyActive: !includeInactive,
    });

    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error);
  }
}
