import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { reviewBankApplicationTx } from "@/lib/db/tournament-ops";
import { getClientIp } from "@/lib/security/rate-limit";
import { reviewBankApplicationSchema } from "@/lib/validation/schemas";
import {
  assertSameOrigin,
  handleApiError,
  readBoundedJson,
} from "@/lib/http";
import { notifyApplicationReviewed } from "@/lib/notifications/events";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    assertSameOrigin(request);
    const actor = await requireRole(["SUPER_ADMIN"]);
    const { id } = await context.params;
    const input = reviewBankApplicationSchema.parse(
      await readBoundedJson(request)
    );

    const result = await reviewBankApplicationTx({
      applicationId: id,
      decision: input.decision,
      reviewNotes: input.reviewNotes ?? "",
      actor,
      ipAddress: getClientIp(request),
    });

    // APPROVED -> SMS only (the applicant set a password when submitting).
    // REJECTED -> Email + SMS. Always non-blocking after the business commit.
    notifyApplicationReviewed({
      decision: input.decision,
      organizationName: result.organizationName,
      applicantName: result.applicantName,
      applicantEmail: result.applicantEmail,
      applicantPhone: result.applicantPhone,
      reviewNotes: result.reviewNotes,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
