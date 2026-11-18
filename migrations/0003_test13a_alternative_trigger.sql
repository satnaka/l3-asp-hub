-- Store the existing Test 13A matching rule as editable scenario data.
-- Preserve the last editor's timestamp and use the revision to invalidate stale writes.
-- Checking revision history prevents restoring a trigger an editor removed after migration.
UPDATE shared_scenarios
SET scenario_json = json_set(scenario_json, '$.alternativeTriggers', json(
      CASE WHEN json_array_length(scenario_json, '$.failedPoints') = 1
        THEN '[{"failedPoints":[],"ra":[],"tp":[],"blockedTracks":[{"station":"3F1","track":1}]}]'
        ELSE '[{"failedPoints":["P15"],"ra":[],"tp":[],"blockedTracks":[]}]'
      END)),
    revision = revision + 1
WHERE id = 'a99a5194-077f-46e9-9dd5-e74e10f3402f' AND deleted_at IS NULL
  AND json_type(scenario_json, '$.alternativeTriggers') IS NULL
  AND json_extract(scenario_json, '$.ra') = '[]'
  AND json_extract(scenario_json, '$.tp') = '[]'
  AND (
    (json_extract(scenario_json, '$.failedPoints') = '["P15"]'
      AND json_extract(scenario_json, '$.blockedTracks') = '[]')
    OR (json_extract(scenario_json, '$.failedPoints') = '[]'
      AND json_array_length(scenario_json, '$.blockedTracks') = 1
      AND json_extract(scenario_json, '$.blockedTracks[0].station') = '3F1'
      AND json_extract(scenario_json, '$.blockedTracks[0].track') = 1)
  )
  AND NOT EXISTS (
    SELECT 1 FROM shared_scenario_versions
    WHERE scenario_id = shared_scenarios.id
      AND json_type(record_json, '$.scenario.alternativeTriggers') IS NOT NULL
  );
