import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useOutputSettings } from "@/song/audio/output-settings";
import { applyMixerPreset, findMixer, mixerProfileFor, mixerRouteIssues, usesMixerPreset, type MixerProfile } from "@/song/audio/mixer-profiles";
import type { OutputDevice } from "@/song/audio/outputs";
import { useStageActivity } from "@/state/stage-activity";

/** The desk steps for a mixer, as a list for the setup sheet and the outputs card. */
export function MixerSheetSection({ profile }: { profile: MixerProfile }) {
  return (
    <section aria-label={`${profile.name} setup`} className="space-y-1 rounded border border-seam p-2">
      <h3 className="font-semibold">{profile.name}</h3>
      <ol className="list-decimal pl-5">
        {profile.sheet.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}

/** The mixer the saved Main output names, for the rig setup sheet. Null when Main is not a known mixer. */
export function useSavedMixer(): MixerProfile | null {
  const label = useOutputSettings((s) => s.config.label);
  return label ? mixerProfileFor(label) : null;
}

/**
 * The mixer part of the rig audio check: what is wrong with the routing for a known mixer, a button that sets the mixer's routing in
 * one tap, and the desk steps. Shows nothing when no known mixer is connected or saved.
 */
export function MixerSetup({ devices, outputChannels, clickEnabled }: { devices: OutputDevice[]; outputChannels?: number; clickEnabled: boolean }) {
  const config = useOutputSettings((s) => s.config);
  const update = useOutputSettings((s) => s.update);
  const busy = useStageActivity((s) => s.busy);
  const [steps, setSteps] = useState(false);
  const listed = findMixer(devices);
  const saved = config.label ? mixerProfileFor(config.label) : null;
  // The channel count belongs to the device the player opened, so it only says something about a mixer that is Main.
  const issues = mixerRouteIssues({ devices, config, outputChannels: saved ? outputChannels : undefined, usesClick: clickEnabled });
  const profile = listed?.profile ?? saved;
  if (!profile && !issues.length) return null;
  const ready = !!listed && usesMixerPreset(config, listed.device, listed.profile);
  return (
    <div aria-label="Mixer setup" className="space-y-2">
      {issues.map((issue) => (
        <p key={issue.code} role={issue.level === "error" ? "alert" : undefined} className={issue.level === "advice" ? undefined : "text-amber-400"}>
          {issue.text}
        </p>
      ))}
      {listed && ready && (
        <p>
          {listed.profile.name}: backing on {listed.profile.returnNames[0]}, click on {listed.profile.returnNames[listed.profile.buses.click?.[0] ?? 2]}.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {listed && !ready && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => update(applyMixerPreset(config, listed.device, listed.profile))}>
            Use {listed.profile.name}: backing on {listed.profile.returnNames[0]}, click on {listed.profile.returnNames[listed.profile.buses.click?.[0] ?? 2]}
          </Button>
        )}
        {profile && (
          <Button variant="outline" size="sm" aria-expanded={steps} onClick={() => setSteps(!steps)}>
            {steps ? "Hide mixer steps" : "Mixer steps"}
          </Button>
        )}
      </div>
      {profile && steps && <MixerSheetSection profile={profile} />}
    </div>
  );
}
