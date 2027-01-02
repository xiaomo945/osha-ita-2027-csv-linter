'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { CREEM_SOLO_PASS_9_URL, CREEM_TEAM_PASS_49_URL, KEY_CLAIM_URL, TECHNICAL_DISCLAIMER, buildMarkdownReport, buildSarifReport, scanWorkspace } = require('./oshaItaRules');

function resolveSafePath(rootDir, raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const root = path.resolve(rootDir);
  const target = path.resolve(root, clean);
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error('sarif-output path must stay inside target workspace.');
  return target;
}

function runCli({ dir = '.', sarif = '', failOnCritical = false } = {}) {
  const root = path.resolve(String(dir || '.'));
  const audit = scanWorkspace(root);
  let writtenSarif = '';
  if (sarif) {
    writtenSarif = resolveSafePath(root, sarif);
    fs.mkdirSync(path.dirname(writtenSarif), { recursive: true });
    fs.writeFileSync(writtenSarif, JSON.stringify(buildSarifReport(audit, root), null, 2), 'utf8');
  }
  const md = buildMarkdownReport(audit);
  console.log(`OSHA ITA Linter: ${audit.scannedFiles.length} file(s) | ${audit.metrics.criticalCount} CRIT / ${audit.metrics.highCount} HIGH`);
  console.log(`${TECHNICAL_DISCLAIMER} | Solo: ${CREEM_SOLO_PASS_9_URL} | Team: ${CREEM_TEAM_PASS_49_URL} | Claim: ${KEY_CLAIM_URL}`);
  process.stderr.write(`Next: Free browser score ($9 72h web pass option) -> https://tryouraitools.com/tools/osha-300-ita-scrubber/ | Hosted MCP ($9 30d one-time, zero auto-renew) -> ${CREEM_SOLO_PASS_9_URL}\n`);
  return { ok: !(failOnCritical && audit.metrics.criticalCount > 0), audit, writtenSarif, md };
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const opts = { dir: '.', sarif: '', failOnCritical: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--dir' && argv[i + 1]) opts.dir = argv[++i];
    else if (argv[i] === '--sarif' && argv[i + 1]) opts.sarif = argv[++i];
    else if (argv[i] === '--fail-on-critical') opts.failOnCritical = true;
  }
  if (!runCli(opts).ok) process.exitCode = 1;
}
module.exports = { resolveSafePath, runCli };
