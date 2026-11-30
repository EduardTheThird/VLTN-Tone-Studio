import { create } from "zustand";

// My rig mode (spec 188): the app is set up around one performer's own rig, a GP-180 on USB with its downstream pedals. With it on, the
// screens name the GP-180 alone, leave out the Bluetooth and other pedal families' choices, put Songs & sets first and keep the Play tab for
// playing. Off is the full app as before. Saved on this computer.

export const MY_RIG_MODE_KEY = "vltn.ui.my-rig-mode.v1";

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Whether My rig mode was turned on. Off when nothing is saved or storage is unavailable. */
export function readMyRigMode(store: Storage | null = storage()): boolean {
  try {
    return store?.getItem(MY_RIG_MODE_KEY) === "on";
  } catch {
    return false;
  }
}

interface MyRigMode {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

export const useMyRigMode = create<MyRigMode>()((set) => ({
  enabled: readMyRigMode(),
  setEnabled: (enabled) => {
    try {
      storage()?.setItem(MY_RIG_MODE_KEY, enabled ? "on" : "off");
    } catch {
      /* storage unavailable: the choice lasts for this run */
    }
    set({ enabled });
  },
}));

/** The name of the pedal the app drives: the GP-180 alone in My rig mode, else both models the controls fit. */
export function gpName(myRig: boolean): string {
  return myRig ? "GP-180" : "GP-150 / GP-180";
}

/** A MIDI channel's label, with the names of the pedals that listen on it in My rig mode, such as "16 · GP-180". */
export function channelLabel(channel: number, pedals: readonly { name: string; channel: number }[], myRig: boolean): string {
  if (!myRig) return String(channel);
  const names = pedals.filter((pedal) => pedal.channel === channel).map((pedal) => pedal.name);
  return names.length ? `${channel} · ${names.join(", ")}` : String(channel);
}
