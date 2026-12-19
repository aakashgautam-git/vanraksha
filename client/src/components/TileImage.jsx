import { useEffect, useRef, useState } from 'react';
import { CHANGE_CLASSES, RADAR_LOSS_COLOR } from '../utils/constants.js';
import { sentinelImagery, tileAreaHa, tileImagery } from '../utils/imagery.js';

const CREDITS = {
  esri: 'Imagery © Esri, Maxar, Earthstar Geographics',
  s2: 'Contains modified Copernicus Sentinel-2 data · Microsoft Planetary Computer',
  s1: 'Contains modified Copernicus Sentinel-1 data · Microsoft Planetary Computer',
};

const hexToRgb = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
const CLASS_RGB = CHANGE_CLASSES.map((c) => hexToRgb(c.color));
const RADAR_RGB = hexToRgb(RADAR_LOSS_COLOR);

/**
 * Draws a change map (base64, one byte per pixel: 0 = no change, k = class k)
 * as coloured pixels over the scanned tile.
 */
export function ChangeOverlay({ changeMap, width, height, kind = 'optical' }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !changeMap) return;
    const bytes = Uint8Array.from(atob(changeMap), (c) => c.charCodeAt(0));
    const ctx = canvas.getContext('2d');
    if (!ctx) return; // jsdom
    const image = ctx.createImageData(width, height);
    for (let i = 0; i < bytes.length && i < width * height; i++) {
      if (!bytes[i]) continue;
      const rgb = kind === 'radar' ? RADAR_RGB : CLASS_RGB[bytes[i] - 1];
      if (!rgb) continue;
      image.data.set([...rgb, 215], i * 4);
    }
    ctx.putImageData(image, 0, 0);
  }, [changeMap, width, height, kind]);
  return <canvas ref={canvasRef} className="change-overlay" width={width} height={height} aria-hidden="true" />;
}

/**
 * Picture of a tile with the scanned 1.28 km square outlined.
 * `source`: 'esri' (sharp basemap), 's2' (dated Sentinel-2 pass) or 's1' (radar);
 * Sentinel sources need `sceneId`. `overlay` draws a change map inside the square.
 */
export function TileImage({
  lat,
  lng,
  width = 800,
  source = 'esri',
  sceneId,
  overlay = null,
  caption = null,
  showLabel = true,
  className = '',
}) {
  const { url, box } =
    source === 'esri' ? tileImagery(lat, lng, { width }) : sentinelImagery({ kind: source, sceneId, lat, lng, width });
  // Status belongs to one URL, so switching frames shows the loader again without an effect.
  const [loaded, setLoaded] = useState({ url: null, status: 'loading' });
  const state = loaded.url === url ? loaded.status : 'loading';

  return (
    <div className={`tile-image ${className} is-${state}`}>
      <img
        key={url}
        src={url}
        alt={`${source === 'esri' ? 'Satellite basemap' : source === 's2' ? 'Sentinel-2 image' : 'Sentinel-1 radar image'} around ${lat.toFixed(4)}, ${lng.toFixed(4)}`}
        onLoad={() => setLoaded({ url, status: 'ok' })}
        onError={() => setLoaded({ url, status: 'error' })}
      />
      {state === 'loading' && source !== 'esri' && <div className="tile-image-wait">Rendering satellite pass…</div>}
      {state === 'error' && <div className="tile-image-error">Satellite imagery unavailable right now</div>}
      <div
        className="tile-box"
        style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` }}
      >
        {overlay && <ChangeOverlay {...overlay} />}
        {showLabel && <span className="tile-box-label">Scanned tile · 1.28 × 1.28 km · {tileAreaHa()} ha</span>}
      </div>
      {caption && <span className="tile-caption">{caption}</span>}
      <span className="tile-coords">
        {lat.toFixed(4)}°N, {lng.toFixed(4)}°E
      </span>
      <span className="tile-credit">{CREDITS[source]}</span>
    </div>
  );
}

/** Before/after slider: drag to reveal the newer image over the older one. */
export function BeforeAfter({ lat, lng, before, after, overlay, width = 960 }) {
  const [position, setPosition] = useState(50);
  return (
    <div className="before-after">
      <TileImage lat={lat} lng={lng} width={width} source="s2" sceneId={before.sceneId} caption={`Before · ${before.date}`} showLabel={false} />
      <div className="before-after-top" style={{ clipPath: `inset(0 0 0 ${position}%)` }}>
        <TileImage lat={lat} lng={lng} width={width} source="s2" sceneId={after.sceneId} overlay={overlay} showLabel={false} />
        <span className="tile-caption right">After · {after.date}</span>
      </div>
      <div className="before-after-handle" style={{ left: `${position}%` }} aria-hidden="true" />
      <input
        type="range"
        min="0"
        max="100"
        value={position}
        onChange={(e) => setPosition(Number(e.target.value))}
        aria-label="Drag to compare the earlier and later image"
      />
    </div>
  );
}
