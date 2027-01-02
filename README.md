# OSHA 300 / 300A & ITA CSV 2027 Linter (29 CFR 1904)

> **Free Local Preflight** (files stay on disk) | **[Free Browser Score + $9 72h Web Pass](https://tryouraitools.com/tools/osha-300-ita-scrubber/?utm_source=github&utm_medium=readme_top&utm_campaign=osha_ita_2027)** | **[$9 30d Hosted MCP Solo (1,000 calls)](https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx)** · **[$49 90d Team Pass (5 devs, 15,000 calls)](https://www.creem.io/product/prod_1CENIyBiLdpYRZkObnGTce)** (one-time, zero auto-renew, shared across 5 Track B gateways; excludes `eu-trade-api.tryouraitools.com`) · **[Claim API Key](https://us-compliance-api.tryouraitools.com/claim)**

![OSHA 300A & ITA CSV 2027 Linter](media/banner.png)

![OSHA 300A & ITA CSV 2027 5s Red/Green Demo](media/demo-5s.gif)

**[Install from Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=flyinghippo.osha-ita-2027-csv-linter)** · Quick Open: `ext install flyinghippo.osha-ita-2027-csv-linter`

```bash
code --install-extension flyinghippo.osha-ita-2027-csv-linter
```



Offline local VS Code CSV validator for **OSHA Form 300, 300A, 301 & 30-column Injury Tracking Application (ITA) CSV files** ahead of the **February 1, 2027 OSHA 300A workplace posting deadline** and the **March 2, 2027 ITA electronic upload deadline** (29 CFR 1904.32 / 1904.41).

> Technical CSV/schema preflight only; not legal advice or official OSHA ITA submission acceptance under 29 CFR 1904.

## Key Local Zero-Upload Checks ($0, Offline)
- **30-Column ITA Header Check**: catches missing or misspelled official column names before upload.
- **9-Digit EIN & Incident Date Validation**: checks `ein` (`XX-XXXXXXX` or 9 digits) and `date_of_incident` (`MM/DD/YYYY` or `YYYY-MM-DD`).
- **Local TRIR & DART Estimator**: calculates `(cases * 200,000) / total_hours_worked` in the sidebar and audit report with zero upload.
- **180-Calendar-Day Cap (`29 CFR 1904.7(b)(3)`)**: flags rows where `dafw_num_away + djtr_num_tr > 180`.
- **Outcome vs Days Consistency**: catches Outcome 4 (Other Recordable) rows with non-zero DAFW/DJTR days.
- **6-Digit NAICS Format Check** + **Local Narrative PII Screening** (flags potential SSN/email/phone strings so they are scrubbed **before** March 2 upload).
- **Privacy-Preserving Hosted Check (`2 free calls/day per IP`)**: sends CSV **header names only** (never employee narratives or incident rows) to [us-compliance-api.tryouraitools.com/mcp](https://us-compliance-api.tryouraitools.com/docs) (`osha-ita-check`).

## Optional Passes (Creem Direct, Zero Auto-Renew)
- **30-Day Solo Pass ($9 one-time)**: 1,000 live calls / 30 days + SARIF 2.1.0 export ([Get $9 Solo Pass](https://www.creem.io/product/prod_34dKCEf27Tx4xWTisGufUx)).
- **90-Day Team Pass ($49 one-time)**: Up to 5 devs, 15,000 calls / 90 days shared across 5 Track B gateways ([Get $49 Team Pass](https://www.creem.io/product/prod_1CENIyBiLdpYRZkObnGTce)).
- **Claim API Key**: [us-compliance-api.tryouraitools.com/claim](https://us-compliance-api.tryouraitools.com/claim)
- **Browser Scrubber**: [tryouraitools.com/tools/osha-300-ita-scrubber/](https://tryouraitools.com/tools/osha-300-ita-scrubber/?utm_source=github&utm_medium=readme&utm_campaign=osha_ita_2027)

## 5-Second Sample Demo (No File Needed)
Run **`OSHA ITA Linter: 1-Click Try Sample Broken CSV (5s Demo)`** from the Command Palette (or sidebar) to inspect a broken synthetic sample side-by-side (red violations vs green fix). Supports `vscode://` auto-activation via `/claim` (`checkout_id` only, never passes raw API key in URL).

## Feedback & Reviews

Found a real issue caught before CI or production? Please [leave a quick review on VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=flyinghippo.osha-ita-2027-csv-linter&ssr=false#review-details) (or open a GitHub issue) so we can prioritize new checks.
