import type { jsPDF } from 'jspdf';

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const MM_TO_PT = 72 / 25.4;

export type PdfTextSegment = {
  text: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  fontSizePt: number;
  bold: boolean;
};

/**
 * Normalizes characters outside WinAnsiEncoding so copied text from jsPDF's
 * built-in Helvetica font remains clean and readable across desktop and mobile viewers.
 */
export function sanitizePdfText(raw: string): string {
  return raw
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/[\u2713\u2714]/g, '*')
    .replace(/[\u2605\u2606]/g, '*')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function applyTextTransform(text: string, transform: string): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') {
    return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return text;
}

function isHiddenElement(el: HTMLElement): boolean {
  let current: HTMLElement | null = el;
  while (current) {
    const tag = current.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG') {
      return true;
    }
    const style = window.getComputedStyle(current);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0'
    ) {
      return true;
    }
    if (current.classList.contains('brochure-page')) break;
    current = current.parentElement;
  }
  return false;
}

/**
 * Extracts per-line text segments and exact page-relative coordinates (in mm)
 * from a rendered `.brochure-page` element without mutating the DOM or styles.
 */
export function extractPageTextSegments(
  pageEl: HTMLElement,
  fallbackWidthPx = 794,
  fallbackHeightPx = 1123,
): PdfTextSegment[] {
  const pageRect = pageEl.getBoundingClientRect();
  const pageWidthPx = pageRect.width > 0 ? pageRect.width : fallbackWidthPx;
  const pageHeightPx = pageRect.height > 0 ? pageRect.height : fallbackHeightPx;
  const scaleX = A4_WIDTH_MM / pageWidthPx;
  const scaleY = A4_HEIGHT_MM / pageHeightPx;

  const segments: PdfTextSegment[] = [];
  const walker = document.createTreeWalker(pageEl, NodeFilter.SHOW_TEXT);
  const range = document.createRange();

  let node: Node | null;
  while ((node = walker.nextNode())) {
    const rawValue = node.nodeValue ?? '';
    if (!rawValue.trim()) continue;
    const parentEl = node.parentElement;
    if (!parentEl || isHiddenElement(parentEl)) continue;

    const style = window.getComputedStyle(parentEl);
    const fontSizePx = Number.parseFloat(style.fontSize) || 12;
    const fontWeightNum = Number.parseInt(style.fontWeight, 10);
    const bold =
      style.fontWeight === 'bold' ||
      style.fontWeight === 'bolder' ||
      (!Number.isNaN(fontWeightNum) && fontWeightNum >= 600);
    const textTransform = style.textTransform;

    range.selectNodeContents(node);
    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0.5 && r.height > 0.5,
    );
    if (rects.length === 0) continue;

    // Fast path: single visual line
    if (rects.length === 1) {
      const rect = rects[0];
      const text = sanitizePdfText(applyTextTransform(rawValue, textTransform));
      if (!text) continue;
      if (
        rect.right < pageRect.left ||
        rect.left > pageRect.right ||
        rect.bottom < pageRect.top ||
        rect.top > pageRect.bottom
      ) {
        continue;
      }
      segments.push({
        text,
        xMm: Math.max(0, (rect.left - pageRect.left) * scaleX),
        yMm: Math.min(
          A4_HEIGHT_MM,
          Math.max(0, (rect.top - pageRect.top + rect.height * 0.78) * scaleY),
        ),
        widthMm: Math.max(1, rect.width * scaleX),
        fontSizePt: Math.max(4, Math.min(72, fontSizePx * scaleY * MM_TO_PT)),
        bold,
      });
      continue;
    }

    // Multi-line wrapped text node: group character offsets by line rect top
    const len = rawValue.length;
    let lineStart = 0;
    let prevTop: number | null = null;
    let prevRect: DOMRect | null = null;

    const flushLine = (start: number, end: number, rect: DOMRect | null) => {
      if (!rect || end <= start) return;
      const slice = rawValue.slice(start, end);
      const text = sanitizePdfText(applyTextTransform(slice, textTransform));
      if (!text) return;
      if (
        rect.right < pageRect.left ||
        rect.left > pageRect.right ||
        rect.bottom < pageRect.top ||
        rect.top > pageRect.bottom
      ) {
        return;
      }
      segments.push({
        text,
        xMm: Math.max(0, (rect.left - pageRect.left) * scaleX),
        yMm: Math.min(
          A4_HEIGHT_MM,
          Math.max(0, (rect.top - pageRect.top + rect.height * 0.78) * scaleY),
        ),
        widthMm: Math.max(1, rect.width * scaleX),
        fontSizePt: Math.max(4, Math.min(72, fontSizePx * scaleY * MM_TO_PT)),
        bold,
      });
    };

    for (let idx = 0; idx < len; idx++) {
      range.setStart(node, idx);
      range.setEnd(node, idx + 1);
      const charRect = range.getBoundingClientRect();
      if (charRect.width === 0 && charRect.height === 0) continue;

      if (prevTop === null) {
        prevTop = charRect.top;
        prevRect = charRect;
      } else if (Math.abs(charRect.top - prevTop) > Math.max(2, fontSizePx * 0.35)) {
        range.setStart(node, lineStart);
        range.setEnd(node, idx);
        const lineRect = range.getBoundingClientRect();
        flushLine(lineStart, idx, lineRect.width > 0 ? lineRect : prevRect);
        lineStart = idx;
        prevTop = charRect.top;
        prevRect = charRect;
      } else if (prevRect) {
        prevRect = charRect;
      }
    }

    if (lineStart < len) {
      range.setStart(node, lineStart);
      range.setEnd(node, len);
      const lineRect = range.getBoundingClientRect();
      flushLine(lineStart, len, lineRect.width > 0 ? lineRect : prevRect);
    }
  }

  return segments;
}

/**
 * Writes an invisible (`3 Tr`) PDF text layer onto the current jsPDF page so
 * every piece of text is selectable and copyable while preserving the exact visual raster.
 */
export function addSelectableTextLayer(
  pdf: jsPDF,
  pageEl: HTMLElement,
  fallbackWidthPx = 794,
  fallbackHeightPx = 1123,
): number {
  const segments = extractPageTextSegments(pageEl, fallbackWidthPx, fallbackHeightPx);
  for (const seg of segments) {
    pdf.setFont('helvetica', seg.bold ? 'bold' : 'normal');
    let fontSizePt = seg.fontSizePt;
    pdf.setFontSize(fontSizePt);

    const measuredWidth = pdf.getTextWidth(seg.text);
    if (measuredWidth > seg.widthMm * 1.05 && seg.widthMm > 1) {
      fontSizePt = Math.max(3.5, fontSizePt * (seg.widthMm / measuredWidth));
      pdf.setFontSize(fontSizePt);
    }

    pdf.text(seg.text, seg.xMm, seg.yMm, {
      renderingMode: 'invisible',
      baseline: 'alphabetic',
    });
  }
  return segments.length;
}
