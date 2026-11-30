import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SettingsCard } from "@/components/ui/settings-card";
import { host } from "@/host";
import { MIXER_PROFILES, mixerProfileFor, type MixerProfile } from "@/song/audio/mixer-profiles";
import { levelState, listAudioInputs, MixerInput, type AudioInputDevice, type CaptureBlock, type ChannelLevels } from "@/song/audio/mixer-input";
import { sharedPlaybackEngine } from "@/song/audio/playback-engine";
import { PracticeTake } from "@/song/audio/practice-take";
import { ShowRecorder, takeName, type ShowRecorderState } from "@/song/audio/show-recorder";
import { useSong } from "@/song/store";
import { useSession, type PerformanceSession } from "@/song/performance/session";
import { LoopbackDelay } from "./LoopbackDelay";

const INPUT_KEY = "vltn.performance.mixer-input.v1";

function savedInput(): string {
  try {
    return localStorage.getItem(INPUT_KEY) ?? "";
  } catch {
    return "";
  }
}

/** The input to open first: the one saved, else a known mixer, else nothing until the performer picks one. */
export function defaultInput(devices: readonly AudioInputDevice[], saved: string): AudioInputDevice | null {
  return devices.find((d) => d.deviceId === saved) ?? devices.find((d) => mixerProfileFor(d.label)) ?? null;
}

function channelNames(profile: MixerProfile | null, count: number): string[] {
  return Array.from({ length: count }, (_, c) => profile?.inputs.find((input) => input.channel === c)?.label ?? `In ${c + 1}`);
}

const STATE_CLASS = { silent: "bg-seam", signal: "bg-emerald-500", clip: "bg-red-500" } as const;

function Meter({ name, peakDb, rmsDb }: { name: string; peakDb: number; rmsDb: number }) {
  const state = levelState(peakDb);
  const width = `${Math.max(0, Math.min(100, ((rmsDb + 60) / 60) * 100))}%`;
  return (
    <li className="flex items-center gap-2" aria-label={`${name} ${state === "clip" ? "clipping" : state === "signal" ? "signal" : "no signal"}`}>
      <span className="w-20 text-xs">{name}</span>
      <span className="relative h-2 w-40 overflow-hidden rounded bg-seam/40">
        <span className={`absolute inset-y-0 left-0 ${STATE_CLASS[state]}`} style={{ width }} />
      </span>
      <span className="w-16 text-xs tabular-nums text-silkscreen-2">{peakDb <= -90 ? "−∞" : `${Math.round(peakDb)} dB`}</span>
    </li>
  );
}

/**
 * The mixer's inputs: meters for every channel, a recording of each song in the set, and a practice take that becomes a track of the
 * song. Everything shares the playback clock, so a take lines up with the song it was played over. Recording to disk needs the
 * desktop app.
 */
export function MixerInputs({
  session,
  songTitle,
  setPosition,
  reveal = false,
}: {
  session: PerformanceSession;
  songTitle: string;
  /** The song's place in the playlist, when one is playing */
  setPosition?: number;
  reveal?: boolean;
}) {
  const playing = useSession(session, (s) => s.playing);
  const player = useSession(session, (s) => s.player);
  const sections = useSession(session, (s) => s.sections);
  const [devices, setDevices] = useState<AudioInputDevice[]>([]);
  const [deviceId, setDeviceId] = useState(savedInput);
  const [input, setInput] = useState<MixerInput | null>(null);
  const [levels, setLevels] = useState<ChannelLevels | null>(null);
  const [error, setError] = useState("");
  const [recordSet, setRecordSet] = useState(false);
  const [showState, setShowState] = useState<ShowRecorderState>({ kind: "idle" });
  const [practice, setPractice] = useState<{ armed: boolean; first: number; stereo: boolean }>({ armed: false, first: 0, stereo: false });
  const [practiceNote, setPracticeNote] = useState("");
  const recorder = useRef<ShowRecorder | null>(null);
  const take = useRef<PracticeTake | null>(null);
  const opened = useRef<MixerInput | null>(null);
  const device = devices.find((d) => d.deviceId === deviceId) ?? null;
  const profile = device ? mixerProfileFor(device.label) : null;

  useEffect(() => {
    let live = true;
    const load = () =>
      void listAudioInputs()
        .then((list) => {
          if (!live) return;
          setDevices(list);
          setDeviceId((current) => (current && list.some((d) => d.deviceId === current) ? current : (defaultInput(list, savedInput())?.deviceId ?? "")));
        })
        .catch(() => live && setDevices([]));
    load();
    navigator.mediaDevices?.addEventListener?.("devicechange", load);
    return () => {
      live = false;
      navigator.mediaDevices?.removeEventListener?.("devicechange", load);
    };
  }, []);

  useEffect(
    () => () => {
      void recorder.current?.end();
      void opened.current?.close();
    },
    [],
  );

  const close = async () => {
    await recorder.current?.end();
    recorder.current = null;
    take.current = null;
    await opened.current?.close();
    opened.current = null;
    setInput(null);
    setLevels(null);
  };

  const open = async () => {
    setError("");
    await close();
    if (!device) return;
    try {
      const wanted = profile?.inputs.length ?? 2;
      const next = await MixerInput.open(device.deviceId, wanted, setLevels, sharedPlaybackEngine().ctx);
      opened.current = next;
      setInput(next);
      try {
        localStorage.setItem(INPUT_KEY, device.deviceId);
      } catch {
        // The choice lasts for this run only.
      }
      if (profile && next.channels < profile.inputs.length)
        setError(`${profile.name} opened with ${next.channels} of its ${profile.inputs.length} inputs. The others can't be metered or recorded on this system.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // A song starting opens a show take and, when armed, a practice take; a song stopping closes them.
  useEffect(() => {
    if (!input) return;
    if (playing) {
      const listeners: ((block: CaptureBlock) => void)[] = [];
      if (recordSet && host.recordings) {
        recorder.current = new ShowRecorder(host.recordings, input.sampleRate, input.channels, setShowState);
        recorder.current.begin(takeName(songTitle || "Song", setPosition), {
          song: songTitle,
          songPosition: player?.position ?? 0,
          channelNames: channelNames(profile, input.channels),
          sections: sections.map((section) => ({ name: section.name, start: section.start })),
        });
        const show = recorder.current;
        listeners.push((block) => show.write(block));
      }
      if (practice.armed && player) {
        const channels = practice.stereo ? [practice.first, Math.min(input.channels - 1, practice.first + 1)] : [practice.first];
        const current = new PracticeTake(input.sampleRate, channels, (time) => player.position + (time - player.audioNow) * player.playbackRate);
        take.current = current;
        listeners.push((block) => current.add(block));
      }
      if (listeners.length) input.capture((block) => listeners.forEach((listen) => listen(block)));
      return;
    }
    input.capture(null);
    void recorder.current?.end();
    recorder.current = null;
    const finished = take.current;
    take.current = null;
    if (finished && finished.seconds > 1) {
      setPractice((p) => ({ ...p, armed: false }));
      const file = finished.file(`Practice take ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
      void useSong
        .getState()
        .addTracks([file], { playing: false })
        .then((notices) => setPracticeNote(notices.length ? notices.join(" ") : `Added "${file.name.replace(/\.wav$/, "")}" to this song's tracks. Solo it against the original part.`))
        .catch((e) => setPracticeNote(e instanceof Error ? e.message : String(e)));
    }
  }, [playing, input]);

  const names = channelNames(profile, input?.channels ?? profile?.inputs.length ?? 2);
  return (
    <SettingsCard title="Mixer inputs" summary={input ? `${device?.label ?? "Input"} · ${input.channels} channels` : "Meters, show recording and practice takes"} storageKey="mixer-inputs" defaultOpen={false} reveal={reveal}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-silkscreen-2">Input device</span>
          <select
            aria-label="Input device"
            className="rounded-md border border-seam bg-transparent px-2 py-1"
            value={deviceId}
            disabled={playing}
            onChange={(e) => {
              void close();
              setDeviceId(e.target.value);
            }}
          >
            <option value="">Choose an input</option>
            {devices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <Button variant="outline" size="sm" disabled={!device || playing} onClick={() => void (input ? close() : open())}>
          {input ? "Stop listening" : "Listen to inputs"}
        </Button>
      </div>
      {!devices.length && <p className="text-sm">No audio inputs found. Connect the mixer by USB.</p>}
      {device && !profile && <p className="text-xs text-silkscreen-3">This input is not a known mixer, so its first {names.length} channels are shown. Known mixers: {MIXER_PROFILES.map((p) => p.name).join(", ")}.</p>}
      {error && <p role="alert" className="text-amber-400">{error}</p>}
      {input && levels && (
        <ul aria-label="Input meters" className="space-y-1">
          {names.map((name, c) => (
            <Meter key={name + c} name={name} peakDb={levels.peakDb[c] ?? -90} rmsDb={levels.rmsDb[c] ?? -90} />
          ))}
        </ul>
      )}
      {input && (
        <div className="space-y-2 border-t border-seam pt-2">
          <h4 className="text-[11px] tracking-wide text-silkscreen-3 uppercase">Record the show</h4>
          {host.recordings ? (
            <>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={recordSet} disabled={playing} onChange={(e) => setRecordSet(e.target.checked)} />
                Record every input while each song plays, one file per song
              </label>
              <p className="text-sm text-silkscreen-2" role="status">
                {showState.kind === "recording"
                  ? `Recording ${showState.name}: ${Math.floor(showState.seconds / 60)}:${String(Math.floor(showState.seconds % 60)).padStart(2, "0")}`
                  : showState.kind === "error"
                    ? showState.message
                    : recordSet
                      ? "Each song is recorded from its start until it stops."
                      : "Off."}
              </p>
              <Button variant="outline" size="sm" onClick={() => void host.recordings?.reveal()}>
                Open recordings folder
              </Button>
            </>
          ) : (
            <p className="text-sm">Show recording needs the desktop app.</p>
          )}
          <h4 className="text-[11px] tracking-wide text-silkscreen-3 uppercase">Practice take</h4>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Practice take input"
              className="rounded-md border border-seam bg-transparent px-2 py-1"
              value={practice.first}
              disabled={playing}
              onChange={(e) => setPractice((p) => ({ ...p, first: Number(e.target.value) }))}
            >
              {names.map((name, c) => (
                <option key={name + c} value={c}>
                  {name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={practice.stereo} disabled={playing} onChange={(e) => setPractice((p) => ({ ...p, stereo: e.target.checked }))} />
              Stereo (this and the next input)
            </label>
            <Button variant={practice.armed ? "default" : "outline"} size="sm" disabled={playing || !player} onClick={() => setPractice((p) => ({ ...p, armed: !p.armed }))}>
              {practice.armed ? "Take armed: press Play" : "Arm a practice take"}
            </Button>
          </div>
          <p className="text-xs text-silkscreen-3">The take records while the song plays and is added as a track when it stops, lined up with the song. Solo it against the original part to compare.</p>
          {practiceNote && <p role="status" className="text-sm">{practiceNote}</p>}
        </div>
      )}
      <LoopbackDelay deviceId={device?.deviceId ?? null} inputNames={names} disabled={playing} onBeforeMeasure={close} />
    </SettingsCard>
  );
}
