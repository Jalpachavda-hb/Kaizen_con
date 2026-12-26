import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LuExternalLink,
  LuX,
  LuChevronLeft,
  LuChevronRight,
  LuGlobe,
  LuArrowUpRight,
  LuBuilding2,
  LuRefreshCw,
  LuRocket,
} from 'react-icons/lu';
import { getExhibitorCompanies, getImageUrl } from '../Apipath';
import './ExhibitorsPage.css';

import BtnShapes from '../components/Common/BtnShapes';

// Descriptions come from the admin rich-text editor: escape everything, then
// re-enable only simple formatting tags so no other HTML can reach the page.
function toSafeDescriptionHtml(text) {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/&lt;\s*(\/?)\s*(b|strong|i|em|u)\s*&gt;/gi, '<$1$2>')
    .replace(/&lt;\s*br\s*\/?\s*&gt;/gi, '<br />')
    .replace(/\r?\n/g, '<br />');
}

const TIER_DEFINITIONS = [
  {
    key: 'solitaire',
    label: 'Solitaire',
    tagline: 'Premier Title & Visionary Innovation Partners',
    rank: 1,
    aliases: ['first', 'solitaire'],
  },
  {
    key: 'platinum',
    label: 'Platinum',
    tagline: 'Lead Surgical Robotics & AI Technology Partners',
    rank: 2,
    aliases: ['second', 'platinum'],
  },
  {
    key: 'golden',
    label: 'Golden',
    tagline: 'Featured Clinical & MedTech Exhibitors',
    rank: 3,
    aliases: ['third', 'golden', 'gold'],
  },
  {
    key: 'silver',
    label: 'Silver',
    tagline: 'Supporting Healthcare & Industry Exhibitors',
    rank: 4,
    aliases: ['fourth', 'silver'],
  },
  {
    key: 'startup',
    label: 'AI & Health-med Startup',
    tagline: 'Emerging AI & Health-med Innovators',
    rank: 5,
    aliases: ['ai & health-med startup'],
  },
];

const resolveTierMeta = (rawType) => {
  const normalized = String(rawType || '').trim().toLowerCase();
  const matched = TIER_DEFINITIONS.find((tier) => tier.aliases.includes(normalized));
  if (matched) return matched;
  return {
    key: 'partner',
    label: rawType ? String(rawType).trim() : 'Partner',
    tagline: 'Conference Exhibition Partners',
    rank: 6,
    aliases: [],
  };
};

const normalizeWebsiteUrl = (url) => {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const formatDisplayDomain = (url) => {
  const normalized = normalizeWebsiteUrl(url);
  if (!normalized) return '';
  try {
    const parsed = new URL(normalized);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return normalized.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0];
  }
};

const getInitials = (name) => {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'EX';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ''}${words[1][0] || ''}`.toUpperCase();
};

function TierEmblem({ tierKey, className = '' }) {
  if (tierKey === 'solitaire') {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 3h12l4 6-10 12L2 9l4-6z" />
        <path d="M11 3 8 9l4 12 4-12-3-6" />
        <path d="M2 9h20" />
      </svg>
    );
  }
  if (tierKey === 'platinum') {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2l8 4v6c0 5.25-3.4 9.74-8 11-4.6-1.26-8-5.75-8-11V6l8-4z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (tierKey === 'golden') {
    return (
      <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m12 2 2.9 6.26L22 9.27l-5 4.87 1.18 6.86L12 17.77 5.82 21l1.18-6.86-5-4.87 7.1-1.01L12 2z" />
      </svg>
    );
  }
  if (tierKey === 'startup') {
    return <LuRocket className={className} aria-hidden="true" />;
  }
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="12 2 20 7 20 17 12 22 4 17 4 7 12 2" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function ExhibitorsPage() {
  const navigate = useNavigate();

  const [exhibitors, setExhibitors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedTier, setSelectedTier] = useState('solitaire');
  const [brokenLogos, setBrokenLogos] = useState({});
  const [activeExhibitorId, setActiveExhibitorId] = useState(null);

  const loadExhibitorsList = useCallback(async () => {
    const data = await getExhibitorCompanies();
    const rawList = Array.isArray(data?.results)
      ? data.results
      : Array.isArray(data)
      ? data
      : [];

    return rawList
      .filter((item) => item && item.is_active !== false && !item.is_deleted)
      .map((item, idx) => {
        const tier = resolveTierMeta(item.type);
        const companyName = String(item.company_name || '').trim() || `Exhibitor ${idx + 1}`;
        const websiteUrl = normalizeWebsiteUrl(item.website_link);
        const displayDomain = formatDisplayDomain(item.website_link);
        const description = String(item.description || '').trim();
        const logoUrl = item.logo ? getImageUrl(item.logo) : '';

        return {
          id: item.id ?? `exh-${idx + 1}`,
          companyName,
          websiteUrl,
          displayDomain,
          description,
          logoUrl,
          initials: getInitials(companyName),
          tierKey: tier.key,
          tierLabel: tier.label,
          tierTagline: tier.tagline,
          tierRank: tier.rank,
          // Display order set in the admin panel; unranked companies come last
          displayRank: item.rank ?? Number.MAX_SAFE_INTEGER,
        };
      })
      .sort(
        (a, b) =>
          a.tierRank - b.tierRank ||
          a.displayRank - b.displayRank ||
          a.companyName.localeCompare(b.companyName)
      );
  }, []);

  const fetchExhibitors = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const normalized = await loadExhibitorsList();
      setExhibitors(normalized);
      if (normalized.length > 0) {
        setSelectedTier((prev) =>
          normalized.some((ex) => ex.tierKey === prev) ? prev : normalized[0].tierKey
        );
      }
      setBrokenLogos({});
    } catch (err) {
      console.error('Failed to load exhibitors:', err);
      setError(err?.message || 'Unable to load exhibitors right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [loadExhibitorsList]);

  useEffect(() => {
    let cancelled = false;
    loadExhibitorsList()
      .then((normalized) => {
        if (cancelled) return;
        setExhibitors(normalized);
        if (normalized.length > 0) {
          setSelectedTier((prev) =>
            normalized.some((ex) => ex.tierKey === prev) ? prev : normalized[0].tierKey
          );
        }
        setBrokenLogos({});
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load exhibitors:', err);
        setError(err?.message || 'Unable to load exhibitors right now. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadExhibitorsList]);

  const markLogoBroken = useCallback((id) => {
    setBrokenLogos((prev) => ({ ...prev, [id]: true }));
  }, []);

  // Tier counts across all loaded exhibitors
  const tierCounts = useMemo(() => {
    const counts = {};
    exhibitors.forEach((ex) => {
      counts[ex.tierKey] = (counts[ex.tierKey] || 0) + 1;
    });
    return counts;
  }, [exhibitors]);

  // Show filter tabs for every exhibitor tier type (without "All")
  const filterTabs = useMemo(() => {
    const tabs = TIER_DEFINITIONS.map((tier) => ({
      key: tier.key,
      label: tier.label,
      count: tierCounts[tier.key] || 0,
    }));
    if ((tierCounts.partner || 0) > 0) {
      tabs.push({ key: 'partner', label: 'Partners', count: tierCounts.partner });
    }
    return tabs;
  }, [tierCounts]);

  const filteredExhibitors = useMemo(
    () => exhibitors.filter((ex) => ex.tierKey === selectedTier),
    [exhibitors, selectedTier]
  );

  const selectedTierLabel = useMemo(
    () => filterTabs.find((t) => t.key === selectedTier)?.label || 'Selected',
    [selectedTier, filterTabs]
  );

  const firstPopulatedTab = useMemo(
    () => filterTabs.find((t) => t.count > 0) || null,
    [filterTabs]
  );

  const activeIndex = useMemo(
    () => filteredExhibitors.findIndex((ex) => ex.id === activeExhibitorId),
    [filteredExhibitors, activeExhibitorId]
  );

  const activeExhibitor = activeIndex >= 0 ? filteredExhibitors[activeIndex] : null;

  // Keyboard navigation inside modal
  useEffect(() => {
    if (!activeExhibitor) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveExhibitorId(null);
      } else if (e.key === 'ArrowRight' && filteredExhibitors.length > 1) {
        const nextIdx = (activeIndex + 1) % filteredExhibitors.length;
        setActiveExhibitorId(filteredExhibitors[nextIdx].id);
      } else if (e.key === 'ArrowLeft' && filteredExhibitors.length > 1) {
        const prevIdx = (activeIndex - 1 + filteredExhibitors.length) % filteredExhibitors.length;
        setActiveExhibitorId(filteredExhibitors[prevIdx].id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeExhibitor, activeIndex, filteredExhibitors]);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (activeExhibitor) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [activeExhibitor]);

  const renderExhibitorCard = (exhibitor) => {
    const hasLogo = Boolean(exhibitor.logoUrl) && !brokenLogos[exhibitor.id];

    return (
      <article
        key={exhibitor.id}
        className={`kz-exh-card kz-exh-tier-${exhibitor.tierKey}`}
        onClick={() => setActiveExhibitorId(exhibitor.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setActiveExhibitorId(exhibitor.id);
          }
        }}
        aria-label={`View details for ${exhibitor.companyName}`}
      >
        <div className="kz-exh-card-glow" aria-hidden="true" />

        {/* Logo Showcase Pedestal */}
        <div className="kz-exh-logo-stage">
          <div className="kz-exh-stage-grid" aria-hidden="true" />
          <div className="kz-exh-tier-corner-badge">
            <TierEmblem tierKey={exhibitor.tierKey} className="kz-exh-tier-icon" />
            <span>{exhibitor.tierLabel}</span>
          </div>

          <div className="kz-exh-logo-frame">
            {hasLogo ? (
              <img
                src={exhibitor.logoUrl}
                alt={`${exhibitor.companyName} logo`}
                className="kz-exh-logo-img"
                loading="lazy"
                onError={() => markLogoBroken(exhibitor.id)}
              />
            ) : (
              <div className="kz-exh-logo-fallback" aria-hidden="true">
                <span>{exhibitor.initials}</span>
              </div>
            )}
          </div>
        </div>

        {/* Content Body */}
        <div className="kz-exh-card-body">
          <div className="kz-exh-card-top">
            <h3 className="kz-exh-company-name">{exhibitor.companyName}</h3>
            {exhibitor.displayDomain && (
              <div className="kz-exh-domain-pill">
                <LuGlobe className="kz-exh-domain-icon" aria-hidden="true" />
                <span>{exhibitor.displayDomain}</span>
              </div>
            )}
          </div>

          <p
            className="kz-exh-description"
            dangerouslySetInnerHTML={{
              __html: toSafeDescriptionHtml(
                exhibitor.description ||
                  'Presenting next-generation surgical solutions, clinical innovation, and healthcare technology at KaizenCon 2027.'
              ),
            }}
          />

          <div className="kz-exh-card-footer">
            <button
              type="button"
              className="kz-exh-btn-details kz-btn-fx"
              onClick={(e) => {
                e.stopPropagation();
                setActiveExhibitorId(exhibitor.id);
              }}
            >
              <BtnShapes />
              <span>View Showcase</span>
              <LuArrowUpRight aria-hidden="true" />
            </button>

            {exhibitor.websiteUrl && (
              <a
                href={exhibitor.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="kz-exh-btn-visit kz-btn-fx"
                onClick={(e) => e.stopPropagation()}
                aria-label={`Visit ${exhibitor.companyName} website`}
                title={`Open ${exhibitor.displayDomain || 'website'}`}
              >
                <BtnShapes />
                <span>Website</span>
                <LuExternalLink aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="kz-exhibitors-page-root">
      {/* 1. ARCHITECTURAL HERO SECTION */}
      <section className="kz-exh-hero" aria-label="Exhibitors and Partners Hero">
        <div className="kz-exh-hero-backdrop" aria-hidden="true" />
        <div className="kz-exh-container kz-exh-hero-inner">
          <h1 className="kz-exh-hero-title">
            <span className="kz-exh-hero-purple">Exhibitors &amp; Partners,</span>
            <span className="kz-exh-hero-magenta">powering surgical intelligence.</span>
          </h1>
          <p className="kz-exh-hero-subtitle">
            Explore the pioneering MedTech, surgical robotics, and healthcare AI companies showcasing
            breakthrough clinical technologies at KaizenCon 2027, Hyatt Regency Ahmedabad.
          </p>
        </div>
      </section>

      {/* 2. MAIN PAVILION SECTION */}
      <section className="kz-exh-main" data-tour="exhibitors-page" aria-label="Exhibitors Directory">
        <div className="kz-exh-container">
          {/* Directory Header (Title, Subtitle & Tier Filter Tabs) */}
          {!loading && !error && exhibitors.length > 0 && (
            <div className="kz-exh-directory-head">
              <div className="kz-exh-directory-titles">
                <span className="kz-exh-directory-eyebrow">EXHIBITION PAVILION</span>
                <h2 className="kz-exh-directory-title">Featured Exhibitors &amp; Partners</h2>
                <p className="kz-exh-directory-subtitle">
                  Discover MedTech, surgical robotics, and clinical AI innovators showcasing at KaizenCon 2027.
                </p>
              </div>

              <div className="kz-exh-tier-dock" role="tablist" aria-label="Filter exhibitors by tier">
                {filterTabs.map((tab) => {
                  const isActive = selectedTier === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setSelectedTier(tab.key)}
                      className={`kz-exh-dock-btn ${isActive ? 'is-active' : ''} kz-exh-dock-${tab.key}`}
                    >
                      <TierEmblem tierKey={tab.key} className="kz-exh-dock-icon" />
                      <span>{tab.label}</span>
                      <span className="kz-exh-dock-badge">{tab.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Loading / Error / Empty / Data Views */}
          {loading ? (
            <div className="kz-exh-state-card">
              <div className="kz-exh-spinner" aria-hidden="true" />
              <h2 className="kz-exh-state-title">Preparing the Exhibition Pavilion...</h2>
              <p className="kz-exh-state-sub">
                Loading official exhibitor companies and partner showcases
              </p>
            </div>
          ) : error ? (
            <div className="kz-exh-state-card kz-exh-state-error">
              <div className="kz-exh-state-icon-wrap" aria-hidden="true">
                <LuBuilding2 size={28} />
              </div>
              <h2 className="kz-exh-state-title">Unable to load exhibitors</h2>
              <p className="kz-exh-state-sub">{error}</p>
              <button
                type="button"
                onClick={fetchExhibitors}
                className="kz-exh-retry-btn"
              >
                <LuRefreshCw size={15} />
                <span>Retry Connection</span>
              </button>
            </div>
          ) : exhibitors.length === 0 ? (
            <div className="kz-exh-state-card">
              <div className="kz-exh-state-icon-wrap" aria-hidden="true">
                <LuBuilding2 size={28} />
              </div>
              <h2 className="kz-exh-state-title">Exhibitor Lineup Coming Soon</h2>
              <p className="kz-exh-state-sub">
                Our exhibition pavilion is currently being curated. Check back soon or reach out to
                showcase your medical technology at KaizenCon 2027.
              </p>
            </div>
          ) : filteredExhibitors.length === 0 ? (
            <div className="kz-exh-state-card">
              <div className="kz-exh-state-icon-wrap" aria-hidden="true">
                <LuBuilding2 size={26} />
              </div>
              <h2 className="kz-exh-state-title">
                No {selectedTierLabel} exhibitors announced yet
              </h2>
              <p className="kz-exh-state-sub">
                Check back soon for updates or explore other exhibiting tiers at KaizenCon 2027.
              </p>
              {firstPopulatedTab && (
                <button
                  type="button"
                  onClick={() => setSelectedTier(firstPopulatedTab.key)}
                  className="kz-exh-retry-btn"
                >
                  View {firstPopulatedTab.label} Exhibitors
                </button>
              )}
{/*  */}            </div>
          ) : (
            <div className="kz-exh-cards-grid">
              {filteredExhibitors.map((ex) => renderExhibitorCard(ex))}
            </div>
          )}

          {/* 3. BECOME AN EXHIBITOR CTA BANNER */}
          <div className="kz-exh-partner-cta">
            <div className="kz-exh-partner-cta-glow" aria-hidden="true" />
            <div className="kz-exh-partner-cta-content">
              <span className="kz-exh-partner-kicker">INDUSTRY PARTNERSHIP</span>
              <h2 className="kz-exh-partner-title">
                Showcase Your Surgical &amp; AI Innovation at KaizenCon 2027
              </h2>
              <p className="kz-exh-partner-desc">
                Connect directly with leading GI surgeons, hospital decision-makers, and clinical
                researchers across three days of live demonstrations and scientific exchange.
              </p>
            </div>
            <div className="kz-exh-partner-cta-actions">
              <button
                type="button"
                onClick={() => navigate('/contact')}
                className="kz-exh-partner-btn kz-btn-fx kz-btn-fx--plum"
              >
                <BtnShapes />
                <span>Inquire for Exhibition Booth</span>
                <LuArrowUpRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. EXHIBITOR SPOTLIGHT MODAL */}
      {activeExhibitor && (
        <div
          className="kz-exh-modal-backdrop"
          onClick={() => setActiveExhibitorId(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="kz-exh-modal-title"
        >
          <div
            className={`kz-exh-modal kz-exh-modal-${activeExhibitor.tierKey}`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header Ribbon */}
            <div className="kz-exh-modal-header">
              <div className={`kz-exh-modal-tier-badge kz-exh-crest-${activeExhibitor.tierKey}`}>
                <TierEmblem tierKey={activeExhibitor.tierKey} className="kz-exh-tier-icon" />
                <span>{activeExhibitor.tierLabel} Exhibitor</span>
              </div>

              <div className="kz-exh-modal-nav">
                {filteredExhibitors.length > 1 && (
                  <div className="kz-exh-modal-arrows">
                    <button
                      type="button"
                      className="kz-exh-modal-icon-btn"
                      onClick={() => {
                        const prevIdx =
                          (activeIndex - 1 + filteredExhibitors.length) %
                          filteredExhibitors.length;
                        setActiveExhibitorId(filteredExhibitors[prevIdx].id);
                      }}
                      aria-label="Previous exhibitor"
                    >
                      <LuChevronLeft size={18} />
                    </button>
                    <span className="kz-exh-modal-counter">
                      {activeIndex + 1} / {filteredExhibitors.length}
                    </span>
                    <button
                      type="button"
                      className="kz-exh-modal-icon-btn"
                      onClick={() => {
                        const nextIdx = (activeIndex + 1) % filteredExhibitors.length;
                        setActiveExhibitorId(filteredExhibitors[nextIdx].id);
                      }}
                      aria-label="Next exhibitor"
                    >
                      <LuChevronRight size={18} />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  className="kz-exh-modal-close"
                  onClick={() => setActiveExhibitorId(null)}
                  aria-label="Close exhibitor showcase"
                >
                  <LuX size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="kz-exh-modal-body">
              <div className="kz-exh-modal-logo-stage">
                {activeExhibitor.logoUrl && !brokenLogos[activeExhibitor.id] ? (
                  <img
                    src={activeExhibitor.logoUrl}
                    alt={`${activeExhibitor.companyName} logo`}
                    className="kz-exh-modal-logo"
                    onError={() => markLogoBroken(activeExhibitor.id)}
                  />
                ) : (
                  <div className="kz-exh-logo-fallback kz-exh-modal-fallback">
                    <span>{activeExhibitor.initials}</span>
                  </div>
                )}
              </div>

              <div className="kz-exh-modal-details">
                <h2 id="kz-exh-modal-title" className="kz-exh-modal-title">
                  {activeExhibitor.companyName}
                </h2>

                {activeExhibitor.displayDomain && (
                  <div className="kz-exh-modal-domain">
                    <LuGlobe size={15} aria-hidden="true" />
                    <span>{activeExhibitor.displayDomain}</span>
                  </div>
                )}

                <div className="kz-exh-modal-desc-wrap">
                  <span className="kz-exh-modal-section-label">About the Exhibitor</span>
                  <p
                    className="kz-exh-modal-desc"
                    dangerouslySetInnerHTML={{
                      __html: toSafeDescriptionHtml(
                        activeExhibitor.description ||
                          'Official KaizenCon 2027 exhibition partner showcasing surgical technologies and healthcare innovations.'
                      ),
                    }}
                  />
                </div>

                <div className="kz-exh-modal-actions">
                  {activeExhibitor.websiteUrl && (
                    <a
                      href={activeExhibitor.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="kz-exh-modal-visit-btn kz-btn-fx"
                    >
                      <BtnShapes />
                      <span>Visit Official Website</span>
                      <LuExternalLink size={16} aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    className="kz-exh-modal-close-text"
                    onClick={() => setActiveExhibitorId(null)}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
