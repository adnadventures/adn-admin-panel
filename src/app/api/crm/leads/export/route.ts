import { getCurrentUser } from "@/lib/auth/session";
import { listCrmStages } from "@/lib/data/crm";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { CrmLead } from "@/types/crm";

export const dynamic = "force-dynamic";

export type ExportedCrmLead = {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  company: string;
  assignedToName: string;
  stageId: string;
  stageName: string;
  leadSource: string;
  leadStatus: string;
  createdAt: string;
  activityDate: string;
  expectedClosing: string;
  expectedRevenue: number;
};

export type ExportedCrmStageGroup = {
  stageId: string;
  stageName: string;
  sequence: number;
  leads: ExportedCrmLead[];
};

export type CrmLeadsExportPayload = {
  generatedAt: string;
  totalLeads: number;
  stages: ExportedCrmStageGroup[];
};

const PAGE_BATCH_SIZE = 500;

async function fetchAllActiveCrmLeads(): Promise<CrmLead[]> {
  const leadsCol = adminDb.collection(COL.crmLeads);
  const allLeads: CrmLead[] = [];
  const seenIds = new Set<string>();
  let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | undefined;

  while (true) {
    let query = leadsCol
      .where("isDeleted", "==", false)
      .orderBy("__name__")
      .limit(PAGE_BATCH_SIZE);

    if (lastDoc) {
      query = query.startAfter(lastDoc);
    }

    const snap = await query.get();
    if (snap.empty) break;

    for (const doc of snap.docs) {
      if (seenIds.has(doc.id)) continue;
      seenIds.add(doc.id);
      allLeads.push(serializeDoc<CrmLead>(doc));
    }

    if (snap.docs.length < PAGE_BATCH_SIZE) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  return allLeads;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "admin") {
    return Response.json(
      { error: "Forbidden: Only Admin users can export CRM leads." },
      { status: 403 },
    );
  }

  try {
    const [stages, leads] = await Promise.all([
      listCrmStages(),
      fetchAllActiveCrmLeads(),
    ]);

    const sortedLeads = [...leads].sort((a, b) =>
      (b.createdAt || "").localeCompare(a.createdAt || ""),
    );

    const stageBuckets = new Map<string, ExportedCrmStageGroup>();
    for (const stage of stages) {
      stageBuckets.set(stage.id, {
        stageId: stage.id,
        stageName: stage.name,
        sequence: stage.sequence,
        leads: [],
      });
    }

    const firstStage = stages.find((s) => s.sequence === 1) ?? stages[0];
    const unmatchedLeads: ExportedCrmLead[] = [];

    for (const lead of sortedLeads) {
      const targetStageId =
        lead.stageId && stageBuckets.has(lead.stageId)
          ? lead.stageId
          : !lead.stageId && firstStage
            ? firstStage.id
            : "";

      const sanitized: ExportedCrmLead = {
        id: lead.id,
        name: lead.name || lead.contactName || "",
        contactName: lead.contactName || "",
        phone: lead.phone || "",
        email: lead.email || "",
        company: lead.company || "",
        assignedToName: lead.assignedToName || "Admin",
        stageId: targetStageId || lead.stageId || "",
        stageName:
          (targetStageId ? stageBuckets.get(targetStageId)?.stageName : lead.stageName) || "",
        leadSource: lead.leadSource || "",
        leadStatus: lead.leadStatus || "",
        createdAt: lead.createdAt || "",
        activityDate: lead.activityDate || "",
        expectedClosing: lead.expectedClosing || "",
        expectedRevenue: typeof lead.expectedRevenue === "number" ? lead.expectedRevenue : 0,
      };

      if (targetStageId && stageBuckets.has(targetStageId)) {
        stageBuckets.get(targetStageId)!.leads.push(sanitized);
      } else {
        unmatchedLeads.push(sanitized);
      }
    }

    const groupedStages = Array.from(stageBuckets.values()).sort(
      (a, b) => a.sequence - b.sequence,
    );
    if (unmatchedLeads.length > 0) {
      groupedStages.push({
        stageId: "other",
        stageName: "Other",
        sequence: Number.MAX_SAFE_INTEGER,
        leads: unmatchedLeads,
      });
    }

    const payload: CrmLeadsExportPayload = {
      generatedAt: new Date().toISOString(),
      totalLeads: sortedLeads.length,
      stages: groupedStages,
    };

    return Response.json(payload, {
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[CRM Export API] Failed to export CRM leads:", error);
    return Response.json(
      { error: "Could not load CRM leads for export. Please try again." },
      { status: 500 },
    );
  }
}
