import {AREAS, pointById, stationX} from './network.js';

export function screenRoute(route, {failedPoints, ra, tp, blockedTracks}) {
  const failedCrossover = route.points.find(id => failedPoints.includes(id));
  if (failedCrossover) return {status:'blocked', reason:failedCrossover + ' is required for a crossover.'};

  for (const [family, active] of Object.entries({ra,tp})) {
    for (const id of active) {
      const zone = AREAS[family][id - 1];
      if (route.spans.some(span => span.start <= zone.end && span.end >= zone.start)) {
        const action = family === 'ra' ? ' blocks automatic movement' : ' isolates traction power';
        return {status:'blocked', reason:family.toUpperCase() + id + action + ' within the route.'};
      }
    }
  }

  const crosses = (x, track) => route.spans.some(span =>
    span.track === track && span.start <= x && x <= span.end);
  for (const block of blockedTracks) {
    const track = Number(block.track);
    if (crosses(stationX(block.station, track), track)) {
      return {status:'blocked', reason:block.station + ' Track ' + track + ' is blocked within the route.'};
    }
  }
  if (route.animationReason) return {status:'review', reason:route.animationReason};
  for (const id of failedPoints) {
    const point = pointById[id];
    if (crosses(point.x, point.track)) {
      return {status:'review', reason:'The route passes ' + id + ' on Track ' + point.track +
        '. Its usable straight-through position is unconfirmed.'};
    }
  }
  return {status:'candidate', reason:'No intersection with selected faults or protections on the drawing. Verify stopping and route-locking limits.'};
}
