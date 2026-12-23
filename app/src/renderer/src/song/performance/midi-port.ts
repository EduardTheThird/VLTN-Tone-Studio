/** A MIDI port as this computer remembers it. */
export interface PortChoice {
  id: string;
  name: string;
  transport: "bluetooth" | "system";
}

export function rememberedPort<T extends { id: string; name?: string | null; state: string }>(ports: T[], choice: PortChoice | null): T | undefined {
  if (!choice) return;
  const connected = ports.filter((p) => p.state === "connected");
  const exact = connected.find((p) => p.id === choice.id);
  if (exact) return exact;
  const named = connected.filter((p) => p.name === choice.name);
  return named.length === 1 ? named[0] : undefined;
}
