import { useState } from 'react';
import { CHANGE_CLASSES, RADAR_LOSS_COLOR } from '../utils/constants.js';
import { formatDate } from '../utils/format.js';
import { Icon } from './Icon.jsx';
import { BeforeAfter, TileImage } from './TileImage.jsx';

const okData = (source) => (source?.status === 'ok' ? source.data : null);
const hasImage = (frame) => Boolean(frame?.sceneId);
const TABS = [
  ['optical', 'satellite', 'Sentinel-2 timeline'],
  ['compare', 'compare', 'Before / after'],
  ['radar', 'radar', 'Sentinel-1 radar'],
  ['basemap', 'globe', 'High-res basemap'],
];

function FrameStrip({ frames, selected, onSelect, lat, lng }) {
  // Oldest first, so the strip reads like a timeline.
  const ordered = [...frames].reverse();
  return (
    <ol className="frame-strip">
      {ordered.map((frame) => (
        <li key={frame.label}>
          <button
            type="button"
            className={`frame ${frame.label === selected ? 'active' : ''} ${frame.status}`}
            disabled={!hasImage(frame)}
            onClick={() => onSelect(frame.label)}
            aria-pressed={frame.label === selected}
          >
            {hasImage(frame) ? (
              <TileImage lat={lat} lng={lng} width={320} source="s2" sceneId={frame.sceneId} showLabel={false} className="thumb" />
            ) : (
              <span className="frame-empty">
                <Icon name="cloud" /> No image
              </span>
            )}
            <span className="frame-meta">
              <strong>{frame.title}</strong>
              <span className="small muted">
                {frame.date ? `${formatDate(frame.date)} · ${frame.cloudPct}% cloud` : `${frame.windowStart} – ${frame.windowEnd}`}
              </span>
              {frame.status !== 'ok' && <span className={`frame-flag ${frame.status}`}>{frame.status === 'cloudy' ? 'cloudy' : 'no pass'}</span>}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function ChangeSummary({ s2, s1 }) {
  const change = s2?.change;
  const recent = s2?.recent;
  const radar = s1?.change;
  return (
    <div className="change-summary">
      <div>
        <h3>
          <Icon name="satellite" size={16} /> Sentinel-2: same season, a year apart
        </h3>
        {change ? (
          <>
            <p className="small muted">
              {formatDate(change.before)} → {formatDate(change.after)} · {Math.round(change.validShare * 100)}% of the tile clear in both
            </p>
            {change.unreliable && (
              <p className="alert alert-warning small">
                The whole tile shifted in colour (haze, smoke or season), so pixel changes are shown but not scored.
              </p>
            )}
            <ul className="legend-list">
              {CHANGE_CLASSES.filter((c) => change.classes[c.value] > 0).map((c) => (
                <li key={c.value}>
                  <i style={{ background: c.color }} /> {c.label}
                  <b>{change.classes[c.value]} ha</b>
                </li>
              ))}
              {change.lossHa === 0 && <li className="muted">No forest loss detected.</li>}
            </ul>
            <p className="small">
              Vegetation cover {Math.round(change.forestShareBefore * 100)}% → <b>{Math.round(change.forestShareAfter * 100)}%</b>
              {recent && (
                <>
                  {' '}· fresh loss since {formatDate(recent.before)}: <b>{recent.lossHa} ha</b>
                </>
              )}
            </p>
          </>
        ) : (
          <p className="small muted">{s2?.note ?? 'Sentinel-2 was not available for this scan.'}</p>
        )}
      </div>
      <div>
        <h3>
          <Icon name="radar" size={16} /> Sentinel-1: radar through cloud
        </h3>
        {radar ? (
          <>
            <p className="small muted">
              {formatDate(s1.latest.date)} vs {s1.references.length} earlier pass{s1.references.length === 1 ? '' : 'es'} (orbit {s1.latest.orbit})
            </p>
            <ul className="legend-list">
              <li>
                <i style={{ background: RADAR_LOSS_COLOR }} /> Canopy signal dropped ≥ 3 dB
                <b>{radar.lossHa} ha</b>
              </li>
            </ul>
            <p className="small">
              Mean VH {radar.meanVhDbReference} → {radar.meanVhDbLatest} dB · canopy-like {Math.round(radar.canopyShare * 100)}%
              {!radar.significant && radar.lossHa > 0 && ' · under 1 ha, treated as speckle'}
            </p>
          </>
        ) : (
          <p className="small muted">{s1?.note ?? 'Sentinel-1 was not available for this scan.'}</p>
        )}
      </div>
    </div>
  );
}

/** Everything the scan saw from orbit, for one watched tile. */
export function SatellitePanel({ scan, lat, lng }) {
  const s2 = okData(scan?.sources?.sentinel2);
  const s1 = okData(scan?.sources?.sentinel1);
  const frames = s2?.frames ?? [];
  const firstWithImage = frames.find(hasImage)?.label ?? null;
  const [tab, setTab] = useState(firstWithImage ? 'optical' : 'basemap');
  const [selected, setSelected] = useState(firstWithImage);
  const [showChange, setShowChange] = useState(true);

  const frame = frames.find((f) => f.label === selected);
  const latest = frames.find((f) => f.label === 'T0');
  const yearAgo = frames.find((f) => f.label === 'T-365');
  const change = s2?.change;
  // The change map belongs on the image it was measured on (the latest pass).
  const overlayFor = (label) =>
    showChange && change && label === 'T0' ? { changeMap: change.changeMap, width: change.width, height: change.height } : null;
  const radarOverlay =
    showChange && s1?.change ? { changeMap: s1.change.changeMap, width: s1.change.width, height: s1.change.height, kind: 'radar' } : null;

  return (
    <section className="glass-panel satellite-panel">
      <div className="section-head">
        <h2>Satellite evidence</h2>
        <label className="checkbox small">
          <input type="checkbox" checked={showChange} onChange={(e) => setShowChange(e.target.checked)} /> Show detected change
        </label>
      </div>

      <div className="tabs" role="tablist" aria-label="Imagery">
        {TABS.map(([key, icon, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
            <Icon name={icon} size={15} /> {label}
          </button>
        ))}
      </div>

      {tab === 'optical' &&
        (frame ? (
          <>
            <TileImage
              lat={lat}
              lng={lng}
              width={960}
              source="s2"
              sceneId={frame.sceneId}
              overlay={overlayFor(frame.label)}
              caption={`Sentinel-2 · ${formatDate(frame.date)} · ${frame.cloudPct}% cloud`}
            />
            <FrameStrip frames={frames} selected={selected} onSelect={setSelected} lat={lat} lng={lng} />
          </>
        ) : (
          <p className="muted">{s2?.note ?? 'No Sentinel-2 image for this scan.'}</p>
        ))}

      {tab === 'compare' &&
        (hasImage(latest) && hasImage(yearAgo) ? (
          <BeforeAfter
            lat={lat}
            lng={lng}
            before={{ sceneId: yearAgo.sceneId, date: formatDate(yearAgo.date) }}
            after={{ sceneId: latest.sceneId, date: formatDate(latest.date) }}
            overlay={overlayFor('T0')}
          />
        ) : (
          <p className="muted">A comparison needs both a recent and a year-old Sentinel-2 image of this tile.</p>
        ))}

      {tab === 'radar' &&
        (s1?.latest ? (
          <div className="radar-pair">
            <TileImage
              lat={lat}
              lng={lng}
              width={640}
              source="s1"
              sceneId={s1.references[0].sceneId}
              caption={`Earlier · ${formatDate(s1.references[0].date)}`}
              showLabel={false}
            />
            <TileImage
              lat={lat}
              lng={lng}
              width={640}
              source="s1"
              sceneId={s1.latest.sceneId}
              overlay={radarOverlay}
              caption={`Latest · ${formatDate(s1.latest.date)}`}
              showLabel={false}
            />
          </div>
        ) : (
          <p className="muted">{s1?.note ?? 'No Sentinel-1 radar for this scan.'}</p>
        ))}
      {tab === 'radar' && s1?.latest && (
        <p className="muted small mt-sm">
          Bright = strong return from tree crowns; dark = bare ground, water or cleared land. Black = outside this radar pass.
        </p>
      )}

      {tab === 'basemap' && (
        <>
          <TileImage lat={lat} lng={lng} width={960} caption="Esri World Imagery (sharp, date unknown)" />
          <p className="muted small mt-sm">Higher resolution for context, but a mosaic of older images: changes are measured on Sentinel data.</p>
        </>
      )}

      <ChangeSummary s2={s2} s1={s1} />
    </section>
  );
}
