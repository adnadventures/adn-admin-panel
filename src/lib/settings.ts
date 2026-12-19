import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { DEFAULT_SETTINGS, type AppSettings } from "@/lib/validators/settings";

const fetchCachedSettings = unstable_cache(
  async (): Promise<AppSettings> => {
    const snap = await adminDb.collection("settings").doc("app").get();
    const d = snap.data() ?? {};
    return {
      business: { ...DEFAULT_SETTINGS.business, ...d.business },
      gst: { ...DEFAULT_SETTINGS.gst, ...d.gst },
      fx: { ...DEFAULT_SETTINGS.fx, ...d.fx },
      quotaAlerts: { ...DEFAULT_SETTINGS.quotaAlerts!, ...d.quotaAlerts },
    };
  },
  ["app-settings-v1"],
  { revalidate: 60, tags: ["settings"] },
);

export const getSettings = cache(async (): Promise<AppSettings> => fetchCachedSettings());