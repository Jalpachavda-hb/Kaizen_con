import { useState, useEffect, useCallback, useRef } from 'react';
import SpeakerCard from '../components/Home/SpeakerCard';
import FacultyDetailModal from '../components/Home/FacultyDetailModal';
import { getSpeakers, getSchedules, getImageUrl } from '../Apipath';
import './SpeakersPage.css';

const PAGE_SIZE = 9;

// Build a compact page list like: 1 … 4 5 6 … 12
function getPageItems(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const items = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) items.push('ellipsis-start');
  for (let p = start; p <= end; p += 1) items.push(p);
  if (end < total - 1) items.push('ellipsis-end');
  items.push(total);
  return items;
}

export default function SpeakersPage() {
  const [speakers, setSpeakers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeModalSpeaker, setActiveModalSpeaker] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const gridTopRef = useRef(null);

  const totalPages = Math.max(1, Math.ceil(speakers.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedSpeakers = speakers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rangeStart = speakers.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, speakers.length);

  const goToPage = (page) => {
    const next = Math.min(Math.max(1, page), totalPages);
    if (next === safePage) return;
    setCurrentPage(next);
    gridTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Fetch dynamic speakers and schedules from API
  const fetchSpeakersData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const [speakersRes, schedulesRes] = await Promise.allSettled([
        getSpeakers(),
        getSchedules(),
      ]);

      const rawSpeakers =
        speakersRes.status === 'fulfilled'
          ? Array.isArray(speakersRes.value?.results)
            ? speakersRes.value.results
            : Array.isArray(speakersRes.value)
            ? speakersRes.value
            : []
          : [];

      const rawSchedules =
        schedulesRes.status === 'fulfilled'
          ? Array.isArray(schedulesRes.value?.results)
            ? schedulesRes.value.results
            : Array.isArray(schedulesRes.value)
            ? schedulesRes.value
            : []
          : [];

      // Filter active and non-deleted faculty
      const activeFaculty = rawSpeakers.filter(
        (spk) => spk.is_active !== false && !spk.is_deleted
      );

      const mappedList = activeFaculty.map((item, index) => {
        const firstName = item.first_name || '';
        const lastName = item.last_name || '';
        const fullName = `${firstName} ${lastName}`.trim() || 'Distinguished Faculty';

        // Initials fallback
        const initials =
          `${firstName[0] || ''}${lastName[0] || ''}`.toUpperCase() ||
          fullName
            .replace(/^Dr\.\s*/i, '')
            .split(' ')
            .map((n) => n[0])
            .slice(0, 2)
            .join('')
            .toUpperCase() ||
          'FC';

        const city = typeof item.city === 'string' ? item.city.trim() : '';
        const country = typeof item.country === 'string' ? item.country.trim() : '';
        const location = city || country;
        const institution = item.institution || item.institute || '';
        const speciality = item.speciality || '';
        const bio = item.bio || item.description || '';
        const imageUrl = item.profile_image_url ? getImageUrl(item.profile_image_url) : '';

        // Match real schedules for this faculty
        const speakerSchedules = rawSchedules.filter((sch) =>
          Array.isArray(sch.speakers) &&
          sch.speakers.some((s) => s.id === item.id || s.speaker_id === item.speaker_id)
        );

        const realTopic =
          speakerSchedules[0]?.title ||
          item.topic ||
          (speciality ? `${speciality} & Clinical Advances` : 'Clinical Excellence & Surgical Innovation');

        const sessionCount = speakerSchedules.length;
        const sessionsText = sessionCount > 0
          ? `${sessionCount} Session${sessionCount > 1 ? 's' : ''}`
          : '1 Session';

        const primarySchedule = speakerSchedules[0] || null;

        return {
          id: item.id || item.speaker_id || `spk-${index + 1}`,
          speakerId: item.speaker_id,
          name: fullName,
          firstName,
          lastName,
          role: location,
          designation: location,
          institute: institution,
          institution,
          speciality,
          bio,
          topic: realTopic,
          image: imageUrl,
          initials,
          sessions: sessionsText,
          schedules: speakerSchedules,
          eventDate: primarySchedule?.event_date || item.event_date || '',
          startTime: primarySchedule?.start_time || item.start_time || '',
          endTime: primarySchedule?.end_time || item.end_time || '',
          venue: primarySchedule?.venue || (item.venue && item.venue !== 'string' ? item.venue : ''),
          room: primarySchedule?.room || (item.room && item.room !== 'string' ? item.room : ''),
        };
      });

      setSpeakers(mappedList);
      setCurrentPage(1);
    } catch (err) {
      console.error('Failed to load speakers:', err);
      setError(err?.message || 'Failed to load speakers. Please verify your connection.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSpeakersData();
  }, [fetchSpeakersData]);

  return (
    <div className="kz-speakers-page-root">
      {/* ----------------------------------------------------
          1. HERO SECTION
          ---------------------------------------------------- */}
      <section className="kz-spk-hero-section" aria-label="Conference Faculty Hero">
        <div className="kz-spk-hero-container">
          {/* Large Split-Color Headline */}
          <h1 className="kz-spk-hero-headline">
            <span className="kz-spk-hero-purple">Conference Faculty,</span>
            <span className="kz-spk-hero-magenta">now with intelligence.</span>
          </h1>

          {/* Subtitle */}
          <p className="kz-spk-hero-subtitle">
            Leading surgeons, clinicians, researchers, and technology experts
            united by a shared commitment to advancing surgical intelligence and clinical excellence.
          </p>
        </div>
      </section>

      {/* ----------------------------------------------------
          2. FEATURED FACULTY & CARDS GRID SECTION
          ---------------------------------------------------- */}
      <section className="kz-spk-main-section" data-tour="faculty-page" aria-label="Keynote and Featured Faculty">
        <div className="kz-spk-main-container">
          {/* Section Header */}
          <div className="kz-spk-section-header" ref={gridTopRef}>
            <div className="kz-spk-pill-badge-wrap">
              <span className="kz-spk-pill-badge">FACULTY</span>
            </div>
            <h2 className="kz-spk-section-title">Keynote &amp; featured faculty</h2>
            <p className="kz-spk-section-subtitle">
              Explore our distinguished national and international surgeons, clinicians, and AI thought leaders.
            </p>
          </div>

          {/* ----------------------------------------------------
              3. SPEAKERS GRID (Dynamic Data from API)
              ---------------------------------------------------- */}
          <div className="kz-spk-grid">
            {loading ? (
              <div
                className="kz-spk-state-box"
                style={{
                  gridColumn: '1 / -1',
                  textAlign: 'center',
                  padding: '70px 20px',
                  background: '#FFFFFF',
                  borderRadius: '20px',
                  border: '1px solid #ECE7EF',
                }}
              >
                <div
                  className="kz-spk-spinner"
                  style={{
                    width: '42px',
                    height: '42px',
                    border: '3px solid rgba(182, 52, 115, 0.18)',
                    borderTopColor: '#B63473',
                    borderRadius: '50%',
                    animation: 'kzSpin 0.8s linear infinite',
                    margin: '0 auto 16px',
                  }}
                />
                <p style={{ color: '#42264C', fontSize: '1.05rem', fontWeight: 600, margin: '0 0 6px 0' }}>
                  Loading Conference Faculty...
                </p>
                <p style={{ color: '#7A6C82', fontSize: '0.9rem', margin: 0 }}>
                  Fetching verified faculty profiles from server
                </p>
              </div>
            ) : error ? (
              <div
                className="kz-spk-state-box"
                style={{
                  gridColumn: '1 / -1',
                  textAlign: 'center',
                  padding: '50px 24px',
                  background: '#FFF5F8',
                  borderRadius: '20px',
                  border: '1px solid #F3CFDE',
                }}
              >
                <div style={{ fontSize: '2rem', marginBottom: '10px' }}>⚠️</div>
                <h3 style={{ color: '#881F54', fontSize: '1.15rem', fontWeight: 700, margin: '0 0 8px 0' }}>
                  Unable to load faculty list
                </h3>
                <p style={{ color: '#6A5672', fontSize: '0.92rem', maxWidth: '460px', margin: '0 auto 18px auto' }}>
                  {error}
                </p>
                <button
                  type="button"
                  onClick={fetchSpeakersData}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: '#B63473',
                    color: '#FFFFFF',
                    border: 'none',
                    height: '48px',
                    padding: '0 21px',
                    boxSizing: 'border-box',
                    borderRadius: '10px',
                    fontWeight: 650,
                    cursor: 'pointer',
                    fontSize: '0.92rem',
                    boxShadow: 'none',
                  }}
                >
                  Retry Connection
                </button>
              </div>
            ) : speakers.length === 0 ? (
              <div
                className="kz-spk-state-box"
                style={{
                  gridColumn: '1 / -1',
                  textAlign: 'center',
                  padding: '60px 20px',
                  background: '#FFFFFF',
                  borderRadius: '20px',
                  border: '1px solid #ECE7EF',
                }}
              >
                <p style={{ color: '#42264C', fontSize: '1.05rem', fontWeight: 600 }}>
                  No faculty found at this time.
                </p>
              </div>
            ) : (
              pagedSpeakers.map((spk) => (
                <SpeakerCard
                  key={spk.id}
                  id={spk.id}
                  initials={spk.initials}
                  image={spk.image}
                  name={spk.name}
                  role={spk.role}
                  topic={spk.topic}
                  sessions={spk.sessions}
                  bio={spk.bio}
                  onViewDetails={() => setActiveModalSpeaker(spk)}
                />
              ))
            )}
          </div>

          {/* Pagination (shown only when there are more than 9 faculty) */}
          {!loading && !error && speakers.length > PAGE_SIZE && (
            <nav className="kz-spk-pagination" aria-label="Faculty pagination">
              <p className="kz-spk-pagination-info">
                Showing <strong>{rangeStart}–{rangeEnd}</strong> of <strong>{speakers.length}</strong> faculty
              </p>

              <div className="kz-spk-pagination-controls">
                <button
                  type="button"
                  className="kz-spk-page-btn kz-spk-page-nav"
                  onClick={() => goToPage(safePage - 1)}
                  disabled={safePage === 1}
                  aria-label="Previous page"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                  <span>Prev</span>
                </button>

                {getPageItems(safePage, totalPages).map((item) =>
                  typeof item === 'number' ? (
                    <button
                      key={item}
                      type="button"
                      className={`kz-spk-page-btn${item === safePage ? ' is-active' : ''}`}
                      onClick={() => goToPage(item)}
                      aria-label={`Page ${item}`}
                      aria-current={item === safePage ? 'page' : undefined}
                    >
                      {item}
                    </button>
                  ) : (
                    <span key={item} className="kz-spk-page-ellipsis" aria-hidden="true">…</span>
                  )
                )}

                <button
                  type="button"
                  className="kz-spk-page-btn kz-spk-page-nav"
                  onClick={() => goToPage(safePage + 1)}
                  disabled={safePage === totalPages}
                  aria-label="Next page"
                >
                  <span>Next</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>
            </nav>
          )}
        </div>
      </section>

      {/* ----------------------------------------------------
          6. SPEAKER DETAILS MODAL (Real dynamic faculty data)
          ---------------------------------------------------- */}
      <FacultyDetailModal
        speaker={activeModalSpeaker}
        onClose={() => setActiveModalSpeaker(null)}
      />
    </div>
  );
}
