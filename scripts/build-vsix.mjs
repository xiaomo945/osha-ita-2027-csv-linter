import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';

const ROOT = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) { c ^= bytes[i]; for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function buildIconPng(size = 128) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rs = y * (size * 4 + 1); raw[rs] = 0;
    for (let x = 0; x < size; x += 1) {
      const p = rs + 1 + x * 4;
      const dx = x - size / 2; const dy = y - size / 2;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (Math.abs(dx) < 34 && Math.abs(dy) < 40 && (Math.abs(dx) > 26 || Math.abs(dy) > 32)) { raw[p]=251; raw[p+1]=191; raw[p+2]=36; raw[p+3]=255; }
      else if (Math.abs(dx) < 20 && (Math.abs(dy+12)<4 || Math.abs(dy)<4 || Math.abs(dy-12)<4)) { raw[p]=248; raw[p+1]=250; raw[p+2]=252; raw[p+3]=255; }
      else { raw[p]=r<58?180:15; raw[p+1]=r<58?83:23; raw[p+2]=r<58?9:42; raw[p+3]=255; }
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8]=8; ihdr[9]=6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, {level:9})), pngChunk('IEND', Buffer.alloc(0))]);
}
function buildZip(entries) {
  const locals = []; const centrals = []; let offset = 0;
  for (const e of entries) {
    const nb = Buffer.from(e.name, 'utf8'); const raw = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, 'utf8');
    const comp = zlib.deflateRawSync(raw, { level: 9 }); const sum = crc32(raw);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50,0); l.writeUInt16LE(20,4); l.writeUInt16LE(8,8); l.writeUInt16LE(0x5821,12); l.writeUInt32LE(sum,14); l.writeUInt32LE(comp.length,18); l.writeUInt32LE(raw.length,22); l.writeUInt16LE(nb.length,26);
    locals.push(l, nb, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50,0); c.writeUInt16LE(20,4); c.writeUInt16LE(20,6); c.writeUInt16LE(8,10); c.writeUInt16LE(0x5821,14); c.writeUInt32LE(sum,16); c.writeUInt32LE(comp.length,20); c.writeUInt32LE(raw.length,24); c.writeUInt16LE(nb.length,28); c.writeUInt32LE(offset,42);
    centrals.push(c, nb); offset += l.length + nb.length + comp.length;
  }
  const cds = centrals.reduce((s,b)=>s+b.length,0);
  const eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50,0); eo.writeUInt16LE(entries.length,8); eo.writeUInt16LE(entries.length,10); eo.writeUInt32LE(cds,12); eo.writeUInt32LE(offset,16);
  return Buffer.concat([...locals, ...centrals, eo]);
}
const xmlEsc = (s) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
fs.mkdirSync(path.join(ROOT,'media'),{recursive:true});
fs.writeFileSync(path.join(ROOT,'media/icon.png'), buildIconPng(128));
const ct = `<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/><Default Extension=".md" ContentType="text/markdown"/><Default Extension=".png" ContentType="image/png"/><Default Extension=".svg" ContentType="image/svg+xml"/><Default Extension=".txt" ContentType="text/plain"/><Default Extension=".vsixmanifest" ContentType="text/xml"/><Override PartName="/extension/LICENSE" ContentType="text/plain"/></Types>`;
const mf = `<?xml version="1.0" encoding="utf-8"?><PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011"><Metadata><Identity Language="en-US" Id="${xmlEsc(pkg.name)}" Version="${xmlEsc(pkg.version)}" Publisher="${xmlEsc(pkg.publisher)}"/><DisplayName>${xmlEsc(pkg.displayName)}</DisplayName><Description xml:space="preserve">${xmlEsc(pkg.description)}</Description><Tags>${xmlEsc(pkg.keywords.join(','))}</Tags><Categories>${xmlEsc(pkg.categories.join(','))}</Categories><GalleryFlags>Public</GalleryFlags><Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="${xmlEsc(pkg.engines.vscode)}"/><Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="${xmlEsc(pkg.repository.url)}"/><Property Id="Microsoft.VisualStudio.Services.Links.Learn" Value="${xmlEsc(pkg.homepage)}"/></Properties><License>extension/LICENSE</License><Icon>extension/${xmlEsc(pkg.icon)}</Icon></Metadata><Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Content.Changelog" Path="extension/CHANGELOG.md" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/${xmlEsc(pkg.icon)}" Addressable="true"/></Assets></PackageManifest>`;
const entries = [{ name: '[Content_Types].xml', data: ct }, { name: 'extension.vsixmanifest', data: mf }];
for (const rel of ['package.json','README.md','CHANGELOG.md','LICENSE','src/oshaItaRules.js','src/extension.js','media/icon.png','media/banner.png','media/sidebar-icon.svg']) {
  const full = path.join(ROOT, rel); assert.ok(fs.existsSync(full), `Missing ${rel}`); entries.push({ name: `extension/${rel}`, data: fs.readFileSync(full) });
}
const out = path.join(ROOT, `${pkg.name}-${pkg.version}.vsix`);
const buf = buildZip(entries);
fs.writeFileSync(out, buf);
console.log(JSON.stringify({ ok: true, vsix: out, bytes: buf.length, entries: entries.length }));
