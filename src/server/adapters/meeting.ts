import { createHmac, randomBytes } from "node:crypto";
import { env } from "@/lib/env";

/** Services a mentor may link to when sessions do not take place on this site. Anything else could be a way to contact people elsewhere. */
const HOSTS = ["meet.google.com", "zoom.us", "teams.microsoft.com", "teams.live.com", "whereby.com", "meet.jit.si", "webex.com"];
export function isMeetingUrl(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && [...HOSTS, new URL(env().MEETING_BASE_URL).hostname].some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch { return false; }
}
/** Sessions take place in a room on this site, and nobody exchanges links. */
export const roomsOnSite = () => env().MEETING_PROVIDER === "livekit";

/** Gives a confirmed session its meeting link: the mentor's own link, or a room nobody can guess. */
export function meetingUrlFor(mentorUrl: string | null): string | null {
  if (roomsOnSite()) return null;
  if (mentorUrl) return mentorUrl;
  if (env().MEETING_PROVIDER === "jitsi") return `${env().MEETING_BASE_URL}/space-social-${randomBytes(16).toString("hex")}`;
  return null;
}

/* ---------- LiveKit: rooms on our own page. The company carries sound and picture, and only lets in people with a pass signed here ---------- */

type Grant = Record<string, unknown>;
const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
function sign(claims: Record<string, unknown>, seconds: number) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ iss: env().LIVEKIT_API_KEY, nbf: now - 10, exp: now + seconds, ...claims })}`;
  return `${body}.${createHmac("sha256", env().LIVEKIT_API_SECRET!).update(body).digest("base64url")}`;
}
const roomName = (bookingId: string) => `booking-${bookingId}`;

/** A pass for one person and one room, good for ten minutes of joining. Sound, picture and screen only: no text or files, which belong in Messages. */
export const roomPass = (bookingId: string, person: { id: string; name: string }) => ({
  url: env().LIVEKIT_URL!,
  token: sign({ sub: person.id, name: person.name, video: { room: roomName(bookingId), roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false, canUpdateOwnMetadata: false } as Grant, roomConfig: { maxParticipants: 2, emptyTimeout: 300 } }, 600),
});
/** Ends the call for everybody in it. A room that does not exist is not an error. */
export async function closeRoom(bookingId: string) {
  if (!roomsOnSite()) return;
  const room = roomName(bookingId);
  const r = await fetch(`${env().LIVEKIT_URL!.replace(/^ws/, "http").replace(/\/$/, "")}/twirp/livekit.RoomService/DeleteRoom`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${sign({ sub: "server", video: { roomCreate: true, room } }, 60)}` }, body: JSON.stringify({ room }), signal: AbortSignal.timeout(8000),
  });
  if (!r.ok && r.status !== 404) throw new Error(`livekit ${r.status}`);
}
