export type ErrorCode =
  | "unauthenticated" | "forbidden" | "not_found" | "invalid_input" | "rate_limited" | "account_restricted" | "account_suspended"
  | "email_unverified" | "invalid_credentials" | "email_in_use" | "wrong_password" | "link_expired"
  | "slot_unavailable" | "slot_taken" | "own_profile" | "invalid_transition" | "blocked" | "mentor_unavailable" | "too_many_requests_open"
  | "payment_unavailable" | "payment_failed" | "currency_unsupported" | "refund_failed"
  | "profile_incomplete" | "already_reviewed" | "not_reviewable" | "already_pending"
  | "file_type" | "file_size" | "nothing_to_pay" | "payout_details_missing" | "has_live_bookings"
  | "reason_required" | "dispute_window_closed" | "too_early" | "in_use" | "nothing_changed" | "already_paid_out" | "payout_unconfirmed" | "contact_sharing" | "attachments_closed" | "room_closed" | "meeting_host" | "unexpected";

export class AppError extends Error {
  constructor(public code: ErrorCode, public detail?: Record<string, unknown>) {
    super(code);
    this.name = "AppError";
  }
}

/** Postgres error code, whether or not the driver error is wrapped. */
export function pgCode(e: unknown): string | undefined {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.cause?.code ?? err?.code;
}
