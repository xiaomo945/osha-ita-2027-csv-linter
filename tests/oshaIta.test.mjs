import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { OSHA_ITA_30_COLUMNS, TECHNICAL_DISCLAIMER, buildMarkdownReport, buildSarifReport, scanCsvContent, summarizeAudit } = require('../src/oshaItaRules.js');
const { resolveSafePath, runCli } = require('../src/cli.js');

test('catches missing ITA columns, invalid NAICS, 180-day cap breach, outcome mismatch, and narrative PII', () => {
  const badCsv = [
    'naics_code,incident_outcome,dafw_num_away,djtr_num_tr,incident_description',
    '1234,4,150,60,"Call alice@example.com about injury"',
  ].join('\n');
  const codes = new Set(scanCsvContent('osha-ita.csv', badCsv).findings.map((f) => f.code));
  assert.ok(codes.has('OSHA_ITA_MISSING_COLUMNS'));
  assert.ok(codes.has('OSHA_INVALID_NAICS'));
  assert.ok(codes.has('OSHA_180_DAY_CAP_EXCEEDED'));
  assert.ok(codes.has('OSHA_OUTCOME_DAYS_MISMATCH'));
  assert.ok(codes.has('OSHA_NARRATIVE_PII_DETECTED'));
});

test('passes clean 30-column OSHA ITA CSV with zero findings', () => {
  const row = new Array(OSHA_ITA_30_COLUMNS.length).fill('');
  row[OSHA_ITA_30_COLUMNS.indexOf('naics_code')] = '311111';
  row[OSHA_ITA_30_COLUMNS.indexOf('incident_outcome')] = '2';
  row[OSHA_ITA_30_COLUMNS.indexOf('dafw_num_away')] = '10';
  row[OSHA_ITA_30_COLUMNS.indexOf('djtr_num_tr')] = '5';
  const csv = [OSHA_ITA_30_COLUMNS.join(','), row.join(',')].join('\n');
  assert.equal(scanCsvContent('osha-300a-ita.csv', csv).findings.length, 0);
});

test('CLI emits SARIF 2.1.0, blocks traversal, and passes Track B & copy redlines', () => {
  fs.mkdirSync('E:\\Temp', { recursive: true });
  const tmpDir = fs.mkdtempSync('E:\\Temp\\osha-ita-test-');
  try {
    fs.writeFileSync(path.join(tmpDir, 'osha-ita.csv'), 'naics_code\n999\n');
    assert.throws(() => resolveSafePath(tmpDir, '../bad.sarif'), /inside target workspace/);
    const cli = runCli({ dir: tmpDir, sarif: '.osha-ita/report.sarif.json', failOnCritical: true });
    assert.equal(cli.ok, false);
    assert.equal(buildSarifReport(summarizeAudit(['osha-ita.csv'], cli.audit.findings)).version, '2.1.0');
    assert.ok(buildMarkdownReport(cli.audit).includes(TECHNICAL_DISCLAIMER));

    const root = path.resolve(import.meta.dirname, '..');
    const rx = new RegExp(['perm'+'anent','life'+'time','for'+'ever',['useaitools','me'].join('\\.'),'pay'+'pal','workers\\.dev','prod_4jslo','5/day','5 free','\\u2014'].join('|'), 'i');
    for (const rel of ['package.json','README.md','CHANGELOG.md','src/oshaItaRules.js','src/extension.js','src/cli.js']) {
      assert.equal(rx.test(fs.readFileSync(path.join(root, rel), 'utf8')), false, `Redline in ${rel}`);
    }
  } finally { fs.rmSync(tmpDir, { recursive: true, force: true }); }
});
