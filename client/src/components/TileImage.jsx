import { useState } from 'react';
import { tileAreaHa, tileImagery } from '../utils/imagery.js';

/** Satellite picture of a tile with the scanned 1.28 km square outlined. */
export function TileImage({ lat, lng, width = 800, showLabel = true, className = '' }) {
  const { url, box } = tileImagery(lat, lng, { width });
  const [state, setState] = useState('loading');

  return (
    <div className={`tile-image ${className} is-${state}`}>
      <img src={url} alt={`Satellite view around ${lat.toFixed(4)}, ${lng.toFixed(4)}`} onLoad={() => setState('ok')} onError={() => setState('error')} />
      {state === 'error' && <div className="tile-image-error">Satellite imagery unavailable right now</div>}
      <div
        className="tile-box"
        style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` }}
      >
        {showLabel && <span className="tile-box-label">Scanned tile · 1.28 × 1.28 km · {tileAreaHa()} ha</span>}
      </div>
      <span className="tile-coords">
        {lat.toFixed(4)}°N, {lng.toFixed(4)}°E
      </span>
      <span className="tile-credit">Imagery © Esri, Maxar, Earthstar Geographics</span>
    </div>
  );
}
