import { sql } from "drizzle-orm";
import {
  boolean, check, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, smallint, text, timestamp,
  unique, uniqueIndex, uuid, type AnyPgColumn,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date());
type Localized = Record<string, string>;

/* ---------- Accounts (the first four tables are managed by Better Auth) ---------- */

export const userStatus = pgEnum("user_status", ["active", "restricted", "suspended", "deletion_pending", "deleted"]);
export const roleName = pgEnum("role_name", ["seeker", "mentor", "admin"]);

export const users = pgTable("users", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  status: userStatus("status").notNull().default("active"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("users_status_idx").on(t.status), index("users_created_idx").on(t.createdAt)]);

export const sessions = pgTable("sessions", {
  id: id(),
  expiresAt: ts("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const accounts = pgTable("accounts", {
  id: id(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("accounts_user_idx").on(t.userId)]);

export const verifications = pgTable("verifications", {
  id: id(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("verifications_identifier_idx").on(t.identifier)]);

export const userRoles = pgTable("user_roles", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: roleName("role").notNull(),
  grantedAt: ts("granted_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.role] })]);

export const profiles = pgTable("profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  locale: text("locale").notNull().default("en"),
  timezone: text("timezone").notNull().default("UTC"),
  country: text("country"),
  avatarFileId: uuid("avatar_file_id").references((): AnyPgColumn => files.id, { onDelete: "set null" }),
  emailNotifications: boolean("email_notifications").notNull().default(true),
  reminderNotifications: boolean("reminder_notifications").notNull().default(true),
  onboardedAt: ts("onboarded_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const seekerPreferences = pgTable("seeker_preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  categoryIds: uuid("category_ids").array().notNull().default(sql`'{}'::uuid[]`),
  languages: text("languages").array().notNull().default(sql`'{}'::text[]`),
  goal: text("goal"),
  budgetMinor: integer("budget_minor"),
  currency: text("currency"),
  updatedAt: updatedAt(),
});

export const consentRecords = pgTable("consent_records", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // terms, privacy, mentor_terms, ai_processing, product_email
  granted: boolean("granted").notNull(),
  version: text("version").notNull(),
  createdAt: createdAt(),
}, (t) => [index("consent_user_kind_idx").on(t.userId, t.kind, t.createdAt)]);

/* ---------- Files ---------- */

export const filePurpose = pgEnum("file_purpose", ["avatar", "evidence", "message"]);
export const files = pgTable("files", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  purpose: filePurpose("purpose").notNull(),
  storageKey: text("storage_key").notNull().unique(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  createdAt: createdAt(),
}, (t) => [index("files_owner_idx").on(t.ownerId)]);

/* ---------- Expertise ---------- */

export const expertiseCategories = pgTable("expertise_categories", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: jsonb("name").$type<Localized>().notNull(),
  description: jsonb("description").$type<Localized>().notNull(),
  keywords: text("keywords").array().notNull().default(sql`'{}'::text[]`),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const skills = pgTable("skills", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const applicationStatus = pgEnum("application_status", ["draft", "submitted", "approved", "rejected"]);

export const mentorProfiles = pgTable("mentor_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  headline: text("headline").notNull().default(""),
  bio: text("bio").notNull().default(""),
  languages: text("languages").array().notNull().default(sql`'{}'::text[]`),
  yearsExperience: integer("years_experience"),
  priceMinor: integer("price_minor"),
  currency: text("currency").notNull().default("XOF"),
  sessionMinutes: integer("session_minutes").notNull().default(60),
  meetingUrl: text("meeting_url"),
  minNoticeHours: integer("min_notice_hours").notNull().default(12),
  applicationStatus: applicationStatus("application_status").notNull().default("draft"),
  applicationNote: text("application_note"),
  submittedAt: ts("submitted_at"),
  approvedAt: ts("approved_at"),
  published: boolean("published").notNull().default(false),
  verifiedAt: ts("verified_at"),
  ratingAvg100: integer("rating_avg_100").notNull().default(0),
  ratingCount: integer("rating_count").notNull().default(0),
  sessionsCompleted: integer("sessions_completed").notNull().default(0),
  searchText: text("search_text").notNull().default(""),
  payoutMethod: text("payout_method"),
  payoutDetailsEnc: text("payout_details_enc"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("mentor_listed_idx").on(t.published, t.applicationStatus),
  index("mentor_price_idx").on(t.currency, t.priceMinor),
  index("mentor_search_trgm_idx").using("gin", sql`${t.searchText} gin_trgm_ops`),
  check("mentor_price_nonneg", sql`${t.priceMinor} is null or ${t.priceMinor} >= 0`),
  check("mentor_duration", sql`${t.sessionMinutes} between 15 and 240`),
]);

export const mentorCategories = pgTable("mentor_categories", {
  mentorId: uuid("mentor_id").notNull().references(() => mentorProfiles.userId, { onDelete: "cascade" }),
  categoryId: uuid("category_id").notNull().references(() => expertiseCategories.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.mentorId, t.categoryId] }), index("mentor_categories_cat_idx").on(t.categoryId)]);

export const mentorSkills = pgTable("mentor_skills", {
  mentorId: uuid("mentor_id").notNull().references(() => mentorProfiles.userId, { onDelete: "cascade" }),
  skillId: uuid("skill_id").notNull().references(() => skills.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.mentorId, t.skillId] }), index("mentor_skills_skill_idx").on(t.skillId)]);

export const experienceKind = pgEnum("experience_kind", ["experience", "qualification", "achievement"]);
export const experienceRecords = pgTable("experience_records", {
  id: id(),
  mentorId: uuid("mentor_id").notNull().references(() => mentorProfiles.userId, { onDelete: "cascade" }),
  kind: experienceKind("kind").notNull(),
  title: text("title").notNull(),
  organization: text("organization"),
  description: text("description"),
  startYear: integer("start_year"),
  endYear: integer("end_year"),
  verifiedAt: ts("verified_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("experience_mentor_idx").on(t.mentorId),
  check("experience_years", sql`${t.endYear} is null or ${t.startYear} is null or ${t.endYear} >= ${t.startYear}`),
]);

export const portfolioItems = pgTable("portfolio_items", {
  id: id(),
  mentorId: uuid("mentor_id").notNull().references(() => mentorProfiles.userId, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  url: text("url"),
  createdAt: createdAt(),
}, (t) => [index("portfolio_mentor_idx").on(t.mentorId)]);

export const verificationStatus = pgEnum("verification_status", ["pending", "approved", "rejected"]);
export const verificationRequests = pgTable("verification_requests", {
  id: id(),
  mentorId: uuid("mentor_id").notNull().references(() => mentorProfiles.userId, { onDelete: "cascade" }),
  experienceId: uuid("experience_id").references(() => experienceRecords.id, { onDelete: "set null" }),
  claim: text("claim").notNull(),
  fileId: uuid("file_id").references(() => files.id, { onDelete: "set null" }),
  evidenceUrl: text("evidence_url"),
  status: verificationStatus("status").notNull().default("pending"),
  reviewerId: uuid("reviewer_id").references(() => users.id, { onDelete: "set null" }),
  reviewNote: text("review_note"),
  reviewedAt: ts("reviewed_at"),
  createdAt: createdAt(),
}, (t) => [index("verification_status_idx").on(t.status, t.createdAt), index("verification_mentor_idx").on(t.mentorId)]);

export const savedMentors = pgTable("saved_mentors", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mentorId: uuid("mentor_id").notNull().references(() => mentorProfiles.userId, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.userId, t.mentorId] })]);

/* ---------- Availability and bookings ---------- */

export const availability = pgTable("availability", {
  id: id(),
  mentorId: uuid("mentor_id").notNull().references(() => mentorProfiles.userId, { onDelete: "cascade" }),
  weekday: smallint("weekday").notNull(), // ISO: 1 Monday to 7 Sunday, in the mentor's timezone
  startMinute: smallint("start_minute").notNull(),
  endMinute: smallint("end_minute").notNull(),
}, (t) => [
  index("availability_mentor_idx").on(t.mentorId, t.weekday),
  check("availability_weekday", sql`${t.weekday} between 1 and 7`),
  check("availability_range", sql`${t.startMinute} >= 0 and ${t.endMinute} <= 1440 and ${t.startMinute} < ${t.endMinute}`),
]);

export const availabilityExceptions = pgTable("availability_exceptions", {
  mentorId: uuid("mentor_id").notNull().references(() => mentorProfiles.userId, { onDelete: "cascade" }),
  day: date("day", { mode: "string" }).notNull(),
}, (t) => [primaryKey({ columns: [t.mentorId, t.day] })]);

export const bookingStatus = pgEnum("booking_status", [
  "requested", "accepted", "declined", "awaiting_payment", "confirmed", "completed", "cancelled", "disputed", "refunded",
]);
export const paymentStatus = pgEnum("payment_status", [
  "not_required", "unpaid", "pending", "paid", "failed", "refund_pending", "refunded",
]);

export const bookings = pgTable("bookings", {
  id: id(),
  seekerId: uuid("seeker_id").notNull().references(() => users.id),
  mentorId: uuid("mentor_id").notNull().references(() => users.id),
  description: text("description").notNull(),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  priceMinor: integer("price_minor").notNull(),
  feeMinor: integer("fee_minor").notNull(),
  feeBps: integer("fee_bps").notNull(), // the commission rate that applied on the day of the request
  currency: text("currency").notNull(),
  status: bookingStatus("status").notNull().default("requested"),
  paymentStatus: paymentStatus("payment_status").notNull().default("unpaid"),
  meetingUrl: text("meeting_url"),
  declineReason: text("decline_reason"),
  cancelledBy: uuid("cancelled_by").references(() => users.id),
  cancelReason: text("cancel_reason"),
  proposedStartsAt: ts("proposed_starts_at"),
  proposedBy: uuid("proposed_by").references(() => users.id),
  completedAt: ts("completed_at"),
  reminderSentAt: ts("reminder_sent_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("bookings_seeker_idx").on(t.seekerId, t.startsAt),
  index("bookings_mentor_idx").on(t.mentorId, t.startsAt),
  index("bookings_status_idx").on(t.status, t.startsAt),
  check("bookings_not_self", sql`${t.seekerId} <> ${t.mentorId}`),
  check("bookings_range", sql`${t.endsAt} > ${t.startsAt}`),
  check("bookings_money", sql`${t.priceMinor} >= 0 and ${t.feeMinor} >= 0 and ${t.feeMinor} <= ${t.priceMinor}`),
]);

/** The only people who can open a session's room. Arrival times help to settle "the other person never came". */
export const bookingParticipants = pgTable("booking_participants", {
  bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  role: roleName("role").notNull(),
  firstJoinedAt: ts("first_joined_at"),
  lastJoinedAt: ts("last_joined_at"),
}, (t) => [primaryKey({ columns: [t.bookingId, t.userId] }), uniqueIndex("booking_participants_role").on(t.bookingId, t.role), index("booking_participants_user_idx").on(t.userId)]);

export const bookingEvents = pgTable("booking_events", {
  id: id(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").references(() => users.id),
  event: text("event").notNull(),
  createdAt: createdAt(),
}, (t) => [index("booking_events_idx").on(t.bookingId, t.createdAt)]);

/* ---------- Money. Amounts are integers in the currency's smallest real unit ---------- */

/** Every commission rate ever set. The newest row applies to new booking requests; old bookings keep theirs. */
export const commissionRates = pgTable("commission_rates", {
  id: id(),
  bps: integer("bps").notNull(),
  reason: text("reason").notNull(),
  setBy: uuid("set_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("commission_rates_created_idx").on(t.createdAt), check("commission_rates_range", sql`${t.bps} between 0 and 5000`)]);

export const payments = pgTable("payments", {
  id: id(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id),
  provider: text("provider").notNull(),
  providerRef: text("provider_ref").notNull(),
  checkoutUrl: text("checkout_url"),
  amountMinor: integer("amount_minor").notNull(),
  currency: text("currency").notNull(),
  status: text("status").$type<"pending" | "succeeded" | "failed">().notNull().default("pending"),
  isTest: boolean("is_test").notNull().default(false),
  confirmedAt: ts("confirmed_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  unique("payments_provider_ref").on(t.provider, t.providerRef),
  index("payments_booking_idx").on(t.bookingId),
  uniqueIndex("payments_one_success").on(t.bookingId).where(sql`${t.status} = 'succeeded'`),
  check("payments_status", sql`${t.status} in ('pending','succeeded','failed')`),
]);

export const refunds = pgTable("refunds", {
  id: id(),
  paymentId: uuid("payment_id").notNull().references(() => payments.id),
  amountMinor: integer("amount_minor").notNull(),
  reason: text("reason").notNull(),
  status: text("status").$type<"pending" | "succeeded" | "failed">().notNull().default("pending"),
  providerRef: text("provider_ref"),
  failure: text("failure"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("refunds_status_idx").on(t.status),
  uniqueIndex("refunds_one_live").on(t.paymentId).where(sql`${t.status} <> 'failed'`),
  check("refunds_status", sql`${t.status} in ('pending','succeeded','failed')`),
]);

export const payoutStatus = pgEnum("payout_status", ["requested", "processing", "paid", "failed"]);
export const payouts = pgTable("payouts", {
  id: id(),
  mentorId: uuid("mentor_id").notNull().references(() => users.id),
  amountMinor: integer("amount_minor").notNull(),
  currency: text("currency").notNull(),
  status: payoutStatus("status").notNull().default("requested"),
  reference: text("reference"),
  note: text("note"),
  processedBy: uuid("processed_by").references(() => users.id),
  /** Who said the money arrived: the payment company's own message, or an administrator who read the operator's confirmation. */
  confirmedVia: text("confirmed_via").$type<"provider" | "operator">(),
  paidAt: ts("paid_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("payouts_reference_idx").on(t.reference),
  index("payouts_mentor_idx").on(t.mentorId),
  index("payouts_status_idx").on(t.status),
  check("payouts_amount", sql`${t.amountMinor} > 0`),
  check("payouts_paid_reference", sql`${t.status} <> 'paid' or ${t.reference} is not null`),
  check("payouts_paid_confirmed", sql`${t.status} <> 'paid' or ${t.confirmedVia} is not null`),
]);

/** What a mentor earned from one paid booking, and where that money is now. */
export const earningStatus = pgEnum("earning_status", ["pending", "eligible", "available", "in_payout", "paid", "disputed", "refunding", "refunded"]);
export const earnings = pgTable("earnings", {
  bookingId: uuid("booking_id").primaryKey().references(() => bookings.id),
  mentorId: uuid("mentor_id").notNull().references(() => users.id),
  grossMinor: integer("gross_minor").notNull(),
  commissionMinor: integer("commission_minor").notNull(),
  netMinor: integer("net_minor").notNull(),
  currency: text("currency").notNull(),
  status: earningStatus("status").notNull().default("pending"),
  releaseAt: ts("release_at"),
  payoutId: uuid("payout_id").references(() => payouts.id),
  isTest: boolean("is_test").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("earnings_mentor_idx").on(t.mentorId, t.currency, t.status),
  index("earnings_release_idx").on(t.status, t.releaseAt),
  index("earnings_payout_idx").on(t.payoutId),
  check("earnings_sum", sql`${t.grossMinor} = ${t.commissionMinor} + ${t.netMinor} and ${t.commissionMinor} >= 0 and ${t.netMinor} >= 0`),
  check("earnings_payout", sql`${t.status} not in ('in_payout', 'paid') or ${t.payoutId} is not null`),
]);

/** The money book. One line for each movement, added once and never changed. */
export const transactions = pgTable("transactions", {
  id: id(),
  kind: text("kind").$type<"payment" | "refund" | "payout" | "payout_reversal">().notNull(),
  /** The payment, refund or payout this line records. Together with the kind it can exist only once. */
  sourceId: uuid("source_id").notNull(),
  bookingId: uuid("booking_id").references(() => bookings.id),
  mentorId: uuid("mentor_id").notNull().references(() => users.id),
  amountMinor: integer("amount_minor").notNull(), // positive: received. Negative: sent back or paid out
  commissionMinor: integer("commission_minor").notNull(),
  mentorMinor: integer("mentor_minor").notNull(),
  currency: text("currency").notNull(),
  provider: text("provider").notNull(),
  isTest: boolean("is_test").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [
  unique("transactions_once").on(t.kind, t.sourceId),
  index("transactions_created_idx").on(t.createdAt),
  index("transactions_booking_idx").on(t.bookingId),
  check("transactions_sum", sql`${t.amountMinor} = ${t.commissionMinor} + ${t.mentorMinor}`),
]);

/** One row for each message a payment company sent us. The same message twice is stored, and acted on, once. */
export const webhookEvents = pgTable("webhook_events", {
  id: id(),
  provider: text("provider").notNull(),
  digest: text("digest").notNull(),
  kind: text("kind").notNull(),
  status: text("status").$type<"received" | "done" | "failed">().notNull().default("received"),
  attempts: integer("attempts").notNull().default(1),
  processedAt: ts("processed_at"),
  createdAt: createdAt(),
}, (t) => [unique("webhook_events_once").on(t.provider, t.digest), index("webhook_events_created_idx").on(t.createdAt)]);

/* ---------- Communication ---------- */

export const conversations = pgTable("conversations", {
  id: id(),
  pairKey: text("pair_key").notNull().unique(),
  lastMessageAt: ts("last_message_at").notNull().defaultNow(),
  createdAt: createdAt(),
}, (t) => [index("conversations_last_idx").on(t.lastMessageAt)]);

export const conversationMembers = pgTable("conversation_members", {
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lastReadAt: ts("last_read_at"),
  lastDeliveredAt: ts("last_delivered_at"),
}, (t) => [primaryKey({ columns: [t.conversationId, t.userId] }), index("conversation_members_user_idx").on(t.userId)]);

export const messages = pgTable("messages", {
  id: id(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  senderId: uuid("sender_id").notNull().references(() => users.id),
  body: text("body").notNull(),
  fileId: uuid("file_id").references(() => files.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("messages_file_idx").on(t.fileId), index("messages_conversation_idx").on(t.conversationId, t.createdAt)]);

/**
 * Something a person wrote that looked like an exchange of contact details or an outside payment.
 * "blocked": it was not delivered. "flagged": it was delivered, and a person should look.
 */
export const moderationStatus = pgEnum("moderation_status", ["open", "confirmed", "overturned"]);
export const moderationEvents = pgTable("moderation_events", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  place: text("place").$type<"message" | "booking" | "profile" | "review">().notNull(),
  conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  messageId: uuid("message_id").references(() => messages.id, { onDelete: "set null" }),
  verdict: text("verdict").$type<"blocked" | "flagged">().notNull(),
  signals: text("signals").array().notNull(),
  excerpt: text("excerpt").notNull(),
  status: moderationStatus("status").notNull().default("open"),
  appeal: text("appeal"),
  appealedAt: ts("appealed_at"),
  reviewNote: text("review_note"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: ts("reviewed_at"),
  createdAt: createdAt(),
}, (t) => [
  index("moderation_user_idx").on(t.userId, t.createdAt), index("moderation_status_idx").on(t.status, t.createdAt),
  check("moderation_verdict", sql`${t.verdict} in ('blocked','flagged')`),
]);

export const notifications = pgTable("notifications", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  params: jsonb("params").$type<Record<string, string>>().notNull().default({}),
  href: text("href"),
  readAt: ts("read_at"),
  createdAt: createdAt(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]);

export const blocks = pgTable("blocks", {
  blockerId: uuid("blocker_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  blockedId: uuid("blocked_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), check("blocks_not_self", sql`${t.blockerId} <> ${t.blockedId}`)]);

/* ---------- Trust ---------- */

export const reviews = pgTable("reviews", {
  id: id(),
  bookingId: uuid("booking_id").notNull().unique().references(() => bookings.id),
  seekerId: uuid("seeker_id").notNull().references(() => users.id),
  mentorId: uuid("mentor_id").notNull().references(() => users.id),
  rating: smallint("rating").notNull(),
  comment: text("comment").notNull(),
  hidden: boolean("hidden").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("reviews_mentor_idx").on(t.mentorId, t.createdAt), check("reviews_rating", sql`${t.rating} between 1 and 5`)]);

export const reportTarget = pgEnum("report_target", ["user", "message", "review"]);
export const reportStatus = pgEnum("report_status", ["open", "resolved", "dismissed"]);
export const reports = pgTable("reports", {
  id: id(),
  reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }), // null: flagged automatically
  targetType: reportTarget("target_type").notNull(),
  targetId: uuid("target_id").notNull(),
  targetUserId: uuid("target_user_id").references(() => users.id, { onDelete: "set null" }),
  reason: text("reason").notNull(),
  details: text("details"),
  excerpt: text("excerpt"),
  automated: boolean("automated").notNull().default(false),
  severity: smallint("severity").notNull().default(1),
  status: reportStatus("status").notNull().default("open"),
  resolution: text("resolution"),
  resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
  resolvedAt: ts("resolved_at"),
  createdAt: createdAt(),
}, (t) => [index("reports_status_idx").on(t.status, t.severity, t.createdAt)]);

export const disputeStatus = pgEnum("dispute_status", ["open", "resolved_refund", "resolved_release"]);
export const disputes = pgTable("disputes", {
  id: id(),
  bookingId: uuid("booking_id").notNull().unique().references(() => bookings.id),
  openedBy: uuid("opened_by").notNull().references(() => users.id),
  reason: text("reason").notNull(),
  previousStatus: bookingStatus("previous_status").notNull(),
  status: disputeStatus("status").notNull().default("open"),
  resolution: text("resolution"),
  resolvedBy: uuid("resolved_by").references(() => users.id),
  resolvedAt: ts("resolved_at"),
  createdAt: createdAt(),
}, (t) => [index("disputes_status_idx").on(t.status)]);

export const ticketStatus = pgEnum("ticket_status", ["open", "closed"]);
export const supportTickets = pgTable("support_tickets", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  email: text("email").notNull(),
  topic: text("topic").notNull(),
  message: text("message").notNull(),
  source: text("source").notNull().default("contact"), // contact or assistant
  status: ticketStatus("status").notNull().default("open"),
  reply: text("reply"),
  handledBy: uuid("handled_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("support_status_idx").on(t.status, t.createdAt)]);

/* ---------- Governance ---------- */

export const privacyKind = pgEnum("privacy_kind", ["access", "correction", "deletion"]);
export const privacyStatus = pgEnum("privacy_status", ["pending", "completed", "cancelled", "rejected"]);
export const privacyRequests = pgTable("privacy_requests", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: privacyKind("kind").notNull(),
  details: text("details"),
  status: privacyStatus("status").notNull().default("pending"),
  dueAt: ts("due_at").notNull(),
  response: text("response"),
  handledBy: uuid("handled_by").references(() => users.id, { onDelete: "set null" }),
  completedAt: ts("completed_at"),
  createdAt: createdAt(),
}, (t) => [index("privacy_status_idx").on(t.status, t.dueAt), index("privacy_user_idx").on(t.userId)]);

export const adminActions = pgTable("admin_actions", {
  id: id(),
  adminId: uuid("admin_id").notNull().references(() => users.id),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  reason: text("reason"),
  createdAt: createdAt(),
}, (t) => [index("admin_actions_idx").on(t.createdAt)]);

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  event: text("event").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [index("audit_created_idx").on(t.createdAt), index("audit_event_idx").on(t.event, t.createdAt)]);

export const aiInteractions = pgTable("ai_interactions", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  agent: text("agent").notNull(),
  provider: text("provider").notNull(),
  outcome: text("outcome").notNull(),
  createdAt: createdAt(),
}, (t) => [index("ai_created_idx").on(t.createdAt)]);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: ts("reset_at").notNull(),
}, (t) => [index("rate_limits_reset_idx").on(t.resetAt)]);
