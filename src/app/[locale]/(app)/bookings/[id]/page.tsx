import { Video } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { answerReschedule, cancelBooking, completeBooking, leaveReview, openDispute, payBooking, setMeetingUrl, startConversation } from "@/app/actions";
import { RescheduleForm } from "@/components/booking-form";
import { ActionForm, Choices, Input, Modal, ModalCancel, Submit, Textarea } from "@/components/form";
import { RefreshFor } from "@/components/refresh";
import { RequestActions } from "@/components/request-actions";
import { ReportButton } from "@/components/safety";
import { Note, PageTitle, Rating, Section, Status } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { one, type Query } from "@/lib/query";
import { RoomDoor } from "@/components/room-door";
import { roomsOnSite } from "@/server/adapters/meeting";
import { providerFor } from "@/server/adapters/payments";
import { orNotFound, uuidOr404 } from "@/server/page";
import { cancellationOutcome, disputeOpen, getBooking } from "@/server/services/bookings";
import { slotsForMentor } from "@/server/services/discovery";
import { syncBookingPayments } from "@/server/services/payments";
import { requireActor } from "@/server/session";

export default async function BookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Query }) {
  const id = uuidOr404((await params).id);
  const [t, locale, actor, q] = [await getTranslations(), await getLocale(), await requireActor(`/bookings/${id}`), await searchParams];
  const returned = one(q.payment) === "return";
  // Coming back from the payment page proves nothing. We ask the payment company before showing a result.
  if (returned) await syncBookingPayments(actor, id);
  const { b, role, seekerName, mentorName, events, dispute, review } = await orNotFound(getBooking(actor, id));
  const other = role === "seeker" ? mentorName : seekerName, otherId = role === "seeker" ? b.mentorId : b.seekerId;
  const when = (d: Date) => formatDateTime(d, locale, actor.timezone);
  const price = formatMoney(b.priceMinor, b.currency, locale);
  const now = new Date().getTime();
  const live = ["requested", "accepted", "awaiting_payment", "confirmed"].includes(b.status) && b.startsAt.getTime() > now;
  const cancel = cancellationOutcome(b, role);
  const payable = role === "seeker" && ["accepted", "awaiting_payment"].includes(b.status) && b.startsAt.getTime() > now;
  const waiting = returned && b.status === "awaiting_payment" && b.paymentStatus === "pending";
  const slots = live && !b.proposedStartsAt ? (await slotsForMentor(b.mentorId, 28, new Date(), b.id)).map((s) => s.toISOString()) : [];
  const onSite = roomsOnSite();
  const cancelWord = <ModalCancel>{t("common.cancel")}</ModalCancel>;
  return (
    <>
      <PageTitle title={t("booking.title", { name: other })} lead={<Status value={b.status} label={t(`booking.status.${b.status}`)} />} />
      <div className="mb-8 space-y-4 empty:hidden" role="status">
        {one(q.new) && b.status === "requested" && <Note tone="mint">{t("booking.new", { name: other })}</Note>}
        {waiting && <><Note tone="sky">{t("booking.returnPending")}</Note><RefreshFor /></>}
        {returned && b.status === "confirmed" && b.paymentStatus === "paid" && <Note tone="mint">{t("booking.returnPaid")}</Note>}
        {returned && b.paymentStatus === "failed" && <Note tone="rose">{t("booking.returnFailed")}</Note>}
      </div>

      {b.status === "requested" && role === "mentor" && live && <div className="mb-8 flex flex-wrap gap-2"><RequestActions id={b.id} /></div>}
      {payable && (
        <Section>
          <p className="text-lg">{t("booking.payBody", { name: other })}</p>
          {providerFor(b.currency) ? <><ActionForm action={payBooking} hidden={{ id: b.id }} className="mt-4"><Submit className={waiting ? "btn btn-plain" : "btn btn-primary"}>{t("booking.pay")} ({price})</Submit></ActionForm><p className="mt-3 text-sm text-muted">{t("booking.payNote")}</p></> : <p className="mt-3 font-medium">{t("booking.noProvider", { currency: b.currency })}</p>}
        </Section>
      )}
      {role === "mentor" && ["accepted", "awaiting_payment"].includes(b.status) && live && <p className="mb-8">{t("booking.waitingPayment")}</p>}
      {b.proposedStartsAt && live && (
        <Section>
          <p className="text-lg">{b.proposedBy === actor.id ? t("booking.moveWaiting", { date: when(b.proposedStartsAt) }) : t("booking.moveAsk", { name: other, date: when(b.proposedStartsAt) })}</p>
          <ActionForm action={answerReschedule} hidden={{ id: b.id }} className="mt-4 flex flex-wrap gap-2">
            {b.proposedBy !== actor.id && <Submit name="answer" value="accept">{t("booking.moveAccept")}</Submit>}
            <Submit name="answer" value="decline" className="btn btn-plain">{t(b.proposedBy === actor.id ? "booking.moveWithdraw" : "booking.moveDecline")}</Submit>
          </ActionForm>
        </Section>
      )}

      <Section>
        <dl className="grid gap-5 sm:grid-cols-2">
          <div><dt className="text-sm text-muted">{t("booking.when")}</dt><dd className="text-lg font-semibold first-letter:uppercase">{when(b.startsAt)}</dd><dd className="text-sm text-muted">{t("booking.tz", { tz: actor.timezone.replaceAll("_", " ") })}</dd></div>
          <div><dt className="text-sm text-muted">{t("booking.length")}</dt><dd className="text-lg font-semibold">{t("common.minutes", { n: b.durationMinutes })}</dd></div>
          <div><dt className="text-sm text-muted">{t("booking.price")}</dt><dd className="text-lg font-semibold">{b.priceMinor ? price : t("common.free")}</dd></div>
          <div><dt className="text-sm text-muted">{t("booking.paymentLabel")}</dt><dd className="mt-1"><Status value={b.paymentStatus} label={t(`booking.payment.${b.paymentStatus}`)} /></dd></div>
          <div className="sm:col-span-2"><dt className="text-sm text-muted">{t("booking.need")}</dt><dd className="mt-1 max-w-[65ch] whitespace-pre-line">{b.description}</dd></div>
          {(b.declineReason || b.cancelReason) && <div className="sm:col-span-2"><dt className="text-sm text-muted">{t("booking.reasonLabel")}</dt><dd className="mt-1 whitespace-pre-line">{b.declineReason ?? (b.cancelReason === "expired" ? t("booking.expired") : b.cancelReason)}</dd></div>}
        </dl>
      </Section>

      {["accepted", "awaiting_payment", "confirmed"].includes(b.status) && (
        <Section title={t("booking.meeting")}>
          {onSite ? <RoomDoor b={b} tz={actor.timezone} /> : b.meetingUrl && b.status === "confirmed" ? <a href={b.meetingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary"><Video aria-hidden className="size-5" />{t("booking.join")}</a> : <p className="text-muted">{t(b.status === "confirmed" ? "booking.noLink" : "booking.linkLater")}</p>}
          {!onSite && role === "mentor" && <ActionForm action={setMeetingUrl} hidden={{ id: b.id }} className="mt-5 max-w-xl space-y-3"><Input name="url" type="url" inputMode="url" label={t("booking.setLink")} hint={t("booking.setLinkHint")} defaultValue={b.meetingUrl ?? ""} /><Submit className="btn btn-plain">{t("booking.saveLink")}</Submit></ActionForm>}
        </Section>
      )}
      {b.status === "confirmed" && role === "mentor" && b.endsAt.getTime() <= now && (
        <div className="mb-8"><Modal trigger={t("booking.complete")} title={t("booking.completeTitle")} className="btn btn-primary"><ActionForm action={completeBooking} hidden={{ id: b.id }}><p>{t("booking.completeBody")}</p><div className="flex flex-wrap gap-2"><Submit>{t("booking.complete")}</Submit>{cancelWord}</div></ActionForm></Modal></div>
      )}
      {b.status === "completed" && role === "seeker" && !review && (
        <Section title={t("booking.review")}>
          <ActionForm action={leaveReview} hidden={{ bookingId: b.id }}>
            <Choices type="radio" name="rating" legend={t("booking.rating")} options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: t("mentor.stars", { n }) }))} />
            <Textarea name="comment" label={t("booking.comment")} hint={t("booking.commentHint")} maxLength={1500} /><Submit>{t("booking.sendReview")}</Submit>
          </ActionForm>
        </Section>
      )}
      {review && <Section title={t("booking.yourReview")}><Rating value={review.rating} label={t("mentor.stars", { n: review.rating })} /><p className="mt-2 max-w-[65ch] whitespace-pre-line">{review.comment}</p></Section>}
      {dispute && <Section title={t("booking.disputeTitle")}><p className="whitespace-pre-line">{dispute.reason}</p><p className="mt-3 font-medium">{dispute.status === "open" ? t("booking.disputeOpen") : `${t("booking.disputeDone")}: ${t(`admin.disputeStatus.${dispute.status}`)}`}</p>{dispute.resolution && <p className="mt-1 whitespace-pre-line">{dispute.resolution}</p>}</Section>}

      <div className="mb-10 flex flex-wrap gap-2">
        <ActionForm action={startConversation} hidden={{ userId: otherId }} className=""><Submit className="btn btn-plain">{t("booking.message", { name: other })}</Submit></ActionForm>
        {live && !b.proposedStartsAt && <Modal trigger={t("booking.move")} title={t("booking.move")}><RescheduleForm id={b.id} slots={slots} tz={actor.timezone} /></Modal>}
        {cancel.allowed && (
          <Modal trigger={t("booking.cancel")} title={t("booking.cancelTitle")}>
            <ActionForm action={cancelBooking} hidden={{ id: b.id }}>
              <p className="font-medium">{cancel.refund ? t("booking.cancelRefund", { amount: price }) : cancel.paid ? t("booking.cancelNoRefund") : t("booking.cancelUnpaid")}</p>
              <Textarea name="reason" label={t("booking.cancelReason")} rows={3} maxLength={500} />
              <div className="flex flex-wrap gap-2"><Submit className="btn btn-danger">{t("booking.cancel")}</Submit><ModalCancel>{t("booking.keep")}</ModalCancel></div>
            </ActionForm>
          </Modal>
        )}
        {disputeOpen(b) && (
          <Modal trigger={t("booking.dispute")} title={t("booking.disputeTitle")}>
            <ActionForm action={openDispute} hidden={{ id: b.id }}><p className="text-muted">{t("booking.disputeBody")}</p><Textarea name="reason" label={t("booking.disputeReason")} rows={5} maxLength={2000} /><div className="flex flex-wrap gap-2"><Submit className="btn btn-danger">{t("booking.disputeTitle")}</Submit>{cancelWord}</div></ActionForm>
          </Modal>
        )}
        <ReportButton targetType="user" targetId={otherId} name={other} className="btn btn-quiet" />
      </div>

      <Section title={t("booking.history")} sheet={false}>
        <ol className="space-y-3 border-l-2 border-white/20 pl-5">{events.map((e) => <li key={e.id} className="relative before:absolute before:-left-[1.6rem] before:top-2 before:size-2.5 before:rounded-full before:bg-purple"><span className="font-medium">{t(`booking.event.${e.event}` as "booking.event.requested")}</span> <span className="text-sm text-muted">{when(e.createdAt)}</span></li>)}</ol>
      </Section>
    </>
  );
}
