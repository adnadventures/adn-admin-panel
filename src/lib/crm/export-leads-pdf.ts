import { jsPDF } from "jspdf";
import type { CrmLeadsExportPayload, ExportedCrmLead } from "@/app/api/crm/leads/export/route";

function formatReportDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatGeneratedTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function cleanText(val?: string | null): string {
  const trimmed = (val ?? "").trim();
  return trimmed.length > 0 ? trimmed : "—";
}

type ColumnDef = {
  header: string;
  width: number;
  getValue: (lead: ExportedCrmLead, index: number) => string;
};

const COLUMNS: ColumnDef[] = [
  { header: "#", width: 10, getValue: (_lead, index) => String(index + 1) },
  { header: "Lead Name", width: 42, getValue: (lead) => cleanText(lead.name) },
  { header: "Phone", width: 32, getValue: (lead) => cleanText(lead.phone) },
  { header: "Email", width: 48, getValue: (lead) => cleanText(lead.email) },
  { header: "Company", width: 34, getValue: (lead) => cleanText(lead.company) },
  { header: "Salesperson", width: 30, getValue: (lead) => cleanText(lead.assignedToName) },
  { header: "Source", width: 25, getValue: (lead) => cleanText(lead.leadSource) },
  { header: "Created", width: 25, getValue: (lead) => formatReportDate(lead.createdAt) },
  {
    header: "Follow-up",
    width: 25,
    getValue: (lead) => formatReportDate(lead.activityDate || lead.expectedClosing),
  },
];

export function exportCrmLeadsPdf(payload: CrmLeadsExportPayload): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const marginX = 13; // Total columns width = 271mm (13 + 271 + 13 = 297mm)
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 16;
  const lineHeight = 4.2;

  let y = 14;

  // Report Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(180, 120, 20);
  doc.text("ADN ADVENTURES", marginX, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${formatGeneratedTimestamp(payload.generatedAt)}`, pageWidth - marginX, y, {
    align: "right",
  });

  y += 6.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text("CRM Pipeline Leads Report", marginX, y);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Total Leads: ${payload.totalLeads}`, pageWidth - marginX, y, { align: "right" });

  y += 4;
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.5);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 7;

  const drawTableHeader = () => {
    const headerHeight = 7.5;
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y, contentWidth, headerHeight, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);

    let x = marginX;
    for (const col of COLUMNS) {
      doc.text(col.header, x + 2, y + 5);
      x += col.width;
    }
    y += headerHeight;
  };

  const ensureSpace = (neededHeight: number, repeatStageHeader?: { name: string; count: number }) => {
    if (y + neededHeight <= bottomLimit) return;
    doc.addPage();
    y = 14;
    if (repeatStageHeader) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      doc.text(
        `${repeatStageHeader.name.toUpperCase()} (${repeatStageHeader.count} ${repeatStageHeader.count === 1 ? "Lead" : "Leads"}) — continued`,
        marginX,
        y,
      );
      y += 4.5;
      drawTableHeader();
    }
  };

  for (const stage of payload.stages) {
    // Ensure stage heading + table header + at least 1 row fits cleanly
    ensureSpace(22);

    // Stage Banner
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, contentWidth, 8, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(stage.stageName.toUpperCase(), marginX + 3, y + 5.4);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${stage.leads.length} ${stage.leads.length === 1 ? "Lead" : "Leads"}`,
      pageWidth - marginX - 3,
      y + 5.4,
      { align: "right" },
    );
    y += 9;

    if (stage.leads.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text("No leads in this stage.", marginX + 3, y + 4.5);
      y += 10;
      continue;
    }

    drawTableHeader();

    stage.leads.forEach((lead, index) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);

      const cellLines = COLUMNS.map((col) => {
        const text = col.getValue(lead, index);
        return doc.splitTextToSize(text, col.width - 3.5) as string[];
      });
      const maxLines = Math.max(1, ...cellLines.map((lines) => lines.length));
      const rowHeight = Math.max(6.8, maxLines * lineHeight + 3);

      ensureSpace(rowHeight, { name: stage.stageName, count: stage.leads.length });

      if (index % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentWidth, rowHeight, "F");
      }

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(marginX, y + rowHeight, pageWidth - marginX, y + rowHeight);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(30, 41, 59);

      let x = marginX;
      cellLines.forEach((lines, colIdx) => {
        const col = COLUMNS[colIdx];
        lines.forEach((line, lineIdx) => {
          doc.text(line, x + 2, y + 4.3 + lineIdx * lineHeight);
        });
        x += col.width;
      });

      y += rowHeight;
    });

    y += 6;
  }

  // Page Numbers on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("ADN Adventures • CRM Pipeline Leads Report", marginX, pageHeight - 8);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 8, { align: "right" });
  }

  const dateSlug = payload.generatedAt.slice(0, 10);
  doc.save(`adn-crm-leads-report-${dateSlug}.pdf`);
}
