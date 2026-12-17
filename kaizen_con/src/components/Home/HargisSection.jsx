import './HargisSection.css';
import hargisLogo from '../../assets/hargis/hargis-logo.png';
import hargisBook from '../../assets/hargis/hargis-book.webp';

const HARGIS_URL =
  'https://roboticgisurgery.com/?utm_source=kaizencon&utm_medium=banner&utm_campaign=hargis';

// One circuit trace: a faint line, a light running along it, and a glowing end dot
function Trace({ d, end, delay = 0 }) {
  const style = { animationDelay: `${delay}s` };
  return (
    <g>
      <path className="kz-hargis-trace" d={d} />
      <path className="kz-hargis-pulse" d={d} pathLength="100" style={style} />
      <circle className="kz-hargis-dot" cx={end[0]} cy={end[1]} r="3.5" style={style} />
    </g>
  );
}

export default function HargisSection() {
  return (
    <section className="kz-hargis-section" id="hargis" aria-labelledby="kz-hargis-title">
      <div className="kz-section-container">
        <div className="kz-hargis-card">
          {/* Decorative circuit lines above and below the logo */}
          <svg className="kz-hargis-circuit kz-hargis-circuit-top" viewBox="0 0 360 50" aria-hidden="true">
            <Trace d="M356 12H240l-22 22H70" end={[70, 34]} delay={-1} />
            <Trace d="M6 10h110l12 12h60" end={[188, 22]} delay={-2.6} />
            <g className="kz-hargis-ticks">
              <rect x="20" y="24" width="5" height="5" />
              <rect x="20" y="32" width="5" height="5" />
              <rect x="20" y="40" width="5" height="5" />
            </g>
          </svg>
          <svg className="kz-hargis-circuit kz-hargis-circuit-bottom" viewBox="0 0 360 50" aria-hidden="true">
            <Trace d="M8 10h200l26 26h112" end={[346, 36]} />
            <Trace d="M30 40h120l-12-12H70" end={[70, 28]} delay={-2} />
            <g className="kz-hargis-ticks">
              <rect x="276" y="12" width="5" height="9" />
              <rect x="285" y="12" width="5" height="9" />
              <rect x="294" y="12" width="5" height="9" />
              <rect x="303" y="12" width="5" height="9" />
            </g>
          </svg>

          <div className="kz-hargis-logo-pill">
            <img
              src={hargisLogo}
              alt="Dr. Haribhakti's Atlas of Robotic GI Surgery (HARGiS) logo"
              width="300"
              height="92"
            />
          </div>

          <div className="kz-hargis-content">
            <span className="kz-hargis-tag">Kaizen Healthcare • Continuous Improvement</span>

            <h2 className="kz-hargis-title" id="kz-hargis-title">
              HARGiS: Atlas of <br />
              Robotic GI Surgery
            </h2>

            <p className="kz-hargis-desc">
              Learn robotic GI procedures step by step, with structured chapters and operative videos.
            </p>

            <div className="kz-hargis-actions">
              <a className="kz-hargis-btn kz-hargis-btn-primary" href={HARGIS_URL} target="_blank" rel="noopener">
                Explore HARGiS
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M7 17 17 7" />
                  <path d="M8 7h9v9" />
                </svg>
              </a>
            </div>

            <ul className="kz-hargis-points">
              <li>35+ Surgical Chapters</li>
              <li>High-Definition Video Library</li>
              <li>Expert Guided Learning</li>
            </ul>
          </div>

          <div className="kz-hargis-visual">
            <svg className="kz-hargis-circuit kz-hargis-circuit-book" viewBox="0 0 340 300" aria-hidden="true">
              <Trace d="M170 60H90L64 34H14" end={[14, 34]} delay={-0.6} />
              <Trace d="M170 230H80l-24 24H10" end={[10, 254]} delay={-2.2} />
              <Trace d="M170 90h104l24-24h30" end={[328, 66]} delay={-1.4} />
              <Trace d="M170 200h110l22 22v46" end={[302, 268]} delay={-3} />
            </svg>
            <img
              className="kz-hargis-book"
              src={hargisBook}
              alt="Cover of Dr. Haribhakti's Atlas of Robotic GI Surgery"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
