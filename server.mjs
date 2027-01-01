import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const ENGINE_EXE = path.join(__dirname, 'bin', 'pinmouse_engine.exe');

const PREFERRED_PORT = Number(process.env.PINMOUSE_PORT || 47821);
const AUTO_OPEN = process.argv.includes('--open');

fs.mkdirSync(DATA_DIR, { recursive: true });

/* ============================================================
 * Default Seed Config (Safe, Pinterest-Rich, Multi-App)
 * ============================================================ */
function createDefaultConfig() {
  return {
    version: 1,
    settings: {
      enabled: true,
      targetMode: 'cursor',          // 'cursor' | 'foreground'
      selfProtect: true,
      strictDeviceMatch: false,
      captureMove: true,
      emergencyHotkey: 'Ctrl+Alt+Shift+P',
      showToasts: true,
      theme: 'system',               // 'system' | 'light' | 'dark'
      feedPaused: false
    },
    profiles: [
      {
        id: 'global',
        name: 'All Apps',
        appExe: '*',
        color: '#E60023',
        accent: '#FDECEE',
        icon: 'globe',
        description: 'Baseline mouse rules active everywhere unless overridden by an app board.'
      },
      {
        id: 'chrome',
        name: 'Google Chrome',
        appExe: 'chrome.exe',
        color: '#1A73E8',
        accent: '#E8F0FE',
        icon: 'chrome',
        description: 'Faster tab surfing, instant reopen, and smooth wheel shortcuts in Chrome.'
      },
      {
        id: 'vscode',
        name: 'VS Code',
        appExe: 'code.exe',
        color: '#0078D4',
        accent: '#E5F2FC',
        icon: 'code',
        description: 'Code navigation, quick commenting, and editor tab jumping while coding.'
      },
      {
        id: 'explorer',
        name: 'File Explorer',
        appExe: 'explorer.exe',
        color: '#E89D0C',
        accent: '#FEF6E0',
        icon: 'folder',
        description: 'Quick folder creation and parent-directory jumps in Windows Explorer.'
      },
      {
        id: 'msedge',
        name: 'Microsoft Edge',
        appExe: 'msedge.exe',
        color: '#0B8A7C',
        accent: '#E3F6F3',
        icon: 'edge',
        description: 'Effortless tab switching and reading controls in Edge.'
      },
      {
        id: 'spotify',
        name: 'Spotify',
        appExe: 'spotify.exe',
        color: '#1DB954',
        accent: '#E7F8ED',
        icon: 'music',
        description: 'Hands-free playback and volume wheel controls while listening.'
      }
    ],
    deviceOverrides: {}, // keyed by lowercase device id -> { alias, kindOverride, disabled }
    rules: [
      {
        id: 'rule-chrome-x1',
        title: 'Reopen Closed Tab',
        note: 'Jump right back to the tab you accidentally closed while browsing.',
        profileId: 'chrome',
        appExe: 'chrome.exe',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'x1_click',
        modifiers: [],
        exactModifiers: true,
        action: { type: 'keys', value: 'Ctrl+Shift+T', steps: 3 },
        enabled: true,
        priority: 10,
        artStyle: 'poster',
        aspect: 'tall',
        tags: ['tabs', 'browsing', 'productivity']
      },
      {
        id: 'rule-vscode-x1',
        title: 'Toggle Line Comment',
        note: 'Comment or uncomment code lines instantly with your thumb button.',
        profileId: 'vscode',
        appExe: 'code.exe',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'x1_click',
        modifiers: [],
        exactModifiers: true,
        action: { type: 'keys', value: 'Ctrl+/', steps: 3 },
        enabled: true,
        priority: 10,
        artStyle: 'code',
        aspect: 'tall',
        tags: ['coding', 'editing']
      },
      {
        id: 'rule-global-volup',
        title: 'Alt + Scroll Up → Volume Up',
        note: 'Turn system audio up anywhere using mouse wheel or two-finger touchpad scroll.',
        profileId: 'global',
        appExe: '*',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'scroll_up',
        modifiers: ['alt'],
        exactModifiers: true,
        action: { type: 'media', value: 'vol_up', steps: 1 },
        enabled: true,
        priority: 1,
        artStyle: 'wave',
        aspect: 'medium',
        tags: ['audio', 'wheel', 'touchpad']
      },
      {
        id: 'rule-chrome-x2',
        title: 'Close Active Tab',
        note: 'Click the forward side button to cleanly dismiss the current Chrome tab.',
        profileId: 'chrome',
        appExe: 'chrome.exe',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'x2_click',
        modifiers: [],
        exactModifiers: true,
        action: { type: 'keys', value: 'Ctrl+W', steps: 3 },
        enabled: true,
        priority: 10,
        artStyle: 'blueprint',
        aspect: 'medium',
        tags: ['tabs', 'browsing']
      },
      {
        id: 'rule-vscode-x2',
        title: 'Go to Definition',
        note: 'Jump directly to symbol source code on click—overrides the global media rule.',
        profileId: 'vscode',
        appExe: 'code.exe',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'x2_click',
        modifiers: [],
        exactModifiers: true,
        action: { type: 'keys', value: 'F12', steps: 3 },
        enabled: true,
        priority: 10,
        artStyle: 'neon',
        aspect: 'square',
        tags: ['coding', 'navigation']
      },
      {
        id: 'rule-global-left-demo',
        title: 'Left Click → Right Click (Demo)',
        note: 'Example of remapping Left Click itself! Paused by default for safety. Press Ctrl+Alt+Shift+P anytime to pause.',
        profileId: 'global',
        appExe: '*',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'left_click',
        modifiers: [],
        exactModifiers: true,
        action: { type: 'mouse_click', value: 'right', steps: 1 },
        enabled: false,
        priority: 1,
        artStyle: 'editorial',
        aspect: 'tall',
        tags: ['left-click', 'demo', 'safety']
      },
      {
        id: 'rule-chrome-scroll-up',
        title: 'Ctrl + Scroll → Next Tab',
        note: 'Flip smoothly across open Chrome tabs without reaching for the keyboard.',
        profileId: 'chrome',
        appExe: 'chrome.exe',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'scroll_up',
        modifiers: ['ctrl'],
        exactModifiers: true,
        action: { type: 'keys', value: 'Ctrl+Tab', steps: 1 },
        enabled: true,
        priority: 10,
        artStyle: 'pill',
        aspect: 'short',
        tags: ['tabs', 'scroll']
      },
      {
        id: 'rule-chrome-scroll-dn',
        title: 'Ctrl + Scroll Down → Prev Tab',
        note: 'Scroll downward while holding Ctrl to glide back to the previous tab.',
        profileId: 'chrome',
        appExe: 'chrome.exe',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'scroll_down',
        modifiers: ['ctrl'],
        exactModifiers: true,
        action: { type: 'keys', value: 'Ctrl+Shift+Tab', steps: 1 },
        enabled: true,
        priority: 10,
        artStyle: 'minimal',
        aspect: 'medium',
        tags: ['tabs', 'scroll']
      },
      {
        id: 'rule-global-voldn',
        title: 'Alt + Scroll Down → Volume Down',
        note: 'Soften audio quickly from any app with Alt + Scroll.',
        profileId: 'global',
        appExe: '*',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'scroll_down',
        modifiers: ['alt'],
        exactModifiers: true,
        action: { type: 'media', value: 'vol_down', steps: 1 },
        enabled: true,
        priority: 1,
        artStyle: 'wave',
        aspect: 'short',
        tags: ['audio', 'wheel']
      },
      {
        id: 'rule-vscode-navback',
        title: 'Ctrl + Right Click → Navigate Back',
        note: 'Step back to your previous cursor location in VS Code.',
        profileId: 'vscode',
        appExe: 'code.exe',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'right_click',
        modifiers: ['ctrl'],
        exactModifiers: true,
        action: { type: 'keys', value: 'Alt+Left', steps: 1 },
        enabled: true,
        priority: 12,
        artStyle: 'blueprint',
        aspect: 'medium',
        tags: ['coding', 'cursor']
      },
      {
        id: 'rule-internal-taskview',
        title: 'Touchpad Shift + Right Click → Task View',
        note: 'Targets only your internal laptop touchpad to reveal all open desktops.',
        profileId: 'global',
        appExe: '*',
        titleMatch: '',
        deviceScope: 'internal',
        trigger: 'right_click',
        modifiers: ['shift'],
        exactModifiers: true,
        action: { type: 'system', value: 'task_view', steps: 1 },
        enabled: true,
        priority: 5,
        artStyle: 'device',
        aspect: 'tall',
        tags: ['touchpad', 'internal', 'windows']
      },
      {
        id: 'rule-external-play',
        title: 'External Mouse X2 → Play / Pause',
        note: 'Targets only external USB/Bluetooth mice. Automatically overridden by Chrome & VS Code boards.',
        profileId: 'global',
        appExe: '*',
        titleMatch: '',
        deviceScope: 'external',
        trigger: 'x2_click',
        modifiers: [],
        exactModifiers: true,
        action: { type: 'media', value: 'play_pause', steps: 1 },
        enabled: true,
        priority: 3,
        artStyle: 'device',
        aspect: 'medium',
        tags: ['external', 'media']
      },
      {
        id: 'rule-explorer-parent',
        title: 'Side Back → Parent Folder',
        note: 'Step up one folder level in Windows File Explorer.',
        profileId: 'explorer',
        appExe: 'explorer.exe',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'x1_click',
        modifiers: [],
        exactModifiers: true,
        action: { type: 'keys', value: 'Alt+Up', steps: 1 },
        enabled: true,
        priority: 8,
        artStyle: 'editorial',
        aspect: 'square',
        tags: ['files', 'windows']
      },
      {
        id: 'rule-global-snip',
        title: 'Ctrl + Shift + Middle → Snipping Tool',
        note: 'Capture any region straight to clipboard from anywhere on Windows.',
        profileId: 'global',
        appExe: '*',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'middle_click',
        modifiers: ['ctrl', 'shift'],
        exactModifiers: true,
        action: { type: 'system', value: 'screenshot', steps: 1 },
        enabled: true,
        priority: 6,
        artStyle: 'poster',
        aspect: 'square',
        tags: ['capture', 'system']
      },
      {
        id: 'rule-explorer-newfolder',
        title: 'Middle Click → New Folder',
        note: 'One-tap folder creation inside any Explorer window (optional, toggle to activate).',
        profileId: 'explorer',
        appExe: 'explorer.exe',
        titleMatch: '',
        deviceScope: 'all',
        trigger: 'middle_click',
        modifiers: [],
        exactModifiers: true,
        action: { type: 'keys', value: 'Ctrl+Shift+N', steps: 1 },
        enabled: false,
        priority: 8,
        artStyle: 'pill',
        aspect: 'short',
        tags: ['files', 'shortcut']
      }
    ]
  };
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      if (raw && Array.isArray(raw.rules) && Array.isArray(raw.profiles)) {
        raw.settings = { ...createDefaultConfig().settings, ...(raw.settings || {}) };
        raw.deviceOverrides = raw.deviceOverrides || {};
        return raw;
      }
    }
  } catch (err) {
    console.error('[config] Failed to read config.json, resetting:', err.message);
  }
  const def = createDefaultConfig();
  saveConfig(def);
  return def;
}

function saveConfig(cfg) {
  const tmp = CONFIG_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8');
  fs.renameSync(tmp, CONFIG_PATH);
}

let config = loadConfig();
let devices = [];
let runningApps = [];
let hitCounts = {};
let totalRemapped = 0;
let totalBlocked = 0;
let engineStatus = {
  connected: false,
  hookInstalled: false,
  enabled: config.settings.enabled,
  selfProtect: config.settings.selfProtect,
  targetMode: config.settings.targetMode,
  hotkey: config.settings.emergencyHotkey,
  hotkeyRegistered: false,
  pid: null
};
let lastSignals = [];
let engineProc = null;
let engineStdoutBuf = '';
let sseClients = new Set();
let actualPort = PREFERRED_PORT;
let shuttingDown = false;

/* ============================================================
 * SSE Broadcast Helpers
 * ============================================================ */
function broadcast(eventName, payload) {
  if (sseClients.size === 0) return;
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(data);
    } catch {
      sseClients.delete(res);
    }
  }
}

function buildEngineConfigPayload() {
  const overridesArr = Object.entries(config.deviceOverrides || {}).map(([id, ov]) => ({
    id,
    kindOverride: ov.kindOverride || '',
    disabled: Boolean(ov.disabled)
  }));
  return {
    cmd: 'set_config',
    enabled: Boolean(config.settings.enabled),
    selfProtect: Boolean(config.settings.selfProtect),
    strictDeviceMatch: Boolean(config.settings.strictDeviceMatch),
    captureMove: Boolean(config.settings.captureMove),
    targetMode: config.settings.targetMode || 'cursor',
    emergencyHotkey: config.settings.emergencyHotkey || 'Ctrl+Alt+Shift+P',
    deviceOverrides: overridesArr,
    rules: config.rules.map((r) => ({
      id: r.id,
      title: r.title,
      profileId: r.profileId,
      appExe: r.appExe || '*',
      titleMatch: r.titleMatch || '',
      deviceScope: r.deviceScope || 'all',
      enabled: Boolean(r.enabled),
      priority: Number(r.priority || 0),
      trigger: r.trigger,
      modifiers: Array.isArray(r.modifiers) ? r.modifiers : [],
      exactModifiers: r.exactModifiers !== false,
      action: r.action || { type: 'pass', value: '', steps: 3 }
    }))
  };
}

function sendEngine(obj) {
  if (engineProc && engineProc.stdin && !engineProc.stdin.destroyed) {
    try {
      engineProc.stdin.write(JSON.stringify(obj) + '\n');
    } catch (err) {
      console.error('[engine] stdin write failed:', err.message);
    }
  }
}

function decorateDevices(rawList) {
  return rawList.map((d) => {
    const ov = config.deviceOverrides?.[d.id] || {};
    return {
      ...d,
      alias: ov.alias || '',
      displayName: ov.alias || d.name,
      kindOverride: ov.kindOverride || '',
      kind: ov.kindOverride || d.kind || d.detectedKind,
      disabled: Boolean(ov.disabled)
    };
  });
}

/* ============================================================
 * Safe Action Runner (open_url / launch_app from engine)
 * ============================================================ */
function executeExternalAction(msg) {
  const target = String(msg.target || '').trim();
  if (!target) return;
  if (msg.type === 'open_url') {
    try {
      const u = new URL(target);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return;
      execFile('rundll32.exe', ['url.dll,FileProtocolHandler', u.toString()], { windowsHide: true });
    } catch {
      console.warn('[action] Rejected invalid URL:', target);
    }
  } else if (msg.type === 'launch_app') {
    if (!fs.existsSync(target) && !/^[a-zA-Z0-9_.-]+\.exe$/i.test(target)) return;
    try {
      const child = spawn(target, [], { detached: true, stdio: 'ignore', windowsHide: false });
      child.unref();
    } catch (err) {
      console.warn('[action] Launch failed:', err.message);
    }
  }
}

/* ============================================================
 * Open Desktop App Window (Edge --app mode or default browser)
 * ============================================================ */
function openAppWindow(url) {
  const edgePaths = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  ];
  const found = edgePaths.find((p) => fs.existsSync(p));
  if (found) {
    const child = spawn(found, [`--app=${url}`, '--window-size=1380,900', '--disable-features=Translate'], {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
  } else {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true });
  }
}

/* ============================================================
 * Native Engine Process Lifecycle
 * ============================================================ */
function handleEngineLine(line) {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    console.warn('[engine] Bad JSON line:', line.slice(0, 120));
    return;
  }

  switch (msg.event) {
    case 'ready':
      engineStatus.connected = true;
      engineStatus.hookInstalled = Boolean(msg.hookInstalled);
      engineStatus.hotkey = msg.hotkey || engineStatus.hotkey;
      engineStatus.hotkeyRegistered = Boolean(msg.hotkeyRegistered);
      engineStatus.pid = msg.pid || null;
      sendEngine(buildEngineConfigPayload());
      sendEngine({ cmd: 'list_apps' });
      broadcast('status', engineStatus);
      break;
    case 'status':
      engineStatus.enabled = Boolean(msg.enabled);
      engineStatus.selfProtect = Boolean(msg.selfProtect);
      engineStatus.targetMode = msg.targetMode || engineStatus.targetMode;
      engineStatus.hotkey = msg.hotkey || engineStatus.hotkey;
      engineStatus.hotkeyRegistered = Boolean(msg.hotkeyRegistered);
      if (msg.reason === 'hotkey' || msg.reason === 'tray') {
        config.settings.enabled = engineStatus.enabled;
        saveConfig(config);
      }
      broadcast('status', { ...engineStatus, reason: msg.reason || '' });
      break;
    case 'devices':
      devices = decorateDevices(Array.isArray(msg.devices) ? msg.devices : []);
      broadcast('devices', devices);
      break;
    case 'apps':
      runningApps = Array.isArray(msg.apps) ? msg.apps : [];
      broadcast('apps', runningApps);
      break;
    case 'signal':
      if (msg.outcome === 'remapped' && msg.ruleId) {
        hitCounts[msg.ruleId] = (hitCounts[msg.ruleId] || 0) + 1;
        totalRemapped++;
      } else if (msg.outcome === 'blocked' && msg.ruleId) {
        hitCounts[msg.ruleId] = (hitCounts[msg.ruleId] || 0) + 1;
        totalBlocked++;
      }
      if (msg.signal !== 'move') {
        const entry = {
          ...msg,
          id: crypto.randomUUID(),
          wallTime: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
        };
        lastSignals.unshift(entry);
        if (lastSignals.length > 100) lastSignals.pop();
        broadcast('signal', { ...entry, hitCounts, totalRemapped, totalBlocked });
      } else {
        broadcast('move', {
          x: msg.x,
          y: msg.y,
          app: msg.app,
          title: msg.title,
          deviceId: msg.deviceId,
          deviceName: msg.deviceName,
          deviceKind: msg.deviceKind
        });
      }
      break;
    case 'action_request':
      executeExternalAction(msg);
      break;
    case 'open_ui':
      openAppWindow(`http://127.0.0.1:${actualPort}`);
      break;
    default:
      break;
  }
}

function startEngine() {
  if (!fs.existsSync(ENGINE_EXE)) {
    console.warn(`[engine] Missing ${ENGINE_EXE}. Run build.ps1 to compile native mouse engine.`);
    engineStatus.connected = false;
    return;
  }
  if (engineProc) return;

  engineProc = spawn(ENGINE_EXE, ['--stdio'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true
  });

  engineProc.stdout.setEncoding('utf8');
  engineProc.stdout.on('data', (chunk) => {
    engineStdoutBuf += chunk;
    let idx;
    while ((idx = engineStdoutBuf.indexOf('\n')) >= 0) {
      const line = engineStdoutBuf.slice(0, idx);
      engineStdoutBuf = engineStdoutBuf.slice(idx + 1);
      handleEngineLine(line);
    }
  });

  engineProc.stderr.setEncoding('utf8');
  engineProc.stderr.on('data', (d) => {
    if (d.trim()) console.error('[engine stderr]', d.trim());
  });

  engineProc.on('exit', (code) => {
    console.log(`[engine] exited (${code})`);
    engineProc = null;
    engineStatus.connected = false;
    engineStatus.hookInstalled = false;
    broadcast('status', engineStatus);
    if (!shuttingDown) {
      setTimeout(startEngine, 1500);
    }
  });
}

/* ============================================================
 * HTTP Helpers & Security Guards
 * ============================================================ */
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) {
        req.destroy();
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function isLocalAuthorized(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const validHosts = new Set([`127.0.0.1:${actualPort}`, `localhost:${actualPort}`]);
  if (!validHosts.has(host)) return false;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.origin;
    if (origin) {
      const validOrigins = new Set([`http://127.0.0.1:${actualPort}`, `http://localhost:${actualPort}`]);
      if (!validOrigins.has(origin.toLowerCase())) return false;
    }
  }
  return true;
}

function sanitizeRule(input, existing = {}) {
  const validTriggers = new Set([
    'left_click', 'right_click', 'middle_click', 'x1_click', 'x2_click',
    'left_double', 'scroll_up', 'scroll_down', 'scroll_left', 'scroll_right'
  ]);
  const validActions = new Set([
    'pass', 'block', 'mouse_click', 'scroll', 'keys', 'text',
    'media', 'system', 'macro', 'open_url', 'launch_app'
  ]);
  const validMods = new Set(['ctrl', 'shift', 'alt', 'win']);
  const validArts = new Set(['poster', 'code', 'wave', 'blueprint', 'neon', 'editorial', 'pill', 'minimal', 'device']);
  const validAspects = new Set(['tall', 'medium', 'square', 'short']);

  const trigger = validTriggers.has(input.trigger) ? input.trigger : (existing.trigger || 'x1_click');
  const rawAction = input.action || existing.action || { type: 'keys', value: 'Ctrl+Tab', steps: 1 };
  const actionType = validActions.has(rawAction.type) ? rawAction.type : 'pass';
  const mods = Array.isArray(input.modifiers)
    ? [...new Set(input.modifiers.map((m) => String(m).toLowerCase()).filter((m) => validMods.has(m)))]
    : (existing.modifiers || []);

  return {
    id: existing.id || input.id || `rule-${crypto.randomBytes(4).toString('hex')}`,
    title: String(input.title ?? existing.title ?? 'Untitled Pin').slice(0, 120),
    note: String(input.note ?? existing.note ?? '').slice(0, 400),
    profileId: String(input.profileId ?? existing.profileId ?? 'global').slice(0, 64),
    appExe: String(input.appExe ?? existing.appExe ?? '*').trim().toLowerCase().slice(0, 120) || '*',
    titleMatch: String(input.titleMatch ?? existing.titleMatch ?? '').trim().slice(0, 120),
    deviceScope: String(input.deviceScope ?? existing.deviceScope ?? 'all').trim().slice(0, 250) || 'all',
    trigger,
    modifiers: mods,
    exactModifiers: input.exactModifiers !== undefined ? Boolean(input.exactModifiers) : (existing.exactModifiers !== false),
    action: {
      type: actionType,
      value: String(rawAction.value ?? '').slice(0, 500),
      steps: Math.max(1, Math.min(20, Number(rawAction.steps || 3))),
      stepsList: Array.isArray(rawAction.stepsList) ? rawAction.stepsList.slice(0, 16) : undefined
    },
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : (existing.enabled !== false),
    priority: Math.max(-100, Math.min(100, Number(input.priority ?? existing.priority ?? 5))),
    artStyle: validArts.has(input.artStyle) ? input.artStyle : (existing.artStyle || 'poster'),
    aspect: validAspects.has(input.aspect) ? input.aspect : (existing.aspect || 'medium'),
    tags: Array.isArray(input.tags)
      ? input.tags.map((t) => String(t).trim().toLowerCase().slice(0, 24)).filter(Boolean).slice(0, 6)
      : (existing.tags || [])
  };
}

function getFullState() {
  return {
    config,
    status: engineStatus,
    devices,
    runningApps,
    hitCounts,
    totalRemapped,
    totalBlocked,
    recentSignals: lastSignals.slice(0, 40)
  };
}

function pickExeDialog() {
  return new Promise((resolve) => {
    const script = [
      'Add-Type -AssemblyName System.Windows.Forms',
      '$dlg = New-Object System.Windows.Forms.OpenFileDialog',
      '$dlg.Filter = "Applications (*.exe)|*.exe|All Files (*.*)|*.*"',
      '$dlg.Title = "Select an Application for PinMouse Board"',
      'if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.FileName }'
    ].join('; ');
    execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { windowsHide: false, timeout: 60000 }, (err, stdout) => {
      if (err) return resolve({ cancelled: true, path: '' });
      const filePath = String(stdout || '').trim();
      if (!filePath) return resolve({ cancelled: true, path: '' });
      const exe = path.basename(filePath).toLowerCase();
      resolve({ cancelled: false, path: filePath, exe });
    });
  });
}

/* ============================================================
 * HTTP Server Router
 * ============================================================ */
const server = http.createServer(async (req, res) => {
  if (!isLocalAuthorized(req)) {
    return sendJson(res, 403, { error: 'Forbidden host or origin' });
  }

  const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${actualPort}`);
  const pathname = parsedUrl.pathname;

  try {
    /* SSE Live Stream */
    if (req.method === 'GET' && pathname === '/api/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write(`event: init\ndata: ${JSON.stringify(getFullState())}\n\n`);
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (req.method === 'GET' && pathname === '/api/state') {
      return sendJson(res, 200, getFullState());
    }

    if (req.method === 'GET' && pathname === '/api/apps/running') {
      sendEngine({ cmd: 'list_apps' });
      return sendJson(res, 200, { apps: runningApps });
    }

    if (req.method === 'POST' && pathname === '/api/rules') {
      const body = await readJsonBody(req);
      const rule = sanitizeRule(body);
      config.rules.unshift(rule);
      saveConfig(config);
      sendEngine(buildEngineConfigPayload());
      broadcast('config', config);
      return sendJson(res, 201, { rule, config });
    }

    const ruleMatch = pathname.match(/^\/api\/rules\/([^/]+)$/);
    if (ruleMatch) {
      const id = decodeURIComponent(ruleMatch[1]);
      const idx = config.rules.findIndex((r) => r.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Rule not found' });

      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        config.rules[idx] = sanitizeRule(body, config.rules[idx]);
        saveConfig(config);
        sendEngine(buildEngineConfigPayload());
        broadcast('config', config);
        return sendJson(res, 200, { rule: config.rules[idx], config });
      }
      if (req.method === 'DELETE') {
        const [removed] = config.rules.splice(idx, 1);
        saveConfig(config);
        sendEngine(buildEngineConfigPayload());
        broadcast('config', config);
        return sendJson(res, 200, { removed, config });
      }
    }

    const dupMatch = pathname.match(/^\/api\/rules\/([^/]+)\/duplicate$/);
    if (req.method === 'POST' && dupMatch) {
      const id = decodeURIComponent(dupMatch[1]);
      const src = config.rules.find((r) => r.id === id);
      if (!src) return sendJson(res, 404, { error: 'Rule not found' });
      const body = await readJsonBody(req);
      const targetProfile = body.profileId ? config.profiles.find((p) => p.id === body.profileId) : null;
      const clone = sanitizeRule({
        ...src,
        id: `rule-${crypto.randomBytes(4).toString('hex')}`,
        title: body.title || `${src.title} (Copy)`,
        profileId: targetProfile ? targetProfile.id : src.profileId,
        appExe: targetProfile ? targetProfile.appExe : src.appExe
      });
      config.rules.unshift(clone);
      saveConfig(config);
      sendEngine(buildEngineConfigPayload());
      broadcast('config', config);
      return sendJson(res, 201, { rule: clone, config });
    }

    if (req.method === 'POST' && pathname === '/api/profiles') {
      const body = await readJsonBody(req);
      const appExe = String(body.appExe || '').trim().toLowerCase().slice(0, 120);
      if (!appExe) return sendJson(res, 400, { error: 'appExe is required' });
      const name = String(body.name || appExe.replace(/\.exe$/i, '')).trim().slice(0, 60);
      const profile = {
        id: `prof-${crypto.randomBytes(3).toString('hex')}`,
        name,
        appExe,
        color: /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : '#E60023',
        accent: /^#[0-9a-fA-F]{6}$/.test(body.accent || '') ? body.accent : '#FDECEE',
        icon: String(body.icon || 'app').slice(0, 24),
        description: String(body.description || `Custom mouse rules for ${name}.`).slice(0, 200)
      };
      config.profiles.push(profile);
      saveConfig(config);
      broadcast('config', config);
      return sendJson(res, 201, { profile, config });
    }

    const profMatch = pathname.match(/^\/api\/profiles\/([^/]+)$/);
    if (profMatch) {
      const id = decodeURIComponent(profMatch[1]);
      if (id === 'global' && req.method === 'DELETE') {
        return sendJson(res, 400, { error: 'Cannot delete the All Apps board' });
      }
      const idx = config.profiles.findIndex((p) => p.id === id);
      if (idx === -1) return sendJson(res, 404, { error: 'Profile not found' });
      if (req.method === 'DELETE') {
        config.profiles.splice(idx, 1);
        config.rules = config.rules.filter((r) => r.profileId !== id);
        saveConfig(config);
        sendEngine(buildEngineConfigPayload());
        broadcast('config', config);
        return sendJson(res, 200, { config });
      }
      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        config.profiles[idx] = {
          ...config.profiles[idx],
          name: String(body.name ?? config.profiles[idx].name).slice(0, 60),
          description: String(body.description ?? config.profiles[idx].description).slice(0, 200),
          color: /^#[0-9a-fA-F]{6}$/.test(body.color || '') ? body.color : config.profiles[idx].color
        };
        saveConfig(config);
        broadcast('config', config);
        return sendJson(res, 200, { profile: config.profiles[idx], config });
      }
    }

    const devMatch = pathname.match(/^\/api\/devices\/(.+)$/);
    if (req.method === 'PATCH' && devMatch) {
      const id = decodeURIComponent(devMatch[1]).toLowerCase();
      const body = await readJsonBody(req);
      const cur = config.deviceOverrides[id] || {};
      const validOverride = ['', 'internal', 'external'].includes(body.kindOverride) ? body.kindOverride : (cur.kindOverride || '');
      config.deviceOverrides[id] = {
        alias: body.alias !== undefined ? String(body.alias).trim().slice(0, 60) : (cur.alias || ''),
        kindOverride: validOverride,
        disabled: body.disabled !== undefined ? Boolean(body.disabled) : Boolean(cur.disabled)
      };
      devices = decorateDevices(devices);
      saveConfig(config);
      sendEngine(buildEngineConfigPayload());
      broadcast('devices', devices);
      broadcast('config', config);
      return sendJson(res, 200, { devices, config });
    }

    if (req.method === 'PATCH' && pathname === '/api/settings') {
      const body = await readJsonBody(req);
      config.settings = {
        ...config.settings,
        ...(body.enabled !== undefined ? { enabled: Boolean(body.enabled) } : {}),
        ...(body.selfProtect !== undefined ? { selfProtect: Boolean(body.selfProtect) } : {}),
        ...(body.strictDeviceMatch !== undefined ? { strictDeviceMatch: Boolean(body.strictDeviceMatch) } : {}),
        ...(body.captureMove !== undefined ? { captureMove: Boolean(body.captureMove) } : {}),
        ...(body.showToasts !== undefined ? { showToasts: Boolean(body.showToasts) } : {}),
        ...(body.feedPaused !== undefined ? { feedPaused: Boolean(body.feedPaused) } : {}),
        ...(['cursor', 'foreground'].includes(body.targetMode) ? { targetMode: body.targetMode } : {}),
        ...(['system', 'light', 'dark'].includes(body.theme) ? { theme: body.theme } : {}),
        ...(typeof body.emergencyHotkey === 'string' && body.emergencyHotkey.trim()
          ? { emergencyHotkey: body.emergencyHotkey.trim().slice(0, 48) }
          : {})
      };
      saveConfig(config);
      sendEngine(buildEngineConfigPayload());
      broadcast('config', config);
      return sendJson(res, 200, { settings: config.settings, config });
    }

    if (req.method === 'POST' && pathname === '/api/engine/toggle') {
      config.settings.enabled = !config.settings.enabled;
      saveConfig(config);
      sendEngine({ cmd: 'set_enabled', enabled: config.settings.enabled });
      broadcast('config', config);
      return sendJson(res, 200, { enabled: config.settings.enabled });
    }

    if (req.method === 'POST' && pathname === '/api/engine/rescan') {
      sendEngine({ cmd: 'rescan_devices' });
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && pathname === '/api/engine/simulate') {
      const body = await readJsonBody(req);
      const rule = config.rules.find((r) => r.id === body.ruleId);
      if (!rule) return sendJson(res, 404, { error: 'Rule not found' });
      hitCounts[rule.id] = (hitCounts[rule.id] || 0) + 1;
      if (rule.action.type === 'block') totalBlocked++;
      else totalRemapped++;
      const entry = {
        id: crypto.randomUUID(),
        ts: Date.now(),
        signal: rule.trigger,
        phase: 'simulated',
        x: 640,
        y: 360,
        delta: rule.trigger.startsWith('scroll') ? 120 : 0,
        app: rule.appExe === '*' ? 'chrome.exe' : rule.appExe,
        title: 'Rule Simulation Preview',
        deviceId: rule.deviceScope,
        deviceName: rule.deviceScope === 'internal' ? 'Internal Touchpad (Sim)' : (rule.deviceScope === 'external' ? 'External Mouse (Sim)' : 'Active Pointer (Sim)'),
        deviceKind: rule.deviceScope === 'internal' ? 'internal' : (rule.deviceScope === 'external' ? 'external' : 'internal'),
        outcome: rule.action.type === 'block' ? 'blocked' : 'remapped',
        ruleId: rule.id,
        ruleTitle: rule.title,
        action: rule.action.type === 'block' ? 'Blocked' : `${rule.action.type}: ${rule.action.value}`,
        wallTime: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
      };
      lastSignals.unshift(entry);
      if (lastSignals.length > 100) lastSignals.pop();
      broadcast('signal', { ...entry, hitCounts, totalRemapped, totalBlocked });
      return sendJson(res, 200, { signal: entry });
    }

    if (req.method === 'POST' && pathname === '/api/presets/apply') {
      const body = await readJsonBody(req);
      const items = Array.isArray(body.rules) ? body.rules : [];
      let added = 0;
      for (const item of items) {
        const clean = sanitizeRule({ ...item, id: undefined });
        const exists = config.rules.some(
          (r) => r.appExe === clean.appExe && r.trigger === clean.trigger &&
                 r.deviceScope === clean.deviceScope && r.title === clean.title
        );
        if (!exists) {
          config.rules.unshift(clean);
          added++;
        }
      }
      if (body.profile && body.profile.appExe) {
        const exe = String(body.profile.appExe).toLowerCase();
        if (!config.profiles.some((p) => p.appExe === exe)) {
          config.profiles.push({
            id: body.profile.id || `prof-${crypto.randomBytes(3).toString('hex')}`,
            name: String(body.profile.name || exe).slice(0, 60),
            appExe: exe,
            color: body.profile.color || '#E60023',
            accent: body.profile.accent || '#FDECEE',
            icon: body.profile.icon || 'app',
            description: String(body.profile.description || '').slice(0, 200)
          });
        }
      }
      saveConfig(config);
      sendEngine(buildEngineConfigPayload());
      broadcast('config', config);
      return sendJson(res, 200, { added, config });
    }

    if (req.method === 'POST' && pathname === '/api/system/pick-exe') {
      const result = await pickExeDialog();
      return sendJson(res, 200, result);
    }

    if (req.method === 'GET' && pathname === '/api/config/export') {
      return sendJson(res, 200, config);
    }

    if (req.method === 'POST' && pathname === '/api/config/import') {
      const body = await readJsonBody(req);
      if (!body || !Array.isArray(body.rules) || !Array.isArray(body.profiles)) {
        return sendJson(res, 400, { error: 'Invalid config format' });
      }
      config = {
        version: 1,
        settings: { ...createDefaultConfig().settings, ...(body.settings || {}) },
        profiles: body.profiles,
        deviceOverrides: body.deviceOverrides || {},
        rules: body.rules.map((r) => sanitizeRule(r))
      };
      saveConfig(config);
      sendEngine(buildEngineConfigPayload());
      broadcast('config', config);
      return sendJson(res, 200, { config });
    }

    /* Static files */
    if (req.method === 'GET' || req.method === 'HEAD') {
      const rel = pathname === '/' ? '/index.html' : pathname;
      const safePath = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(rel)));
      if (!safePath.startsWith(PUBLIC_DIR)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      if (fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
        const ext = path.extname(safePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache'
        });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(safePath).pipe(res);
      }
      // SPA fallback
      const indexFile = path.join(PUBLIC_DIR, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(indexFile).pipe(res);
      }
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error('[http] error:', err);
    sendJson(res, 500, { error: err.message || 'Server error' });
  }
});

function listenOnPort(port, triedFallback = false) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && !triedFallback) {
      listenOnPort(0, true);
    } else {
      console.error('[server] Fatal listen error:', err);
      process.exit(1);
    }
  });
  server.listen(port, '127.0.0.1', () => {
    actualPort = server.address().port;
    const url = `http://127.0.0.1:${actualPort}`;
    console.log(`PinMouse Studio server listening on ${url}`);
    startEngine();
    if (AUTO_OPEN) openAppWindow(url);
  });
}

function cleanup() {
  shuttingDown = true;
  if (engineProc) {
    sendEngine({ cmd: 'shutdown' });
    setTimeout(() => {
      try { engineProc?.kill(); } catch {}
      process.exit(0);
    }, 300);
  } else {
    process.exit(0);
  }
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
listenOnPort(PREFERRED_PORT);
