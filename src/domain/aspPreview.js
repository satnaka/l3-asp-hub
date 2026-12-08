import {createScenarioHistory, reduceScenarioHistory} from './scenarioHistory.js';
import {matchedAspTrigger} from './unpublishedSuggestions.js';
import {normaliseMovements} from './manualMovements.js';

// A preview owns its copy of the selected incident. It never replaces the
// workspace snapshot used by draft recovery, the library, or Save.
export function openAspPreview(record, incident, movements=record.scenario.movements) {
  const history = createScenarioHistory({...incident,
    movements:normaliseMovements(movements),
    movementsEdited:true, includeSuggested:false,
  });
  return {name:record.name, matchedTrigger:matchedAspTrigger(record, incident), original:history.present, history};
}

export function changeAspPreview(preview, action, normalize) {
  return {...preview, history:reduceScenarioHistory(preview.history, action, normalize)};
}

export function aspPreviewTitle(preview) {
  const name = preview.name.toUpperCase();
  if (preview.history.present === preview.original || name.endsWith(' WITH MODIFICATION')) return name;
  return name + ' WITH MODIFICATION';
}
