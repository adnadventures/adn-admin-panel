"use client";

import * as React from "react";
import type { FieldValues, UseFormReset } from "react-hook-form";
import { toast } from "sonner";
import { useSessionUser } from "@/components/layout/session-user-context";
import { buildDraftKey, deleteDraft, loadDraft, saveDraft } from "@/lib/draft-storage";

type UseFormDraftOptions<T extends FieldValues> = {
  module: string;
  recordId?: string | null;
  enabled?: boolean;
  values: T;
  isDirty: boolean;
  serverUpdatedAt?: string | null;
  reset: UseFormReset<T>;
  onRestored?: (restored: T) => void;
};

export function useFormDraftRecovery<T extends FieldValues>({
  module,
  recordId = null,
  enabled = true,
  values,
  isDirty,
  serverUpdatedAt,
  reset,
  onRestored,
}: UseFormDraftOptions<T>) {
  const { uid } = useSessionUser();
  const draftKey = React.useMemo(
    () => buildDraftKey(uid, module, recordId),
    [uid, module, recordId],
  );
  const [hydrated, setHydrated] = React.useState(false);
  const latestValuesRef = React.useRef(values);
  const isDirtyRef = React.useRef(isDirty);
  const onRestoredRef = React.useRef(onRestored);
  const debounceTimerRef = React.useRef<number | null>(null);
  const clearedRef = React.useRef(false);

  React.useEffect(() => {
    latestValuesRef.current = values;
  }, [values]);

  React.useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  React.useEffect(() => {
    onRestoredRef.current = onRestored;
  }, [onRestored]);

  // Restore unfinished local draft on mount
  React.useEffect(() => {
    if (!enabled) {
      queueMicrotask(() => setHydrated(true));
      return;
    }

    let cancelled = false;
    void loadDraft<T>(draftKey).then((draft) => {
      if (cancelled) return;
      const serverMs = serverUpdatedAt ? Date.parse(serverUpdatedAt) : 0;
      const validServerMs = Number.isFinite(serverMs) ? serverMs : 0;

      if (draft && !draft.synced && draft.data && draft.updatedAt > validServerMs) {
        reset(draft.data);
        onRestoredRef.current?.(draft.data);
        toast.info("Recovered unsaved local draft", {
          description: "Your previous unfinished edits were restored.",
        });
      }
      setHydrated(true);
    });

    return () => {
      cancelled = true;
    };
  }, [draftKey, enabled, reset, serverUpdatedAt]);

  // Debounced IndexedDB persistence on field changes
  React.useEffect(() => {
    if (!enabled || !hydrated || !isDirty) return;
    clearedRef.current = false;

    const serverMs = serverUpdatedAt ? Date.parse(serverUpdatedAt) : null;
    const timer = window.setTimeout(() => {
      if (clearedRef.current || !isDirtyRef.current) return;
      void saveDraft({
        key: draftKey,
        userId: uid,
        module,
        recordId: recordId ?? null,
        updatedAt: Date.now(),
        baseServerUpdatedAt: serverMs && Number.isFinite(serverMs) ? serverMs : null,
        synced: false,
        data: latestValuesRef.current,
      });
    }, 250);
    debounceTimerRef.current = timer;

    return () => {
      window.clearTimeout(timer);
      if (debounceTimerRef.current === timer) {
        debounceTimerRef.current = null;
      }
    };
  }, [draftKey, enabled, hydrated, isDirty, module, recordId, serverUpdatedAt, uid, values]);

  // Emergency flush on tab hide / page unload / power-loss prep
  React.useEffect(() => {
    if (!enabled || !hydrated) return;
    const flushNow = () => {
      if (clearedRef.current || !isDirtyRef.current) return;
      const serverMs = serverUpdatedAt ? Date.parse(serverUpdatedAt) : null;
      void saveDraft({
        key: draftKey,
        userId: uid,
        module,
        recordId: recordId ?? null,
        updatedAt: Date.now(),
        baseServerUpdatedAt: serverMs && Number.isFinite(serverMs) ? serverMs : null,
        synced: false,
        data: latestValuesRef.current,
      });
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") flushNow();
    };
    window.addEventListener("pagehide", flushNow);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("pagehide", flushNow);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [draftKey, enabled, hydrated, module, recordId, serverUpdatedAt, uid]);

  const clearDraft = React.useCallback(async () => {
    clearedRef.current = true;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    await deleteDraft(draftKey);
  }, [draftKey]);

  return { clearDraft };
}
