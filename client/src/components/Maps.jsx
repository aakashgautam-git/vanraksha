import { useEffect } from 'react';
import {
  Circle,
  CircleMarker,
  LayerGroup,
  LayersControl,
  MapContainer,
  Popup,
  Rectangle,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { Link } from 'react-router-dom';
import { CATEGORY_MAP, DEFAULT_MAP_CENTER, labelFor, SEVERITY_COLORS, STATUS_MAP } from '../utils/constants.js';
import { TILE_KM } from '../utils/imagery.js';

const AREA_COLORS = { strict: '#4ade80', moderate: '#facc15' };

const BASEMAPS = [
  {
    name: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
    maxZoom: 18,
  },
  {
    name: 'Sentinel-2 cloudless',
    url: 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg',
    attribution:
      '<a href="https://s2maps.eu">Sentinel-2 cloudless</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2020)',
    maxZoom: 16,
  },
  {
    name: 'Dark',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
    maxZoom: 19,
  },
  {
    name: 'Streets',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  {
    name: 'Terrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors, SRTM | &copy; <a href="https://opentopomap.org">OpenTopoMap</a>',
    maxZoom: 17,
  },
];

const LABELS_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';

/** Map with a basemap switcher (satellite by default) and optional place labels. */
function BaseMap({ center = DEFAULT_MAP_CENTER, zoom = 6, className = 'map', basemap = 'Satellite', children }) {
  return (
    <MapContainer center={center} zoom={zoom} className={className} scrollWheelZoom>
      <LayersControl position="topright">
        {BASEMAPS.map((layer) => (
          <LayersControl.BaseLayer key={layer.name} name={layer.name} checked={layer.name === basemap}>
            <TileLayer url={layer.url} attribution={layer.attribution} maxZoom={layer.maxZoom} />
          </LayersControl.BaseLayer>
        ))}
        <LayersControl.Overlay name="Place labels" checked>
          <TileLayer url={LABELS_URL} opacity={0.85} />
        </LayersControl.Overlay>
      </LayersControl>
      {children}
    </MapContainer>
  );
}

/** Protected areas drawn as circles; strict protection in green, moderate in amber. */
export function AreaLayer({ areas = [] }) {
  return (
    <LayerGroup>
      {areas.map((area) => (
        <Circle
          key={area._id}
          center={[area.center.coordinates[1], area.center.coordinates[0]]}
          radius={area.radiusKm * 1000}
          pathOptions={{ color: AREA_COLORS[area.protectionLevel], weight: 1.5, fillOpacity: 0.06, dashArray: '4 6' }}
        >
          <Tooltip sticky>
            {area.name} · {area.protectionLevel} protection
          </Tooltip>
        </Circle>
      ))}
    </LayerGroup>
  );
}

/** Smoothly moves the map when the selected point changes. */
function FlyTo({ point, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (point) map.flyTo([point.lat, point.lng], Math.max(map.getZoom(), zoom), { duration: 0.8 });
  }, [map, point, zoom]);
  return null;
}

const round = (value) => Math.round(value * 1e5) / 1e5;

function ClickHandler({ onPick }) {
  useMapEvents({ click: (event) => onPick({ lat: round(event.latlng.lat), lng: round(event.latlng.lng) }) });
  return null;
}

/** The 1.28 km square a scan covers. */
export function TileRect({ point }) {
  const half = (TILE_KM * 1000) / 2;
  const dLat = half / 111_320;
  const dLng = half / (111_320 * Math.cos((point.lat * Math.PI) / 180));
  return (
    <Rectangle
      bounds={[
        [point.lat - dLat, point.lng - dLng],
        [point.lat + dLat, point.lng + dLng],
      ]}
      pathOptions={{ color: '#4ade80', weight: 2, fillOpacity: 0.08 }}
    />
  );
}

/** Click-to-choose location map, used by the report and boundary forms. */
export function LocationPicker({ value, onChange, areas, radiusKm, focusZoom = 11, basemap }) {
  return (
    <BaseMap center={value ? [value.lat, value.lng] : DEFAULT_MAP_CENTER} zoom={value ? focusZoom : 6} basemap={basemap}>
      <AreaLayer areas={areas} />
      <ClickHandler onPick={onChange} />
      <FlyTo point={value} zoom={focusZoom} />
      {value && radiusKm > 0 && (
        <Circle center={[value.lat, value.lng]} radius={radiusKm * 1000} pathOptions={{ color: '#60a5fa', dashArray: '6 6' }} />
      )}
      {value && (
        <CircleMarker center={[value.lat, value.lng]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#ef4444', fillOpacity: 1 }} />
      )}
    </BaseMap>
  );
}

/** Scan console map: watched tiles by risk, fire hotspots, protected areas and the chosen tile. */
export function MonitorMap({ selected, onPick, watches = [], fires = [], areas = [], className = 'map map-xl' }) {
  return (
    <BaseMap className={className} zoom={5} center={[20.5, 79]}>
      <AreaLayer areas={areas} />
      <ClickHandler onPick={onPick} />
      <FlyTo point={selected} zoom={13} />
      {fires.map((fire, i) => (
        <CircleMarker
          key={`f${i}`}
          center={[fire.lat, fire.lng]}
          radius={4}
          pathOptions={{ color: '#fb923c', weight: 1, fillColor: '#f97316', fillOpacity: 0.9 }}
        >
          <Tooltip>
            Active fire · {fire.frpMW} MW · {new Date(fire.acquiredAt).toLocaleString('en-IN')}
          </Tooltip>
        </CircleMarker>
      ))}
      {watches.map((w) => (
        <CircleMarker
          key={w._id}
          center={[w.location.coordinates[1], w.location.coordinates[0]]}
          radius={w.latest?.severity === 'critical' ? 9 : 7}
          pathOptions={{ color: '#0b120e', weight: 2, fillColor: SEVERITY_COLORS[w.latest?.severity] ?? '#9ca3af', fillOpacity: 1 }}
        >
          <Popup>
            <strong>{w.name || 'Watched area'}</strong>
            <div className="popup-meta">
              Risk {w.latest?.riskScore ?? '—'} · {w.latest?.headline}
            </div>
            <Link to={`/watchlist/${w._id}`}>Open area →</Link>
          </Popup>
        </CircleMarker>
      ))}
      {selected && <TileRect point={selected} />}
    </BaseMap>
  );
}

/** Incidents as severity-coloured dots with a popup linking to the detail page. */
export function IncidentMap({ points = [], areas = [], center, zoom, className, basemap }) {
  return (
    <BaseMap center={center} zoom={zoom} className={className} basemap={basemap}>
      <AreaLayer areas={areas} />
      {points.map((point) => (
        <CircleMarker
          key={point._id}
          center={[point.lat, point.lng]}
          radius={point.severity === 'critical' ? 10 : 8}
          pathOptions={{ color: '#0b120e', weight: 2, fillColor: SEVERITY_COLORS[point.severity], fillOpacity: 0.95 }}
        >
          <Popup>
            <strong>{point.title}</strong>
            <div className="popup-meta">
              {CATEGORY_MAP[point.category]?.icon} {labelFor(CATEGORY_MAP, point.category)}
              {point.status && <> · {labelFor(STATUS_MAP, point.status)}</>}
            </div>
            {point.linkable !== false && <Link to={`/incidents/${point._id}`}>Open incident →</Link>}
          </Popup>
        </CircleMarker>
      ))}
    </BaseMap>
  );
}
