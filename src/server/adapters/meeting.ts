import { randomBytes } from "node:crypto";
import { env } from "@/lib/env";

/** Gives a confirmed session its meeting link: the mentor's own link, or a room nobody can guess. */
export function meetingUrlFor(mentorUrl: string | null): string | null {
  if (mentorUrl) return mentorUrl;
  if (env().MEETING_PROVIDER === "jitsi") return `${env().MEETING_BASE_URL}/space-social-${randomBytes(16).toString("hex")}`;
  return null;
}
