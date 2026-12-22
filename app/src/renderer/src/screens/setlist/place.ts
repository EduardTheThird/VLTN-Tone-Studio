// The place in the open setlist. A set may use the same preset more than once, so the pedal's slot alone does not say where the
// player is: the item last reached is remembered for this session, and stepping goes on from there.
import { create } from "zustand";
import { requestPresetSwitch } from "@/app/preset-switch";
import { useDevice } from "@/state/device";
import { placeOf, type SetlistItem } from "./setlist";
import { useSetlists } from "./store";

/** The item last reached, by its id. Null before the first one. */
export const usePlace = create<{ itemId: string | null }>(() => ({ itemId: null }));

/** Switches the pedal to an item and makes it the place. An item on the slot that already plays only moves the place. */
export async function goToItem(item: SetlistItem): Promise<void> {
  await requestPresetSwitch(item.slot);
  // The switch may still wait for "Save your changes?", or may have failed. The place then follows the pedal, below.
  if (useDevice.getState().slot === item.slot) usePlace.setState({ itemId: item.id });
}

/**
 * When the pedal changes preset, by its own footswitch for one, the place moves on to the next item that uses that slot. Runs for as long
 * as the app does (see useSetlistRemote). Returns a function that stops it.
 */
export function followPedal(): () => void {
  return useDevice.subscribe(({ slot }, before) => {
    if (slot === before.slot || slot === null) return;
    const { setlists, currentId } = useSetlists.getState();
    const items = setlists.find(({ id }) => id === currentId)?.items ?? [];
    const at = placeOf(items, slot, usePlace.getState().itemId);
    if (at >= 0) usePlace.setState({ itemId: items[at].id });
  });
}
