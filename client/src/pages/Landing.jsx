import { Link } from 'react-router-dom';
import { publicApi } from '../api/index.js';
import { SeverityBadge } from '../components/Badges.jsx';
import { Foliage } from '../components/Foliage.jsx';
import { FACTOR_ICONS, Icon } from '../components/Icon.jsx';
import { TileImage } from '../components/TileImage.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { formatDate, timeAgo } from '../utils/format.js';

const NAV = [
  ['#how', 'How it works'],
  ['#detects', 'What it detects'],
  ['#india', 'Built for India'],
  ['#tech', 'Under the hood'],
];

const STEPS = [
  ['pin', 'Drop a pin', 'Click any forest on the satellite map or type coordinates. VanRaksha watches the 1.28 km tile around it.'],
  ['satellite', 'Scan from orbit', 'It finds the clearest Sentinel-2 passes and the latest Sentinel-1 radar of that tile, and compares them with a year ago, pixel by pixel.'],
  ['bolt', 'Score & explain', 'Measured loss, protected areas, citizen reports, mines, fires and terrain add up to a 0–100 risk score, every point with its reason.'],
  ['shield', 'Rangers act', 'High-risk tiles and urgent reports go to the ranger desk, where teams are dispatched and outcomes recorded.'],
];

const SIGNALS = [
  ['satellite', 'Forest loss (Sentinel-2)', 'Hectares of canopy lost since the same season last year, classed as clearing, bare soil, built-up or burn scar.'],
  ['radar', 'Radar drop (Sentinel-1)', 'Canopy backscatter falling by 3 dB or more. Radar sees through monsoon cloud, when optical images can’t.'],
  ['shield', 'Protected areas', 'National parks, tiger reserves and sanctuaries: anything inside a strict zone ranks first.'],
  ['reports', 'Citizen reports', 'Logging, mining, fires, encroachment and poaching reported from the ground, with photo and GPS.'],
  ['pickaxe', 'Mining & quarries', 'Mapped mines and quarries near the tile, from OpenStreetMap.'],
  ['flame', 'Active fires', 'NASA FIRMS VIIRS hotspots from the last 24 hours, within 5 and 25 km.'],
];

const INDIA = [
  ['map', 'Indian protected-area network', 'Ships with Western Ghats parks (Bandipur, Nagarhole, Kudremukh, Silent Valley, Bhadra) and mining frontiers like Sandur and Hasdeo Arand.'],
  ['camera', 'Made for field reporting', 'GPS location, photo upload and a progress tracker, so a villager or trekker can report in under a minute.'],
  ['shield', 'An officer workflow', 'Officers sign in with a PIN; review → dispatch → resolve, with median response time on the dashboard.'],
  ['globe', 'Free & open data', 'Copernicus Sentinel-1/2 via Microsoft Planetary Computer, OpenStreetMap, Open-Meteo and NASA FIRMS. No paid subscriptions.'],
];

const STACK = [
  ['MongoDB', 'Geo indexes ($geoNear, $geoWithin), $facet dashboard aggregation'],
  ['Express 5', 'zod validation, JWT auth, central error handling, rate limits'],
  ['React 19', 'Vite, React Router, Leaflet satellite maps'],
  ['Node.js', 'Sentinel-2/1 change detection (NDVI, NBR, MNDWI, VH dB) on raw band arrays, public APIs with deadlines, autopilot'],
];

function LiveCard() {
  const { data, loading, error } = useApi(() => publicApi.highlight(), []);
  const area = data?.area;

  if (loading) return <div className="hero-card skeleton-card" aria-busy="true" />;
  if (error || !area) {
    return (
      <div className="hero-card hero-card-empty">
        <Icon name="signal" size={28} />
        <p>{error ? 'The live feed is offline right now.' : 'No watched areas yet: add the first one from the Scan page.'}</p>
      </div>
    );
  }

  return (
    <div className="hero-card">
      <div className="hero-card-head">
        <strong>
          {area.lat.toFixed(4)}, {area.lng.toFixed(4)}
          {area.place && <span className="muted"> · {area.place.split(',').pop().trim()}</span>}
        </strong>
        <SeverityBadge severity={area.severity} score={area.riskScore} />
      </div>
      {area.sentinel2 ? (
        <TileImage
          lat={area.lat}
          lng={area.lng}
          width={768}
          source="s2"
          sceneId={area.sentinel2.sceneId}
          overlay={area.sentinel2.change}
          caption={`Sentinel-2 · ${formatDate(area.sentinel2.date)} · ${area.sentinel2.cloudPct}% cloud`}
        />
      ) : (
        <TileImage lat={area.lat} lng={area.lng} width={720} />
      )}
      <ul className="hero-facts">
        {area.factors.length === 0 && (
          <li>
            <Icon name="check" /> {area.headline}
          </li>
        )}
        {area.factors.map((factor) => (
          <li key={factor.label}>
            <Icon name={FACTOR_ICONS[factor.kind] ?? 'alert'} />
            {factor.label}
            <b>+{factor.points}</b>
          </li>
        ))}
      </ul>
      <p className="hero-card-foot">
        Live: the highest-risk area on the watchlist · scanned {timeAgo(area.scannedAt)} · {data.totals.watches} areas watched ·{' '}
        {data.totals.openIncidents} open reports
      </p>
    </div>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const appLink = user ? '/scan' : '/login';

  return (
    <div className="landing">
      <Foliage density="full" />

      <header className="landing-nav">
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Icon name="tree" size={20} />
          </span>
          <span>
            Van<span className="brand-accent">Raksha</span>
          </span>
        </Link>
        <nav aria-label="Sections">
          {NAV.map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </nav>
        <Link to={appLink} className="btn btn-primary">
          Launch app <Icon name="arrowRight" size={16} />
        </Link>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow-pill">
            <Icon name="signal" size={15} /> Forest watch for India
          </span>
          <h1>
            Protect forests <span className="accent">while there&apos;s still time</span>, not after they&apos;re gone.
          </h1>
          <p className="lead">
            Pin any forest on the map. VanRaksha scans the tile for the warning signs of logging, mining, fire and
            encroachment, joins them with reports from people on the ground, and puts the most urgent places in front of
            the rangers who can act.
          </p>
          <div className="hero-actions">
            <Link to={user ? '/scan' : '/register'} className="btn btn-primary btn-lg">
              Start monitoring <Icon name="arrowRight" size={18} />
            </Link>
            <a href="#how" className="btn btn-glass btn-lg">
              See how it works
            </a>
          </div>
          <p className="hero-note">Free · open data sources · citizen reports welcome</p>
        </div>
        <LiveCard />
      </section>

      <section id="how" className="landing-section">
        <p className="section-kicker">How it works</p>
        <h2>From a pin on the map to a ranger on the ground</h2>
        <div className="feature-grid four">
          {STEPS.map(([icon, title, text], i) => (
            <article key={title} className="glass-card">
              <span className="step-num">{String(i + 1).padStart(2, '0')}</span>
              <Icon name={icon} size={26} className="feature-icon" />
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="detects" className="landing-section">
        <p className="section-kicker">What it detects</p>
        <h2>Six signals, every one explained</h2>
        <div className="feature-grid three">
          {SIGNALS.map(([icon, title, text]) => (
            <article key={title} className="glass-card">
              <Icon name={icon} size={26} className="feature-icon" />
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="india" className="landing-section">
        <p className="section-kicker">Built for India</p>
        <h2>Designed around how Indian forests are actually protected</h2>
        <div className="feature-grid two">
          {INDIA.map(([icon, title, text]) => (
            <article key={title} className="glass-card row-card">
              <Icon name={icon} size={28} className="feature-icon" />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="tech" className="landing-section">
        <p className="section-kicker">Under the hood</p>
        <h2>A MERN stack, tested end to end</h2>
        <div className="stack-list glass-card">
          {STACK.map(([name, text]) => (
            <div key={name}>
              <strong>{name}</strong>
              <span>{text}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="landing-cta glass-card">
        <h2>See something in a forest that shouldn&apos;t be happening?</h2>
        <p>Report it in under a minute, or put a forest on the watchlist.</p>
        <div className="hero-actions center">
          <Link to={user ? '/report' : '/register'} className="btn btn-primary btn-lg">
            Report an incident
          </Link>
          <Link to="/login?as=officer" className="btn btn-glass btn-lg">
            Officer sign-in
          </Link>
        </div>
      </section>

      <footer className="landing-footer">
        VanRaksha · Contains modified Copernicus Sentinel-1 and Sentinel-2 data (Microsoft Planetary Computer) · Basemap
        © Esri, Maxar, Earthstar Geographics; EOX Sentinel-2 cloudless · Map data © OpenStreetMap contributors · Fire data:
        NASA FIRMS · Elevation: Copernicus DEM via Open-Meteo
      </footer>
    </div>
  );
}
