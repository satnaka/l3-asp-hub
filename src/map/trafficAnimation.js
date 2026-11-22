// Diagram units. A rotated 25 × 11.2 train with its outline fits in a
// circle of radius 14.5. Leave a visible gap even at a diagonal crossover.
export const TRAIN_CLEARANCE = 34;

const wrap = value => value - Math.floor(value);

export function trainPose(path, phase) {
  const pos = wrap(phase) * path.total;
  let i = 1;
  while (i < path.lengths.length - 1 && pos >= path.lengths[i]) i++;
  const a = path.points[i - 1], b = path.points[i], distance = path.pixels[i - 1];
  const u = distance ? (pos - path.lengths[i - 1]) / distance : 0;
  const prev = path.points[Math.max(0, i - 2)];
  return {
    x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u,
    angle: Math.atan2(distance ? b[1] - a[1] : a[1] - prev[1], distance ? b[0] - a[0] : a[0] - prev[0]) * 180 / Math.PI,
  };
}

// Split one playback window at every real waypoint, reversal and dwell.
// Each resulting interval has constant velocity (zero for a dwell).
function trace(route, offset) {
  const { path, repeats } = route;
  const start = trainPose(path, offset);
  const points = [{ t: 0, x: start.x, y: start.y }];
  for (let lap = 0; lap <= repeats; lap++) {
    for (let i = 1; i < path.points.length; i++) {
      const t = (lap + path.lengths[i] / path.total - offset) / repeats;
      if (t <= points.at(-1).t || t >= 1) continue;
      points.push({ t, x: path.points[i][0], y: path.points[i][1] });
    }
  }
  points.push({ t: 1, x: start.x, y: start.y });
  return points;
}

// Both trains move linearly until the next waypoint of either train. In
// relative coordinates this is one line segment; its nearest point to the
// origin gives the minimum separation over the *entire* interval.
function conflicts(a, b) {
  let i = 1, j = 1, time = 0;
  let dx = a[0].x - b[0].x, dy = a[0].y - b[0].y;
  while (i < a.length && j < b.length) {
    const next = Math.min(a[i].t, b[j].t);
    const scaleA = (next - time) / (a[i].t - a[i - 1].t);
    const scaleB = (next - time) / (b[j].t - b[j - 1].t);
    const vx = (a[i].x - a[i - 1].x) * scaleA - (b[j].x - b[j - 1].x) * scaleB;
    const vy = (a[i].y - a[i - 1].y) * scaleA - (b[j].y - b[j - 1].y) * scaleB;
    const speed2 = vx * vx + vy * vy;
    const u = speed2 ? Math.max(0, Math.min(1, -(dx * vx + dy * vy) / speed2)) : 0;
    if ((dx + u * vx) ** 2 + (dy + u * vy) ** 2 < TRAIN_CLEARANCE ** 2) return true;
    dx += vx; dy += vy; time = next;
    if (a[i].t === next) i++;
    if (b[j].t === next) j++;
  }
  return false;
}

const fits = (candidate, window) => window.every(other => !conflicts(candidate, other));

// Routes in the same window run concurrently. Try staggered departures first.
// Where a single-track round trip has no passing opportunity, alternate whole
// round trips. Every selected route receives at least one window per cycle.
export function scheduleTrains(routes) {
  if (!routes.length) return 1;
  const longest = Math.max(...routes.map(route => route.path.total));
  for (const route of routes) {
    route.repeats = Math.min(6, Math.max(1, Math.round(longest / route.path.total)));
  }
  return assignWindows(routes, false);
}

const evenlySpaced = Array.from({ length: 32 }, (_, step) => ((step * 13) % 32) / 32);

function assignWindows(routes, platformsOnly) {
  const windows = [];
  const trajectories = new Map();
  for (const route of routes) {
    route.phaseOffset = 0;
    delete route.playbackWindows;
    const initial = trace(route, 0);
    let windowIndex = -1;
    // Probe offsets across the whole loop before refining the spacing. Each
    // candidate is checked continuously, independent of frame rate or speed.
    const platforms = route.path.platformPhases ?? [0];
    const offsets = platformsOnly ? platforms : new Set([...platforms, ...evenlySpaced]);
    for (const offset of offsets) {
      if (!windows.length) break;
      const candidate = offset ? trace(route, offset) : initial;
      windowIndex = windows.findIndex(window => fits(candidate, window));
      if (windowIndex >= 0) {
        route.phaseOffset = offset;
        trajectories.set(route, candidate);
        break;
      }
    }
    if (windowIndex === -1) {
      windowIndex = windows.length;
      windows.push([]);
      trajectories.set(route, initial);
    }
    windows[windowIndex].push(trajectories.get(route));
  }
  if (windows.length === 1) return 1;

  // Keep independent trains running through every window they fit. Only park
  // at a route's actual departure, and only if no running or parked icon will
  // occupy it. Otherwise the queued train stays off the schematic.
  for (const route of routes) {
    const candidate = trajectories.get(route);
    route.playbackWindows = windows.map(window => {
      if (window.includes(candidate)) return 'running';
      if (!fits(candidate, window)) return 'queued';
      window.push(candidate);
      return 'running';
    });
  }
  // A non-platform offset works for continuously visible trains, but would
  // make a queued train appear mid-track. Refit with platform offsets only
  // when necessary. Two bounded passes suffice even for large selections.
  if (!platformsOnly && routes.some(route =>
    route.playbackWindows.includes('queued') && !(route.path.platformPhases ?? [0]).includes(route.phaseOffset)
  )) return assignWindows(routes, true);

  for (const route of routes) {
    if (!route.playbackWindows.includes('queued')) continue;
    const {x, y} = trajectories.get(route)[0];
    const parked = [{ t: 0, x, y }, { t: 1, x, y }];
    windows.forEach((window, index) => {
      if (route.playbackWindows[index] !== 'queued' || !fits(parked, window)) return;
      window.push(parked);
      route.playbackWindows[index] = 'parked';
    });
  }
  return windows.length;
}

export function routePose(route, phase) {
  const windows = route.playbackWindows;
  const position = wrap(phase) * (windows?.length ?? 1);
  const state = windows?.[Math.floor(position)];
  const progress = state === 'queued' || state === 'parked' ? 0 : wrap(position);
  const pose = trainPose(route.path, progress * route.repeats + route.phaseOffset);
  return { ...pose, visible: state !== 'queued' };
}
