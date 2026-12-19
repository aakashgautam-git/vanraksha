import { memo, useMemo } from 'react';

/**
 * Decorative canopy framing the page: leaves are generated procedurally
 * (seeded, so the layout is stable between renders) and clustered along the
 * edges, with a few drifting "fireflies". Pure SVG + CSS, no image assets.
 */

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const GREENS = ['#1f6b3a', '#2a8a4a', '#3aa35a', '#4cb86a', '#5fcf7d', '#17552d', '#2f7d45'];

// One almond-shaped leaf with a midrib, pointing right from the origin.
const LEAF = 'M0 0 C 14 -15 42 -17 62 0 C 42 17 14 15 0 0 Z';

function makeLeaves({ count, seed, band }) {
  const rand = seeded(seed);
  const leaves = [];
  for (let i = 0; i < count; i += 1) {
    // Pick an edge, weighted towards the top and the sides.
    const edge = rand();
    let x;
    let y;
    if (edge < 0.4) {
      x = rand() * 100;
      y = rand() * band;
    } else if (edge < 0.7) {
      x = rand() * band * 0.9;
      y = rand() * 100;
    } else if (edge < 0.95) {
      x = 100 - rand() * band * 0.9;
      y = rand() * 100;
    } else {
      x = rand() * 100;
      y = 100 - rand() * band * 0.6;
    }
    const depth = rand();
    leaves.push({
      x,
      y,
      rotate: Math.round(rand() * 360),
      scale: 0.55 + depth * 1.1,
      color: GREENS[Math.floor(rand() * GREENS.length)],
      opacity: 0.35 + depth * 0.6,
      blur: depth < 0.25,
      sway: rand() < 0.3,
      delay: (rand() * 6).toFixed(2),
    });
  }
  return leaves.sort((a, b) => a.scale - b.scale); // far leaves first
}

function makeFireflies(count, seed) {
  const rand = seeded(seed);
  return Array.from({ length: count }, () => ({
    left: `${(rand() * 100).toFixed(1)}%`,
    top: `${(rand() * 100).toFixed(1)}%`,
    size: 2 + rand() * 4,
    delay: `${(rand() * 8).toFixed(1)}s`,
    duration: `${(6 + rand() * 8).toFixed(1)}s`,
  }));
}

export const Foliage = memo(function Foliage({ density = 'full' }) {
  const isFull = density === 'full';
  const leaves = useMemo(
    () => makeLeaves({ count: isFull ? 150 : 80, seed: isFull ? 7 : 11, band: isFull ? 26 : 9 }),
    [isFull],
  );
  const fireflies = useMemo(() => makeFireflies(isFull ? 22 : 10, 3), [isFull]);

  return (
    <div className={`foliage foliage-${density}`} aria-hidden="true">
      <svg className="foliage-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none">
        <defs>
          <filter id="leaf-blur">
            <feGaussianBlur stdDeviation="2.2" />
          </filter>
        </defs>
        {leaves.map((leaf, i) => (
          <g
            key={i}
            transform={`translate(${leaf.x * 10} ${leaf.y * 10}) rotate(${leaf.rotate}) scale(${leaf.scale})`}
            opacity={leaf.opacity}
            filter={leaf.blur ? 'url(#leaf-blur)' : undefined}
          >
            <g className={leaf.sway ? 'leaf-sway' : undefined} style={leaf.sway ? { animationDelay: `${leaf.delay}s` } : undefined}>
              <path d={LEAF} fill={leaf.color} />
              <path d="M4 0 L 56 0" stroke="rgba(0,0,0,0.25)" strokeWidth="1.2" fill="none" />
            </g>
          </g>
        ))}
      </svg>
      {fireflies.map((f, i) => (
        <span
          key={i}
          className="firefly"
          style={{ left: f.left, top: f.top, width: f.size, height: f.size, animationDelay: f.delay, animationDuration: f.duration }}
        />
      ))}
    </div>
  );
});
