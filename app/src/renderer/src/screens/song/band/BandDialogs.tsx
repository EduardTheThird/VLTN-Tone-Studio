// The Band panel's dialogs: the RC-10R rhythm export and the questions asked before a clean render, a replace, an unlock or a remove.
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { RhythmExportDialog } from "../RhythmExportDialog";
import { replaceTitle } from "../band-panel-helpers";
import type { BandModel } from "./band-model";

export function BandDialogs({ band }: { band: BandModel }) {
  const {
    songKey,
    confirmClean,
    setConfirmClean,
    confirmReplace,
    setConfirmReplace,
    confirmRemove,
    setConfirmRemove,
    confirmUnlock,
    setConfirmUnlock,
    rhythmOpen,
    setRhythmOpen,
    rhythmGeneration,
    blocked,
    rhythmFresh,
    removeParts,
  } = band;
  return (
    <>
      {rhythmOpen && rhythmGeneration && (
        <RhythmExportDialog snapshot={rhythmGeneration.snapshot} songKey={songKey} disabled={blocked || !rhythmFresh} onClose={() => setRhythmOpen(false)} />
      )}

      <AlertDialog open={confirmClean !== null} onOpenChange={(open) => !open && setConfirmClean(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmClean?.question}</AlertDialogTitle>
            <AlertDialogDescription>
              A tone file is missing on this computer, so the part is rendered without its tone. Download the file or switch the tone to Clean to avoid this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep what I have</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const run = confirmClean?.run;
                setConfirmClean(null);
                run?.();
              }}
            >
              Generate clean
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmReplace !== null} onOpenChange={(open) => !open && setConfirmReplace(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{replaceTitle(confirmReplace?.kinds ?? [])}</AlertDialogTitle>
            <AlertDialogDescription>The rendered audio in the song is replaced. Your file is not changed, and you can use it again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my rendered part</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const run = confirmReplace?.run;
                setConfirmReplace(null);
                run?.();
              }}
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmUnlock !== null} onOpenChange={(open) => !open && setConfirmUnlock(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unlock {confirmUnlock?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Future generation will use the current band settings for this section.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep locked</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                confirmUnlock?.run();
                setConfirmUnlock(null);
              }}
            >
              Unlock section
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the generated parts?</AlertDialogTitle>
            <AlertDialogDescription>The generated drum and bass tracks are removed from the song. Your own tracks are kept.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
            <AlertDialogAction onClick={removeParts}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
