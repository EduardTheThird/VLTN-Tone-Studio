// Preset setlist actions for remote control: next, previous and go to item n of the open setlist. The song performance session runs
// them while Songs & sets is open; `useSetlistRemote` runs the same bindings on every other screen, where that session is not mounted.
import { useEffect } from "react";
import { showToast } from "@/app/notify";
import { useNav } from "@/state/nav";
import { useDevice } from "@/state/device";
import { pedalName } from "@/state/device-model";
import { ACTIONS, actionLabel, type Hint, isActionId, runAction, type ActionHost } from "@/song/performance/actions";
import { dialogOpen, isTypingTarget, RemoteRouter, type Binding, type Route } from "@/song/performance/bindings";
import { rememberedPort, useMidiConfiguration } from "@/song/performance/midi-configuration";
import { followPedal, goToItem, usePlace } from "./place";
import { placeOf, stepIndex, type Setlist } from "./setlist";
import { useSetlists } from "./store";
import { markShowMoment, recordShowAction } from "@/song/performance/show-log-store";

/** The open setlist when it can switch the pedal now, or the hint that says why not. */
function playable(): { list: Setlist; at: number } | { hint: string } {
  const { setlists, currentId } = useSetlists.getState();
  const list = setlists.find(({ id }) => id === currentId);
  if (!list) return { hint: "Open a preset setlist first." };
  const device = useDevice.getState();
  if (device.status !== "connected") return { hint: `The ${pedalName(list.device)} isn't connected.` };
  if (device.device !== list.device) return { hint: `${list.name} is for the ${pedalName(list.device)}, and the ${pedalName(device.device)} is connected.` };
  if (!list.items.length) return { hint: `${list.name} has no presets yet.` };
  if (device.busy) return { hint: "The pedal is busy. Try again in a moment." };
  return { list, at: placeOf(list.items, device.slot, usePlace.getState().itemId) };
}

/** Switches to the next (1) or previous (-1) preset of the open setlist. From outside the list, next starts at the top. Wraps around. */
export function stepPreset(dir: 1 | -1): Hint {
  const state = playable();
  if ("hint" in state) return state.hint;
  void goToItem(state.list.items[stepIndex(state.at, dir, state.list.items.length)]);
}

/** Switches to item `n` (from 1) of the open setlist. */
export function selectPreset(n: number): Hint {
  const state = playable();
  if ("hint" in state) return state.hint;
  const item = state.list.items[n - 1];
  if (!item) return `${state.list.name} has ${state.list.items.length} presets.`;
  void goToItem(item);
}

/** Whether a binding runs a preset setlist action. */
export const isSetlistBinding = (binding: Binding): boolean => isActionId(binding.action) && ACTIONS[binding.action].group === "Preset setlists";

/** Whether a binding runs on every screen: the preset setlist actions, and marking a moment for the show report (spec 223). */
export const runsAway = (binding: Binding): boolean => isSetlistBinding(binding) || binding.action === "show.mark";

// Away from Songs & sets only the preset setlist actions and the mark run, so every other method of the host is a hint.
const away = "Open Songs & sets to use this action.";
const AWAY_HOST = new Proxy({} as ActionHost, {
  get: (_, name) => (name === "setlistStep" ? stepPreset : name === "setlistSelect" ? selectPreset : name === "markMoment" ? markShowMoment : name === "pdfOnScreen" ? () => false : () => away),
});

function run(routes: Route[]): void {
  for (const route of routes) {
    if (route.kind === "armed") {
      showToast({ tone: "info", title: `Press again to ${actionLabel(route.binding.action, route.binding.index)}`, body: "The second press must come within 0.6 s." });
      continue;
    }
    const hint = runAction(route.binding, AWAY_HOST);
    recordShowAction(route.binding.action, hint);
    if (hint) showToast({ tone: "info", title: hint });
  }
}

/**
 * Runs the preset setlist bindings while a screen other than Songs & sets is open: keys, and messages from the saved MIDI input when
 * it is a USB or system port. Other bindings wait for Songs & sets. A Bluetooth MIDI input is read only there.
 */
export function useSetlistRemote(): void {
  const away = useNav((s) => s.screen !== "song");
  const bindings = useMidiConfiguration((s) => s.bindings);
  const input = useMidiConfiguration((s) => s.input);
  useEffect(followPedal, []);
  useEffect(() => {
    if (!away) return;
    const ours = bindings.filter(runsAway);
    if (!ours.length) return;
    const router = new RemoteRouter();
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target) || dialogOpen()) return;
      const routes = router.key(e.key, ours);
      if (!routes.length) return;
      e.preventDefault();
      run(routes);
    };
    // Capture, so a key bound here is taken before the stage view's own arrow and Page keys.
    window.addEventListener("keydown", onKey, true);
    let stop = () => {};
    let gone = false;
    if (input?.transport === "system" && ours.some(({ source }) => source === "midi") && typeof navigator.requestMIDIAccess === "function") {
      void navigator.requestMIDIAccess({ sysex: true }).then(
        (access) => {
          if (gone) return;
          let port: MIDIInput | null = null;
          const handler = (e: MIDIMessageEvent) => {
            if (e.data) run(router.midi(e.data, ours));
          };
          // A footswitch plugged in, or plugged in again, while this screen is open is picked up here.
          const bind = () => {
            const found = rememberedPort([...access.inputs.values()], input) ?? null;
            if (found === port) return;
            port?.removeEventListener("midimessage", handler);
            port = found;
            port?.addEventListener("midimessage", handler);
          };
          bind();
          access.addEventListener("statechange", bind);
          stop = () => {
            access.removeEventListener("statechange", bind);
            port?.removeEventListener("midimessage", handler);
          };
        },
        () => {},
      );
    }
    return () => {
      gone = true;
      window.removeEventListener("keydown", onKey, true);
      stop();
    };
  }, [away, bindings, input]);
}
