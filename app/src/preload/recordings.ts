import type { RecordingsApi } from "@shared/host/recordings";
import { invoke } from "./invoke";

export const recordingsApi: RecordingsApi = {
  start: (name, format, notes) => invoke("recordings:start", name, format, notes),
  append: (id, bytes) => invoke("recordings:append", id, bytes),
  finish: (id) => invoke("recordings:finish", id),
  cancel: (id) => invoke("recordings:cancel", id),
  reveal: () => invoke("recordings:reveal"),
};
