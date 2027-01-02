'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const {
  CREEM_SOLO_PASS_9_URL, CREEM_TEAM_PASS_49_URL, SOLO_GO_URL, TEAM_GO_URL, HOSTED_GATEWAY_MCP_URL, KEY_CLAIM_API_URL, KEY_CLAIM_URL,
  MANAGER_EXPENSE_NOTE, TECHNICAL_DISCLAIMER, buildMarkdownReport, buildSarifReport, extractCheckoutId,
  formatAllowance, isSupportedFile, scanCsvContent, scanWorkspace, summarizeAudit,
} = require('./oshaItaRules');

const SECRET_KEY_ID = 'oshaItaLinter.bearerKey';
const WEB_TOOL_URL = 'https://tryouraitools.com/tools/osha-300-ita-scrubber/?utm_source=vscode_mkt&utm_medium=ext&utm_campaign=osha_ita_2027';
let promptedUpgrade = false;

async function claimKey(rawCheckoutId) {
  const cid = extractCheckoutId(rawCheckoutId);
  if (!cid) throw new Error('Invalid Creem checkout ID.');
  const res = await fetch(KEY_CLAIM_API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ checkout_id: cid }) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok || !data?.apiKey) throw new Error(`Activation failed (${data?.error || 'HTTP_' + res.status})`);
  return { apiKey: String(data.apiKey), tier: String(data.tier || 'starter_pass'), monthlyQuota: Number(data.monthlyQuota || 0) };
}

class OshaItem extends vscode.TreeItem {
  constructor(label, desc = '', cmd = undefined) { super(label, vscode.TreeItemCollapsibleState.None); this.description = desc; this.command = cmd; }
}
class OshaTreeProvider {
  constructor() { this._e = new vscode.EventEmitter(); this.onDidChangeTreeData = this._e.event; this.lastAudit = null; this.hasKey = false; }
  refresh(audit, hasKey) { this.lastAudit = audit; this.hasKey = Boolean(hasKey); this._e.fire(); }
  getTreeItem(el) { return el; }
  getChildren(el) {
    if (el) return [];
    const items = [
      new OshaItem('1-Click Try Sample Broken CSV (5s Demo)', 'See 180d/EIN/PII red errors vs green fix', { command: 'oshaItaLinter.trySampleDemo', title: 'Try Sample Demo' }),
      new OshaItem(this.hasKey ? 'Tier: KEY SAVED' : 'Tier: FREE (Local + 2 live calls/day per IP)', this.hasKey ? 'Click to update' : 'Unlock $9 Solo / $49 Team', { command: this.hasKey ? 'oshaItaLinter.activateKey' : 'oshaItaLinter.openUpgrade', title: 'Plan' }),
      new OshaItem('Scan Local OSHA ITA CSVs', '30-col schema, 180d cap & PII scrub check', { command: 'oshaItaLinter.scanWorkspace', title: 'Scan' }),
      new OshaItem('Hosted Header & TRIR Check (2/day IP)', 'Sends header names & synthetic totals only', { command: 'oshaItaLinter.verifyLiveGateway', title: 'Verify' }),
      new OshaItem('Export SARIF 2.1.0 & Report', this.hasKey ? 'Writes .osha-ita/' : 'Requires $9 Solo or $49 Team Pass', { command: 'oshaItaLinter.exportSarifReport', title: 'Export' }),
    ];
    if (this.lastAudit) {
      const m = this.lastAudit.metrics;
      items.push(new OshaItem(`Summary: ${m.criticalCount} CRIT / ${m.highCount} HIGH / ${m.warnCount} WARN`, `${this.lastAudit.scannedFiles.length} file(s)`));
      if (this.lastAudit.rates && this.lastAudit.rates.trir !== null) {
        items.push(new OshaItem(`Local Est. TRIR ${this.lastAudit.rates.trir} / DART ${this.lastAudit.rates.dart}`, `${this.lastAudit.rates.totalHours.toLocaleString('en-US')} hrs`));
      }
      for (const f of this.lastAudit.findings.slice(0, 30)) {
        const li = Math.max(0, (f.line || 1) - 1);
        items.push(new OshaItem(`[${f.severity}] ${f.code}`, `${f.rule}: ${f.detail}`, f.filePath && fs.existsSync(f.filePath) ? { command: 'vscode.open', title: 'Open', arguments: [vscode.Uri.file(f.filePath), { selection: new vscode.Range(li, 0, li, 0) }] } : undefined));
      }
    }
    return items;
  }
}

function publishDiagnostics(col, audit) {
  col.clear();
  const byFile = new Map();
  for (const f of audit.findings || []) {
    if (!f.filePath) continue;
    if (!byFile.has(f.filePath)) byFile.set(f.filePath, []);
    const li = Math.max(0, (f.line || 1) - 1);
    const sev = f.severity === 'CRITICAL' || f.severity === 'HIGH' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning;
    const d = new vscode.Diagnostic(new vscode.Range(li, 0, li, 120), `[${f.code} · ${f.rule}] ${f.detail}`, sev);
    d.source = 'OSHA ITA CSV Linter';
    byFile.get(f.filePath).push(d);
  }
  for (const [fp, list] of byFile.entries()) col.set(vscode.Uri.file(fp), list);
}

async function showUpgradePicker() {
  const pick = await vscode.window.showQuickPick([
    { label: '30-Day Solo Pass ($9 one-time via Creem)', description: '1,000 live calls / 30 days, zero auto-renew, PDF/VAT receipt', url: CREEM_SOLO_PASS_9_URL },
    { label: '90-Day Team Pass ($49 one-time via Creem)', description: 'Up to 5 devs, 15,000 calls / 90 days, shared across 5 Track B gateways', url: CREEM_TEAM_PASS_49_URL },
    { label: 'Copy Manager Expense Note (PDF/VAT Receipt)', description: 'Copies a 2-line expense note', action: 'expense' },
    { label: 'Claim Bearer Key Online', description: 'Verify Creem checkout_id in seconds', url: KEY_CLAIM_URL },
  ], { placeHolder: 'OSHA 300A (Feb 1) & ITA CSV (March 2) Linter - zero auto-renew' });
  if (pick?.action === 'expense') await vscode.commands.executeCommand('oshaItaLinter.copyExpenseNote');
  else if (pick?.url) vscode.env.openExternal(vscode.Uri.parse(pick.url));
}

function activate(context) {
  const col = vscode.languages.createDiagnosticCollection('osha-ita-2027-csv-linter');
  const tree = new OshaTreeProvider();
  vscode.window.registerTreeDataProvider('oshaItaLinterView', tree);
  context.subscriptions.push(col);

  async function runScan() {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri?.fsPath || '';
    let audit = root ? scanWorkspace(root) : summarizeAudit([], []);
    if (audit.scannedFiles.length === 0) {
      const doc = vscode.window.activeTextEditor?.document;
      if (doc?.uri?.scheme === 'file' && isSupportedFile(doc.uri.fsPath)) {
        const parsed = scanCsvContent(doc.uri.fsPath, doc.getText());
        audit = summarizeAudit([doc.uri.fsPath], parsed.findings, parsed.rates && parsed.rates.trir !== null ? parsed.rates : null);
      }
    }
    const key = await context.secrets.get(SECRET_KEY_ID);
    publishDiagnostics(col, audit);
    tree.refresh(audit, Boolean(key));
    return { audit, root, key };
  }

  context.subscriptions.push(
    vscode.window.registerUriHandler({
      async handleUri(uri) {
        if (uri.path !== '/activate' && uri.path !== 'activate') return;
        const params = new URLSearchParams(uri.query || '');
        const cid = extractCheckoutId(params.get('checkout_id') || params.get('checkoutId') || '');
        if (!cid) { vscode.window.showErrorMessage('Invalid activation checkout_id in vscode:// link.'); return; }
        try {
          const claimed = await claimKey(cid);
          await context.secrets.store(SECRET_KEY_ID, claimed.apiKey);
          await runScan();
          vscode.window.showInformationMessage(`OSHA ITA Linter Auto-Activated (${claimed.tier.toUpperCase()} - ${formatAllowance(claimed.tier, claimed.monthlyQuota)}). Saved in SecretStorage.`);
        } catch (err) { vscode.window.showErrorMessage(`Auto-activation failed: ${err.message}`); }
      },
    }),
    vscode.commands.registerCommand('oshaItaLinter.trySampleDemo', () => {
      const sampleCsv = 'ein,naics_code,date_of_incident,type_of_case,dafw_num_away,djtr_num_tr,annual_average_employees,total_hours_worked,incident_description\n12345,311111,13/45/2026,4,120,90,100,200000,Call john@example.com SSN 123-45-6789';
      const res = scanCsvContent('sample-broken-osha-ita.csv', sampleCsv);
      const nonce = String(Math.random()).slice(2, 12);
      const rows = (res.findings || []).map((f) => `<li style="color:#fca5a5"><strong>[${f.severity}]</strong> <code>${f.code}</code>: ${String(f.detail || '').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</li>`).join('');
      const panel = vscode.window.createWebviewPanel('oshaSampleDemo', 'OSHA ITA 5s Demo (Red vs Green)', vscode.ViewColumn.Beside, { enableScripts: true });
      panel.webview.html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"><style>body{font-family:var(--vscode-font-family,sans-serif);padding:16px;color:var(--vscode-foreground);line-height:1.5}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}@media(max-width:700px){.grid{grid-template-columns:1fr}}.box{border:1px solid var(--vscode-panel-border,#444);border-radius:8px;padding:12px}.red{border-color:#dc2626}.green{border-color:#16a34a}pre{font-size:11.5px;overflow-x:auto;background:var(--vscode-textCodeBlock-background,#1e1e1e);padding:10px;border-radius:6px}.btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}button{padding:7px 12px;border:0;border-radius:6px;background:#059669;color:#fff;font-weight:600;cursor:pointer}button.sec{background:#334155}</style></head><body><h2>OSHA 300A / ITA Broken Sample: ${res.findings.length} Real Violations Caught (Local $0)</h2><div class="grid"><div class="box red"><strong>BEFORE (Violations Caught)</strong><ul>${rows}</ul></div><div class="box green"><strong>AFTER (Valid Fix Snippet)</strong><pre>ein: 12-3456789\ndate_of_incident: 2026-06-15\ndafw_num_away: 90, djtr_num_tr: 30 (&lt;=180d)\ndescription: Injured left wrist (PII scrubbed)</pre></div></div><div class="btns"><button id="web">Browser Free Score</button><button id="solo">Get $9 30d Hosted MCP (1,000 calls)</button><button id="team" class="sec">Get $49 90d Team (5 devs)</button><button id="act" class="sec">Activate Key</button></div><script nonce="${nonce}">const v=acquireVsCodeApi();document.getElementById('web').onclick=()=>v.postMessage({u:'${WEB_TOOL_URL}'});document.getElementById('solo').onclick=()=>v.postMessage({u:'${SOLO_GO_URL}'});document.getElementById('team').onclick=()=>v.postMessage({u:'${TEAM_GO_URL}'});document.getElementById('act').onclick=()=>v.postMessage({a:1});</script></body></html>`;
      panel.webview.onDidReceiveMessage((m) => { if (m.u) vscode.env.openExternal(vscode.Uri.parse(m.u)); else if (m.a) vscode.commands.executeCommand('oshaItaLinter.activateKey'); });
    }),
    vscode.commands.registerCommand('oshaItaLinter.scanWorkspace', async () => {
      const { audit, key } = await runScan();
      const m = audit.metrics;
      const msg = `OSHA ITA Linter: ${m.criticalCount} CRIT / ${m.highCount} HIGH across ${audit.scannedFiles.length} CSV file(s). ${TECHNICAL_DISCLAIMER}`;
      if (!key && (m.criticalCount + m.highCount + m.warnCount) > 0 && !promptedUpgrade) {
        promptedUpgrade = true;
        const pick = await vscode.window.showInformationMessage(msg, 'Browser Free Score', 'Get $9 Solo (30d)', 'Get $49 Team (90d)');
        if (pick === 'Browser Free Score') vscode.env.openExternal(vscode.Uri.parse(WEB_TOOL_URL));
        else if (pick === 'Get $9 Solo (30d)') vscode.env.openExternal(vscode.Uri.parse(SOLO_GO_URL));
        else if (pick === 'Get $49 Team (90d)') vscode.env.openExternal(vscode.Uri.parse(TEAM_GO_URL));
      } else {
        vscode.window.showInformationMessage(msg);
      }
    }),
    vscode.commands.registerCommand('oshaItaLinter.copyExpenseNote', async () => {
      await vscode.env.clipboard.writeText(MANAGER_EXPENSE_NOTE);
      vscode.window.showInformationMessage('Copied 2-line Manager Expense Note (Creem PDF/VAT receipt, zero auto-renew).');
    }),
    vscode.commands.registerCommand('oshaItaLinter.openUpgrade', showUpgradePicker),
    vscode.commands.registerCommand('oshaItaLinter.activateKey', async () => {
      const raw = await vscode.window.showInputBox({ prompt: 'Paste Creem Checkout ID (ch_...) or Bearer Key (huc_...)', password: true });
      if (!raw?.trim()) return;
      const val = raw.trim();
      if (extractCheckoutId(val)) {
        try {
          const claimed = await claimKey(val);
          await context.secrets.store(SECRET_KEY_ID, claimed.apiKey);
          await runScan();
          vscode.window.showInformationMessage(`Activated (${claimed.tier.toUpperCase()} - ${formatAllowance(claimed.tier, claimed.monthlyQuota)}).`);
        } catch (err) { vscode.window.showErrorMessage(`Activation failed: ${err.message}`); }
        return;
      }
      await context.secrets.store(SECRET_KEY_ID, val);
      await runScan();
      vscode.window.showInformationMessage('Saved OSHA ITA Linter Bearer key.');
    }),
    vscode.commands.registerCommand('oshaItaLinter.verifyLiveGateway', async () => {
      const { audit, key } = await runScan();
      const fp = audit.scannedFiles[0];
      if (!fp) { vscode.window.showInformationMessage('Open an OSHA / ITA CSV file first.'); return; }
      const parsed = scanCsvContent(fp, fs.readFileSync(fp, 'utf8'));
      const headers = { 'Content-Type': 'application/json' };
      if (key) headers.Authorization = `Bearer ${key}`;
      try {
        // Privacy-preserving: send headers ONLY (never employee narratives or incident rows!)
        const res = await fetch(HOSTED_GATEWAY_MCP_URL, {
          method: 'POST',
          headers,
          body: JSON.stringify({ jsonrpc: '2.0', id: 'osha-1', method: 'tools/call', params: { name: 'osha-ita-check', arguments: { headers: parsed.headers, naicsCode: '311111', annualAvgEmployees: 100, totalHoursWorked: 200000 } } }),
        });
        if (res.status === 402 || res.status === 429) {
          const body = await res.json().catch(() => null);
          const msg = (body && typeof body.message === 'string' && body.message.trim())
            ? body.message.trim().slice(0, 220)
            : (key ? 'Hosted request limited. Check plan quota.' : 'Daily free limit reached (2 free calls/day per IP). Unlock $9 30d Solo or $49 90d Team Pass (zero auto-renew).');
          const choice = await vscode.window.showWarningMessage(
            msg,
            'Get $9 Solo Pass (30d)',
            'Get $49 Team Pass (90d)',
            'Activate Key'
          );
          if (choice === 'Get $9 Solo Pass (30d)') vscode.env.openExternal(vscode.Uri.parse(SOLO_GO_URL));
          else if (choice === 'Get $49 Team Pass (90d)') vscode.env.openExternal(vscode.Uri.parse(TEAM_GO_URL));
          else if (choice === 'Activate Key') await vscode.commands.executeCommand('oshaItaLinter.activateKey');
          return;
        }
        const rateTxt = parsed.rates && parsed.rates.trir !== null ? ` | Local est. TRIR=${parsed.rates.trir}, DART=${parsed.rates.dart}` : '';
        vscode.window.showInformationMessage(`Hosted OSHA header check completed (HTTP ${res.status}, headers only sent)${rateTxt}.`);
      } catch (err) { vscode.window.showErrorMessage(`Hosted check error: ${err.message}`); }
    }),
    vscode.commands.registerCommand('oshaItaLinter.exportSarifReport', async () => {
      const { audit, root, key } = await runScan();
      if (!key) {
        const c = await vscode.window.showWarningMessage('SARIF 2.1.0 export requires a $9 one-time 30d Solo Pass or $49 one-time 90d Team Pass.', 'Get $9 Solo Pass (30d)', 'View Plans', 'Activate Key');
        if (c === 'Get $9 Solo Pass (30d)') vscode.env.openExternal(vscode.Uri.parse(CREEM_SOLO_PASS_9_URL));
        if (c === 'View Plans') await showUpgradePicker();
        if (c === 'Activate Key') await vscode.commands.executeCommand('oshaItaLinter.activateKey');
        return;
      }
      if (!root) { vscode.window.showErrorMessage('Open a workspace folder first.'); return; }
      const outDir = path.join(root, '.osha-ita');
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'report.sarif.json'), JSON.stringify(buildSarifReport(audit, root), null, 2), 'utf8');
      const mdPath = path.join(outDir, 'OSHA_ITA_REPORT.md');
      fs.writeFileSync(mdPath, buildMarkdownReport(audit), 'utf8');
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(mdPath));
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => { if (isSupportedFile(doc.uri.fsPath)) runScan(); }),
  );
  runScan();
}

function deactivate() {}
module.exports = { activate, deactivate };
