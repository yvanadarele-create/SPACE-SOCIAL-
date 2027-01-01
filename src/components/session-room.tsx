"use client";

import { LogOut, type LucideIcon, Mic, MicOff, MonitorUp, Video, VideoOff } from "lucide-react";
import type { LocalTrackPublication, Participant, Room, Track } from "livekit-client";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { enterRoom } from "@/app/actions";
import { ActionForm, Submit } from "./form";

type Pass = { url: string; token: string; closesAt: string };
type Phase = "ready" | "joining" | "in" | "left" | "failed";

/** Puts a track of the call into the page and takes it out again. */
function Media({ track, kind, className, mirrored, label }: { track: Track; kind: "video" | "audio"; className?: string; mirrored?: boolean; label?: string }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useEffect(() => { const el = ref.current!; track.attach(el); return () => { track.detach(el); }; }, [track]);
  return kind === "video" ? <video ref={ref} autoPlay playsInline muted aria-label={label} className={`${className} ${mirrored ? "-scale-x-100" : ""}`} /> : <audio ref={ref} autoPlay />;
}

function Control({ on, label, icon: Icon, act, danger, busy }: { on: boolean; label: string; icon: LucideIcon; act: () => void; danger?: boolean; busy?: boolean }) {
  return <button type="button" aria-label={label} title={label} disabled={busy} onClick={act} className={`flex size-14 items-center justify-center rounded-full border transition-colors ${danger ? "border-transparent bg-[#b32480] text-white hover:bg-[#c92d91]" : on ? "border-white/20 bg-white/12 hover:bg-white/20" : "border-transparent bg-snow text-black hover:bg-white"}`}><Icon aria-hidden className="size-6" /></button>;
}

/** One private call between two people. The pass is asked for at the moment of joining and is never part of the page. */
export function SessionRoom({ bookingId, back, me, other, when, open, closedNote }: { bookingId: string; back: string; me: string; other: string; when: string; open: boolean; closedNote: string }) {
  const t = useTranslations("room");
  const [call, setCall] = useState<Room | null>(null);
  const room = useRef<Room | null>(null), leaving = useRef(false);
  const [phase, setPhase] = useState<Phase>("ready");
  const [, redraw] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(true);
  useEffect(() => () => { void room.current?.disconnect(); }, []);

  async function join(pass: Pass) {
    setPhase("joining"); setNote(""); leaving.current = false;
    const { Room, RoomEvent, VideoPresets } = await import("livekit-client");
    // Sends no more than is shown, and lowers the picture before the sound on a slow line.
    const r = new Room({ adaptiveStream: true, dynacast: true, videoCaptureDefaults: { resolution: VideoPresets.h540.resolution } });
    room.current = r;
    setCall(r);
    const draw = () => redraw((n) => n + 1);
    for (const e of [RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed, RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.AudioPlaybackStatusChanged, RoomEvent.ConnectionStateChanged] as const) r.on(e, draw);
    r.on(RoomEvent.Disconnected, () => { setPhase(leaving.current || Date.now() >= Date.parse(pass.closesAt) ? "left" : "failed"); });
    try { await r.connect(pass.url, pass.token); } catch { setPhase("failed"); return; }
    setPhase("in");
    setTimeout(() => { leaving.current = true; void r.disconnect(); }, Math.min(2 ** 31 - 1, Math.max(0, Date.parse(pass.closesAt) - Date.now())));
    await turn(() => r.localParticipant.setMicrophoneEnabled(true), "noMic");
    if (camera) await turn(() => r.localParticipant.setCameraEnabled(true), "noCamera");
  }
  async function turn(act: () => Promise<LocalTrackPublication | undefined>, problem: "noMic" | "noCamera" | "noScreen") {
    setBusy(true);
    try { await act(); setNote(""); } catch { setNote(t(problem)); }
    setBusy(false); redraw((n) => n + 1);
  }

  const shell = (children: ReactNode) => <div className="m-auto w-full max-w-lg py-10 text-center">{children}</div>;
  const leaveLink = <a href={back} className="btn btn-plain">{t("back")}</a>;
  if (!open && phase === "ready") return shell(<><h1 className="text-3xl">{t("title", { name: other })}</h1><p className="mt-3 text-muted">{when}</p><p role="status" className="my-6">{closedNote}</p>{leaveLink}</>);
  if (phase === "left") return shell(<><h1 className="text-3xl">{t("leftTitle")}</h1><p className="my-6 text-muted">{t("leftBody")}</p><div className="flex flex-wrap justify-center gap-2"><button type="button" className="btn btn-plain" onClick={() => setPhase("ready")}>{t("rejoin")}</button><a href={back} className="btn btn-primary">{t("back")}</a></div></>);
  if (phase !== "in" || !call) return shell(
    <>
      <h1 className="text-3xl sm:text-4xl">{t("title", { name: other })}</h1><p className="mt-3 text-muted">{when}</p>
      {phase === "failed" && <p role="alert" className="mt-6 rounded-2xl bg-rose-soft px-4 py-3">{t("failed")}</p>}
      <ActionForm action={enterRoom} hidden={{ id: bookingId }} onSuccess={(d) => void join(d as Pass)} className="mt-8 space-y-6">
        <label className="mx-auto flex w-fit items-center gap-3"><input type="checkbox" checked={camera} onChange={(e) => setCamera(e.target.checked)} className="size-5 accent-purple" />{t("withCamera")}</label>
        <div className="flex flex-wrap justify-center gap-2">{phase === "joining" ? <p role="status" className="py-2 font-medium">{t("joining")}</p> : <Submit>{t("join")}</Submit>}{leaveLink}</div>
      </ActionForm>
      <p className="mt-8 text-sm text-muted">{t("private")}</p>
    </>,
  );

  const r = call, mine = r.localParticipant, theirs = [...r.remoteParticipants.values()][0] as Participant | undefined;
  const find = (p: Participant | undefined, source: string) => { const x = p && [...p.trackPublications.values()].find((q) => q.source === source); return x && !x.isMuted ? x.track : undefined; };
  const screen = find(theirs, "screen_share") ?? find(mine, "screen_share"), face = find(theirs, "camera"), own = find(mine, "camera"), sound = find(theirs, "microphone"), screenSound = find(theirs, "screen_share_audio");
  const main = screen ?? face;
  const leave = () => { leaving.current = true; void r.disconnect(); };
  return (
    <>
      <h1 className="sr-only">{t("title", { name: other })}</h1>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-[1.75rem] border border-line bg-coal">
        {main ? <Media key={main.sid} track={main} kind="video" label={screen ? t("screen") : other} className="absolute inset-0 size-full object-contain" /> : <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center"><p className="text-2xl font-semibold">{other}</p><p role="status" className="text-muted">{theirs ? t("cameraOff") : t("waiting", { name: other })}</p></div>}
        {screen && face && <Media key={face.sid} track={face} kind="video" label={other} className="absolute left-4 top-4 w-32 rounded-2xl border border-white/15 object-cover sm:w-48" />}
        {own && <Media key={own.sid} track={own} kind="video" mirrored label={me} className="absolute bottom-4 right-4 w-28 rounded-2xl border border-white/15 object-cover shadow-2xl sm:w-52" />}
        {sound && <Media key={sound.sid} track={sound} kind="audio" />}{screenSound && <Media key={screenSound.sid} track={screenSound} kind="audio" />}
        {r.state !== "connected" && <p role="status" className="glass-solid absolute left-1/2 top-4 -translate-x-1/2 rounded-full px-4 py-2 font-medium">{t("reconnecting")}</p>}
      </div>
      {theirs && !sound && <p className="mt-3 text-center text-sm text-muted">{t("theirMicOff", { name: other })}</p>}
      {note && <p role="alert" className="mx-auto mt-3 rounded-2xl bg-rose-soft px-4 py-2">{note}</p>}
      {!r.canPlaybackAudio && <button type="button" onClick={() => void r.startAudio()} className="btn btn-primary mx-auto mt-3">{t("startSound")}</button>}
      <div className="flex justify-center gap-3 pb-1 pt-5">
        <Control on={mine.isMicrophoneEnabled} busy={busy} label={t(mine.isMicrophoneEnabled ? "micOff" : "micOn")} icon={mine.isMicrophoneEnabled ? Mic : MicOff} act={() => void turn(() => mine.setMicrophoneEnabled(!mine.isMicrophoneEnabled), "noMic")} />
        <Control on={mine.isCameraEnabled} busy={busy} label={t(mine.isCameraEnabled ? "cameraStop" : "cameraStart")} icon={mine.isCameraEnabled ? Video : VideoOff} act={() => void turn(() => mine.setCameraEnabled(!mine.isCameraEnabled), "noCamera")} />
        {typeof navigator.mediaDevices?.getDisplayMedia === "function" && <Control on={!mine.isScreenShareEnabled} busy={busy} label={t(mine.isScreenShareEnabled ? "screenStop" : "screenStart")} icon={MonitorUp} act={() => void turn(() => mine.setScreenShareEnabled(!mine.isScreenShareEnabled), "noScreen")} />}
        <Control danger on label={t("leave")} icon={LogOut} act={leave} />
      </div>
    </>
  );
}
