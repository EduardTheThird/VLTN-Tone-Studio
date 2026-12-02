// "This song on your rig" (spec 198): one list that answers whether the song will work tonight, built from checks that already exist
// (the output route, the MIDI output, Send cues, the RC-10R card's state). Pure, so the MIDI view and its tests read the same rows.

export type ReadinessState = "ready" | "attention" | "blocking" | "neutral" | "unchecked";

export function needsPerformanceMidi({ hasCues, clock, tempoOnStart, timecode }: {
  hasCues: boolean;
  clock?: boolean;
  tempoOnStart?: boolean;
  timecode?: boolean;
}): boolean {
  return hasCues || !!clock || !!tempoOnStart || !!timecode;
}

export interface ReadinessRow {
  id: "audio" | "midi" | "send" | "rc10r";
  label: string;
  state: ReadinessState;
  text: string;
  /** What the row's button does; the view maps it to a handler. */
  action?: "connect" | "send" | "rc10r" | "outputs";
}

export interface ReadinessInput {
  /** The audio route in use, or null before anything has played. */
  route: { main: string; click: string; clickMuted: boolean; warnings: readonly string[] } | null;
  /** The song sends MIDI cues (chart commands, MIDI file or RC-10R cues). */
  hasCues: boolean;
  clock?: boolean;
  tempoOnStart?: boolean;
  timecode?: boolean;
  outputConnected: boolean;
  outputName: string;
  armed: boolean;
  rc10r: {
    /** The RC-10R is in My rig, the song has RC-10R cues, or the song chose pedal drums. */
    relevant: boolean;
    /** The song chose its own or the app's drums on purpose. */
    notUsed: boolean;
    /** Words for what plays instead, such as "original". */
    plays: string;
    fallback: boolean;
    transferConfirmed: boolean;
    transferText: string;
  };
}

export function songReadiness(input: ReadinessInput): { headline: string; rows: ReadinessRow[] } {
  const rows: ReadinessRow[] = [];
  const { route } = input;
  rows.push(
    !route || (route.main === "Unverified" && !route.warnings.length)
      ? { id: "audio", label: "Audio outputs", state: "unchecked", text: "Not checked. Test your routes in Outputs.", action: "outputs" }
      : route.warnings.length
        ? { id: "audio", label: "Audio outputs", state: "attention", text: route.warnings.join(" "), action: "outputs" }
        : {
            id: "audio",
            label: "Audio outputs",
            state: "ready",
            text: route.clickMuted ? `Main on ${route.main}, click muted` : `Main on ${route.main}, click on ${route.click}`,
            action: "outputs",
          },
  );
  const needsMidi = needsPerformanceMidi(input) || (input.rc10r.relevant && !input.rc10r.notUsed);
  if (!needsMidi) rows.push({ id: "midi", label: "MIDI output", state: "neutral", text: "This song sends no MIDI" });
  else if (!input.outputConnected) rows.push({ id: "midi", label: "MIDI output", state: "blocking", text: "No MIDI output connected", action: "connect" });
  else rows.push({ id: "midi", label: "MIDI output", state: "ready", text: input.outputName });
  if (needsMidi && input.outputConnected && !input.armed)
    rows.push({ id: "send", label: "Send cues", state: "attention", text: "Cues are off: nothing will be sent", action: "send" });
  const rc = input.rc10r;
  if (rc.relevant) {
    if (rc.notUsed) rows.push({ id: "rc10r", label: "RC-10R", state: "neutral", text: `Not used: this song plays the ${rc.plays} drums` });
    else if (rc.fallback) rows.push({ id: "rc10r", label: "RC-10R", state: "attention", text: `Playing the ${rc.plays} drums instead`, action: "rc10r" });
    else if (!rc.transferConfirmed) rows.push({ id: "rc10r", label: "RC-10R", state: "attention", text: rc.transferText, action: "rc10r" });
    else rows.push({ id: "rc10r", label: "RC-10R", state: "ready", text: "Rhythm on the pedal, confirmed", action: "rc10r" });
  }
  const blocking = rows.find((row) => row.state === "blocking");
  const attention = rows.filter((row) => row.state === "attention").length;
  const headline = blocking
    ? `Not ready: ${blocking.text.charAt(0).toLowerCase()}${blocking.text.slice(1)}`
    : attention
      ? `${attention} ${attention === 1 ? "thing" : "things"} to check`
      : rows.some((row) => row.state === "unchecked") ? "Not checked" : "Ready";
  return { headline, rows };
}
