import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { notifyError } from "@/app/notify";
import { host } from "@/host";
import { beatModelDownloaded } from "@/song/band/beat-model-files";
import { ANALYSIS_MODELS } from "@shared/host/song";

const MODEL = ANALYSIS_MODELS.find((model) => model.id === "beat_this")!;
const MEGABYTES = Math.round(MODEL.files.reduce((sum, file) => sum + file.bytes, 0) / 1_000_000);

/**
 * Downloads or removes the trained beat tracker (spec 183). While it is downloaded, every beat analysis uses it on the song's mix; without
 * it the built-in tracker runs. Songs analysed before keep their beats until they are analysed again.
 */
export function BeatModelSetting() {
  const [state, setState] = useState<"checking" | "missing" | "downloading" | "ready">("checking");
  const [fraction, setFraction] = useState(0);

  useEffect(() => {
    let active = true;
    void beatModelDownloaded()
      .then((ready) => active && setState(ready ? "ready" : "missing"))
      .catch(() => active && setState("missing"));
    return () => {
      active = false;
    };
  }, []);

  const download = async () => {
    setState("downloading");
    setFraction(0);
    const off = host.song.onModelProgress((p) => setFraction(p.total ? p.received / p.total : 0));
    try {
      await host.song.downloadModel(MODEL.id);
      setState("ready");
    } catch (error) {
      setState("missing");
      notifyError("Couldn't download the trained beat tracker", error);
    } finally {
      off();
    }
  };

  const remove = async () => {
    try {
      await host.song.deleteModel(MODEL.id);
      setState("missing");
    } catch (error) {
      notifyError("Couldn't remove the trained beat tracker", error);
    }
  };

  if (state === "checking") return null;
  if (state === "downloading") return <span className="text-sm text-silkscreen-3">Downloading… {Math.round(fraction * 100)}%</span>;
  if (state === "ready") {
    return (
      <>
        <span className="text-sm text-silkscreen-3">Downloaded</span>
        <Button variant="outline" size="sm" onClick={() => void remove()}>
          Remove
        </Button>
      </>
    );
  }
  return (
    <Button variant="outline" size="sm" onClick={() => void download()}>
      Download ({MEGABYTES} MB)
    </Button>
  );
}

export const BEAT_MODEL_LABEL = MODEL.label;
export const BEAT_MODEL_DESCRIPTION = `${MODEL.description} Used for every beat analysis once downloaded; songs analysed before change when they are analysed again.`;
