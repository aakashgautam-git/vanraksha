// Mirrors server/src/utils/constants.js and server/src/services/workflow.service.js.

export const CATEGORIES = [
  { value: 'illegal_logging', label: 'Illegal logging', icon: '🪓' },
  { value: 'mining', label: 'Illegal mining', icon: '⛏️' },
  { value: 'fire', label: 'Forest fire', icon: '🔥' },
  { value: 'encroachment', label: 'Encroachment', icon: '🚧' },
  { value: 'poaching', label: 'Poaching', icon: '🐾' },
  { value: 'dumping', label: 'Waste dumping', icon: '🗑️' },
  { value: 'other', label: 'Other', icon: '❓' },
];

export const STATUSES = [
  { value: 'reported', label: 'Reported', hint: 'Waiting for a ranger to review' },
  { value: 'under_review', label: 'Under review', hint: 'A ranger is checking the report' },
  { value: 'dispatched', label: 'Team dispatched', hint: 'Rangers are on their way' },
  { value: 'resolved', label: 'Resolved', hint: 'Verified and acted upon' },
  { value: 'rejected', label: 'Closed: no action', hint: 'False alarm, duplicate or authorised activity' },
];

export const SEVERITIES = [
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

export const AREA_TYPES = [
  { value: 'national_park', label: 'National park' },
  { value: 'tiger_reserve', label: 'Tiger reserve' },
  { value: 'wildlife_sanctuary', label: 'Wildlife sanctuary' },
  { value: 'reserve_forest', label: 'Reserve forest' },
  { value: 'community_forest', label: 'Community forest' },
  { value: 'other', label: 'Other' },
];

export const TRANSITIONS = {
  reported: ['under_review', 'rejected'],
  under_review: ['dispatched', 'rejected'],
  dispatched: ['resolved', 'rejected'],
  resolved: ['under_review'],
  rejected: ['under_review'],
};

export const NOTE_REQUIRED = ['resolved', 'rejected'];

/** Button wording for each target status in the ranger action panel. */
export const ACTION_LABELS = {
  under_review: 'Start review',
  dispatched: 'Dispatch team',
  resolved: 'Mark resolved',
  rejected: 'Close: no action',
};

export const OPEN_STATUSES = ['reported', 'under_review', 'dispatched'];

export const SEVERITY_COLORS = {
  critical: '#ef4444',
  high: '#f97316',
  medium: '#eab308',
  low: '#4ade80',
};

export const DEFAULT_MAP_CENTER = [12.6, 76.2]; // Karnataka / Western Ghats

const byValue = (list) => Object.fromEntries(list.map((item) => [item.value, item]));
export const CATEGORY_MAP = byValue(CATEGORIES);
export const STATUS_MAP = byValue(STATUSES);
export const SEVERITY_MAP = byValue(SEVERITIES);
export const AREA_TYPE_MAP = byValue(AREA_TYPES);

export const labelFor = (map, value) => map[value]?.label ?? value;

/** Land-change classes from Sentinel-2 (same order as the server's CHANGE_CLASSES), with map colours. */
export const CHANGE_CLASSES = [
  { value: 'vegetation_loss', label: 'Canopy cleared or thinned', color: '#facc15' },
  { value: 'bare_soil', label: 'Bare soil / excavation', color: '#f97316' },
  { value: 'built_up', label: 'Built-up surfaces', color: '#a78bfa' },
  { value: 'burned', label: 'Burn scar', color: '#ec4899' },
  { value: 'water', label: 'New water', color: '#38bdf8' },
  { value: 'regrowth', label: 'Regrowth', color: '#4ade80' },
];
export const RADAR_LOSS_COLOR = '#facc15';
