"use client";

import React from 'react';
import {
  defaultAirplaneDetails,
  defaultBusDetails,
  defaultTrainDetails,
  isPageVisible,
  type AirplaneDetails,
  type BrochureData,
  type BusDetails,
  type DayItinerary,
  type TrainLegDetails,
  type TransportType,
} from '@/lib/package-builder/brochure-defaults';

const PageWatermark = ({ logo }: { logo?: string | null }) => (
  <img
    src={logo || '/adn-logo.png'}
    alt=""
    aria-hidden="true"
    crossOrigin="anonymous"
    className="page-watermark"
  />
);

const PageHeader = ({
  logo,
  tag,
  light = false,
  rightContent,
}: {
  logo: string | null;
  tag: string;
  light?: boolean;
  rightContent?: React.ReactNode;
}) => (
  <header className="page-header">
    <div className="brand-pill">
      <img
        src={logo || '/adn-logo.png'}
        alt="ADN Adventures"
        crossOrigin="anonymous"
      />
    </div>
    {rightContent ?? (
      <span className={`page-tag ${light ? 'page-tag--light' : 'page-tag--dark'}`}>
        {tag}
      </span>
    )}
  </header>
);

const PageFooter = ({
  d,
  pageNum,
  light = false,
}: {
  d: BrochureData;
  pageNum?: number | string;
  light?: boolean;
}) => {
  const c = d.cover;
  return (
    <footer className={`page-footer ${light ? 'page-footer--light' : 'page-footer--dark'}`}>
      <span>
        ADN ADVENTURES • {c.destination || 'Kashmir'} • {c.nights} Nights / {c.days} Days
      </span>
      <span>www.adnadventures.com{pageNum ? ` • ${pageNum}` : ''}</span>
    </footer>
  );
};

const ImgOrPlaceholder = ({
  src,
  alt = '',
  className,
  style,
}: {
  src: string | null | undefined;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
}) =>
  src ? (
    <img src={src} alt={alt} crossOrigin="anonymous" className={className} style={style} />
  ) : (
    <div
      className={className}
      style={{
        background: 'linear-gradient(135deg, #E2E8F0, #CBD5E1)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#64748B',
        fontSize: 13,
        fontWeight: 600,
        width: '100%',
        height: '100%',
        ...style,
      }}
    >
      No Image Selected
    </div>
  );

/* ============ PAGE 1: COVER ============ */
export function CoverPage({ d, pageNum = 1 }: { d: BrochureData; pageNum?: number }) {
  const c = d.cover;
  const destText = (c.destination || 'KASHMIR').toUpperCase();
  const destLen = destText.length;
  const titleFontSize =
    destLen <= 10 ? 86 : destLen <= 16 ? 64 : destLen <= 24 ? 48 : 38;
  const durationLabel = `${c.nights} NIGHTS / ${c.days} DAYS`;

  return (
    <section className="brochure-page page page-1">
      {c.bgImage && (
        <img
          className="cover-photo"
          src={c.bgImage}
          alt={c.destination}
          crossOrigin="anonymous"
        />
      )}
      <div className="cover-gradient" />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner">
        <PageHeader
          logo={c.logo}
          tag="Special Batch"
          light
          rightContent={
            <div className="brand-pill" style={{ padding: '6px 14px' }}>
              <img
                src="/msme.jpg"
                alt="Ministry of MSME, Govt. of India"
                crossOrigin="anonymous"
                style={{ height: 42, width: 'auto', objectFit: 'contain' }}
              />
            </div>
          }
        />

        <div className="cover-hero">
          <div className="cover-eyebrow">Golden Hour Escape</div>
          <h1
            className="cover-title"
            style={{ fontSize: titleFontSize, lineHeight: 1.05 }}
          >
            {destText}
          </h1>
          <div className="cover-subtitle">GROUP TRIP</div>
          <div className="cover-duration">{durationLabel}</div>
          <div className="cover-pills">
            <span className="pill-date">{c.tagline || 'Explore With ADN'}</span>
            <span className="pill-seats">Limited Seats Available!</span>
          </div>
        </div>

        <div className="cover-bottom-panel">
          <div className="cover-grid">
            <div className="cover-feature">
              <div className="cover-feature-img">
                {c.img1 ? (
                  <img src={c.img1} alt={`${c.destination} 1`} crossOrigin="anonymous" />
                ) : (
                  <span className="cover-feature-empty">No Image</span>
                )}
              </div>
            </div>

            <div className="cover-feature">
              <div className="cover-feature-img">
                {c.img2 ? (
                  <img src={c.img2} alt={`${c.destination} 2`} crossOrigin="anonymous" />
                ) : (
                  <span className="cover-feature-empty">No Image</span>
                )}
              </div>
            </div>

            <div className="cover-feature">
              <div className="cover-feature-img">
                {c.img3 ? (
                  <img src={c.img3} alt={`${c.destination} 3`} crossOrigin="anonymous" />
                ) : (
                  <span className="cover-feature-empty">No Image</span>
                )}
              </div>
            </div>
          </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ PAGE 2: WHY TRAVEL WITH US ============ */
const BENTO_ICONS = [
  <svg key="0" className="icon" style={{ color: '#BE185D' }} viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>,
  <svg key="1" className="icon" style={{ color: '#0D9488' }} viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>,
  <svg key="2" className="icon" style={{ color: '#D97706' }} viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>,
  <svg key="3" className="icon" style={{ color: '#1B1464' }} viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" /></svg>,
  <svg key="4" className="icon" style={{ color: '#059669' }} viewBox="0 0 24 24"><path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" /></svg>,
  <svg key="5" className="icon" style={{ color: '#9333EA' }} viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>,
];

export function WhyPage({ d, pageNum = 2 }: { d: BrochureData; pageNum?: number }) {
  const c = d.cover;
  const baseRate = d.priceRows[0]?.rate || '₹16,500';
  return (
    <section className="brochure-page page page-2">
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(249,115,22,0.16)', top: -60, right: -60 }}
      />
      <div
        className="blob"
        style={{ width: 340, height: 340, background: 'rgba(13,148,136,0.15)', bottom: 60, left: -90 }}
      />
      <div className="grain-overlay" />

      <svg className="mountains-bg" viewBox="0 0 794 140" fill="none">
        <path
          d="M0 140L140 55L260 110L410 30L560 95L690 45L794 105V140H0Z"
          fill="rgba(27,20,100,0.04)"
        />
      </svg>

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner">
        <PageHeader logo={c.logo} tag="Why ADN Adventures" />

        <div className="section-head">
          <h2 className="section-title">Why Travel With Us?</h2>
        </div>

        <div className="batch-banner">
          <div>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                color: '#FDE68A',
              }}
            >
              Special Curated Package
            </div>
            <h3>{c.destination} Group Trip</h3>
            <div className="sub">
              {c.nights} Nights / {c.days} Days • {c.tagline}
            </div>
          </div>
          <div className="batch-price-pill">
            <div className="num">{baseRate}</div>
            <div className="per">Per Person</div>
          </div>
        </div>

        <div className="pickup-drop-strip">
          <div className="pd-card">
            <div className="pd-icon" style={{ background: 'linear-gradient(135deg, #1B1464, #4C1D95)' }}>
              <svg className="icon" viewBox="0 0 24 24">
                <path d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10Z" />
                <circle cx="12" cy="11" r="2.2" />
              </svg>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#475569' }}>
                Destination
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0F172A' }}>{c.destination}</div>
            </div>
          </div>

          <div className="pd-card">
            <div className="pd-icon" style={{ background: 'linear-gradient(135deg, #F97316, #BE185D)' }}>
              <svg className="icon" viewBox="0 0 24 24">
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4" />
              </svg>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#475569' }}>
                Trusted Service
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0F172A' }}>
                {d.payment.rating}★ Rated • 24/7 Support
              </div>
            </div>
          </div>
        </div>

        <div className="bento-grid">
          {d.why.slice(0, 6).map((w, i) => (
            <div key={w.id} className={`bento-card bento-${(i % 6) + 1}`}>
              <div className="bento-top">
                <div className="bento-icon-wrap">{BENTO_ICONS[i % BENTO_ICONS.length]}</div>
                <span className="bento-num">0{i + 1}</span>
              </div>
              <div>
                <h4>{w.title}</h4>
                <p>{w.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ DAY ITINERARY PAGE ============ */
export function DayPage({
  day,
  title,
  d,
  pageNum,
}: {
  day: DayItinerary;
  title: string;
  d: BrochureData;
  pageNum?: number;
}) {
  const isTeal = (day.dayNumber % 2) === 0;
  const pageClass = isTeal ? 'page-itin-a' : 'page-itin-b';
  const numStr = day.dayNumber < 10 ? `0${day.dayNumber}` : `${day.dayNumber}`;

  return (
    <section className={`brochure-page page ${pageClass}`}>
      <div
        className="blob"
        style={{
          width: 300,
          height: 300,
          background: isTeal ? 'rgba(13,148,136,0.16)' : 'rgba(249,115,22,0.16)',
          top: -50,
          right: -50,
        }}
      />
      <div
        className="blob"
        style={{
          width: 320,
          height: 320,
          background: isTeal ? 'rgba(37,99,235,0.12)' : 'rgba(190,24,93,0.12)',
          bottom: 50,
          left: -80,
        }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner">
        <PageHeader logo={d.cover.logo} tag={`Day ${day.dayNumber} Itinerary`} />

        <div className="section-head">
          <h2 className="section-title" style={{ fontSize: 32 }}>
            {title || 'Day-wise Itinerary'}
          </h2>
        </div>

        <div className="timeline-wrap">
          <svg className="timeline-curve" viewBox="0 0 44 600" fill="none" preserveAspectRatio="none">
            <path
              d="M22 0 C38 150, 6 300, 22 450 C34 520, 14 560, 22 600"
              stroke={isTeal ? '#0D9488' : '#F97316'}
              strokeWidth="2.5"
              strokeDasharray="6 6"
              strokeOpacity="0.45"
            />
          </svg>

          {/* Top Block: Details Card + Top Image */}
          <div className="itin-block">
            <div className="itin-card">
              <div className="day-badge-row">
                <span className={`big-day-num ${isTeal ? 'big-day-num--teal' : ''}`}>{numStr}</span>
                <span className="day-label">Day {day.dayNumber}</span>
              </div>
              <h3 className="itin-title">{day.title}</h3>
              <ul className={`itin-list ${isTeal ? 'itin-list--teal' : ''}`}>
                {day.activities.slice(0, Math.ceil(day.activities.length / 2) || 4).map((a) => (
                  <li key={a.id}>{a.text}</li>
                ))}
              </ul>
            </div>

            <div className="itin-photo-card">
              <ImgOrPlaceholder src={day.imgTop} alt={day.title} />
              <span className="photo-caption-pill">Day {day.dayNumber} • Highlight</span>
            </div>
          </div>

          {/* Bottom Block: Bottom Image + Remaining Activities / Highlights */}
          <div className="itin-block">
            <div className="itin-photo-card">
              <ImgOrPlaceholder src={day.imgBottom} alt={`${day.title} view`} />
              <span className="photo-caption-pill">{d.cover.destination} • Scenic View</span>
            </div>

            <div className="itin-card">
              <div className="day-badge-row">
                <span className="day-label" style={{ color: isTeal ? '#0D9488' : '#BE185D' }}>
                  Day {day.dayNumber} Highlights
                </span>
              </div>
              {day.activities.length > Math.ceil(day.activities.length / 2) ? (
                <ul className={`itin-list ${isTeal ? 'itin-list--teal' : ''}`}>
                  {day.activities.slice(Math.ceil(day.activities.length / 2)).map((a) => (
                    <li key={a.id}>{a.text}</li>
                  ))}
                </ul>
              ) : (
                <p style={{ fontSize: 13, color: '#475569', lineHeight: 1.5, margin: 0 }}>
                  Enjoy a seamless, well-paced day with dedicated support, scenic stops, and curated local experiences.
                </p>
              )}
            </div>
          </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ INCLUSIONS & EXCLUSIONS (.page-8) ============ */
export function InclPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  return (
    <section className="brochure-page page page-8">
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(16,185,129,0.14)', top: -40, left: -60 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(244,63,94,0.12)', bottom: 40, right: -60 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner">
        <PageHeader logo={d.cover.logo} tag="Inclusions & Exclusions" />

        <div className="section-head">
          <h2 className="section-title">Inclusions &amp; Exclusions</h2>
        </div>

        <div className="inc-exc-cols">
          <div className="inc-box">
            <h3 style={{ fontSize: 22, fontWeight: 800, color: '#0D9488', margin: 0 }}>Inclusions</h3>
            <ul className="inc-list">
              {d.inclusions.map((x) => (
                <li key={x.id}>
                  <svg className="icon" style={{ color: '#10B981', marginTop: 1 }} viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                  <span>{x.text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="exc-box">
            <h3 style={{ fontSize: 22, fontWeight: 800, color: '#DC2626', margin: 0 }}>Exclusions</h3>
            <ul className="exc-list">
              {d.exclusions.map((x) => (
                <li key={x.id}>
                  <svg className="icon" style={{ color: '#EF4444', marginTop: 1 }} viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="10" />
                    <path d="m15 9-6 6M9 9l6 6" />
                  </svg>
                  <span>{x.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ PACKAGE PRICE (.page-7) ============ */
export function PricePage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  const c = d.cover;

  return (
    <section className="brochure-page page page-7">
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(249,115,22,0.18)', top: -50, right: -50 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(220,38,38,0.12)', bottom: 40, left: -70 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner">
        <PageHeader logo={c.logo} tag="Package Price" />

        <div className="section-head" style={{ textAlign: 'center' }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 800,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: '#DC2626',
              marginBottom: 8,
            }}
          >
            Transparent All-In Group Pricing
          </div>
          <h2 className="section-title" style={{ color: '#0F172A', fontSize: 42 }}>
            {c.destination} Group Trip
          </h2>
        </div>

        <div className="price-page-stack">
          {d.priceRows.length > 0 && (
            <div className="terms-card price-table-card">
              <table className="charges-table" style={{ margin: 0 }}>
                <thead>
                  <tr>
                    <th>Persons</th>
                    <th>Rate</th>
                    <th>Rooms</th>
                    <th>Vehicle</th>
                  </tr>
                </thead>
                <tbody>
                  {d.priceRows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.persons}</strong>
                      </td>
                      <td>
                        <strong style={{ color: '#BE185D' }}>{r.rate}</strong>
                      </td>
                      <td>{r.rooms}</td>
                      <td>{r.vehicle}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="price-hero-card">
            <div className="price-chips-row" style={{ marginTop: 0 }}>
              <div className="price-chip">
                <div className="chip-lbl">Advance Booking</div>
                <div className="chip-val">{d.advancePct}%</div>
                <div className="chip-sub">Confirm your seat for the trip</div>
              </div>
              <div className="price-chip">
                <div className="chip-lbl">Duration</div>
                <div className="chip-val">
                  {c.nights}N / {c.days}D
                </div>
                <div className="chip-sub">{c.tagline || 'Complete Tour Package'}</div>
              </div>
            </div>
          </div>

          <div className="price-highlights-grid">
          <div className="price-hl">
            <svg className="icon" style={{ color: '#F97316' }} viewBox="0 0 24 24">
              <rect x="4" y="3" width="16" height="14" rx="3" />
              <path d="M4 11h16" />
            </svg>
            <span>Curated Transfers</span>
          </div>
          <div className="price-hl">
            <svg className="icon" style={{ color: '#DC2626' }} viewBox="0 0 24 24">
              <path d="M3 21h18M5 21V7l7-4 7 4v14" />
            </svg>
            <span>Quality Stays</span>
          </div>
          <div className="price-hl">
            <svg className="icon" style={{ color: '#0D9488' }} viewBox="0 0 24 24">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            <span>24/7 Trip Support</span>
          </div>
        </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ GALLERY / OUR HAPPY TRAVELLERS ============ */
const ROT_CLASSES = ['rot-l', 'rot-r', 'rot-l2', 'rot-r2'];

export function GalleryPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  return (
    <section className="brochure-page page page-9">
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(249,115,22,0.14)', top: -50, left: -50 }}
      />
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(13,148,136,0.14)', bottom: 40, right: -50 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner">
        <PageHeader logo={d.cover.logo} tag="Our Happy Travellers" />

        <div className="section-head">
          <h2 className="section-title">Our Happy Travellers</h2>
        </div>

        <div
          className="masonry-collage"
          style={{
            gridTemplateColumns:
              d.gallery.length > 9 ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)',
          }}
        >
          {d.gallery.map((g, idx) => (
            <div
              key={g.id}
              className={`collage-item ${ROT_CLASSES[idx % ROT_CLASSES.length]}`}
              style={{
                height:
                  d.gallery.length > 12 ? 132 : d.gallery.length > 9 ? 160 : 180,
              }}
            >
              <ImgOrPlaceholder src={g.img} alt={g.name || `Traveller ${idx + 1}`} />
              {g.name && <span className="photo-caption-pill">{g.name}</span>}
            </div>
          ))}
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ TERMS & CONDITIONS ============ */
export function TermsPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  return (
    <section className="brochure-page page page-9">
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(27,20,100,0.1)', top: -40, right: -50 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(249,115,22,0.12)', bottom: 50, left: -60 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner">
        <PageHeader logo={d.cover.logo} tag="Terms & Policies" />

        <div className="section-head">
          <h2 className="section-title">Terms &amp; Policies</h2>
        </div>

        <div className="terms-card" style={{ gap: 18, padding: '22px 24px' }}>
          <div>
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: '#1B1464',
                marginBottom: 8,
              }}
            >
              General Terms &amp; Conditions
            </div>
            <div
              style={{
                background: 'linear-gradient(135deg, #FEF3C7, #FFEDD5)',
                border: '1px solid rgba(212, 175, 55, 0.5)',
                borderRadius: 14,
                padding: '10px 14px',
                fontSize: 12.5,
                fontWeight: 700,
                color: '#1B1464',
                marginBottom: 10,
              }}
            >
              Booking Confirmation: An advance payment of <strong>{d.advancePct}%</strong> is required to confirm your seat.
            </div>

            {d.paymentCharges.length > 0 && (
              <table className="charges-table" style={{ margin: '6px 0 10px' }}>
                <thead>
                  <tr>
                    <th>Payment Window</th>
                    <th>Charge / Percentage</th>
                  </tr>
                </thead>
                <tbody>
                  {d.paymentCharges.map((pc) => (
                    <tr key={pc.id}>
                      <td>{pc.window}</td>
                      <td>
                        <strong>{pc.charge}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <ul className="terms-bullets" style={{ marginTop: 10 }}>
              {d.terms.map((t) => (
                <li key={t.id}>{t.text}</li>
              ))}
            </ul>
          </div>

          {d.cancellation.length > 0 && (
            <div
              style={{
                borderTop: '1px dashed rgba(203, 213, 225, 0.9)',
                paddingTop: 12,
              }}
            >
              <h3
                style={{
                  fontSize: 13.5,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#DC2626',
                  margin: 0,
                }}
              >
                Cancellation Policies
              </h3>
              <div className="cancel-grid" style={{ marginTop: 8, gap: '10px 16px' }}>
                {d.cancellation.map((x, idx) => (
                  <div key={x.id} className="cancel-item" style={{ fontSize: 11.8, lineHeight: 1.38 }}>
                    <span className="cancel-num">{idx + 1}</span>
                    <span>{x.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {d.priceNotes.length > 0 && (
            <div
              style={{
                borderTop: '1px dashed rgba(203, 213, 225, 0.9)',
                paddingTop: 10,
              }}
            >
              <h3
                style={{
                  fontSize: 12.5,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#1B1464',
                  margin: '0 0 6px',
                }}
              >
                Important Price Notes
              </h3>
              <ul className="terms-bullets">
                {d.priceNotes.map((n) => (
                  <li key={n.id}>{n.text}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ PAYMENT DETAILS ============ */
export function PaymentPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  const p = d.payment;
  return (
    <section className="brochure-page page page-10">
      <div
        className="blob"
        style={{ width: 360, height: 360, background: 'rgba(236,72,153,0.22)', top: -80, right: -60 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(56,189,248,0.16)', bottom: 40, left: -80 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner">
        <PageHeader logo={d.cover.logo} tag="Payment & Booking" />

        <div className="bank-card-layout">
          <div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: '#B8860B',
              }}
            >
              Official Bank &amp; UPI
            </div>
            <h2 style={{ fontSize: 30, fontWeight: 800, marginTop: 2, color: '#0F172A' }}>
              Payment Details
            </h2>

            <div className="bank-rows">
              <div className="bank-field">
                <label>Bank Name</label>
                <span>{p.bankName}</span>
              </div>
              <div className="bank-field">
                <label>Account Name</label>
                <span>{p.accountName}</span>
              </div>
              <div className="bank-field">
                <label>A/C No.</label>
                <span>{p.accountNo}</span>
              </div>
              <div className="bank-field">
                <label>IFSC Code</label>
                <span>{p.ifsc}</span>
              </div>
              <div className="bank-field">
                <label>Branch</label>
                <span>{p.branch}</span>
              </div>
              <div className="bank-field">
                <label>Phone No.</label>
                <span>{p.phone}</span>
              </div>
              <div className="bank-field" style={{ gridColumn: '1 / -1' }}>
                <label>UPI / GPay</label>
                <span style={{ color: '#1B1464' }}>{p.upi}</span>
              </div>
            </div>
          </div>

          <div className="qr-panel">
            <img
              src={p.qr || '/adn-qr.jpeg'}
              alt="Payment QR Code"
              crossOrigin="anonymous"
            />
            <div style={{ fontSize: 12, fontWeight: 700, color: '#0F172A' }}>
              Scan to Pay via UPI
            </div>
            <div style={{ fontSize: 11, color: '#475569' }}>{p.upi}</div>
          </div>
        </div>

        <div className="review-cta-row">
          <div className="review-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#1B1464' }}>
                Google Reviews
              </span>
              <span style={{ fontSize: 15, fontWeight: 900, color: '#D97706' }}>
                ★★★★★ {p.rating}/5
              </span>
            </div>
            <p style={{ fontSize: 13, color: '#334155', lineHeight: 1.5, margin: 0, fontStyle: 'italic' }}>
              &ldquo;{p.testimonial}&rdquo;
            </p>
          </div>

          <div className="cta-box">
            <div className="book-now-btn">Book Now</div>
            <div style={{ fontSize: 12, opacity: 0.92 }}>Call or WhatsApp us</div>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>{p.phone}</div>
          </div>
        </div>

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

/* ============ TRAIN TICKET INFORMATION (.page-6) ============ */
function TrainTicketCard({
  leg,
  journeyLabel,
  isReturn = false,
}: {
  leg: TrainLegDetails;
  journeyLabel: string;
  isReturn?: boolean;
}) {
  const trainDisplay = [leg.trainNumber, leg.trainName].filter(Boolean).join(' – ');
  const stationRoute = [leg.fromStation, leg.toStation].filter(Boolean).join(' → ');
  const coachSeat = [
    leg.coachNumber ? `Coach ${leg.coachNumber}` : '',
    leg.seatNumber ? `Seat/Berth ${leg.seatNumber}` : '',
  ].filter(Boolean).join(' · ');
  const metaItems = [
    leg.passengerName ? { label: 'Passenger Name', value: leg.passengerName } : null,
    leg.pnrNumber ? { label: 'PNR Number', value: leg.pnrNumber } : null,
    trainDisplay ? { label: 'Train', value: trainDisplay } : null,
    stationRoute ? { label: 'Route', value: stationRoute } : null,
    leg.journeyDate ? { label: 'Journey Date', value: leg.journeyDate } : null,
    leg.departureStation ? { label: 'Departure Station', value: leg.departureStation } : null,
    leg.departureTime ? { label: 'Departure Time', value: leg.departureTime } : null,
    leg.arrivalTime ? { label: 'Arrival Time', value: leg.arrivalTime } : null,
    leg.boardingStation ? { label: 'Boarding Station', value: leg.boardingStation } : null,
    leg.boardingTime ? { label: 'Boarding Time', value: leg.boardingTime } : null,
    leg.trainClass ? { label: 'Travel Class', value: leg.trainClass } : null,
    coachSeat ? { label: 'Coach & Seat', value: coachSeat } : null,
    leg.ticketStatus ? { label: 'Ticket Status', value: leg.ticketStatus } : null,
    leg.ticketInfo ? { label: 'Ticket Info', value: leg.ticketInfo } : null,
  ].filter((x): x is { label: string; value: string } => x !== null);

  return (
    <div className="ticket-card">
      <div className="ticket-main">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: isReturn ? '#0D9488' : '#1B1464',
          }}
        >
          <svg className="icon" style={{ width: 16, height: 16 }} viewBox="0 0 24 24">
            <rect x="4" y="3" width="16" height="14" rx="3" />
            <path d="M4 11h16M8 17l-2 4M16 17l2 4M9 14h.01M15 14h.01" />
          </svg>
          <span>{journeyLabel}</span>
        </div>

        {leg.routeTitle && <div className="ticket-route">{leg.routeTitle}</div>}
        {leg.description && (
          <div style={{ fontSize: 12.5, color: '#475569', marginTop: 3 }}>{leg.description}</div>
        )}

        {metaItems.length > 0 && (
          <div className="ticket-meta-grid">
            {metaItems.map((m) => (
              <div key={m.label} className="ticket-meta-item">
                <label>{m.label}</label>
                <span>{m.value}</span>
              </div>
            ))}
          </div>
        )}
        {leg.additionalInfo && (
          <div style={{ fontSize: 11.5, color: '#475569', marginTop: 10, paddingTop: 8, borderTop: '1px dashed #CBD5E1' }}>
            {leg.additionalInfo}
          </div>
        )}
      </div>

      <div className={`ticket-stub ${isReturn ? 'ticket-stub--teal' : ''}`}>
        <div className="ticket-notch-top" />
        <div className="ticket-notch-bottom" />

        <div>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              opacity: 0.78,
            }}
          >
            Boarding Pass
          </div>
          {leg.boardingRoute && (
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 22,
                fontWeight: 900,
                marginTop: 6,
                lineHeight: 1.15,
              }}
            >
              {leg.boardingRoute}
            </div>
          )}
        </div>

        <div style={{ marginTop: 14 }}>
          {(leg.trainNumber || leg.trainClass) && (
            <div style={{ fontSize: 11.5, fontWeight: 600, opacity: 0.9 }}>
              {leg.trainNumber ? `Train ${leg.trainNumber}` : leg.trainClass}
            </div>
          )}
          {leg.includedLabel && (
            <div
              style={{
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#FDE68A',
                marginTop: 2,
              }}
            >
              {leg.includedLabel}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AirplaneTicketCard({ flight }: { flight: AirplaneDetails }) {
  const metaItems = [
    flight.passengerName ? { label: 'Passenger Name', value: flight.passengerName } : null,
    flight.pnr ? { label: 'PNR / Booking Ref', value: flight.pnr } : null,
    flight.departureDate ? { label: 'Departure Date', value: flight.departureDate } : null,
    flight.departureTime ? { label: 'Departure Time', value: flight.departureTime } : null,
    flight.arrivalDate ? { label: 'Arrival Date', value: flight.arrivalDate } : null,
    flight.arrivalTime ? { label: 'Arrival Time', value: flight.arrivalTime } : null,
    flight.terminal ? { label: 'Terminal', value: flight.terminal } : null,
    flight.gate ? { label: 'Gate', value: flight.gate } : null,
    flight.seatNumber ? { label: 'Seat Number', value: flight.seatNumber } : null,
    flight.cabinClass ? { label: 'Cabin Class', value: flight.cabinClass } : null,
    flight.baggageAllowance ? { label: 'Baggage Allowance', value: flight.baggageAllowance } : null,
    flight.status ? { label: 'Booking Status', value: flight.status } : null,
  ].filter((x): x is { label: string; value: string } => x !== null);

  return (
    <div className="ticket-card">
      <div className="ticket-main">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {flight.airlineLogo && (
              <img
                src={flight.airlineLogo}
                alt={flight.airlineName || 'Airline Logo'}
                crossOrigin="anonymous"
                style={{ height: 28, width: 'auto', maxWidth: 80, objectFit: 'contain', borderRadius: 6 }}
              />
            )}
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#1B1464' }}>
              {flight.airlineName || 'Flight Boarding Pass'}
            </div>
          </div>
          {flight.flightNumber && (
            <span style={{ fontSize: 11, fontWeight: 800, padding: '4px 10px', borderRadius: 999, background: '#EEF2FF', color: '#1B1464' }}>
              {flight.flightNumber}
            </span>
          )}
        </div>

        {(flight.fromAirport || flight.toAirport) && (
          <div className="ticket-route" style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span>{flight.fromAirport || 'Origin'}</span>
            <span style={{ color: '#D4AF37', fontSize: 18 }}>✈</span>
            <span>{flight.toAirport || 'Destination'}</span>
          </div>
        )}

        {metaItems.length > 0 && (
          <div className="ticket-meta-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {metaItems.map((m) => (
              <div key={m.label} className="ticket-meta-item">
                <label>{m.label}</label>
                <span>{m.value}</span>
              </div>
            ))}
          </div>
        )}

        {flight.additionalInfo && (
          <div style={{ fontSize: 11.5, color: '#475569', marginTop: 12, paddingTop: 10, borderTop: '1px dashed #CBD5E1' }}>
            {flight.additionalInfo}
          </div>
        )}
      </div>

      <div className="ticket-stub">
        <div className="ticket-notch-top" />
        <div className="ticket-notch-bottom" />
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.78 }}>
            Air Boarding Pass
          </div>
          {(flight.fromAirport || flight.toAirport) && (
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 900, marginTop: 6, lineHeight: 1.2 }}>
              {[flight.fromAirport, flight.toAirport].filter(Boolean).join(' → ')}
            </div>
          )}
        </div>
        <div style={{ marginTop: 14 }}>
          {flight.flightNumber && (
            <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.92 }}>Flight {flight.flightNumber}</div>
          )}
          {flight.seatNumber && (
            <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.88 }}>Seat {flight.seatNumber}</div>
          )}
          {flight.status && (
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#FDE68A', marginTop: 4 }}>
              {flight.status}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BusTicketCard({ bus }: { bus: BusDetails }) {
  const metaItems = [
    bus.passengerName ? { label: 'Passenger Name', value: bus.passengerName } : null,
    bus.ticketNumber ? { label: 'Ticket Number', value: bus.ticketNumber } : null,
    bus.pnr ? { label: 'Booking Ref / PNR', value: bus.pnr } : null,
    bus.journeyDate ? { label: 'Journey Date', value: bus.journeyDate } : null,
    bus.boardingTime ? { label: 'Boarding Time', value: bus.boardingTime } : null,
    bus.arrivalTime ? { label: 'Arrival Time', value: bus.arrivalTime } : null,
    bus.boardingPoint ? { label: 'Boarding Point', value: bus.boardingPoint } : null,
    bus.droppingPoint ? { label: 'Dropping Point', value: bus.droppingPoint } : null,
    bus.busType ? { label: 'Bus Type', value: bus.busType } : null,
    bus.seatNumber ? { label: 'Seat Number', value: bus.seatNumber } : null,
    bus.boardingAddress ? { label: 'Boarding Address', value: bus.boardingAddress } : null,
    bus.contactInfo ? { label: 'Contact Info', value: bus.contactInfo } : null,
  ].filter((x): x is { label: string; value: string } => x !== null);

  return (
    <div className="ticket-card">
      <div className="ticket-main">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {bus.operatorLogo && (
              <img
                src={bus.operatorLogo}
                alt={bus.operatorName || 'Bus Operator Logo'}
                crossOrigin="anonymous"
                style={{ height: 28, width: 'auto', maxWidth: 80, objectFit: 'contain', borderRadius: 6 }}
              />
            )}
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#0D9488' }}>
              {bus.operatorName || 'Bus Coach Ticket'}
            </div>
          </div>
          {bus.busType && (
            <span style={{ fontSize: 11, fontWeight: 800, padding: '4px 10px', borderRadius: 999, background: '#CCFBF1', color: '#0F766E' }}>
              {bus.busType}
            </span>
          )}
        </div>

        {(bus.fromLocation || bus.toLocation) && (
          <div className="ticket-route" style={{ marginTop: 10 }}>
            {[bus.fromLocation, bus.toLocation].filter(Boolean).join(' → ')}
          </div>
        )}

        {metaItems.length > 0 && (
          <div className="ticket-meta-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            {metaItems.map((m) => (
              <div key={m.label} className="ticket-meta-item">
                <label>{m.label}</label>
                <span>{m.value}</span>
              </div>
            ))}
          </div>
        )}

        {bus.additionalInfo && (
          <div style={{ fontSize: 11.5, color: '#475569', marginTop: 12, paddingTop: 10, borderTop: '1px dashed #CBD5E1' }}>
            {bus.additionalInfo}
          </div>
        )}
      </div>

      <div className="ticket-stub ticket-stub--teal">
        <div className="ticket-notch-top" />
        <div className="ticket-notch-bottom" />
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.78 }}>
            Bus Ticket
          </div>
          {(bus.fromLocation || bus.toLocation) && (
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, fontWeight: 900, marginTop: 6, lineHeight: 1.2 }}>
              {[bus.fromLocation, bus.toLocation].filter(Boolean).join(' → ')}
            </div>
          )}
        </div>
        <div style={{ marginTop: 14 }}>
          {bus.ticketNumber && (
            <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.92 }}>Ticket #{bus.ticketNumber}</div>
          )}
          {bus.seatNumber && (
            <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.88 }}>Seat {bus.seatNumber}</div>
          )}
          {bus.journeyDate && (
            <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#FDE68A', marginTop: 4 }}>
              {bus.journeyDate}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function TrainPage({ d, pageNum }: { d: BrochureData; pageNum?: number }) {
  const t = d.train ?? defaultTrainDetails();
  const mode: TransportType = t.transportType ?? 'train';
  const hasReturnCard = Boolean(
    t.dayRange || t.dayLabel || t.journeyTitle || t.journeyPoints.length > 0,
  );
  const kickerLabel =
    mode === 'airplane'
      ? 'Flight Boarding Pass'
      : mode === 'bus'
        ? 'Coach & Bus Ticket'
        : 'Rail Boarding Passes';

  return (
    <section className="brochure-page page page-6">
      <div
        className="blob"
        style={{ width: 300, height: 300, background: 'rgba(27,20,100,0.1)', top: -50, right: -50 }}
      />
      <div
        className="blob"
        style={{ width: 320, height: 320, background: 'rgba(13,148,136,0.12)', bottom: 40, left: -70 }}
      />
      <div className="grain-overlay" />

      <PageWatermark logo={d.cover.logo} />
      <div className="page-inner" style={{ gap: 14 }}>
        <PageHeader logo={d.cover.logo} tag="Transport Information" />

        {mode === 'train' && hasReturnCard && (
          <div className="itin-card" style={{ padding: '18px 22px' }}>
            {(t.dayRange || t.dayLabel) && (
              <div className="day-badge-row">
                {t.dayRange && <span className="big-day-num">{t.dayRange}</span>}
                {t.dayLabel && <span className="day-label">{t.dayLabel}</span>}
              </div>
            )}
            {t.journeyTitle && <h3 className="itin-title">{t.journeyTitle}</h3>}
            {t.journeyPoints.length > 0 && (
              <ul
                className="itin-list"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '6px 18px',
                }}
              >
                {t.journeyPoints.map((pt) => (
                  <li key={pt.id}>{pt.text}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="section-head" style={{ marginBottom: 4 }}>
          {mode !== 'airplane' && <div className="section-kicker">{kickerLabel}</div>}
          <h2 className="section-title" style={{ fontSize: 34 }}>
            Transport Information
          </h2>
        </div>

        {mode === 'airplane' && (
          <AirplaneTicketCard flight={t.airplane ?? defaultAirplaneDetails()} />
        )}

        {mode === 'bus' && (
          <BusTicketCard bus={t.bus ?? defaultBusDetails()} />
        )}

        {mode === 'train' && (
          <>
            <TrainTicketCard leg={t.onward} journeyLabel="Onward Journey" />
            <TrainTicketCard leg={t.returnLeg} journeyLabel="Return Journey" isReturn />
          </>
        )}

        {t.confirmationText && (
          <div className="train-confirm-banner">
            <svg className="icon" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>{t.confirmationText}</span>
          </div>
        )}

        <PageFooter d={d} pageNum={pageNum} />
      </div>
    </section>
  );
}

export type PageSpec = {
  page: string;
  dayIndex?: number;
};

/* Router for both live preview and PDF export */
export function BrochurePage({
  page,
  data,
  dayIndex = 0,
  pageNum,
}: {
  page: string;
  data: BrochureData;
  dayIndex?: number;
  pageNum?: number;
}) {
  switch (page) {
    case 'cover':
      return <CoverPage d={data} pageNum={pageNum ?? 1} />;
    case 'why':
      return <WhyPage d={data} pageNum={pageNum ?? 2} />;
    case 'day':
      return (
        <DayPage
          day={data.days[dayIndex] || data.days[0]}
          title={data.itineraryHeading || 'Day-wise Itinerary'}
          d={data}
          pageNum={pageNum ?? 3 + dayIndex}
        />
      );
    case 'incl':
      return <InclPage d={data} pageNum={pageNum ?? 3 + data.days.length} />;
    case 'price':
      return <PricePage d={data} pageNum={pageNum ?? 4 + data.days.length} />;
    case 'train':
      return <TrainPage d={data} pageNum={pageNum ?? 5 + data.days.length} />;
    case 'gallery':
      return <GalleryPage d={data} pageNum={pageNum ?? 6 + data.days.length} />;
    case 'terms':
      return <TermsPage d={data} pageNum={pageNum ?? 7 + data.days.length} />;
    case 'payment':
      return <PaymentPage d={data} pageNum={pageNum ?? 8 + data.days.length} />;
    default:
      return null;
  }
}

/* Flattened ordered list of enabled pages for preview numbering and PDF export */
export function buildPageList(data: BrochureData): PageSpec[] {
  const list: PageSpec[] = [];
  if (isPageVisible(data, 'cover')) list.push({ page: 'cover' });
  if (isPageVisible(data, 'why')) list.push({ page: 'why' });
  if (isPageVisible(data, 'days')) {
    data.days.forEach((_, i) => list.push({ page: 'day', dayIndex: i }));
  }
  if (isPageVisible(data, 'incl')) list.push({ page: 'incl' });
  if (isPageVisible(data, 'price')) list.push({ page: 'price' });
  if (isPageVisible(data, 'train')) list.push({ page: 'train' });
  if (isPageVisible(data, 'gallery')) list.push({ page: 'gallery' });
  if (isPageVisible(data, 'terms')) list.push({ page: 'terms' });
  if (isPageVisible(data, 'payment')) list.push({ page: 'payment' });
  return list;
}
