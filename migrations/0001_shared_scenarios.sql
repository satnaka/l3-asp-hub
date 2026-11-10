-- User scenarios only. The 23 documented ASP plans remain read-only source data.
CREATE TABLE IF NOT EXISTS shared_scenarios (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 90),
  description TEXT NOT NULL DEFAULT '' CHECK(length(description) <= 600),
  scenario_json TEXT NOT NULL CHECK(json_valid(scenario_json)),
  created_at INTEGER,
  updated_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision > 0),
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS shared_scenarios_active ON shared_scenarios(deleted_at, id);

-- Keep each saved revision and deletion for operator recovery. Never expose the
-- history through the public listing, and never physically erase it on Delete.
CREATE TABLE IF NOT EXISTS shared_scenario_versions (
  scenario_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  operation TEXT NOT NULL,
  record_json TEXT NOT NULL CHECK(json_valid(record_json)),
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY(scenario_id, revision)
);
CREATE TRIGGER IF NOT EXISTS shared_scenarios_created AFTER INSERT ON shared_scenarios
BEGIN
  INSERT INTO shared_scenario_versions(scenario_id,revision,operation,record_json,recorded_at)
  VALUES(NEW.id,NEW.revision,'create',json_object('id',NEW.id,'name',NEW.name,
    'description',NEW.description,'scenario',json(NEW.scenario_json),
    'createdAt',NEW.created_at,'updatedAt',NEW.updated_at,'revision',NEW.revision,
    'deletedAt',NEW.deleted_at),CAST(unixepoch('subsec') * 1000 AS INTEGER));
END;
CREATE TRIGGER IF NOT EXISTS shared_scenarios_updated AFTER UPDATE ON shared_scenarios
WHEN NEW.revision <> OLD.revision
BEGIN
  INSERT INTO shared_scenario_versions(scenario_id,revision,operation,record_json,recorded_at)
  VALUES(NEW.id,NEW.revision,CASE WHEN NEW.deleted_at IS NULL THEN 'update' ELSE 'delete' END,
    json_object('id',NEW.id,'name',NEW.name,'description',NEW.description,
    'scenario',json(NEW.scenario_json),'createdAt',NEW.created_at,
    'updatedAt',NEW.updated_at,'revision',NEW.revision,'deletedAt',NEW.deleted_at),
    CAST(unixepoch('subsec') * 1000 AS INTEGER));
END;
