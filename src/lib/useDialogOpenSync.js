import { useEffect } from 'react';

/**
 * Keeps a native <dialog> in sync with a boolean open flag.
 * Extracted from the seven near-identical ref-sync effects in LogWorkout.
 */
export function useDialogOpenSync(dialogRef, isOpen) {
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen && !dlg.open) dlg.showModal();
    if (!isOpen && dlg.open) dlg.close();
  }, [dialogRef, isOpen]);
}
