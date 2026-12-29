'use strict';

const fs = require('node:fs');
const path = require('node:path');

const HOSTED_GATEWAY_MCP_URL = 'https://us-compliance-api.tryouraitools.com/mcp';
const KEY_CLAIM_URL = 'https://us-compliance-api.tryouraitools.com/claim';
const KEY_CLAIM_API_URL = 'https://us-compliance-api.tryouraitools.com/v1/keys/claim';
const CREEM_SOLO_PASS_9_URL = 'https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx';
const CREEM_TEAM_PASS_49_URL = 'https://www.creem.io/product/prod_1CENIyBiLdpYRZkObnGTce';
const SOLO_GO_URL = 'https://us-compliance-api.tryouraitools.com/go/solo';
const TEAM_GO_URL = 'https://us-compliance-api.tryouraitools.com/go/team';
const WEB_TOOL_URL = 'https://tryouraitools.com/tools/osha-300-ita-scrubber/?utm_source=vscode_mkt&utm_medium=ext&utm_campaign=osha_ita_2027';

const TECHNICAL_DISCLAIMER =
  'Technical CSV/schema preflight only; not legal advice or official OSHA ITA submission acceptance under 29 CFR 1904.';

const MANAGER_EXPENSE_NOTE =
  'Quick EHS compliance request: Ahead of the Feb 1, 2027 OSHA 300A posting and March 2, 2027 ITA electronic upload deadlines (29 CFR 1904), I am validating our 30-column ITA CSV locally. Can I expense the $9 one-time 30d Solo Pass (1,000 live calls) or $49 one-time 90d Team Pass (up to 5 devs, 15,000 calls, zero auto-renew)? Instant PDF/VAT receipt via Creem included.';

const OSHA_ITA_30_COLUMNS = [
  'establishment_id', 'establishment_name', 'ein', 'company_name', 'street_address',
  'city', 'state', 'zip', 'naics_code', 'industry_description',
  'establishment_type', 'size', 'annual_average_employees', 'total_hours_worked', 'no_injuries_illnesses',
  'case_number', 'job_title', 'date_of_incident', 'time_of_incident', 'time_started_work',
  'incident_location', 'incident_description', 'narrative_before_incident', 'narrative_what_happened', 'narrative_injury_illness',
  'narrative_object_substance', 'incident_outcome', 'dafw_num_away', 'djtr_num_tr', 'type_of_incident',
];

const PII_RX = [
  /\b\d{3}[-\s]\d{2}[-\s]\d{4}\b/,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
  /\b(?:\+1[-.\s]*)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/,
];

function isSupportedFile(fp) {
  const base = path.basename(String(fp || '')).toLowerCase();
  return base.endsWith('.csv') && /(osha|ita|300a|300|injury|log)/i.test(base);
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i += 1; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function extractCheckoutId(raw) {
  const t = String(raw || '').trim();
  if (/^ch_[a-zA-Z0-9_-]{6,120}$/.test(t)) return t;
  const q = t.match(/[?&]checkout_?id=(ch_[a-zA-Z0-9_-]{6,120})/i);
  if (q) return q[1];
  const p = t.match(/\/(ch_[a-zA-Z0-9_-]{6,120})(?:[/?#]|$)/);
  return p ? p[1] : null;
}

function formatAllowance(tier, count) {
  const term = { starter_pass: '30 days', team_pass_90d: '90 days' }[tier] || 'month';
  return Number.isSafeInteger(count) && count > 0 ? `${count.toLocaleString('en-US')} calls / ${term}` : 'see plan limits';
}

function isValidCalendarDate(raw) {
  const t = String(raw || '').trim();
  if (!t) return true;
  let y; let m; let d;
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const us = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (iso) { y = Number(iso[1]); m = Number(iso[2]); d = Number(iso[3]); }
  else if (us) { m = Number(us[1]); d = Number(us[2]); y = Number(us[3]); }
  else return false;
  if (y < 2000 || y > 2035 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function scanCsvContent(filePath, content) {
  const lines = String(content || '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  const findings = [];
  if (lines.length === 0) {
    return { findings: [{ code: 'OSHA_EMPTY_CSV', severity: 'HIGH', rule: '29 CFR 1904.41', filePath, line: 1, detail: 'CSV file is empty.' }], headers: [], rowCount: 0, rates: null };
  }
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/^\ufeff/, ''));
  const missing = OSHA_ITA_30_COLUMNS.filter((c) => !headers.includes(c));
  if (missing.length > 0) {
    findings.push({
      code: 'OSHA_ITA_MISSING_COLUMNS',
      severity: 'CRITICAL',
      rule: 'OSHA ITA 30-Col CSV',
      filePath,
      line: 1,
      detail: `Missing ${missing.length} required ITA column(s): ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '...' : ''}.`,
    });
  }
  const colIdx = (name) => headers.indexOf(name);
  const estIdI = colIdx('establishment_id');
  const einI = colIdx('ein');
  const dateI = colIdx('date_of_incident');
  const hoursI = colIdx('total_hours_worked');
  const naicsI = colIdx('naics_code');
  const dafwI = colIdx('dafw_num_away');
  const djtrI = colIdx('djtr_num_tr');
  const outI = colIdx('incident_outcome');
  const narrCols = ['incident_description', 'narrative_before_incident', 'narrative_what_happened', 'narrative_injury_illness', 'narrative_object_substance']
    .map(colIdx).filter((i) => i >= 0);

  let recordableCases = 0;
  let dartCases = 0;
  const estHours = new Map();

  for (let r = 1; r < lines.length; r += 1) {
    const row = parseCsvLine(lines[r]);
    const lineNum = r + 1;
    if (einI >= 0 && row[einI]) {
      const einDigits = row[einI].replace(/[-\s]/g, '');
      if (!/^\d{9}$/.test(einDigits) || /^0+$/.test(einDigits)) {
        findings.push({ code: 'OSHA_INVALID_EIN', severity: 'HIGH', rule: '29 CFR 1904.41', filePath, line: lineNum, detail: `Invalid 9-digit EIN format "${row[einI]}".` });
      }
    }
    if (dateI >= 0 && row[dateI] && !isValidCalendarDate(row[dateI])) {
      findings.push({ code: 'OSHA_INVALID_DATE', severity: 'HIGH', rule: 'OSHA 300/ITA Date', filePath, line: lineNum, detail: `Invalid incident date "${row[dateI]}" (expected MM/DD/YYYY or YYYY-MM-DD).` });
    }
    if (naicsI >= 0 && row[naicsI] && !/^\d{6}$/.test(row[naicsI])) {
      findings.push({ code: 'OSHA_INVALID_NAICS', severity: 'HIGH', rule: '29 CFR 1904.41', filePath, line: lineNum, detail: `Invalid 6-digit NAICS code "${row[naicsI]}".` });
    }
    if (hoursI >= 0 && row[hoursI]) {
      const hrs = Number(String(row[hoursI]).replace(/,/g, ''));
      if (Number.isFinite(hrs) && hrs > 0) {
        const key = (estIdI >= 0 && row[estIdI]) ? row[estIdI] : '__default__';
        estHours.set(key, Math.max(estHours.get(key) || 0, hrs));
      }
    }
    const dafw = dafwI >= 0 ? Math.max(0, Number(row[dafwI]) || 0) : 0;
    const djtr = djtrI >= 0 ? Math.max(0, Number(row[djtrI]) || 0) : 0;
    const outcome = outI >= 0 ? Number(row[outI]) || 0 : 0;
    if (outcome >= 1 && outcome <= 4) {
      recordableCases += 1;
      if (outcome === 2 || outcome === 3) dartCases += 1;
    }
    if (dafw + djtr > 180) {
      findings.push({ code: 'OSHA_180_DAY_CAP_EXCEEDED', severity: 'HIGH', rule: '29 CFR 1904.7(b)(3)', filePath, line: lineNum, detail: `Combined DAFW (${dafw}) + DJTR (${djtr}) = ${dafw + djtr}d exceeds 180-calendar-day cap.` });
    }
    if (outcome === 4 && (dafw > 0 || djtr > 0)) {
      findings.push({ code: 'OSHA_OUTCOME_DAYS_MISMATCH', severity: 'HIGH', rule: '29 CFR 1904.7', filePath, line: lineNum, detail: 'Outcome 4 (Other Recordable) contradicts DAFW/DJTR days > 0.' });
    }
    for (const ni of narrCols) {
      const txt = row[ni] || '';
      if (PII_RX.some((rx) => rx.test(txt))) {
        findings.push({ code: 'OSHA_NARRATIVE_PII_DETECTED', severity: 'CRITICAL', rule: 'OSHA ITA Privacy', filePath, line: lineNum, detail: 'Potential SSN/email/phone detected in narrative; scrub locally before March 2 ITA upload.' });
        break;
      }
    }
  }
  const totalHours = Array.from(estHours.values()).reduce((a, b) => a + b, 0);
  const rates = totalHours > 0 ? {
    recordableCases,
    dartCases,
    totalHours,
    trir: Math.round(((recordableCases * 200000) / totalHours) * 100) / 100,
    dart: Math.round(((dartCases * 200000) / totalHours) * 100) / 100,
  } : { recordableCases, dartCases, totalHours: 0, trir: null, dart: null };
  return { findings, headers, rowCount: Math.max(0, lines.length - 1), rates };
}

function walkWorkspace(rootDir, maxDepth = 3, depth = 0, out = []) {
  if (!rootDir || depth > maxDepth || !fs.existsSync(rootDir)) return out;
  let entries = [];
  try { entries = fs.readdirSync(rootDir, { withFileTypes: true }); } catch { return out; }
  for (const ent of entries) {
    if (['node_modules', '.git', 'dist', 'build', '.venv'].includes(ent.name)) continue;
    const full = path.join(rootDir, ent.name);
    if (ent.isDirectory()) walkWorkspace(full, maxDepth, depth + 1, out);
    else if (ent.isFile() && isSupportedFile(full)) out.push(full);
  }
  return out;
}

function summarizeAudit(scannedFiles, findings, rates = null) {
  return {
    standard: 'OSHA 29 CFR 1904 (300A Posting Feb 1, 2027 / ITA Upload March 2, 2027)',
    disclaimer: TECHNICAL_DISCLAIMER,
    scannedFiles,
    findings,
    rates,
    metrics: {
      criticalCount: findings.filter((f) => f.severity === 'CRITICAL').length,
      highCount: findings.filter((f) => f.severity === 'HIGH').length,
      warnCount: findings.filter((f) => f.severity === 'WARN').length,
    },
  };
}

function scanWorkspace(rootDir) {
  const files = walkWorkspace(rootDir);
  const findings = [];
  let recordableCases = 0;
  let dartCases = 0;
  let totalHours = 0;
  for (const fp of files) {
    try {
      const res = scanCsvContent(fp, fs.readFileSync(fp, 'utf8'));
      findings.push(...res.findings);
      if (res.rates) {
        recordableCases += res.rates.recordableCases;
        dartCases += res.rates.dartCases;
        totalHours += res.rates.totalHours;
      }
    } catch {}
  }
  const rates = totalHours > 0 ? {
    recordableCases,
    dartCases,
    totalHours,
    trir: Math.round(((recordableCases * 200000) / totalHours) * 100) / 100,
    dart: Math.round(((dartCases * 200000) / totalHours) * 100) / 100,
  } : null;
  return summarizeAudit(files, findings, rates);
}

function buildSarifReport(audit, rootDir = '') {
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'OSHA 300A & ITA CSV 2027 Linter', version: require('../package.json').version, informationUri: WEB_TOOL_URL } },
      results: (audit.findings || []).map((f) => ({
        ruleId: f.code,
        level: f.severity === 'CRITICAL' || f.severity === 'HIGH' ? 'error' : 'warning',
        message: { text: `[${f.rule}] ${f.detail}` },
        locations: [{ physicalLocation: { artifactLocation: { uri: rootDir && f.filePath ? path.relative(rootDir, f.filePath).replace(/\\/g, '/') : f.filePath || 'workspace' }, region: { startLine: Math.max(1, Number(f.line || 1)) } } }],
      })),
    }],
  };
}

function buildMarkdownReport(audit) {
  const m = audit.metrics;
  const rows = (audit.findings || []).map((f) => `| ${f.severity} | \`${f.code}\` | ${f.rule} | ${path.basename(f.filePath || 'workspace')}:${f.line || 1} | ${f.detail} |`);
  return [
    '# OSHA 300A & ITA CSV 2027 Preflight Report',
    '',
    '- **Deadlines**: **Feb 1, 2027** (300A workplace posting) | **March 2, 2027** (ITA electronic upload)',
    `- **Findings**: ${m.criticalCount} CRITICAL | ${m.highCount} HIGH | ${m.warnCount} WARN`,
    ...(audit.rates && audit.rates.trir !== null ? [`- **Local Est. Rates**: TRIR \`${audit.rates.trir}\` | DART \`${audit.rates.dart}\` (${audit.rates.recordableCases} recordable, ${audit.rates.dartCases} DART, ${audit.rates.totalHours.toLocaleString('en-US')} hrs)`] : []),
    '',
    rows.length === 0 ? 'No OSHA ITA CSV schema, 180-day cap, or PII issues detected locally.' : ['| Severity | Rule | Citation | Location | Detail |', '| :--- | :--- | :--- | :--- | :--- |', ...rows].join('\n'),
    '',
    `> ${TECHNICAL_DISCLAIMER}`,
    '',
    `- **Browser Scrubber**: ${WEB_TOOL_URL}`,
    `- **30-Day Solo Pass ($9 one-time, zero auto-renew)**: ${CREEM_SOLO_PASS_9_URL}`,
    `- **90-Day Team Pass ($49 one-time, 15,000 calls, zero auto-renew)**: ${CREEM_TEAM_PASS_49_URL}`,
    `- **Claim Key**: ${KEY_CLAIM_URL}`,
    '',
  ].join('\n');
}

module.exports = {
  HOSTED_GATEWAY_MCP_URL, KEY_CLAIM_URL, KEY_CLAIM_API_URL, CREEM_SOLO_PASS_9_URL, CREEM_TEAM_PASS_49_URL,
  SOLO_GO_URL, TEAM_GO_URL,
  WEB_TOOL_URL, TECHNICAL_DISCLAIMER, MANAGER_EXPENSE_NOTE, OSHA_ITA_30_COLUMNS,
  isSupportedFile, parseCsvLine, extractCheckoutId, formatAllowance, isValidCalendarDate, scanCsvContent, scanWorkspace,
  summarizeAudit, buildSarifReport, buildMarkdownReport,
};
