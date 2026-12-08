"use client";

import React, { useState, useRef, useEffect } from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import {
  Download,
  RotateCcw,
  Plus,
  Trash2,
  FileText,
  Loader2,
  Save,
  Check,
  Pencil,
  X,
  Eye,
  EyeOff,
  ChevronDown,
  Layers,
} from 'lucide-react';
import {
  defaultAirplaneDetails,
  defaultBusDetails,
  defaultData,
  defaultPageVisibility,
  defaultTrainDetails,
  isPageVisible,
  PAGES,
  uid,
  GOLD,
  MAX_READABLE_PRICE_ROWS,
  PAGE_WIDTH,
  PAGE_HEIGHT,
  type BrochureData,
  type PageKey,
  type TrainDetails,
  type TrainLegDetails,
  type TransportType,
} from '@/lib/package-builder/brochure-defaults';
import { BrochurePage, buildPageList } from '@/components/package-builder/brochure-pages';
import './brochure.css';
import {
  Field,
  TextInput,
  TextArea,
  ImageUpload,
  ListEditor,
} from '@/components/package-builder/editors';

const STORAGE_KEY = 'adn_brochure_v1';

const migrateSavedData = (saved: unknown): BrochureData => {
  const fresh = defaultData();
  if (!saved || typeof saved !== 'object') return fresh;

  const next = structuredClone(saved) as Partial<BrochureData>;
  const hasGalleryImages = Array.isArray(next.gallery) && next.gallery.some((g) => g?.img);

  if (!hasGalleryImages) {
    next.gallery = fresh.gallery;
  }

  return {
    ...fresh,
    ...next,
    itineraryHeading:
      typeof next.itineraryHeading === 'string' && next.itineraryHeading.trim()
        ? next.itineraryHeading
        : fresh.itineraryHeading || 'Day-wise Itinerary',
    whyHeading:
      typeof next.whyHeading === 'string' && next.whyHeading.trim()
        ? next.whyHeading
        : fresh.whyHeading || 'Why Travel With Us?',
    inclusionsHeading:
      typeof next.inclusionsHeading === 'string' && next.inclusionsHeading.trim()
        ? next.inclusionsHeading
        : fresh.inclusionsHeading || 'Inclusions & Exclusions',
    priceHeading: typeof next.priceHeading === 'string' ? next.priceHeading : fresh.priceHeading || '',
    transportHeading:
      typeof next.transportHeading === 'string' && next.transportHeading.trim()
        ? next.transportHeading
        : fresh.transportHeading || 'Transport Information',
    galleryHeading:
      typeof next.galleryHeading === 'string' && next.galleryHeading.trim()
        ? next.galleryHeading
        : fresh.galleryHeading || 'Our Happy Travellers',
    termsHeading:
      typeof next.termsHeading === 'string' && next.termsHeading.trim()
        ? next.termsHeading
        : fresh.termsHeading || 'Terms & Policies',
    paymentHeading:
      typeof next.paymentHeading === 'string' && next.paymentHeading.trim()
        ? next.paymentHeading
        : fresh.paymentHeading || 'Payment Details',
    cover: { ...fresh.cover, ...(next.cover || {}) },
    why: Array.isArray(next.why) && next.why.length ? next.why : fresh.why,
    days: (Array.isArray(next.days) && next.days.length ? next.days : fresh.days).map((dd, idx) => {
      const dayNum = typeof dd?.dayNumber === 'number' ? dd.dayNumber : idx + 1;
      return {
        ...dd,
        id: dd?.id || uid(),
        dayNumber: dayNum,
        title: dd?.title || `Day ${dayNum}`,
        activitiesHeading: dd?.activitiesHeading ?? 'Activities / Places',
        activities: Array.isArray(dd?.activities) ? dd.activities : [],
        highlightsHeading: dd?.highlightsHeading ?? `Day ${dayNum} Highlights`,
        highlights: Array.isArray(dd?.highlights) ? dd.highlights : [],
        imgTop: dd?.imgTop ?? null,
        imgBottom: dd?.imgBottom ?? null,
      };
    }),
    inclusions: Array.isArray(next.inclusions) && next.inclusions.length ? next.inclusions : fresh.inclusions,
    exclusions: Array.isArray(next.exclusions) && next.exclusions.length ? next.exclusions : fresh.exclusions,
    priceRows: Array.isArray(next.priceRows) && next.priceRows.length ? next.priceRows : fresh.priceRows,
    priceNotes: Array.isArray(next.priceNotes) && next.priceNotes.length ? next.priceNotes : fresh.priceNotes,
    train: {
      ...defaultTrainDetails(),
      ...(next.train || {}),
      transportType: next.train?.transportType ?? 'train',
      airplane: { ...defaultAirplaneDetails(), ...(next.train?.airplane || {}) },
      bus: { ...defaultBusDetails(), ...(next.train?.bus || {}) },
      journeyPoints: Array.isArray(next.train?.journeyPoints) ? next.train.journeyPoints : [],
      onward: { ...defaultTrainDetails().onward, ...(next.train?.onward || {}) },
      returnLeg: { ...defaultTrainDetails().returnLeg, ...(next.train?.returnLeg || {}) },
    },
    gallery: Array.isArray(next.gallery) && next.gallery.length ? next.gallery : fresh.gallery,
    terms: Array.isArray(next.terms) && next.terms.length ? next.terms : fresh.terms,
    paymentCharges: Array.isArray(next.paymentCharges) && next.paymentCharges.length ? next.paymentCharges : fresh.paymentCharges,
    cancellation: Array.isArray(next.cancellation) && next.cancellation.length ? next.cancellation : fresh.cancellation,
    payment: { ...fresh.payment, ...(next.payment || {}) },
    pageVisibility: {
      ...defaultPageVisibility(),
      ...(next.pageVisibility || {}),
    },
  };
};

export function PackageBuilderView() {
  const [data, setData] = useState<BrochureData>(defaultData);
  const [active, setActive] = useState<PageKey>('cover');
  const [activeDay, setActiveDay] = useState<number>(0);
  const [generating, setGenerating] = useState<boolean>(false);
  const [draftSaved, setDraftSaved] = useState<boolean>(false);
  const [pagesMenuOpen, setPagesMenuOpen] = useState<boolean>(false);
  const [scale, setScale] = useState<number>(0.5);
  const previewWrap = useRef<HTMLDivElement | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);
  const pagesMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pagesMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (pagesMenuRef.current && !pagesMenuRef.current.contains(e.target as Node)) {
        setPagesMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPagesMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [pagesMenuOpen]);

  // Safe client-side hydration from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        setData(migrateSavedData(JSON.parse(raw)));
      }
    } catch {
      // ignore storage access errors
    }
  }, []);

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore
    }
    setDraftSaved(false);
  }, [data]);

  // Responsive preview scaling
  useEffect(() => {
    const fit = () => {
      if (!previewWrap.current) return;
      const w = previewWrap.current.clientWidth - 48;
      setScale(Math.max(0.2, Math.min(1, w / PAGE_WIDTH)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const set = (fn: (draft: BrochureData) => void) =>
    setData((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });

  const addDay = () => {
    set((d) => {
      const n = d.days.length + 1;
      d.days.push({
        id: uid(),
        dayNumber: n,
        title: `Day ${n}`,
        activitiesHeading: 'Activities / Places',
        activities: [{ id: uid(), text: '' }],
        highlightsHeading: `Day ${n} Highlights`,
        highlights: [{ id: uid(), text: '' }],
        imgTop: null,
        imgBottom: null,
      });
    });
    setActive('days');
    setActiveDay(data.days.length);
  };

  const removeDay = (i: number) => {
    set((d) => {
      d.days.splice(i, 1);
    });
    setActiveDay((p) => Math.max(0, p - (i <= p ? 1 : 0)));
  };

  const reset = () => {
    if (!window.confirm('Clear all fields and start a new package?')) return;
    const fresh = defaultData();
    setData(fresh);
    setActive('cover');
    setActiveDay(0);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
  };

  const saveDraft = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      setDraftSaved(true);
    } catch {
      window.alert('Draft could not be saved. Browser storage may be full or unavailable.');
    }
  };

  const generatePDF = async () => {
    if (!exportRef.current || generating) return;
    if (isPageVisible(data, 'price') && data.priceRows.length > MAX_READABLE_PRICE_ROWS) {
      window.alert(
        `Price Chart has ${data.priceRows.length} rows, which exceeds the readable single-page A4 limit (${MAX_READABLE_PRICE_ROWS} rows). Please reduce to ${MAX_READABLE_PRICE_ROWS} rows or fewer before exporting PDF.`,
      );
      return;
    }
    setGenerating(true);
    await new Promise((r) => setTimeout(r, 60));
    try {
      const exportRootEl = exportRef.current;
      const imgs = Array.from(exportRootEl.querySelectorAll('img'));
      await Promise.all([
        document.fonts ? document.fonts.ready : Promise.resolve(),
        ...imgs.map((img) => {
          if (img.complete) {
            return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
          }
          return new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          });
        }),
      ]);

      const pages = Array.from(exportRootEl.querySelectorAll('.brochure-page')) as HTMLElement[];
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });

      for (let i = 0; i < pages.length; i++) {
        const targetPage = pages[i];
        const canvas = await html2canvas(targetPage, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          width: PAGE_WIDTH,
          height: PAGE_HEIGHT,
          windowWidth: PAGE_WIDTH,
          windowHeight: PAGE_HEIGHT,
          scrollX: 0,
          scrollY: 0,
          onclone: (clonedDocument) => {
            const fixStyle = clonedDocument.createElement('style');
            fixStyle.textContent = `
              [data-export-root] {
                position: fixed !important;
                left: 0 !important;
                top: 0 !important;
                width: ${PAGE_WIDTH}px !important;
                height: auto !important;
                overflow: visible !important;
                transform: none !important;
              }
              [data-export-root] .brochure-page {
                width: ${PAGE_WIDTH}px !important;
                height: ${PAGE_HEIGHT}px !important;
                min-width: ${PAGE_WIDTH}px !important;
                max-width: ${PAGE_WIDTH}px !important;
                min-height: ${PAGE_HEIGHT}px !important;
                max-height: ${PAGE_HEIGHT}px !important;
                transform: none !important;
                margin: 0 !important;
                box-shadow: none !important;
              }
              [data-export-root] .brochure-page .page-inner {
                flex: 1 1 auto !important;
                height: 100% !important;
                min-height: 0 !important;
              }
              [data-export-root] .brochure-page *,
              [data-export-root] .brochure-page *::before,
              [data-export-root] .brochure-page *::after {
                backdrop-filter: none !important;
                -webkit-backdrop-filter: none !important;
              }
              [data-export-root] .brochure-page .collage-item {
                transform: none !important;
              }
            `;
            clonedDocument.head.appendChild(fixStyle);
          },
        });
        const img = canvas.toDataURL('image/jpeg', 0.92);
        if (i > 0) pdf.addPage('a4', 'portrait');
        pdf.addImage(img, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
        await new Promise((r) => setTimeout(r, 0));
      }
      const name = (data.cover.destination || 'package').toString().toLowerCase().replace(/\s+/g, '-');
      pdf.save(`adn-${name}-tour-package.pdf`);
    } catch (e: unknown) {
      window.alert('PDF generation failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setGenerating(false);
    }
  };

  const previewPage = active === 'days' ? 'day' : active;
  const pageList = buildPageList(data);
  const activePageVisible = isPageVisible(data, active);
  const previewPageIndex = pageList.findIndex((p) =>
    active === 'days' ? p.page === 'day' && (p.dayIndex ?? 0) === activeDay : p.page === previewPage,
  );
  const previewPageNum = previewPageIndex >= 0 ? previewPageIndex + 1 : 1;
  const enabledPageCount = PAGES.filter((p) => isPageVisible(data, p.key)).length;

  const togglePageVisibility = (key: PageKey) => {
    set((d) => {
      const current = { ...defaultPageVisibility(), ...(d.pageVisibility || {}) };
      current[key] = !current[key];
      d.pageVisibility = current;
    });
  };

  return (
    <div className="flex h-[calc(100vh-5rem)] min-h-[720px] w-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm">
      {/* Top bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-md"
            style={{ background: GOLD }}
          >
            <FileText className="text-white" size={20} />
          </div>
          <div>
            <h1
              className="text-base font-bold text-slate-800"
              style={{ fontFamily: 'Playfair Display, Georgia, serif' }}
            >
              ADN Adventures
            </h1>
            <p className="text-xs text-slate-500">Tour Package PDF Generator</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div ref={pagesMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setPagesMenuOpen((o) => !o)}
              aria-expanded={pagesMenuOpen}
              aria-haspopup="menu"
              className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            >
              <Layers size={15} />
              <span>Manage Pages</span>
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                {enabledPageCount}/{PAGES.length}
              </span>
              <ChevronDown size={14} className={`transition-transform ${pagesMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {pagesMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-50 mt-1.5 max-h-[75vh] w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1.5 shadow-lg"
              >
                <div className="border-b border-slate-100 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Page Visibility
                </div>
                {PAGES.map((p) => {
                  const visible = isPageVisible(data, p.key);
                  return (
                    <button
                      key={p.key}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={visible}
                      onClick={() => togglePageVisibility(p.key)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition hover:bg-slate-50"
                    >
                      <span className={visible ? 'font-medium text-slate-800' : 'text-slate-400 line-through'}>
                        {p.label}
                      </span>
                      {visible ? (
                        <Eye size={16} className="shrink-0 text-amber-600" aria-label="Visible" />
                      ) : (
                        <EyeOff size={16} className="shrink-0 text-slate-400" aria-label="Hidden" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={saveDraft}
            className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
          >
            {draftSaved ? <Check size={15} /> : <Save size={15} />}
            {draftSaved ? 'Draft Saved' : 'Save as Draft'}
          </button>
          <button
            type="button"
            onClick={reset}
            className="flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
          >
            <RotateCcw size={15} /> Start New
          </button>
          <button
            type="button"
            onClick={generatePDF}
            disabled={generating || pageList.length === 0}
            className="flex items-center gap-1.5 rounded-md px-4 py-2 text-sm font-semibold text-white shadow transition disabled:opacity-60"
            style={{ background: GOLD }}
          >
            {generating ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            {generating ? 'Generating…' : 'Generate PDF'}
          </button>
        </div>
      </header>

      {/* Page nav */}
      <nav className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-6 py-2">
        {PAGES.map((p) => {
          const visible = isPageVisible(data, p.key);
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => setActive(p.key)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                active === p.key
                  ? 'text-white'
                  : visible
                    ? 'text-slate-600 hover:bg-slate-100'
                    : 'text-slate-400 opacity-60 hover:bg-slate-100'
              }`}
              style={active === p.key ? { background: GOLD } : {}}
            >
              <span>{p.label}</span>
              {!visible && <EyeOff size={12} className="shrink-0" />}
            </button>
          );
        })}
      </nav>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        {/* Editor panel */}
        <aside className="w-full shrink-0 border-b border-slate-200 bg-white p-4 sm:p-6 lg:w-[420px] lg:overflow-y-auto lg:border-b-0 lg:border-r">
          <Editor
            active={active}
            data={data}
            set={set}
            activeDay={activeDay}
            setActiveDay={setActiveDay}
            addDay={addDay}
            removeDay={removeDay}
          />
        </aside>

        {/* Live Preview */}
        <main ref={previewWrap} className="min-h-[420px] flex-1 overflow-auto bg-slate-200 p-4 sm:p-6">
          <div className="mx-auto" style={{ width: PAGE_WIDTH * scale }}>
            <div className="mb-2 text-center text-xs font-medium text-slate-500">
              Live Preview · Portrait A4 · 210 × 297 mm
            </div>
            {activePageVisible ? (
              <div
                className="brochure-scale-wrap shadow-2xl"
                style={{ transform: `scale(${scale})`, height: PAGE_HEIGHT * scale }}
              >
                <BrochurePage
                  page={previewPage}
                  data={data}
                  dayIndex={activeDay}
                  pageNum={previewPageNum}
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white/80 p-10 text-center text-slate-600 shadow-sm">
                <EyeOff size={28} className="mb-2 text-slate-400" />
                <p className="text-sm font-semibold text-slate-700">
                  This page is currently hidden from preview &amp; PDF
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Your content and images are preserved. Re-enable it anytime in Manage Pages.
                </p>
                <button
                  type="button"
                  onClick={() => togglePageVisibility(active)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
                  style={{ background: GOLD }}
                >
                  <Eye size={14} /> Show Page
                </button>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Hidden full-size export container for PDF generation */}
      <div
        data-export-root
        style={{
          position: 'fixed',
          left: '-10000px',
          top: 0,
          width: PAGE_WIDTH,
          height: 'auto',
          overflow: 'visible',
          pointerEvents: 'none',
          zIndex: -1,
        }}
      >
        <div ref={exportRef}>
          {pageList.map((p, i) => (
            <BrochurePage
              key={`${p.page}-${p.dayIndex ?? 0}-${i}`}
              page={p.page}
              data={data}
              dayIndex={p.dayIndex || 0}
              pageNum={i + 1}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2
      className="mb-4 border-b border-slate-200 pb-2 text-lg font-bold text-slate-800"
      style={{ fontFamily: 'Playfair Display, Georgia, serif' }}
    >
      {children}
    </h2>
  );
}

function EditableItineraryTitle({
  value,
  onSave,
}: {
  value: string;
  onSave: (val: string) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!isEditing) {
      setDraft(value);
    }
  }, [value, isEditing]);

  const handleStart = () => {
    setDraft(value);
    setIsEditing(true);
  };

  const handleSave = () => {
    const trimmed = draft.trim();
    onSave(trimmed || 'Day-wise Itinerary');
    setIsEditing(false);
  };

  const handleCancel = () => {
    setDraft(value);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSave();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleCancel();
    }
  };

  if (isEditing) {
    return (
      <div className="mb-4 border-b border-slate-200 pb-3">
        <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Edit Itinerary Heading
        </label>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 focus:border-[#D4A94A] focus:outline-none focus:ring-1 focus:ring-[#D4A94A]"
            placeholder="e.g. Day-wise Itinerary"
            autoFocus
          />
          <button
            type="button"
            onClick={handleSave}
            className="flex shrink-0 items-center gap-1 rounded bg-[#D4A94A] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
            title="Save heading"
          >
            <Check size={14} />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={handleCancel}
            className="flex shrink-0 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            title="Cancel"
          >
            <X size={14} />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-2">
      <h2
        className="text-lg font-bold text-slate-800"
        style={{ fontFamily: 'Playfair Display, Georgia, serif' }}
      >
        {value || 'Day-wise Itinerary'}
      </h2>
      <button
        type="button"
        onClick={handleStart}
        className="flex items-center gap-1 rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-[#D4A94A]"
        title="Edit heading"
      >
        <Pencil size={15} />
      </button>
    </div>
  );
}

function EditableDayTitleHeading({
  value,
  onSave,
}: {
  value: string;
  onSave: (val: string) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!isEditing) {
      setDraft(value);
    }
  }, [value, isEditing]);

  const handleStart = () => {
    setDraft(value);
    setIsEditing(true);
  };

  const handleSave = () => {
    const trimmed = draft.trim();
    onSave(trimmed);
    setIsEditing(false);
  };

  const handleCancel = () => {
    setDraft(value);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSave();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleCancel();
    }
  };

  if (isEditing) {
    return (
      <div className="mb-2 rounded-md border border-[#D4A94A]/40 bg-amber-50/40 p-2.5">
        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Edit Day Title / Heading
        </label>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 focus:border-[#D4A94A] focus:outline-none focus:ring-1 focus:ring-[#D4A94A]"
            placeholder="e.g. Day 1 - Arrival & Sightseeing"
            autoFocus
          />
          <button
            type="button"
            onClick={handleSave}
            className="flex shrink-0 items-center gap-1 rounded bg-[#D4A94A] px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
            title="Save title"
          >
            <Check size={14} />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={handleCancel}
            className="flex shrink-0 items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            title="Cancel"
          >
            <X size={14} />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-1.5 flex items-center justify-between">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Day Title / Heading
      </span>
      <button
        type="button"
        onClick={handleStart}
        className="flex items-center gap-1 rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-[#D4A94A]"
        title="Edit Day Title"
      >
        <Pencil size={13} />
        <span className="text-[11px] font-medium text-slate-500">Edit</span>
      </button>
    </div>
  );
}

function Editor({
  active,
  data,
  set,
  activeDay,
  setActiveDay,
  addDay,
  removeDay,
}: {
  active: PageKey;
  data: BrochureData;
  set: (fn: (draft: BrochureData) => void) => void;
  activeDay: number;
  setActiveDay: (i: number) => void;
  addDay: () => void;
  removeDay: (i: number) => void;
}) {
  if (active === 'cover') {
    const c = data.cover;
    return (
      <div>
        <SectionTitle>Cover Page</SectionTitle>
        <ImageUpload
          label="Logo (top-left)"
          value={c.logo}
          onChange={(v) =>
            set((d) => {
              d.cover.logo = v;
            })
          }
        />
        <Field label="Eyebrow Text">
          <TextInput
            value={c.eyebrow ?? 'Golden Hour Escape'}
            onChange={(e) =>
              set((d) => {
                d.cover.eyebrow = e.target.value;
              })
            }
          />
        </Field>
        <Field label="Destination Name">
          <TextInput
            value={c.destination}
            onChange={(e) =>
              set((d) => {
                d.cover.destination = e.target.value;
              })
            }
          />
        </Field>
        <Field label="Subtitle">
          <TextInput
            value={c.subtitle ?? 'GROUP TRIP'}
            onChange={(e) =>
              set((d) => {
                d.cover.subtitle = e.target.value;
              })
            }
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nights">
            <TextInput
              type="number"
              value={c.nights}
              onChange={(e) =>
                set((d) => {
                  d.cover.nights = e.target.value;
                })
              }
            />
          </Field>
          <Field label="Days">
            <TextInput
              type="number"
              value={c.days}
              onChange={(e) =>
                set((d) => {
                  d.cover.days = e.target.value;
                })
              }
            />
          </Field>
        </div>
        <Field label="Tagline">
          <TextInput
            value={c.tagline}
            onChange={(e) =>
              set((d) => {
                d.cover.tagline = e.target.value;
              })
            }
          />
        </Field>
        <Field label="Seats Badge Text">
          <TextInput
            value={c.seatsLabel ?? 'Limited Seats Available!'}
            onChange={(e) =>
              set((d) => {
                d.cover.seatsLabel = e.target.value;
              })
            }
          />
        </Field>
        <div className="mb-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <ImageUpload
              label="Cover Image 1 (Left)"
              value={c.img1}
              vertical
              onChange={(v) =>
                set((d) => {
                  d.cover.img1 = v;
                })
              }
            />
            <ImageUpload
              label="Cover Image 2 (Center)"
              value={c.img2}
              vertical
              onChange={(v) =>
                set((d) => {
                  d.cover.img2 = v;
                })
              }
            />
            <ImageUpload
              label="Cover Image 3 (Right)"
              value={c.img3}
              vertical
              onChange={(v) =>
                set((d) => {
                  d.cover.img3 = v;
                })
              }
            />
          </div>
        </div>
      </div>
    );
  }

  if (active === 'why') {
    return (
      <div>
        <SectionTitle>Why Travel With Us?</SectionTitle>
        <Field label="Page Heading">
          <TextInput
            value={data.whyHeading ?? 'Why Travel With Us?'}
            onChange={(e) =>
              set((d) => {
                d.whyHeading = e.target.value;
              })
            }
            placeholder="Why Travel With Us?"
          />
        </Field>
        {data.why.map((item, i) => (
          <div key={item.id} className="mb-4 rounded-md border border-slate-200 p-3">
            <div className="mb-2 text-xs font-bold" style={{ color: GOLD }}>
              Item {i + 1}
            </div>
            <Field label="Title">
              <TextInput
                value={item.title}
                onChange={(e) =>
                  set((d) => {
                    d.why[i].title = e.target.value;
                  })
                }
              />
            </Field>
            <Field label="Description">
              <TextArea
                rows={2}
                value={item.desc}
                onChange={(e) =>
                  set((d) => {
                    d.why[i].desc = e.target.value;
                  })
                }
              />
            </Field>
          </div>
        ))}
      </div>
    );
  }

  if (active === 'days') {
    const day = data.days[activeDay];
    return (
      <div>
        <EditableItineraryTitle
          value={data.itineraryHeading || 'Day-wise Itinerary'}
          onSave={(val) =>
            set((d) => {
              d.itineraryHeading = val;
            })
          }
        />
        <div className="mb-4 flex flex-wrap gap-1.5">
          {data.days.map((dd, i) => (
            <button
              key={dd.id}
              type="button"
              onClick={() => setActiveDay(i)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                activeDay === i ? 'text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
              style={activeDay === i ? { background: GOLD } : {}}
            >
              {dd.title || `Day ${dd.dayNumber}`}
            </button>
          ))}
          <button
            type="button"
            onClick={addDay}
            className="flex items-center gap-1 rounded-md border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-[#D4A94A]"
          >
            <Plus size={12} /> Add Day
          </button>
        </div>
        {day && (
          <>
            <div className="mb-3 flex items-center gap-2">
              {data.days.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeDay(activeDay)}
                  className="mt-2 flex items-center gap-1 rounded-md border border-red-200 px-2 py-1.5 text-xs text-red-500 transition hover:bg-red-50"
                >
                  <Trash2 size={14} /> Remove Day
                </button>
              )}
            </div>
            <div className="mb-3.5">
              <EditableDayTitleHeading
                value={day.title || `Day ${day.dayNumber}`}
                onSave={(val) =>
                  set((d) => {
                    d.days[activeDay].title = val;
                  })
                }
              />
              <TextInput
                value={day.title || `Day ${day.dayNumber}`}
                placeholder="e.g. Day 1 - Sightseeing"
                onChange={(e) =>
                  set((d) => {
                    d.days[activeDay].title = e.target.value;
                  })
                }
              />
            </div>
            <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50/50 p-3">
              <Field label="Card 1 Heading">
                <TextInput
                  value={day.activitiesHeading ?? 'Activities / Places'}
                  placeholder="Activities / Places"
                  onChange={(e) =>
                    set((d) => {
                      d.days[activeDay].activitiesHeading = e.target.value;
                    })
                  }
                />
              </Field>
              <ListEditor
                label="Activities / Places"
                addLabel="Add Content"
                items={day.activities}
                onChange={(v) =>
                  set((d) => {
                    d.days[activeDay].activities = v;
                  })
                }
                fields={[{ key: 'text', placeholder: 'e.g. Suicide Point' }]}
              />
            </div>

            <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50/50 p-3">
              <Field label="Card 2 Heading">
                <TextInput
                  value={day.highlightsHeading ?? `Day ${day.dayNumber} Highlights`}
                  placeholder={`Day ${day.dayNumber} Highlights`}
                  onChange={(e) =>
                    set((d) => {
                      d.days[activeDay].highlightsHeading = e.target.value;
                    })
                  }
                />
              </Field>
              <ListEditor
                label="Day Highlights"
                addLabel="Add Highlight"
                items={day.highlights ?? []}
                onChange={(v) =>
                  set((d) => {
                    d.days[activeDay].highlights = v;
                  })
                }
                fields={[{ key: 'text', placeholder: 'e.g. Sunset viewpoint experience' }]}
              />
            </div>
            <ImageUpload
              label="Day Image 1 (Top Right)"
              value={day.imgTop}
              onChange={(v) =>
                set((d) => {
                  d.days[activeDay].imgTop = v;
                })
              }
            />
            <ImageUpload
              label="Day Image 2 (Bottom Right)"
              value={day.imgBottom}
              onChange={(v) =>
                set((d) => {
                  d.days[activeDay].imgBottom = v;
                })
              }
            />
          </>
        )}
      </div>
    );
  }

  if (active === 'incl') {
    return (
      <div>
        <SectionTitle>Inclusions & Exclusions</SectionTitle>
        <Field label="Page Heading">
          <TextInput
            value={data.inclusionsHeading ?? 'Inclusions & Exclusions'}
            onChange={(e) =>
              set((d) => {
                d.inclusionsHeading = e.target.value;
              })
            }
            placeholder="Inclusions & Exclusions"
          />
        </Field>
        <ListEditor
          label="Inclusions"
          items={data.inclusions}
          onChange={(v) =>
            set((d) => {
              d.inclusions = v;
            })
          }
        />
        <ListEditor
          label="Exclusions"
          items={data.exclusions}
          onChange={(v) =>
            set((d) => {
              d.exclusions = v;
            })
          }
        />
      </div>
    );
  }

  if (active === 'price') {
    const exceedsPriceLimit = data.priceRows.length > MAX_READABLE_PRICE_ROWS;
    return (
      <div>
        <SectionTitle>Price Chart</SectionTitle>
        {exceedsPriceLimit && (
          <div className="mb-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            Price Chart has {data.priceRows.length} rows, which exceeds the readable single-page A4 capacity ({MAX_READABLE_PRICE_ROWS} rows). Reduce to {MAX_READABLE_PRICE_ROWS} rows or fewer before exporting PDF.
          </div>
        )}
        <Field label="Page Heading">
          <TextInput
            value={data.priceHeading ?? ''}
            onChange={(e) =>
              set((d) => {
                d.priceHeading = e.target.value;
              })
            }
            placeholder={`${data.cover.destination} Group Trip`}
          />
        </Field>
        <ListEditor
          label="Table Rows"
          items={data.priceRows}
          onChange={(v) =>
            set((d) => {
              d.priceRows = v;
            })
          }
          fields={[
            { key: 'persons', placeholder: 'Persons' },
            { key: 'rate', placeholder: 'Rate ₹' },
            { key: 'rooms', placeholder: 'Rooms' },
            { key: 'vehicle', placeholder: 'Vehicle' },
          ]}
          newItem={{ persons: '', rate: '', rooms: '', vehicle: '' }}
        />
      </div>
    );
  }

  if (active === 'train') {
    return (
      <TrainEditor
        train={data.train ?? defaultTrainDetails()}
        transportHeading={data.transportHeading}
        set={set}
      />
    );
  }

  if (active === 'gallery') {
    return (
      <GalleryEditor
        gallery={data.gallery}
        galleryHeading={data.galleryHeading}
        set={set}
      />
    );
  }

  if (active === 'terms') {
    return (
      <div>
        <SectionTitle>Terms &amp; Policies</SectionTitle>
        <Field label="Page Heading">
          <TextInput
            value={data.termsHeading ?? 'Terms & Policies'}
            onChange={(e) =>
              set((d) => {
                d.termsHeading = e.target.value;
              })
            }
            placeholder="Terms & Policies"
          />
        </Field>
        <Field label="Advance Payment %">
          <TextInput
            type="number"
            value={data.advancePct}
            onChange={(e) =>
              set((d) => {
                d.advancePct = e.target.value;
              })
            }
          />
        </Field>
        <ListEditor
          label="General Terms & Conditions"
          items={data.terms}
          onChange={(v) =>
            set((d) => {
              d.terms = v;
            })
          }
        />
        <ListEditor
          label="Payment Charges"
          items={data.paymentCharges}
          onChange={(v) =>
            set((d) => {
              d.paymentCharges = v;
            })
          }
          fields={[
            { key: 'window', placeholder: 'Payment window' },
            { key: 'charge', placeholder: 'Charge %' },
          ]}
          newItem={{ window: '', charge: '' }}
        />
        <ListEditor
          label="Cancellation Policies"
          items={data.cancellation}
          onChange={(v) =>
            set((d) => {
              d.cancellation = v;
            })
          }
        />
        <ListEditor
          label="Price Notes"
          items={data.priceNotes}
          onChange={(v) =>
            set((d) => {
              d.priceNotes = v;
            })
          }
        />
      </div>
    );
  }

  if (active === 'payment') {
    const p = data.payment;
    const f = (k: keyof typeof p) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set((d) => {
        (d.payment as any)[k] = e.target.value;
      });
    return (
      <div>
        <SectionTitle>Payment Details</SectionTitle>
        <Field label="Page Heading">
          <TextInput
            value={data.paymentHeading ?? 'Payment Details'}
            onChange={(e) =>
              set((d) => {
                d.paymentHeading = e.target.value;
              })
            }
            placeholder="Payment Details"
          />
        </Field>
        <Field label="Bank Name">
          <TextInput value={p.bankName} onChange={f('bankName')} />
        </Field>
        <Field label="Account Name">
          <TextInput value={p.accountName} onChange={f('accountName')} />
        </Field>
        <Field label="Account Number">
          <TextInput value={p.accountNo} onChange={f('accountNo')} />
        </Field>
        <Field label="IFSC Code">
          <TextInput value={p.ifsc} onChange={f('ifsc')} />
        </Field>
        <Field label="Branch">
          <TextInput value={p.branch} onChange={f('branch')} />
        </Field>
        <Field label="Phone Number">
          <TextInput value={p.phone} onChange={f('phone')} />
        </Field>
        <Field label="UPI / GPay ID">
          <TextInput value={p.upi} onChange={f('upi')} />
        </Field>
        <ImageUpload
          label="QR Code Image"
          value={p.qr}
          onChange={(v) =>
            set((d) => {
              d.payment.qr = v;
            })
          }
        />
        <Field label="Google Review Rating (out of 5)">
          <TextInput type="number" step="0.1" max="5" value={p.rating} onChange={f('rating')} />
        </Field>
        <Field label="Testimonial Quote">
          <TextArea rows={3} value={p.testimonial} onChange={f('testimonial')} />
        </Field>
      </div>
    );
  }

  return null;
}

function GalleryEditor({
  gallery,
  galleryHeading,
  set,
}: {
  gallery: BrochureData['gallery'];
  galleryHeading?: string;
  set: (fn: (draft: BrochureData) => void) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploading(true);
    setError(null);

    try {
      const readAsDataUrl = (file: File) =>
        new Promise<{ img: string; name: string }>((resolve, reject) => {
          if (!file.type.startsWith('image/')) {
            reject(new Error(`"${file.name}" is not a supported image file.`));
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              resolve({ img: reader.result, name: file.name });
            } else {
              reject(new Error(`Could not read "${file.name}".`));
            }
          };
          reader.onerror = () => reject(new Error(`Failed to load "${file.name}".`));
          reader.readAsDataURL(file);
        });

      const results = await Promise.all(files.map(readAsDataUrl));
      set((d) => {
        const existing = new Set(d.gallery.map((g) => g.img).filter(Boolean));
        let added = 0;
        for (const item of results) {
          if (!existing.has(item.img)) {
            existing.add(item.img);
            d.gallery.push({ id: uid(), img: item.img, name: item.name });
            added++;
          }
        }
        if (added === 0 && results.length > 0) {
          setError('Selected image(s) are already in the gallery.');
        }
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to upload image. Please try again.');
    } finally {
      setUploading(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <h2
          className="text-lg font-bold text-slate-800"
          style={{ fontFamily: 'Playfair Display, Georgia, serif' }}
        >
          Customer Gallery ({gallery.length})
        </h2>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-60"
          style={{ background: GOLD }}
        >
          {uploading ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          <span>{uploading ? 'Adding…' : 'Add Image'}</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/jpg"
          multiple
          hidden
          onChange={handleAddFiles}
        />
      </div>

      {error && (
        <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <Field label="Page Heading">
        <TextInput
          value={galleryHeading ?? 'Our Happy Travellers'}
          onChange={(e) =>
            set((d) => {
              d.galleryHeading = e.target.value;
            })
          }
          placeholder="Our Happy Travellers"
        />
      </Field>

      {gallery.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
          No gallery images yet. Click <strong>Add Image</strong> above to upload customer photos.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {gallery.map((g, i) => (
            <div
              key={g.id}
              className="min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
            >
              <ImageUpload
                label={`Image ${i + 1}`}
                value={g.img}
                vertical
                onChange={(v) =>
                  set((d) => {
                    if (v === null) {
                      d.gallery = d.gallery.filter((item) => item.id !== g.id);
                    } else {
                      const target = d.gallery.find((item) => item.id === g.id);
                      if (target) target.img = v;
                    }
                  })
                }
              />
              {!g.img && (
                <button
                  type="button"
                  onClick={() =>
                    set((d) => {
                      d.gallery = d.gallery.filter((item) => item.id !== g.id);
                    })
                  }
                  className="mt-1.5 flex w-full items-center justify-center gap-1 rounded border border-red-200 bg-red-50/80 px-2 py-1 text-xs font-medium text-red-600 transition hover:bg-red-100 hover:text-red-700"
                >
                  <Trash2 size={13} />
                  <span>Remove</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TrainLegFields({
  title,
  leg,
  onFieldChange,
}: {
  title: string;
  leg: TrainLegDetails;
  onFieldChange: (key: keyof TrainLegDetails, val: string) => void;
}) {
  return (
    <div className="mb-5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">
        {title}
      </div>
      <Field label="Route / Journey Title">
        <TextInput
          placeholder="e.g. CHENNAI TO JAMMU TAWI"
          value={leg.routeTitle}
          onChange={(e) => onFieldChange('routeTitle', e.target.value)}
        />
      </Field>
      <Field label="Train Description">
        <TextInput
          placeholder="e.g. Sleeper Class Train Ticket"
          value={leg.description}
          onChange={(e) => onFieldChange('description', e.target.value)}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Train Number">
          <TextInput
            placeholder="e.g. 16031"
            value={leg.trainNumber}
            onChange={(e) => onFieldChange('trainNumber', e.target.value)}
          />
        </Field>
        <Field label="Train Name">
          <TextInput
            placeholder="e.g. Andaman Express"
            value={leg.trainName}
            onChange={(e) => onFieldChange('trainName', e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Departure Station">
          <TextInput
            placeholder="e.g. Chennai Central (MAS)"
            value={leg.departureStation}
            onChange={(e) => onFieldChange('departureStation', e.target.value)}
          />
        </Field>
        <Field label="Departure Time">
          <TextInput
            placeholder="e.g. 05:10 AM"
            value={leg.departureTime}
            onChange={(e) => onFieldChange('departureTime', e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Class">
          <TextInput
            placeholder="e.g. Sleeper Class"
            value={leg.trainClass}
            onChange={(e) => onFieldChange('trainClass', e.target.value)}
          />
        </Field>
        <Field label="Ticket Information">
          <TextInput
            placeholder="e.g. Return ticket included"
            value={leg.ticketInfo}
            onChange={(e) => onFieldChange('ticketInfo', e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Boarding Pass Route">
          <TextInput
            placeholder="e.g. MAS → JAT"
            value={leg.boardingRoute}
            onChange={(e) => onFieldChange('boardingRoute', e.target.value)}
          />
        </Field>
        <Field label="Included Ticket Label">
          <TextInput
            placeholder="e.g. INCLUDED"
            value={leg.includedLabel}
            onChange={(e) => onFieldChange('includedLabel', e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Passenger Name">
          <TextInput
            placeholder="e.g. Rahul Sharma"
            value={leg.passengerName ?? ''}
            onChange={(e) => onFieldChange('passengerName', e.target.value)}
          />
        </Field>
        <Field label="PNR Number">
          <TextInput
            placeholder="e.g. 4512896320"
            value={leg.pnrNumber ?? ''}
            onChange={(e) => onFieldChange('pnrNumber', e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="From Station">
          <TextInput
            placeholder="e.g. MAS"
            value={leg.fromStation ?? ''}
            onChange={(e) => onFieldChange('fromStation', e.target.value)}
          />
        </Field>
        <Field label="To Station">
          <TextInput
            placeholder="e.g. JAT"
            value={leg.toStation ?? ''}
            onChange={(e) => onFieldChange('toStation', e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Journey Date">
          <TextInput
            placeholder="e.g. 15 May 2026"
            value={leg.journeyDate ?? ''}
            onChange={(e) => onFieldChange('journeyDate', e.target.value)}
          />
        </Field>
        <Field label="Arrival Time">
          <TextInput
            placeholder="e.g. 08:45 AM"
            value={leg.arrivalTime ?? ''}
            onChange={(e) => onFieldChange('arrivalTime', e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Coach Number">
          <TextInput
            placeholder="e.g. S4"
            value={leg.coachNumber ?? ''}
            onChange={(e) => onFieldChange('coachNumber', e.target.value)}
          />
        </Field>
        <Field label="Seat / Berth Number">
          <TextInput
            placeholder="e.g. 32 (Lower)"
            value={leg.seatNumber ?? ''}
            onChange={(e) => onFieldChange('seatNumber', e.target.value)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Boarding Station">
          <TextInput
            placeholder="e.g. Chennai Central"
            value={leg.boardingStation ?? ''}
            onChange={(e) => onFieldChange('boardingStation', e.target.value)}
          />
        </Field>
        <Field label="Boarding Time">
          <TextInput
            placeholder="e.g. 04:45 AM"
            value={leg.boardingTime ?? ''}
            onChange={(e) => onFieldChange('boardingTime', e.target.value)}
          />
        </Field>
      </div>
      <Field label="Ticket Status">
        <TextInput
          placeholder="e.g. Confirmed (CNF)"
          value={leg.ticketStatus ?? ''}
          onChange={(e) => onFieldChange('ticketStatus', e.target.value)}
        />
      </Field>
      <Field label="Additional Information">
        <TextArea
          rows={2}
          placeholder="Any train boarding notes..."
          value={leg.additionalInfo ?? ''}
          onChange={(e) => onFieldChange('additionalInfo', e.target.value)}
        />
      </Field>
    </div>
  );
}

function TrainEditor({
  train,
  transportHeading,
  set,
}: {
  train: TrainDetails;
  transportHeading?: string;
  set: (fn: (draft: BrochureData) => void) => void;
}) {
  const mode: TransportType = train.transportType ?? 'train';
  const airplane = train.airplane ?? defaultAirplaneDetails();
  const bus = train.bus ?? defaultBusDetails();

  const updateTrain = (fn: (t: TrainDetails) => void) => {
    set((d) => {
      if (!d.train) d.train = defaultTrainDetails();
      fn(d.train);
    });
  };

  const updateAirplane = <K extends keyof typeof airplane>(key: K, value: (typeof airplane)[K]) => {
    updateTrain((t) => {
      if (!t.airplane) t.airplane = defaultAirplaneDetails();
      t.airplane[key] = value;
    });
  };

  const updateBus = <K extends keyof typeof bus>(key: K, value: (typeof bus)[K]) => {
    updateTrain((t) => {
      if (!t.bus) t.bus = defaultBusDetails();
      t.bus[key] = value;
    });
  };

  return (
    <div>
      <SectionTitle>Transport Information</SectionTitle>

      <Field label="Page Heading">
        <TextInput
          value={transportHeading ?? 'Transport Information'}
          onChange={(e) =>
            set((d) => {
              d.transportHeading = e.target.value;
            })
          }
          placeholder="Transport Information"
        />
      </Field>

      <div className="mb-5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
        <Field label="Transport Type">
          <select
            value={mode}
            onChange={(e) =>
              updateTrain((t) => {
                t.transportType = e.target.value as TransportType;
              })
            }
            className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-900 focus:border-amber-500 focus:outline-none"
          >
            <option value="airplane">Airplane</option>
            <option value="bus">Bus</option>
            <option value="train">Train</option>
          </select>
        </Field>
      </div>

      {mode === 'airplane' && (
        <div className="mb-5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">
            Airplane Ticket Details
          </div>
          <Field label="Airline Name">
            <TextInput
              placeholder="e.g. IndiGo Airlines"
              value={airplane.airlineName}
              onChange={(e) => updateAirplane('airlineName', e.target.value)}
            />
          </Field>
          <ImageUpload
            label="Airline Logo (Optional)"
            value={airplane.airlineLogo}
            onChange={(v) => updateAirplane('airlineLogo', v)}
          />
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Field label="Flight Number">
              <TextInput
                placeholder="e.g. 6E-204"
                value={airplane.flightNumber}
                onChange={(e) => updateAirplane('flightNumber', e.target.value)}
              />
            </Field>
            <Field label="Passenger Name">
              <TextInput
                placeholder="e.g. Priya Nair"
                value={airplane.passengerName}
                onChange={(e) => updateAirplane('passengerName', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="PNR / Booking Reference">
              <TextInput
                placeholder="e.g. ABC123"
                value={airplane.pnr}
                onChange={(e) => updateAirplane('pnr', e.target.value)}
              />
            </Field>
            <Field label="Ticket / Booking Status">
              <TextInput
                placeholder="e.g. Confirmed"
                value={airplane.status}
                onChange={(e) => updateAirplane('status', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="From Airport">
              <TextInput
                placeholder="e.g. MAA (Chennai)"
                value={airplane.fromAirport}
                onChange={(e) => updateAirplane('fromAirport', e.target.value)}
              />
            </Field>
            <Field label="To Airport">
              <TextInput
                placeholder="e.g. COK (Kochi)"
                value={airplane.toAirport}
                onChange={(e) => updateAirplane('toAirport', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Departure Date">
              <TextInput
                placeholder="e.g. 15 May 2026"
                value={airplane.departureDate}
                onChange={(e) => updateAirplane('departureDate', e.target.value)}
              />
            </Field>
            <Field label="Departure Time">
              <TextInput
                placeholder="e.g. 06:30 AM"
                value={airplane.departureTime}
                onChange={(e) => updateAirplane('departureTime', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Arrival Date">
              <TextInput
                placeholder="e.g. 15 May 2026"
                value={airplane.arrivalDate}
                onChange={(e) => updateAirplane('arrivalDate', e.target.value)}
              />
            </Field>
            <Field label="Arrival Time">
              <TextInput
                placeholder="e.g. 08:00 AM"
                value={airplane.arrivalTime}
                onChange={(e) => updateAirplane('arrivalTime', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Terminal">
              <TextInput
                placeholder="e.g. T1"
                value={airplane.terminal}
                onChange={(e) => updateAirplane('terminal', e.target.value)}
              />
            </Field>
            <Field label="Gate (Optional)">
              <TextInput
                placeholder="e.g. Gate 12"
                value={airplane.gate}
                onChange={(e) => updateAirplane('gate', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Seat Number">
              <TextInput
                placeholder="e.g. 14A"
                value={airplane.seatNumber}
                onChange={(e) => updateAirplane('seatNumber', e.target.value)}
              />
            </Field>
            <Field label="Cabin Class">
              <TextInput
                placeholder="e.g. Economy"
                value={airplane.cabinClass}
                onChange={(e) => updateAirplane('cabinClass', e.target.value)}
              />
            </Field>
          </div>
          <Field label="Baggage Allowance">
            <TextInput
              placeholder="e.g. 15 kg Check-in + 7 kg Cabin"
              value={airplane.baggageAllowance}
              onChange={(e) => updateAirplane('baggageAllowance', e.target.value)}
            />
          </Field>
          <Field label="Additional Information">
            <TextArea
              rows={2}
              placeholder="Reporting time, web check-in details..."
              value={airplane.additionalInfo}
              onChange={(e) => updateAirplane('additionalInfo', e.target.value)}
            />
          </Field>
        </div>
      )}

      {mode === 'bus' && (
        <div className="mb-5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">
            Bus Ticket Details
          </div>
          <Field label="Bus Operator Name">
            <TextInput
              placeholder="e.g. KPN Travels"
              value={bus.operatorName}
              onChange={(e) => updateBus('operatorName', e.target.value)}
            />
          </Field>
          <ImageUpload
            label="Operator Logo (Optional)"
            value={bus.operatorLogo}
            onChange={(v) => updateBus('operatorLogo', v)}
          />
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <Field label="Passenger Name">
              <TextInput
                placeholder="e.g. Arjun Kumar"
                value={bus.passengerName}
                onChange={(e) => updateBus('passengerName', e.target.value)}
              />
            </Field>
            <Field label="Ticket Number">
              <TextInput
                placeholder="e.g. BUS-88412"
                value={bus.ticketNumber}
                onChange={(e) => updateBus('ticketNumber', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Booking Reference / PNR">
              <TextInput
                placeholder="e.g. PNR9021"
                value={bus.pnr}
                onChange={(e) => updateBus('pnr', e.target.value)}
              />
            </Field>
            <Field label="Bus Type">
              <TextInput
                placeholder="e.g. AC Sleeper (2+1)"
                value={bus.busType}
                onChange={(e) => updateBus('busType', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="From Location">
              <TextInput
                placeholder="e.g. Chennai"
                value={bus.fromLocation}
                onChange={(e) => updateBus('fromLocation', e.target.value)}
              />
            </Field>
            <Field label="To Location">
              <TextInput
                placeholder="e.g. Vagamon"
                value={bus.toLocation}
                onChange={(e) => updateBus('toLocation', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Boarding Point">
              <TextInput
                placeholder="e.g. Koyambedu"
                value={bus.boardingPoint}
                onChange={(e) => updateBus('boardingPoint', e.target.value)}
              />
            </Field>
            <Field label="Dropping Point">
              <TextInput
                placeholder="e.g. Vagamon Town"
                value={bus.droppingPoint}
                onChange={(e) => updateBus('droppingPoint', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Journey Date">
              <TextInput
                placeholder="e.g. 15 May"
                value={bus.journeyDate}
                onChange={(e) => updateBus('journeyDate', e.target.value)}
              />
            </Field>
            <Field label="Boarding Time">
              <TextInput
                placeholder="e.g. 09:30 PM"
                value={bus.boardingTime}
                onChange={(e) => updateBus('boardingTime', e.target.value)}
              />
            </Field>
            <Field label="Arrival Time">
              <TextInput
                placeholder="e.g. 07:00 AM"
                value={bus.arrivalTime}
                onChange={(e) => updateBus('arrivalTime', e.target.value)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="Seat Number">
              <TextInput
                placeholder="e.g. L4, L5"
                value={bus.seatNumber}
                onChange={(e) => updateBus('seatNumber', e.target.value)}
              />
            </Field>
            <Field label="Contact Information">
              <TextInput
                placeholder="e.g. +91 98765 43210"
                value={bus.contactInfo}
                onChange={(e) => updateBus('contactInfo', e.target.value)}
              />
            </Field>
          </div>
          <Field label="Boarding Address">
            <TextArea
              rows={2}
              placeholder="Boarding point landmark & address..."
              value={bus.boardingAddress}
              onChange={(e) => updateBus('boardingAddress', e.target.value)}
            />
          </Field>
          <Field label="Additional Information">
            <TextArea
              rows={2}
              placeholder="Luggage or reporting instructions..."
              value={bus.additionalInfo}
              onChange={(e) => updateBus('additionalInfo', e.target.value)}
            />
          </Field>
        </div>
      )}

      {mode === 'train' && (
        <>
          <div className="mb-5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">
              Return Journey Information
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Day Range">
                <TextInput
                  placeholder="e.g. 08–09"
                  value={train.dayRange}
                  onChange={(e) => updateTrain((t) => { t.dayRange = e.target.value; })}
                />
              </Field>
              <Field label="Day Label">
                <TextInput
                  placeholder="e.g. DAY 8 & 9"
                  value={train.dayLabel}
                  onChange={(e) => updateTrain((t) => { t.dayLabel = e.target.value; })}
                />
              </Field>
            </div>
            <Field label="Journey Title">
              <TextInput
                placeholder="e.g. Return to Chennai"
                value={train.journeyTitle}
                onChange={(e) => updateTrain((t) => { t.journeyTitle = e.target.value; })}
              />
            </Field>
            <ListEditor
              label="Journey Description Points"
              items={train.journeyPoints}
              onChange={(v) => updateTrain((t) => { t.journeyPoints = v; })}
            />
          </div>

          <TrainLegFields
            title="Onward Journey"
            leg={train.onward}
            onFieldChange={(key, val) =>
              updateTrain((t) => {
                t.onward[key] = val;
              })
            }
          />

          <TrainLegFields
            title="Return Journey"
            leg={train.returnLeg}
            onFieldChange={(key, val) =>
              updateTrain((t) => {
                t.returnLeg[key] = val;
              })
            }
          />
        </>
      )}

      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">
          Bottom Confirmation
        </div>
        <Field label="Confirmation Banner Text">
          <TextArea
            rows={2}
            placeholder="e.g. Both onward and return tickets are INCLUDED in the package."
            value={train.confirmationText}
            onChange={(e) =>
              updateTrain((t) => {
                t.confirmationText = e.target.value;
              })
            }
          />
        </Field>
      </div>
    </div>
  );
}
