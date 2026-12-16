import { UNPLUGGED_MAX, type UnpluggedPlan } from "@shared/entry-overrides";

const field = "rounded border border-seam bg-transparent p-2";

const PARTS: { key: keyof UnpluggedPlan; name: string; hint: string }[] = [
  { key: "chord", name: "last safe chord", hint: "Last safe chord, such as Am" },
  { key: "phrase", name: "phrase to repeat", hint: "Phrase to repeat, such as the intro riff" },
  { key: "patch", name: "patch to select", hint: "Patch to select by hand, such as Clean A2" },
  { key: "count", name: "count", hint: "Count, such as 4 bars then stop" },
  { key: "ending", name: "ending", hint: "Ending, such as ring out on Am" },
];

/**
 * Spec 232: how to finish one entry on the instrument alone if the playback stops. The parts print on the emergency strip, which works
 * with the computer off. Every part is optional.
 */
export function UnpluggedPlanFields({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: UnpluggedPlan | undefined;
  disabled?: boolean;
  onChange(next: UnpluggedPlan): void;
}) {
  const filled = PARTS.some(({ key }) => value?.[key]?.trim());
  return (
    <details className="text-sm">
      <summary className="cursor-pointer">{filled ? "Edit plan if the playback stops" : "Plan if the playback stops"}</summary>
      <div className="grid gap-2 sm:grid-cols-2">
        {PARTS.map(({ key, name, hint }) => (
          <input
            key={key}
            aria-label={`${label} ${name}`}
            placeholder={hint}
            className={field}
            maxLength={UNPLUGGED_MAX}
            disabled={disabled}
            value={value?.[key] ?? ""}
            onChange={(event) => onChange({ ...value, [key]: event.target.value || undefined })}
          />
        ))}
      </div>
    </details>
  );
}
