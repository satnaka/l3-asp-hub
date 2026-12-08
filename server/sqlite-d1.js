// Node-only adapter for exercising the production handler against actual SQLite.
// This file is never imported by Cloudflare Pages Functions or the browser.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

export function createSqliteD1(filename = ':memory:') {
  const sqlite = new DatabaseSync(filename);
  sqlite.exec('PRAGMA foreign_keys=ON');
  sqlite.exec(readFileSync(new URL('../migrations/0001_shared_scenarios.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../migrations/0002_editor_accounts.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../migrations/0003_test13a_alternative_trigger.sql', import.meta.url), 'utf8'));
  if (!sqlite.prepare("SELECT 1 FROM pragma_table_info('shared_scenarios') WHERE name='published_at'").get()) {
    sqlite.exec('BEGIN');
    sqlite.exec(readFileSync(new URL('../migrations/0004_publish_scenarios.sql', import.meta.url), 'utf8'));
    sqlite.exec('COMMIT');
  }
  sqlite.exec(readFileSync(new URL('../migrations/0005_scenario_tans.sql', import.meta.url), 'utf8'));
  return {
    sqlite,
    prepare(sql) {
      let parameters = [];
      const statement = {
        bind(...values) { parameters = values; return statement; },
        async first() { return sqlite.prepare(sql).get(...parameters) ?? null; },
        async all() { return {results:sqlite.prepare(sql).all(...parameters)}; },
        async run() { const result = sqlite.prepare(sql).run(...parameters); return {success:true,meta:{changes:result.changes}}; },
      };
      return statement;
    },
    close() { sqlite.close(); },
  };
}
