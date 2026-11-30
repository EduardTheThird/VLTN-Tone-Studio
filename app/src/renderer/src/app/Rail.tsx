import type { LucideIcon } from "lucide-react";
import { AudioLines, AudioWaveform, Cable, LibraryBig, ListMusic, Settings2, Usb } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMyRigMode } from "@/state/my-rig-mode";
import { useNav, type Screen } from "@/state/nav";

const ITEMS: { screen: Screen; label: string; icon: LucideIcon }[] = [
  { screen: "rig", label: "Rig", icon: Cable },
  { screen: "library", label: "Presets", icon: LibraryBig },
  { screen: "setlist", label: "Preset setlists", icon: ListMusic },
  { screen: "tones", label: "Tones", icon: AudioWaveform },
  { screen: "device", label: "Device", icon: Usb },
  { screen: "song", label: "Songs & sets", icon: AudioLines },
];

/**
 * The rail in My rig mode (spec 188): Songs & sets first, where a show is prepared and played, and no Preset setlists, which are pedal-only
 * setlists easily confused with the song playlists. They stay reachable from the command palette and with My rig mode off.
 */
export function railItems(myRig: boolean): typeof ITEMS {
  if (!myRig) return ITEMS;
  const song = ITEMS.find((item) => item.screen === "song")!;
  return [song, ...ITEMS.filter((item) => item.screen !== "song" && item.screen !== "setlist")];
}

/**
 * Floating glass rail. The capture editor is reached from Tones, so it highlights
 * Tones; Device › Settings highlights Settings.
 */
export function Rail() {
  const screen = useNav((s) => s.screen);
  const param = useNav((s) => s.param);
  const go = useNav((s) => s.go);
  const myRig = useMyRigMode((s) => s.enabled);
  const settings = screen === "device" && param === "settings";
  const current = settings ? null : screen === "capture" ? "tones" : screen;
  return (
    <nav aria-label="Main" className="glass-float mb-3 ml-3 flex flex-col gap-0.5 rounded-xl py-2.5">
      {railItems(myRig).map(({ screen: s, label, icon: Icon }) => (
        <RailItem key={s} label={label} active={current === s} onClick={() => (s === "song" ? go(s, "songs") : go(s))}>
          <Icon className="size-5" aria-hidden />
        </RailItem>
      ))}
      <span className="flex-1" />
      <RailItem label="Settings" active={settings} onClick={() => go("device", "settings")}>
        <Settings2 className="size-5" aria-hidden />
      </RailItem>
    </nav>
  );
}

function RailItem({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "mx-2 flex max-w-20 flex-col items-center gap-1.5 rounded-lg px-1 text-center leading-tight pt-2.5 pb-2 text-[11px] font-medium text-silkscreen-3 transition-colors hover:bg-white/6 hover:text-silkscreen",
        active && "bg-white/14 text-silkscreen shadow-[inset_0_1px_0_rgb(255_255_255/0.18)] hover:bg-white/14",
      )}
    >
      {children}
      {label}
    </button>
  );
}
