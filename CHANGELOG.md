# Changelog

## 1.0.4 (2027-01-02)
- Added `vscode://` `registerUriHandler` auto-activation (`/activate?checkout_id=...`, zero URL key exposure) into IDE `SecretStorage`.
- Added `1-Click Try Sample Broken CSV (5s Demo)` red/green Webview, README quickstart note, and OPC LICENSE `<Override>`.

## 1.0.3 (2027-01-02)
- Added above-the-fold README CTA bar separating Browser Free Score (`$9 72h web pass option`) from Hosted MCP passes (`$9 30d Solo`, `$49 90d Team`, excludes `eu-trade-api.tryouraitools.com`) and linked `/docs`.
- Added once-per-session non-blocking post-scan toast buttons and `stderr`-only CLI footer.

## 1.0.2 (2026-12-29)
- Added offline 9-digit **EIN** validation (`OSHA_INVALID_EIN`), `MM/DD/YYYY` / `YYYY-MM-DD` incident date validation (`OSHA_INVALID_DATE`), and local **TRIR / DART** rate estimation (`(cases * 200,000) / total_hours_worked`).
- Upgraded `verifyLiveGateway` `402/429` handling to parse live diagnostic messages and show clickable **$9 30d Solo**, **$49 90d Team**, and **Activate Key** buttons routed through tracked `/go/solo` & `/go/team` links.
- Expanded Marketplace metadata for **OSHA 300 / 300A / 301 offline CSV validator** discoverability ahead of Feb 1 / March 2, 2027 filing deadlines.

## 1.0.1 (2026-12-29)
- Embedded PMM `1200x627` preview banner (`media/banner.png`) locally inside VSIX above the fold for zero-external-dependency marketplace display.

## 1.0.0 (2026-12-29)
- Initial release targeting **Feb 1, 2027 OSHA 300A posting** and **March 2, 2027 ITA electronic upload** deadlines (29 CFR 1904).
- Offline 30-column ITA CSV header validation, 180-day DAFW/DJTR cap, Outcome/days mismatch check, 6-digit NAICS check, and local narrative PII detection.
- Privacy-preserving Hosted MCP header check (`2 free calls/day per IP`) and `$9` 30d Solo / `$49` 90d Team one-time passes (`zero auto-renew`).
