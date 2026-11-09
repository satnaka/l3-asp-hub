import { aspLabel } from '../titleCase.js';

// A suggested service and a selection can represent the same train path.
// Match reversible shuttles in both directions, and retain any DID annotation.
function diagramKey(service) {
  return service.mission ?? shuttlePathKey(service);
}
const shuttlePathKey = service => ['shuttle', service.fromTrack, ...[service.from, service.to].sort()].join('-');

export function movementPreview(assessment, entries, includeSuggested, emptyStart = false, sourcePlan = null) {
  if (!entries.length && !emptyStart && !sourcePlan) return assessment;
  const routes = new Map();
  const suggestions = includeSuggested ? assessment.services : [];
  const selected = entries.filter(entry => entry.service).map(entry => entry.service);
  for (const service of suggestions) routes.set(diagramKey(service), service);
  for (const service of selected) {
    const key = diagramKey(service);
    const existing = routes.get(key);
    // Draw the selected line on top of the suggested pattern.
    routes.delete(key);
    routes.set(key, { ...(existing?.trainMovementNote ? existing : service), manualSelection: true });
  }
  // A numbered shuttle can also be present as a temporary service in an ASP.
  // An unnumbered copy needs no separate train. Each distinct DID keeps its identity.
  for (const [key, service] of routes) {
    if (service.kind !== 'shuttle' || !service.mission) continue;
    const unnamed = routes.get(shuttlePathKey(service));
    if (unnamed?.manualSelection && !service.manualSelection) routes.set(key, {...service, manualSelection:true});
    routes.delete(shuttlePathKey(service));
  }
  const unavailable = entries.filter(entry => !entry.service);
  const services = [...routes.values()];
  const sharedTrack = services.some((service, i) => services.slice(0, i).some(other =>
    service.spans.some(a => other.spans.some(b => a.track === b.track && a.start <= b.end && b.start <= a.end))));
  const sourceLabel = sourcePlan ? 'Based on ASP ' + String(sourcePlan).padStart(2, '0') : '';
  const context = [sourceLabel || aspLabel(assessment), includeSuggested ? 'With Suggested Trains' : 'Selected Trains Only',
    sharedTrack && 'Shared Track · Independent Previews']
    .filter(Boolean).join(' · ');
  const feedback = unavailable.length
    ? unavailable[0].title + ' · ' + unavailable[0].reason +
      (unavailable.length > 1 ? ' See Selected Movements for all ' + unavailable.length + ' unavailable routes.' : '')
    : '';
  return {
    ...assessment, title: sourcePlan ? 'ASP ' + String(sourcePlan).padStart(2, '0') + ' Copy' : entries.length ? 'Movement Preview' : 'New Scenario', manualPreview: true,
    movementContext: entries.length ? context : [sourceLabel, 'No Train Movements'].filter(Boolean).join(' · '),
    movementFeedback: feedback, summary: feedback, services,
    aspNumber: null, aspModified: false, shuttleProposal: null,
  };
}
