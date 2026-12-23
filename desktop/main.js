// Sprintz als Desktop-Programm: lädt die Web-App lokal und ergänzt Videoverarbeitung mit FFmpeg.
const { app, BrowserWindow, ipcMain, dialog, shell, session, Menu, net } = require('electron');
const path = require('path'), fs = require('fs'), crypto = require('crypto'), { spawn, execFile } = require('child_process'), { pathToFileURL } = require('url');
const unpack = p => p.replace('app.asar', 'app.asar.unpacked');
const FFMPEG = unpack(require('ffmpeg-static'));
const REPO = 'lassedietrich/sprintz';
const DEVS = ['host289', 'freaky200']; // Konten mit eigenem Test-Zweig
const os = require('os');
let win;

// --- Welche Fassung der Web-App läuft? ---
// stable  = aktueller Stand von GitHub Pages (wird bei jedem Start geholt, offline die zuletzt geholte Fassung)
// test    = Test-Zweig "test" auf GitHub (nur Entwicklermodus)
// local   = Datei ~/Sprintz-Test/index.html, die Claude direkt auf den Rechner schreibt (nur Entwicklermodus)
// bundled = die im Installer enthaltene Fassung
const SET_FILE = () => path.join(app.getPath('userData'), 'einstellungen.json');
let SET = { channel: 'stable', dev: false };
const loadSet = () => { try { SET = Object.assign(SET, JSON.parse(fs.readFileSync(SET_FILE(), 'utf8'))); } catch (e) {} };
const saveSet = () => { try { fs.writeFileSync(SET_FILE(), JSON.stringify(SET, null, 1)); } catch (e) {} };
const webDir = () => { const d = path.join(app.getPath('userData'), 'web'); fs.mkdirSync(d, { recursive: true });
  for (const f of ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) { const a = path.join(__dirname, 'app', f), b = path.join(d, f); try { if (fs.existsSync(a) && !fs.existsSync(b)) fs.copyFileSync(a, b); } catch (e) {} }
  return d; };
const TEST_DIR = () => path.join(os.homedir(), 'Sprintz-Test');
const BUNDLED = () => path.join(__dirname, 'app', 'index.html');
const validHtml = t => typeof t === 'string' && t.length > 100000 && /<html/i.test(t) && /Sprintz/.test(t);
async function fetchText(url, headers, ms) {
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), ms || 8000);
  try { const r = await net.fetch(url, { headers: Object.assign({ 'User-Agent': 'Sprintz-Desktop', 'Cache-Control': 'no-cache' }, headers || {}), signal: ac.signal, cache: 'no-store' }); return r.ok ? await r.text() : null; }
  catch (e) { return null; } finally { clearTimeout(to); }
}
let loaded = { channel: 'bundled', note: '' }, watching = null;
async function resolvePage(ch) {
  if (ch === 'local') {
    const f = path.join(TEST_DIR(), 'index.html');
    if (fs.existsSync(f)) { fs.copyFileSync(f, path.join(webDir(), 'local.html')); return { file: path.join(webDir(), 'local.html'), channel: 'local', note: 'Ordner Sprintz-Test, Stand ' + new Date(fs.statSync(f).mtimeMs).toLocaleString('de-DE') }; }
    fs.mkdirSync(TEST_DIR(), { recursive: true });
    dialog.showMessageBox(win, { type: 'info', message: 'Im Ordner Sprintz-Test liegt noch keine Testversion', detail: TEST_DIR() + '\n\nSobald dort eine index.html liegt, lädt Sprintz sie automatisch. Bis dahin läuft die normale Fassung.' });
    return resolvePage('stable');
  }
  if (ch === 'test' || ch.startsWith('test:')) {
    // jede entwickelnde Person hat ihren eigenen Test-Zweig: test-<Konto> (z. B. test-host289, test-freaky200)
    // seit 11/2026 gibt es nur noch einen Test-Zweig (test-host289); alle Entwicklerkonten sehen diesen aktuellen Stand
    const who = 'host289', ref = 'test-' + who, fn = 'test-' + who + '.html';
    const t = await fetchText(`https://api.github.com/repos/${REPO}/contents/index.html?ref=${encodeURIComponent(ref)}&t=${Date.now()}`, { Accept: 'application/vnd.github.raw' }, 15000);
    if (validHtml(t)) { const f = path.join(webDir(), fn); fs.writeFileSync(f, t); return { file: f, channel: 'test', note: `Zweig ${ref}, geladen ` + new Date().toLocaleString('de-DE') }; }
    const old = path.join(webDir(), fn);
    if (fs.existsSync(old)) return { file: old, channel: 'test', note: `${ref}: GitHub nicht erreichbar, zuletzt geladene Fassung` };
    dialog.showMessageBox(win, { type: 'warning', message: 'Testversion nicht erreichbar', detail: 'Der Test-Zweig auf GitHub konnte nicht geladen werden. Es läuft die normale Fassung.' });
    return resolvePage('stable');
  }
  if (ch === 'stable') {
    const t = await fetchText(`https://lassedietrich.github.io/sprintz/index.html?t=${Date.now()}`, null, 6000), f = path.join(webDir(), 'stable.html');
    if (validHtml(t)) { fs.writeFileSync(f, t); return { file: f, channel: 'stable', note: '' }; }
    if (fs.existsSync(f)) return { file: f, channel: 'stable', note: '' };
  }
  return { file: BUNDLED(), channel: 'bundled', note: '' };
}
async function loadApp() {
  const ch = SET.dev ? SET.channel : 'stable';
  const r = await resolvePage(ch); loaded = r;
  await win.loadFile(r.file).catch(() => {});
  watchLocal(); menu();
}
// Testordner beobachten: schreibt Claude eine neue index.html hinein, lädt Sprintz sofort neu
function watchLocal() {
  if (watching) { fs.unwatchFile(watching); watching = null; }
  if (!(SET.dev && SET.channel === 'local')) return;
  watching = path.join(TEST_DIR(), 'index.html'); let t = null;
  fs.watchFile(watching, { interval: 1000 }, (cur, prev) => { if (cur.mtimeMs !== prev.mtimeMs && cur.size > 100000) { clearTimeout(t); t = setTimeout(loadApp, 800); } });
}
// Deutliches Schild, solange eine Testversion läuft
function badge() {
  if (!win || (loaded.channel !== 'test' && loaded.channel !== 'local')) return;
  const txt = JSON.stringify('TESTVERSION · ' + loaded.note);
  win.webContents.executeJavaScript(`(()=>{ let b=document.getElementById('dskTestBadge'); if(!b){ b=document.createElement('div'); b.id='dskTestBadge'; document.body.appendChild(b); }
    b.textContent=${txt}; b.title='Umschalten im Menü Entwicklung';
    b.style.cssText='position:fixed;left:50%;top:0;transform:translateX(-50%);z-index:2147483647;background:#E8590C;color:#fff;font:600 11px/1.2 system-ui,sans-serif;padding:4px 12px;border-radius:0 0 8px 8px;pointer-events:none;letter-spacing:.04em;box-shadow:0 2px 6px rgba(0,0,0,.25)'; })()`).catch(() => {});
}
function setChannel(ch) { SET.channel = ch; saveSet(); loadApp(); }
// ältere Einstellung „test“ = eigener Test-Zweig
function menu() {
  const isMac = process.platform === 'darwin';
  const view = { label: 'Darstellung', submenu: [
    { label: 'Neu laden', accelerator: 'CmdOrCtrl+R', click: () => loadApp() },
    { type: 'separator' }, { role: 'resetZoom', label: 'Originalgröße' }, { role: 'zoomIn', label: 'Vergrößern' }, { role: 'zoomOut', label: 'Verkleinern' },
    { type: 'separator' }, { role: 'togglefullscreen', label: 'Vollbild' }] };
  const t = [];
  if (isMac) t.push({ role: 'appMenu' });
  else t.push({ label: 'Datei', submenu: [{ role: 'quit', label: 'Beenden' }] });
  t.push({ role: 'editMenu', label: 'Bearbeiten' }, view);
  if (SET.dev) {
    const r = (id, label) => ({ label, type: 'radio', checked: SET.channel === id || (id === 'test' && /^test/.test(SET.channel || '')), click: () => setChannel(id) });
    t.push({ label: 'Entwicklung', submenu: [
      r('stable', 'Normale Fassung (GitHub Pages)'), r('test', 'Testversion (aktueller Stand, Zweig test-host289)'), r('local', 'Testversion: Ordner Sprintz-Test'), r('bundled', 'Fassung aus dem Installer'),
      { type: 'separator' },
      { label: 'Ordner Sprintz-Test öffnen', click: () => { fs.mkdirSync(TEST_DIR(), { recursive: true }); shell.openPath(TEST_DIR()); } },
      { label: 'Entwicklerwerkzeuge', accelerator: isMac ? 'Alt+Cmd+I' : 'Ctrl+Shift+I', click: () => win && win.webContents.toggleDevTools() },
      { type: 'separator' },
      { label: 'Aktuell: ' + ({ stable: 'normale Fassung', test: 'Testversion GitHub', local: 'Testversion Ordner', bundled: 'Fassung aus dem Installer' }[loaded.channel] || loaded.channel), enabled: false }] });
  }
  t.push({ role: 'windowMenu', label: 'Fenster' });
  t.push({ label: 'Hilfe', submenu: [{ label: 'Nach Updates suchen …', click: () => checkUpdate(true) }, { label: 'Version ' + app.getVersion(), enabled: false }] });
  Menu.setApplicationMenu(Menu.buildFromTemplate(t));
}
ipcMain.handle('set-dev', (e, on, user) => { let ch = false; if (on && !SET.dev) { SET.dev = true; ch = true; } if (user && SET.user !== user) { SET.user = String(user); ch = true; } if (ch) { saveSet(); menu(); } return SET.dev; });
ipcMain.handle('channel', () => ({ channel: loaded.channel, note: loaded.note }));

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 960, minWidth: 900, minHeight: 640, title: 'Sprintz', backgroundColor: '#EEF4F7', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, spellcheck: false }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('did-finish-load', badge);
  loadApp();
  // Externe Links im Browser öffnen, PDFs und interne Fenster in der App
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) { shell.openExternal(url); return { action: 'deny' }; }
    return { action: 'allow', overrideBrowserWindowOptions: { width: 1000, height: 1100, title: 'Sprintz' } };
  });
}

// Kamera und Mikrofon für das Filmen in der App erlauben, sonst nichts
function permissions() {
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'fullscreen', 'clipboard-sanitized-write'].includes(perm)));
}

// Video untersuchen (mit FFmpeg selbst): Bildrate, Auflösung, Codec, Dauer
ipcMain.handle('probe', async (e, file) => probeFile(file));
// Tonspur direkt mit FFmpeg lesen (Mono, 48 kHz, WAV): schnell und ohne das ganze Video in den Speicher zu laden, auch bei großen 4K-Dateien
ipcMain.handle('audio', async (e, file) => new Promise((resolve) => {
  const p = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1']);
  const chunks = []; let n = 0; p.stdout.on('data', d => { chunks.push(d); n += d.length; });
  p.on('close', code => { if (code !== 0 || n < 100) return resolve(null); const b = Buffer.concat(chunks, n); resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); });
  p.on('error', () => resolve(null));
}));
function probeFile(file) { return new Promise((resolve) => {
  execFile(FFMPEG, ['-hide_banner', '-i', file], { maxBuffer: 4e6 }, (err, out, errOut) => {
    const t = String(errOut || ''), v = t.match(/Stream #\d+:\d+[^\n]*?: Video: (\w+)[^\n]*?, (\d{2,5})x(\d{2,5})[^\n]*/);
    if (!v) return resolve(null);
    const line = v[0], fps = (line.match(/([\d.]+) fps/) || [])[1], tbr = (line.match(/([\d.]+) tbr/) || [])[1], d = t.match(/Duration: (\d+):(\d+):([\d.]+)/);
    const f = +fps || +tbr || null;
    resolve({ codec: v[1], width: +v[2], height: +v[3], fps: f ? Math.round(f * 1000) / 1000 : null, duration: d ? (+d[1]) * 3600 + (+d[2]) * 60 + (+d[3]) : null, hdr: /bt2020|arib-std-b67|smpte2084/.test(line), hlg: /arib-std-b67/.test(line), line: line.slice(0, 220) });
  });
}); }

// Arbeitskopie für bildgenaues Arbeiten: jedes Bild ein Schlüsselbild (sofortige, exakte Sprünge), hohe Qualität, Zeitstempel unverändert
const proxyDir = () => { const d = path.join(app.getPath('userData'), 'arbeitskopien'); fs.mkdirSync(d, { recursive: true }); return d; };
const running = new Map();
// Umwandeln mit FFmpeg: jedes Bild ein Schlüsselbild (sofortige, exakte Sprünge), Zeitstempel unverändert.
// Läuft mit niedriger Priorität und lässt Rechenkerne frei, damit der Rechner bedienbar bleibt; auf dem Mac dekodiert die Grafikeinheit (VideoToolbox).
// Arbeitskopie: höchstens 2560 Bildpunkte an der langen Seite (für Zoom und Zeichnungen ausreichend, deutlich leichter abzuspielen als 4K).
// Vorschau (weitere Kameras, Abgleich): 960 Bildpunkte, sehr schnell erstellt und flüssig abspielbar.
// Schnell (mehrere Kameras eines Laufs): 1920 Bildpunkte, auf dem Mac mit dem Hardware-Encoder; wahlweise nur ein Zeitabschnitt (z. B. 2 s vor dem Startsignal bis 30 s danach).
// Im Abschnitt bleiben die Zeitstempel des Originals erhalten (davor nur das erste Bild), damit alle Marken unverändert stimmen.
const KINDS = { proxy: { tag: 'v3|2560', max: 2560, crf: 16, ab: '192k' }, fast: { tag: 'f2|1920', max: 1920, crf: 19, ab: '160k', vt: true } };
// immer nur eine Umwandlung gleichzeitig (die angefragte zuerst fertig, der Rechner bleibt frei)
let chain = Promise.resolve();
const serial = fn => { const r = chain.then(fn, fn); chain = r.catch(() => {}); return r; };
const KIDS = new Set(); // laufende FFmpeg-Umwandlungen, werden beim Beenden gestoppt
const THREADS = String(Math.max(2, os.cpus().length - 2));
function transcode(e, file, kind, o) {
  o = o || {}; const K = KINDS[kind], st = fs.statSync(file);
  const win = o.a != null && o.b > o.a ? { a: Math.max(0, Math.floor(o.a * 10) / 10), b: Math.ceil(o.b * 10) / 10 } : null;
  const key = crypto.createHash('sha1').update(K.tag + '|sdr709m2|' + file + '|' + st.size + '|' + st.mtimeMs + (win ? '|' + win.a + '-' + win.b : '')).digest('hex').slice(0, 20);
  const out = path.join(proxyDir(), (kind === 'fast' ? (win ? 'fw-' : 'f-') : '') + key + '.mp4');
  if (fs.existsSync(out) && fs.statSync(out).size > 1000) { fs.utimesSync(out, new Date(), new Date()); return Promise.resolve({ url: pathToFileURL(out).href, cached: true, win }); }
  if (o.cachedOnly) return Promise.resolve(null);
  if (running.has(out)) return running.get(out);
  const job = serial(() => new Promise(async (resolve) => {
    const tmp = out + '.part.mp4', dur = { v: null };
    const info = await probeFile(file), w = info ? info.width || 0 : 0, h = info ? info.height || 0 : 0, big = Math.max(w, h) > K.max;
    const px = (big ? K.max * K.max * 0.75 : w * h) * ((info && info.fps) || 30);
    const preset = kind === 'fast' ? 'ultrafast' : px > 2560 * 1440 * 60 ? 'superfast' : 'veryfast';
    // Abschnitt: nur Bilder darin (und das erste Bild als Platzhalter), Zeitstempel wie im Original
    const SEL = win ? `select='eq(n\\,0)+between(t\\,${win.a}\\,${win.b})',` : '';
    // zuerst verkleinern (spart Rechenzeit bei allen weiteren Schritten), gerade Maße für H.264
    const SC = big ? (w >= h ? `scale=${K.max}:-2:flags=bicubic,` : `scale=-2:${K.max}:flags=bicubic,`) : '';
    // immer SDR nach BT.709: iPhone-Videos sind oft HDR (HLG/PQ, BT.2020). Als 8-Bit-Kopie mit HDR-Kennzeichnung zeigt macOS teils ein schwarzes
    // oder ein stark überbelichtetes Bild. HDR wird deshalb per Tone-Mapping auf SDR gebracht; klappt das nicht, einfache Umrechnung.
    // Mobius lässt Mitteltöne und Hauttöne unverändert und drückt nur die Spitzlichter zusammen (Hable machte das Bild flau und dunkel:
    // Referenzweiß bei HLG landete bei ~60 % statt ~87 %). HLG (iPhone, Samsung) mit 170 cd/m² Bezugsweiß, PQ/HDR10 mit 203 (BT.2408).
    // Beim Schritt auf 8 Bit mit Fehlerverteilung (Dither), damit Himmel, Wasser und Hallendecken keine Stufen zeigen.
    const NPL = info && info.hlg ? 170 : 203;
    const TM = SEL + SC + `zscale=t=linear:npl=${NPL},format=gbrpf32le,zscale=p=bt709,tonemap=mobius:param=0.3:desat=0,zscale=t=bt709:m=bt709:r=tv:d=error_diffusion,format=yuv420p`;
    const PLAIN = SEL + SC + 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p';
    const run = (vf, hw, venc) => new Promise(res => {
      const outW = big ? K.max : Math.max(w, h) || K.max, rate = Math.round(outW * outW * 0.75 * ((info && info.fps) || 30) * 0.5 / 1e6); // Bitrate für Hardware-Encoder (nur Schlüsselbilder)
      const V = venc === 'vt' ? ['-c:v', 'h264_videotoolbox', '-allow_sw', '1', '-realtime', '0', '-b:v', Math.max(8, Math.min(120, rate)) + 'M', '-g', '1', '-bf', '0', '-profile:v', 'high']
        : ['-c:v', 'libx264', '-preset', preset, '-crf', String(K.crf), '-g', '1', '-bf', '0', '-profile:v', 'high', '-level:v', '5.1', '-threads', THREADS];
      const args = ['-y', '-hide_banner', ...(hw ? ['-hwaccel', 'videotoolbox'] : []), ...(win ? ['-t', String(win.b + 0.5)] : []), '-i', file, '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', vf, '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
        ...V,
        '-fps_mode', 'passthrough',
        '-c:a', 'aac', '-b:a', K.ab, '-movflags', '+faststart', tmp];
      const p = spawn(FFMPEG, args); KIDS.add(p); p.on('exit', () => KIDS.delete(p));
      try { os.setPriority(p.pid, 15); } catch (x) {}
      p.stderr.on('data', d => {
        const s = d.toString(), m = s.match(/Duration: (\d+):(\d+):([\d.]+)/); if (m) dur.v = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
        const t = [...s.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
        if (t && dur.v) { const sec = (+t[1]) * 3600 + (+t[2]) * 60 + (+t[3]), tot = win ? win.b + 0.5 : dur.v; if (!e.sender.isDestroyed()) e.sender.send('proxy-progress', { file, kind, p: Math.min(1, sec / tot) }); }
      });
      p.on('close', code => res(code === 0)); p.on('error', () => res(false));
    });
    const hw = process.platform === 'darwin', VF = info && info.hdr ? TM : PLAIN, del = () => { try { fs.unlinkSync(tmp); } catch (x) {} };
    let ok = K.vt && hw ? await run(VF, true, 'vt') : false;
    if (!ok) { del(); ok = await run(VF, hw, 'x264'); }
    if (!ok && hw) { del(); ok = await run(VF, false, 'x264'); }
    if (!ok && info && info.hdr) { del(); ok = await run(PLAIN, false, 'x264'); }
    running.delete(out);
    if (ok) { fs.renameSync(tmp, out); resolve({ url: pathToFileURL(out).href, win }); } else { try { fs.unlinkSync(tmp); } catch (x) {} resolve(null); }
  }));
  running.set(out, job); return job;
}
ipcMain.handle('proxy', async (e, file) => transcode(e, file, 'proxy'));
ipcMain.handle('fast', async (e, file, o) => transcode(e, file, 'fast', o));
ipcMain.handle('preview', async (e, file) => transcode(e, file, 'fast'));

// Alte Arbeitskopien aufräumen (älter als 14 Tage oder mehr als 8 GB)
function cleanup() {
  try {
    const d = proxyDir(), files = fs.readdirSync(d).map(f => { const p = path.join(d, f), s = fs.statSync(p); return { p, t: s.mtimeMs, z: s.size }; }).sort((a, b) => b.t - a.t);
    let total = 0; const now = Date.now();
    for (const f of files) { total += f.z; if (now - f.t > 14 * 864e5 || total > 8e9 || f.p.endsWith('.part.mp4')) fs.unlinkSync(f.p); }
  } catch (e) {}
}

// Dateien (PDF, Projektdatei, Video) speichern und öffnen
ipcMain.handle('save-file', async (e, name, data) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), name) });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, Buffer.from(data));
  // nicht automatisch öffnen (Wunsch 11/2026)
  return true;
});
ipcMain.handle('version', () => app.getVersion());
ipcMain.handle('open-external', (e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });

// --- Programm-Update im Programm ---
// Die Web-App (Auswertung, Texte, Funktionen) lädt das Programm bei jedem Start selbst neu von GitHub; ein Update des Programms ist nur
// nötig, wenn sich der Programmrahmen (Ordner desktop/) ändert. Dann lädt Sprintz die neue Version selbst herunter und tauscht sie aus:
// Mac: DMG einbinden, Sprintz.app nach dem Beenden ersetzen und neu starten; Windows: Installer starten. Klappt etwas nicht, öffnet sich die Datei bzw. die Download-Seite.
const newerV = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) > (y[i] || 0)) return true; if ((x[i] || 0) < (y[i] || 0)) return false; } return false; };
function assetFor(j) { const a = j.assets || [], arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  if (process.platform === 'darwin') return a.find(x => new RegExp(`mac-${arch}\\.dmg$`).test(x.name)); if (process.platform === 'win32') return a.find(x => /win-x64\.exe$/.test(x.name)); return null; }
async function download(url, dest, onP) {
  const r = await net.fetch(url, { headers: { 'User-Agent': 'Sprintz-Desktop' } }); if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
  const total = +r.headers.get('content-length') || 0, out = fs.createWriteStream(dest), rd = r.body.getReader(); let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (!out.write(Buffer.from(value))) await new Promise(res => out.once('drain', res)); if (total && onP) onP(n / total); }
  await new Promise((res, rej) => { out.end(); out.on('finish', res); out.on('error', rej); }); return dest;
}
function appBundle() { const m = process.execPath.match(/^(.*?\.app)\/Contents\/MacOS\//); return m ? m[1] : null; }
async function installUpdate(j) {
  const as = assetFor(j); if (!as) { shell.openExternal(j.html_url); return; }
  const dir = path.join(app.getPath('temp'), 'sprintz-update'); fs.mkdirSync(dir, { recursive: true }); const file = path.join(dir, as.name);
  try {
    if (win && !win.isDestroyed()) win.setProgressBar(0.01);
    await download(as.browser_download_url, file, p => { if (win && !win.isDestroyed()) win.setProgressBar(p); });
    if (win && !win.isDestroyed()) win.setProgressBar(-1);
    if (process.platform === 'win32') { spawn(file, [], { detached: true, stdio: 'ignore' }).unref(); app.quit(); return; }
    const target = appBundle();
    if (process.platform === 'darwin' && target) {
      // nach dem Beenden: einbinden, ersetzen, aushängen, neu starten (eigenes kleines Skript, läuft unabhängig weiter)
      const mnt = path.join(dir, 'mnt'), sh = path.join(dir, 'update.sh'), q = x => "'" + String(x).replace(/'/g, "'\\''") + "'";
      fs.writeFileSync(sh, `#!/bin/sh
while kill -0 ${process.pid} 2>/dev/null; do sleep 0.5; done
mkdir -p ${q(mnt)}
hdiutil attach -nobrowse -noautoopen -mountpoint ${q(mnt)} ${q(file)} || { open ${q(file)}; exit 1; }
APP=$(ls -d ${q(mnt)}/*.app | head -1)
if [ -n "$APP" ] && rm -rf ${q(target + '.alt')} && mv ${q(target)} ${q(target + '.alt')} && ditto "$APP" ${q(target)}; then rm -rf ${q(target + '.alt')}
else if [ -d ${q(target + '.alt')} ]; then rm -rf ${q(target)}; mv ${q(target + '.alt')} ${q(target)}; fi; hdiutil detach ${q(mnt)} -quiet; open ${q(file)}; exit 1; fi
hdiutil detach ${q(mnt)} -quiet
open ${q(target)}
`, { mode: 0o755 });
      spawn('/bin/sh', [sh], { detached: true, stdio: 'ignore' }).unref(); app.quit(); return;
    }
    shell.openPath(file);
  } catch (e) { if (win && !win.isDestroyed()) win.setProgressBar(-1); dialog.showMessageBox(win, { type: 'warning', message: 'Update nicht möglich', detail: 'Die neue Version ließ sich nicht automatisch laden. Die Download-Seite wird geöffnet.' }); shell.openExternal(j.html_url); }
}
async function checkUpdate(manual) {
  try {
    const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'Sprintz-Desktop' } });
    if (!r.ok) { if (manual) dialog.showMessageBox(win, { type: 'info', message: 'GitHub ist gerade nicht erreichbar', detail: 'Bitte später noch einmal versuchen.' }); return; }
    const j = await r.json(), latest = String(j.tag_name || '').replace(/^v/, '');
    if (!(latest && newerV(latest, app.getVersion()))) { if (manual) dialog.showMessageBox(win, { type: 'info', message: 'Sprintz ist aktuell', detail: `Version ${app.getVersion()}. Die Auswertung selbst aktualisiert sich bei jedem Start von allein.` }); return; }
    if (!manual && SET.skip === latest) return;
    const c = await dialog.showMessageBox(win, { type: 'info', buttons: ['Jetzt aktualisieren', 'Später', 'Diese Version überspringen'], defaultId: 0, cancelId: 1, message: `Sprintz ${latest} ist verfügbar`, detail: `Du nutzt Version ${app.getVersion()}. Sprintz lädt die neue Version herunter, startet neu und ist danach aktualisiert – ohne neue Installation von Hand.` });
    if (c.response === 0) installUpdate(j); else if (c.response === 2) { SET.skip = latest; saveSet(); }
  } catch (e) {}
}

app.whenReady().then(() => {
  loadSet(); permissions(); createWindow(); cleanup(); setTimeout(checkUpdate, 4000);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
// Fenster zu: laufende Umwandlungen beenden (halbe Kopien werden beim nächsten Start aufgeräumt), Mac beendet das Programm ganz
function stopKids() { for (const p of KIDS) { try { p.kill('SIGKILL'); } catch (x) {} } KIDS.clear(); }
app.on('window-all-closed', () => { stopKids(); app.quit(); });
app.on('before-quit', stopKids);
