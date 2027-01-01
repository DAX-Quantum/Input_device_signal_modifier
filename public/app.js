import {
  CURATED_PACKS,
  TRIGGER_LABELS,
  ACTION_LABELS,
  MEDIA_OPTIONS,
  SYSTEM_OPTIONS,
  MOUSE_TARGET_OPTIONS,
  SCROLL_TARGET_OPTIONS,
  formatActionBadge,
  formatTriggerLine
} from './presets.js';
import {
  renderAppIcon,
  renderDeviceIllustration,
  renderInteractiveMouse,
  renderPinPoster,
  renderBoardCollage
} from './art.js';

const state = {
  config: { settings: {}, profiles: [], rules: [], deviceOverrides: {} },
  status: { connected: false, hookInstalled: false, enabled: true, hotkey: 'Ctrl+Alt+Shift+P' },
  devices: [],
  runningApps: [],
  hitCounts: {},
  totalRemapped: 0,
  totalBlocked: 0,
  recentSignals: [],
  view: 'board',              // 'board' | 'apps' | 'devices' | 'live' | 'packs' | 'settings'
  activeChip: 'all',          // 'all' | 'active' | 'internal' | 'external' | 'left' | profileId
  search: '',
  editingRuleId: null,
  editorTrigger: 'x1_click',
  recordingKey: false,
  recordingHotkey: false,
  liveSignal: null,
  liveMove: { app: '', title: '', deviceName: '', deviceKind: '', x: 0, y: 0 },
  liveActiveZones: {},
  pulsingDevices: {}
};

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

let toastTimer = null;
function showToast(msg) {
  const bar = $('#toastBar');
  bar.textContent = msg;
  bar.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { bar.hidden = true; }, 2900);
}

/* =====================================================================
 * Dialog Animation & Light-Dismiss Fallbacks (modern-web-guidance)
 * ===================================================================== */
let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

async function closeTopLayer(dialog) {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const anims = dialog.getAnimations({ subtree: true });
    if (anims.length > 0) {
      await Promise.race([
        Promise.allSettled(anims.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400))
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
}

function wireDialogFallbacks() {
  const dialogs = document.querySelectorAll('dialog');
  for (const dialog of dialogs) {
    dialog.addEventListener('cancel', (e) => {
      if (state.recordingKey && dialog.id === 'pinDialog') {
        e.preventDefault();
        state.recordingKey = false;
        const btn = $('#recordKeyBtn');
        if (btn) { btn.classList.remove('is-recording'); btn.textContent = 'Record'; }
        return;
      }
      e.preventDefault();
      closeTopLayer(dialog);
    });
    dialog.addEventListener('close', () => {
      state.recordingKey = false;
      if (dialog.id !== 'confirmDialog') dialog.returnValue = '';
    });
  }

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, d) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const d of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      d.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, d); });
      d.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, d)) closeTopLayer(d); });
    }
  }
}

/* =====================================================================
 * Theme Sync (dark-mode-toggle guidance: system / light / dark)
 * ===================================================================== */
function applyTheme(mode = 'system') {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (mode === 'light' || mode === 'dark') {
    meta.content = mode;
    try { localStorage.setItem('pinmouse-theme', mode); } catch {}
  } else {
    meta.content = 'light dark';
    try { localStorage.removeItem('pinmouse-theme'); } catch {}
  }
}

/* =====================================================================
 * API Client
 * ===================================================================== */
async function api(url, method = 'GET', body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function getProfile(profileId) {
  return state.config.profiles.find((p) => p.id === profileId) || state.config.profiles[0] || {
    id: 'global', name: 'All Apps', appExe: '*', color: '#E60023', icon: 'globe'
  };
}

function getDeviceLabel(scope) {
  if (!scope || scope === 'all') return 'All Devices';
  if (scope === 'internal') return 'Internal';
  if (scope === 'external') return 'External';
  const d = state.devices.find((x) => x.id === scope);
  return d ? (d.displayName || d.name) : 'Specific Device';
}

/* =====================================================================
 * Header & Navigation Sync
 * ===================================================================== */
function updateHeaderStatus() {
  const active = Boolean(state.status.enabled && state.config.settings.enabled);
  const pill = $('#engineToggleBtn');
  pill.classList.toggle('is-active', active);
  pill.classList.toggle('is-paused', !active);
  $('#engineStatusLabel').textContent = state.status.connected
    ? (active ? 'Active' : 'Paused')
    : 'Engine Offline';
  $('#hotkeyLabel').textContent = state.status.hotkey || state.config.settings.emergencyHotkey || 'Ctrl+Alt+Shift+P';

  document.querySelectorAll('.rail-btn[data-nav]').forEach((btn) => {
    const isCurrent = btn.dataset.nav === state.view;
    btn.classList.toggle('is-active', isCurrent);
    if (isCurrent) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  $('#chipStripWrap').hidden = state.view !== 'board';
}

function renderFilterChips() {
  const rules = state.config.rules;
  const chips = [
    { id: 'all', label: 'All Pins', count: rules.length },
    { id: 'active', label: 'Active Only', count: rules.filter((r) => r.enabled).length },
    { id: 'internal', label: 'Internal Touchpad', count: rules.filter((r) => r.deviceScope === 'internal').length, dot: '#7C3AED' },
    { id: 'external', label: 'External Mouse', count: rules.filter((r) => r.deviceScope === 'external').length, dot: '#0284C7' },
    ...state.config.profiles.map((p) => ({
      id: p.id,
      label: p.name,
      count: rules.filter((r) => r.profileId === p.id).length,
      dot: p.color
    })),
    { id: 'left', label: 'Left Click', count: rules.filter((r) => r.trigger === 'left_click' || r.trigger === 'left_double').length, dot: '#B45309' }
  ];

  $('#filterChips').innerHTML = chips.map((c) => `
    <button type="button" class="filter-chip ${state.activeChip === c.id ? 'is-active' : ''}" data-chip="${esc(c.id)}">
      ${c.dot ? `<span class="chip-dot" style="background:${esc(c.dot)}"></span>` : ''}
      <span>${esc(c.label)}</span>
      <span class="chip-count">${c.count}</span>
    </button>
  `).join('');
}

function getFilteredRules() {
  const q = state.search.trim().toLowerCase();
  return state.config.rules.filter((r) => {
    if (state.activeChip === 'active' && !r.enabled) return false;
    else if (state.activeChip === 'internal' && r.deviceScope !== 'internal') return false;
    else if (state.activeChip === 'external' && r.deviceScope !== 'external') return false;
    else if (state.activeChip === 'left' && r.trigger !== 'left_click' && r.trigger !== 'left_double') return false;
    else if (!['all', 'active', 'internal', 'external', 'left'].includes(state.activeChip) && r.profileId !== state.activeChip) return false;

    if (q) {
      const p = getProfile(r.profileId);
      const hay = [
        r.title, r.note, r.appExe, r.titleMatch, r.deviceScope,
        p.name, TRIGGER_LABELS[r.trigger], formatActionBadge(r.action),
        (r.modifiers || []).join(' '), (r.tags || []).join(' ')
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/* =====================================================================
 * View Renderers
 * ===================================================================== */
function renderLivePinCard() {
  const paused = Boolean(state.config.settings.feedPaused);
  const last = state.liveSignal;
  const appText = state.liveMove.app || last?.app || 'Move cursor anywhere';
  const devText = state.liveMove.deviceName || last?.deviceName || `${state.devices.length} device(s)`;
  const kindText = state.liveMove.deviceKind || last?.deviceKind || 'ready';
  return `
    <article class="masonry-item live-pin ${paused ? 'is-paused' : ''}" id="livePinCard">
      <div class="live-pin-head">
        <span class="live-tag"><span class="live-dot"></span>${paused ? 'Paused' : 'Live Signal'}</span>
        <button type="button" class="btn-soft btn-sm" id="livePinToggleBtn">${paused ? 'Resume' : 'Pause'}</button>
      </div>
      <div class="live-pin-mouse" id="livePinMouseSvg">
        ${renderInteractiveMouse({ interactive: false, activeSignals: state.liveActiveZones })}
      </div>
      <div class="live-pin-readout">
        <div class="row"><span>Hovered app</span><strong id="lpApp">${esc(appText)}</strong></div>
        <div class="row"><span>Device</span><strong id="lpDev">${esc(kindText === 'internal' ? 'Internal' : (kindText === 'external' ? 'External' : devText.slice(0, 16)))}</strong></div>
        <div class="row"><span>Last event</span><strong id="lpLast">${esc(last ? (TRIGGER_LABELS[last.signal] || last.signal) : 'Waiting…')}</strong></div>
      </div>
    </article>`;
}

function renderRulePinCard(rule) {
  const profile = getProfile(rule.profileId);
  const hits = state.hitCounts[rule.id] || 0;
  const devScope = rule.deviceScope || 'all';
  const devClass = devScope === 'internal' ? 'is-internal' : (devScope === 'external' ? 'is-external' : '');
  const devLabel = getDeviceLabel(devScope);

  return `
    <article class="masonry-item rule-pin ${rule.enabled ? '' : 'is-disabled'}" style="view-transition-name: pin-${esc(rule.id)}" data-rule-id="${esc(rule.id)}">
      <div class="pin-media-wrap">
        ${renderPinPoster(rule, profile)}
        <button type="button" class="pin-open-trigger" data-edit-rule="${esc(rule.id)}" aria-label="Edit rule: ${esc(rule.title)}"></button>
        <div class="pin-overlay">
          <div class="pin-overlay-top">
            <span class="pin-overlay-pill" style="--badge-bg:${esc(profile.color)}">${esc(profile.name)}</span>
            <button type="button" class="pin-save-btn ${rule.enabled ? 'is-on' : ''}" data-toggle-rule="${esc(rule.id)}">
              ${rule.enabled ? 'Active' : 'Enable'}
            </button>
          </div>
          <div class="pin-overlay-bottom">
            <span class="pin-overlay-pill" style="--badge-bg:rgba(17,17,17,0.82)">${esc(formatTriggerLine(rule))}</span>
            <div style="display:flex;gap:6px">
              <button type="button" class="pin-icon-action" data-sim-rule="${esc(rule.id)}" title="Test preview" aria-label="Simulate ${esc(rule.title)}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>
              </button>
              <button type="button" class="pin-icon-action" data-dup-rule="${esc(rule.id)}" title="Duplicate pin" aria-label="Duplicate ${esc(rule.title)}">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <footer class="pin-footer">
        <div class="pin-title-row">
          <h3 class="pin-title">${esc(rule.title)}</h3>
          ${hits > 0 ? `<span class="pin-hit-badge" title="Times triggered">${hits}</span>` : ''}
        </div>
        <div class="pin-meta-row">
          <span class="pin-profile-chip">
            ${renderAppIcon(profile.icon, profile.color, 20)}
            <span class="name">${esc(profile.appExe === '*' ? 'All Apps' : profile.appExe)}</span>
          </span>
          <span class="pin-device-tag ${rule.enabled ? devClass : 'is-paused'}">${esc(rule.enabled ? devLabel : 'Paused')}</span>
        </div>
      </footer>
    </article>`;
}

function renderBoardView() {
  const rules = getFilteredRules();
  const activeCount = state.config.rules.filter((r) => r.enabled).length;
  const intCount = state.devices.filter((d) => d.kind === 'internal').length;
  const extCount = state.devices.filter((d) => d.kind === 'external').length;

  const summary = `
    <div class="board-summary-strip">
      <div class="summary-stats">
        <span><strong>${activeCount}</strong>/${state.config.rules.length} active pins</span>
        <span><strong>${state.config.profiles.length}</strong> app boards</span>
        <span><strong>${intCount}</strong> internal · <strong>${extCount}</strong> external devices</span>
        <span><strong>${state.totalRemapped}</strong> remapped · <strong>${state.totalBlocked}</strong> blocked</span>
      </div>
      <span class="summary-tip">Hover any pin to toggle · Click to edit · Target: <strong>${state.config.settings.targetMode === 'foreground' ? 'Focused window' : 'Window under cursor'}</strong></span>
    </div>`;

  if (rules.length === 0) {
    return `${summary}
      <div class="empty-state">
        <h2>No rule pins match this filter</h2>
        <p>Try clearing your search or create a brand-new mouse signal pin.</p>
        <button type="button" class="btn-pin-red" id="emptyNewPinBtn">Create Rule Pin</button>
      </div>`;
  }

  const cards = rules.map(renderRulePinCard);
  if (!state.search && state.activeChip === 'all') {
    cards.splice(Math.min(2, cards.length), 0, renderLivePinCard());
  }

  return `${summary}<section class="masonry-grid" aria-label="Mouse rule pins">${cards.join('')}</section>`;
}

function renderAppsView() {
  const boards = state.config.profiles.map((p) => {
    const pRules = state.config.rules.filter((r) => r.profileId === p.id);
    const active = pRules.filter((r) => r.enabled).length;
    return `
      <div class="board-card" role="button" tabindex="0" data-open-board="${esc(p.id)}">
        ${renderBoardCollage(p, pRules)}
        <div class="board-card-meta">
          <div style="display:flex;align-items:center;gap:10px;min-inline-size:0">
            ${renderAppIcon(p.icon, p.color, 34)}
            <div style="min-inline-size:0">
              <h2>${esc(p.name)}</h2>
              <p>${esc(p.appExe === '*' ? 'Global fallback' : p.appExe)} · ${pRules.length} pins (${active} active)</p>
            </div>
          </div>
          ${p.id !== 'global' ? `<button type="button" class="btn-ghost-danger btn-sm" data-delete-profile="${esc(p.id)}" title="Delete board">Delete</button>` : ''}
        </div>
      </div>`;
  }).join('');

  return `
    <div class="section-header">
      <div>
        <h1>App Boards</h1>
        <p>Make your mouse behave differently inside Chrome, VS Code, File Explorer, or any Windows app.</p>
      </div>
      <button type="button" class="btn-pin-red" id="openNewBoardBtn">+ New App Board</button>
    </div>
    <section class="boards-grid">${boards}</section>`;
}

function renderDevicesView() {
  const list = state.devices.length === 0
    ? `<div class="empty-state"><h2>No raw mouse devices reported yet</h2><p>Ensure PinMouse native engine is running and click Rescan Devices.</p><button type="button" class="btn-pin-red" id="rescanDevicesBtnEmpty">Rescan Devices</button></div>`
    : `<section class="devices-grid">${state.devices.map((d) => {
        const isInt = d.kind === 'internal';
        const pulsing = Boolean(state.pulsingDevices[d.id]);
        return `
          <article class="device-card ${pulsing ? 'is-pulsing' : ''}" data-device-card="${esc(d.id)}">
            <div class="device-card-hero">
              ${renderDeviceIllustration(isInt ? 'internal' : 'external', isInt ? '#7C3AED' : '#0284C7')}
              <span class="device-kind-badge ${isInt ? 'is-internal' : 'is-external'}">${esc(d.kind)}</span>
            </div>
            <div>
              <h2>${esc(d.displayName || d.name)}</h2>
              <p class="device-sub">${esc(d.id)}</p>
            </div>
            <div class="device-specs">
              <span class="device-spec-pill">${esc(d.connection || 'HID')}</span>
              <span class="device-spec-pill">${esc(d.vendor || 'Generic')}</span>
              <span class="device-spec-pill">${d.buttons || 3} buttons</span>
              ${d.hasHWheel ? `<span class="device-spec-pill">H-Wheel</span>` : ''}
              <span class="device-spec-pill">Confidence: ${esc(d.confidence || 'high')}</span>
            </div>
            <div class="device-controls">
              <label class="field">
                <span>Custom label</span>
                <input type="text" data-dev-alias="${esc(d.id)}" value="${esc(d.alias || '')}" placeholder="${esc(d.name)}">
              </label>
              <label class="field">
                <span>Classify as</span>
                <select data-dev-override="${esc(d.id)}">
                  <option value="" ${!d.kindOverride ? 'selected' : ''}>Auto (${esc(d.detectedKind)})</option>
                  <option value="internal" ${d.kindOverride === 'internal' ? 'selected' : ''}>Internal (Touchpad)</option>
                  <option value="external" ${d.kindOverride === 'external' ? 'selected' : ''}>External (Mouse)</option>
                </select>
              </label>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:4px;border-top:1px solid var(--border)">
              <label class="switch-row">
                <input type="checkbox" data-dev-enabled="${esc(d.id)}" ${d.disabled ? '' : 'checked'}>
                <span class="switch-ui" aria-hidden="true"></span>
                <span class="switch-label">${d.disabled ? 'Remapping Muted' : 'Remapping Active'}</span>
              </label>
              <button type="button" class="btn-soft btn-sm" data-save-dev="${esc(d.id)}">Save</button>
            </div>
          </article>`;
      }).join('')}</section>`;

  return `
    <div class="section-header">
      <div>
        <h1>Connected Pointer Devices</h1>
        <p>Automatically walks the full Windows PnP bus tree so internal GlidePoint / I2C / ACPI touchpads stay distinct from USB & Bluetooth mice.</p>
      </div>
      <button type="button" class="btn-soft" id="rescanDevicesBtn">Rescan Devices</button>
    </div>
    ${list}
    <div class="panel-card" style="margin-top:20px">
      <h3 style="margin:0 0 6px;font-size:15px">How Internal vs External works</h3>
      <p style="margin:0;color:var(--ink-2);font-size:13px">
        PinMouse combines Windows Raw Input (<code>WM_INPUT</code>) with a low-level hook (<code>WH_MOUSE_LL</code>) to attribute every click and scroll to its originating device.
        If a wireless dongle or OEM touchpad ever reports ambiguously, use the <strong>Classify as</strong> override above.
      </p>
    </div>`;
}

function renderLiveView() {
  const paused = Boolean(state.config.settings.feedPaused);
  const rows = state.recentSignals.map((s) => `
    <tr>
      <td><code>${esc(s.wallTime || '')}</code></td>
      <td><strong>${esc(TRIGGER_LABELS[s.signal] || s.signal)}</strong></td>
      <td><code>${esc(s.app || '—')}</code></td>
      <td>${esc(s.deviceKind === 'internal' ? 'Internal' : (s.deviceKind === 'external' ? 'External' : 'Auto'))} <span style="color:var(--ink-3)">${esc((s.deviceName || '').slice(0, 22))}</span></td>
      <td><span class="outcome-badge is-${esc(s.outcome)}">${esc(s.outcome.replace('_', ' '))}</span></td>
      <td>${esc(s.action || s.ruleTitle || '—')}</td>
    </tr>
  `).join('');

  return `
    <div class="section-header">
      <div>
        <h1>Live Signal Monitor</h1>
        <p>Inspect every mouse click and wheel signal in real time across your internal touchpad and external mice.</p>
      </div>
      <div style="display:flex;gap:8px">
        <button type="button" class="btn-soft" id="liveViewPauseBtn">${paused ? 'Resume Feed' : 'Pause Feed'}</button>
        <button type="button" class="btn-ghost" id="liveViewClearBtn">Clear Log</button>
      </div>
    </div>
    <div class="live-layout">
      <div class="panel-card">
        <div class="live-pin-mouse" id="liveViewMouseWrap">
          ${renderInteractiveMouse({ interactive: false, activeSignals: state.liveActiveZones })}
        </div>
        <div class="live-pin-readout" style="margin-top:12px">
          <div class="row"><span>Cursor coords</span><strong id="lvCoords">${state.liveMove.x}, ${state.liveMove.y}</strong></div>
          <div class="row"><span>Target app</span><strong id="lvApp">${esc(state.liveMove.app || '—')}</strong></div>
          <div class="row"><span>Active device</span><strong id="lvDev">${esc(state.liveMove.deviceKind || '—')}</strong></div>
        </div>
        <div class="sandbox-box" id="sandboxBox" tabindex="0">
          <strong>Click or Scroll Here</strong><br>
          Try left, right, middle, side buttons, or wheel.<br>
          <span style="font-size:12px;color:var(--ink-3)">Note: Self-protection keeps clicks working inside PinMouse Studio.</span>
        </div>
      </div>

      <div class="panel-card signal-table-wrap">
        <table class="signal-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Signal</th>
              <th>App</th>
              <th>Device</th>
              <th>Outcome</th>
              <th>Output</th>
            </tr>
          </thead>
          <tbody id="liveSignalTbody">
            ${rows || `<tr><td colspan="6" style="text-align:center;color:var(--ink-3);padding:36px">Click or scroll anywhere to see live signals stream in…</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderPacksView() {
  return `
    <div class="section-header">
      <div>
        <h1>Curated Rule Packs</h1>
        <p>One-click inspiration boards to supercharge Chrome, VS Code, and your laptop touchpad.</p>
      </div>
    </div>
    <section class="packs-grid">
      ${CURATED_PACKS.map((pk) => `
        <article class="pack-card">
          <div class="pack-banner" style="background:linear-gradient(145deg, ${esc(pk.color)} 0%, #16181f 150%)">
            <span class="pack-badge">${esc(pk.badge)}</span>
            <h2>${esc(pk.title)}</h2>
            <p>${esc(pk.subtitle)}</p>
          </div>
          <div class="pack-rules-list">
            ${pk.rules.map((r) => `
              <div class="pack-rule-item">
                <span>${esc(formatTriggerLine(r))}</span>
                <strong>${esc(formatActionBadge(r.action))}</strong>
              </div>`).join('')}
          </div>
          <div class="pack-footer">
            <button type="button" class="btn-pin-red btn-sm" data-install-pack="${esc(pk.id)}">Pin Pack to Board</button>
          </div>
        </article>`).join('')}
    </section>`;
}

function renderSettingsView() {
  const s = state.config.settings;
  return `
    <div class="section-header">
      <div>
        <h1>Safety & Settings</h1>
        <p>Configure app detection, Left Click guardrails, global emergency pause, and appearance.</p>
      </div>
    </div>
    <div class="settings-grid">
      <div class="panel-card">
        <h2 style="margin:0 0 8px;font-size:17px">Engine & Safety Guardrails</h2>
        <div class="setting-row">
          <div>
            <h3>Master Remapping</h3>
            <p>Turn all mouse signal modifications ON or OFF globally.</p>
          </div>
          <label class="switch-row">
            <input type="checkbox" id="setEnabled" ${s.enabled ? 'checked' : ''}>
            <span class="switch-ui"></span>
          </label>
        </div>
        <div class="setting-row">
          <div>
            <h3>Self-Protection (Recommended)</h3>
            <p>Bypass remaps inside PinMouse Studio so remapping Left Click can never lock you out.</p>
          </div>
          <label class="switch-row">
            <input type="checkbox" id="setSelfProtect" ${s.selfProtect !== false ? 'checked' : ''}>
            <span class="switch-ui"></span>
          </label>
        </div>
        <div class="setting-row">
          <div>
            <h3>Strict Device Matching</h3>
            <p>Only fire Internal/External rules when Windows positively attributes the device handle.</p>
          </div>
          <label class="switch-row">
            <input type="checkbox" id="setStrictDev" ${s.strictDeviceMatch ? 'checked' : ''}>
            <span class="switch-ui"></span>
          </label>
        </div>
        <div class="setting-row">
          <div>
            <h3>App Detection Mode</h3>
            <p>Choose whether rules inspect the window directly under your cursor or the focused window.</p>
          </div>
          <select id="setTargetMode" style="max-inline-size:165px;border-radius:12px;padding:7px 10px;border:1.5px solid var(--border-strong);background:var(--surface)">
            <option value="cursor" ${s.targetMode !== 'foreground' ? 'selected' : ''}>Window Under Cursor</option>
            <option value="foreground" ${s.targetMode === 'foreground' ? 'selected' : ''}>Focused Window</option>
          </select>
        </div>
        <div class="setting-row">
          <div>
            <h3>Global Emergency Hotkey</h3>
            <p>Instantly toggles remapping even if Left Click is completely disabled.</p>
          </div>
          <code style="font-weight:700;padding:6px 10px;border-radius:10px;background:var(--surface-pill)">${esc(state.status.hotkey || s.emergencyHotkey)}</code>
        </div>
      </div>

      <div class="panel-card">
        <h2 style="margin:0 0 8px;font-size:17px">Appearance & Backup</h2>
        <div class="setting-row">
          <div>
            <h3>Color Theme</h3>
            <p>Follow Windows or pin Light / Dark mode.</p>
          </div>
          <div class="theme-segmented" role="group" aria-label="Color theme">
            <button type="button" data-theme="system" class="${(s.theme || 'system') === 'system' ? 'is-active' : ''}">System</button>
            <button type="button" data-theme="light" class="${s.theme === 'light' ? 'is-active' : ''}">Light</button>
            <button type="button" data-theme="dark" class="${s.theme === 'dark' ? 'is-active' : ''}">Dark</button>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <h3>Live Cursor Telemetry</h3>
            <p>Stream pointer coordinates to the Live Visualizer pin (~8Hz throttled).</p>
          </div>
          <label class="switch-row">
            <input type="checkbox" id="setCaptureMove" ${s.captureMove !== false ? 'checked' : ''}>
            <span class="switch-ui"></span>
          </label>
        </div>
        <div class="setting-row">
          <div>
            <h3>Export / Import Config</h3>
            <p>Save or restore all your app boards, pins, and device aliases as JSON.</p>
          </div>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn-soft btn-sm" id="exportCfgBtn">Export</button>
            <label class="btn-soft btn-sm" style="cursor:pointer">
              Import
              <input type="file" id="importCfgInput" accept="application/json" hidden>
            </label>
          </div>
        </div>
        <div class="setting-row">
          <div>
            <h3>Windows Admin (UIPI) Note</h3>
            <p>To remap clicks inside apps running as Administrator, launch PinMouse as Administrator too.</p>
          </div>
        </div>
      </div>
    </div>`;
}

function render(withTransition = false) {
  updateHeaderStatus();
  renderFilterChips();

  const doRender = () => {
    const container = $('#viewContainer');
    if (state.view === 'board') container.innerHTML = renderBoardView();
    else if (state.view === 'apps') container.innerHTML = renderAppsView();
    else if (state.view === 'devices') container.innerHTML = renderDevicesView();
    else if (state.view === 'live') container.innerHTML = renderLiveView();
    else if (state.view === 'packs') container.innerHTML = renderPacksView();
    else if (state.view === 'settings') container.innerHTML = renderSettingsView();
    bindViewEvents();
  };

  if (withTransition && document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.startViewTransition(doRender);
  } else {
    doRender();
  }
}

/* =====================================================================
 * Dynamic Action Input Slot Inside Pin Editor
 * ===================================================================== */
function renderActionValueSlot(type, value = '', steps = 3) {
  const slot = $('#actionValueSlot');
  if (type === 'pass' || type === 'block') {
    slot.innerHTML = `<div class="editor-safety-note" style="display:block;background:${type === 'block' ? 'var(--pin-red-soft)' : 'var(--surface-2)'};color:${type === 'block' ? 'var(--pin-red)' : 'var(--ink-2)'}">${type === 'block' ? 'Original signal will be silently suppressed.' : 'Original mouse signal passes through untouched.'}</div>`;
    return;
  }
  if (type === 'keys') {
    slot.innerHTML = `
      <label class="field">
        <span>Keyboard shortcut to send</span>
        <div class="recorder-box">
          <input type="text" id="actionValueInput" value="${esc(value || 'Ctrl+Tab')}" placeholder="e.g., Ctrl+Shift+T" required>
          <button type="button" class="recorder-btn" id="recordKeyBtn">Record</button>
        </div>
      </label>`;
    $('#recordKeyBtn').addEventListener('click', toggleKeyRecorder);
    return;
  }
  if (type === 'mouse_click') {
    slot.innerHTML = `
      <label class="field">
        <span>Mouse button output</span>
        <select id="actionValueInput">
          ${MOUSE_TARGET_OPTIONS.map((o) => `<option value="${o.value}" ${o.value === value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
        </select>
      </label>`;
    return;
  }
  if (type === 'scroll') {
    slot.innerHTML = `
      <div class="field-grid-2">
        <label class="field">
          <span>Scroll direction</span>
          <select id="actionValueInput">
            ${SCROLL_TARGET_OPTIONS.map((o) => `<option value="${o.value}" ${o.value === value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>Scroll lines / ticks</span>
          <input type="number" id="actionStepsInput" min="1" max="20" value="${Number(steps || 3)}">
        </label>
      </div>`;
    return;
  }
  if (type === 'media') {
    slot.innerHTML = `
      <label class="field">
        <span>Media control</span>
        <select id="actionValueInput">
          ${MEDIA_OPTIONS.map((o) => `<option value="${o.value}" ${o.value === value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
        </select>
      </label>`;
    return;
  }
  if (type === 'system') {
    slot.innerHTML = `
      <label class="field">
        <span>Windows action</span>
        <select id="actionValueInput">
          ${SYSTEM_OPTIONS.map((o) => `<option value="${o.value}" ${o.value === value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
        </select>
      </label>`;
    return;
  }
  if (type === 'text') {
    slot.innerHTML = `
      <label class="field">
        <span>Text snippet to type</span>
        <input type="text" id="actionValueInput" value="${esc(value)}" placeholder="Typed automatically using Unicode SendInput" required>
      </label>`;
    return;
  }
  if (type === 'open_url') {
    slot.innerHTML = `
      <label class="field">
        <span>URL to open (https:// or http://)</span>
        <input type="url" id="actionValueInput" value="${esc(value)}" placeholder="https://github.com" required>
      </label>`;
    return;
  }
  if (type === 'launch_app') {
    slot.innerHTML = `
      <label class="field">
        <span>Application path (.exe)</span>
        <input type="text" id="actionValueInput" value="${esc(value)}" placeholder="notepad.exe or full path" required>
      </label>`;
    return;
  }
  slot.innerHTML = `<div class="field"><span>Action value</span><input type="text" id="actionValueInput" value="${esc(value)}"></div>`;
}

function toggleKeyRecorder() {
  state.recordingKey = !state.recordingKey;
  const btn = $('#recordKeyBtn');
  if (!btn) return;
  btn.classList.toggle('is-recording', state.recordingKey);
  btn.textContent = state.recordingKey ? 'Press keys…' : 'Record';
  if (state.recordingKey) {
    $('#actionValueInput').focus();
  }
}

document.addEventListener('keydown', (e) => {
  if (!state.recordingKey) return;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  const parts = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Win');

  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key === 'ArrowUp') key = 'Up';
  else if (key === 'ArrowDown') key = 'Down';
  else if (key === 'ArrowLeft') key = 'Left';
  else if (key === 'ArrowRight') key = 'Right';
  else if (key === 'Escape') key = 'Esc';
  else if (key.length === 1) key = key.toUpperCase();

  parts.push(key);
  const input = $('#actionValueInput');
  if (input) input.value = parts.join('+');
  state.recordingKey = false;
  const btn = $('#recordKeyBtn');
  if (btn) { btn.classList.remove('is-recording'); btn.textContent = 'Record'; }
}, true);

/* =====================================================================
 * Pin Editor Dialog
 * ===================================================================== */
function updateEditorVisual() {
  $('#editorMouseWrap').innerHTML = renderInteractiveMouse({
    selectedTrigger: state.editorTrigger,
    interactive: true
  });
  $('#editorMouseWrap').querySelectorAll('[data-pick-trigger]').forEach((el) => {
    const pick = () => {
      state.editorTrigger = el.dataset.pickTrigger;
      $('#ruleTrigger').value = state.editorTrigger;
      updateEditorVisual();
    };
    el.addEventListener('click', pick);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
    });
  });

  const prof = getProfile($('#ruleProfile').value);
  $('#editorAppBadge').textContent = prof.name;
  $('#editorDeviceBadge').textContent = getDeviceLabel($('#ruleDevice').value);

  const isGlobalLeft =
    state.editorTrigger === 'left_click' &&
    prof.appExe === '*' &&
    document.querySelectorAll('#ruleModifiers input:checked').length === 0;
  $('#editorLeftWarn').hidden = !isGlobalLeft;
  $('#editorHotkeyKbd').textContent = state.status.hotkey || state.config.settings.emergencyHotkey;
}

function openPinEditor(rule = null) {
  state.editingRuleId = rule ? rule.id : null;
  $('#pinDialogTitle').textContent = rule ? 'Edit Rule Pin' : 'Create Rule Pin';
  $('#ruleDeleteBtn').hidden = !rule;
  $('#ruleDuplicateBtn').hidden = !rule;
  $('#ruleSimulateBtn').hidden = !rule;

  $('#ruleProfile').innerHTML = state.config.profiles.map((p) =>
    `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.appExe)})</option>`
  ).join('');

  $('#ruleDevice').innerHTML = [
    `<option value="all">All Devices (Internal + External)</option>`,
    `<option value="internal">Internal Touchpad / Trackpad Only</option>`,
    `<option value="external">External USB / Bluetooth Mouse Only</option>`,
    ...state.devices.map((d) => `<option value="${esc(d.id)}">${esc(d.displayName || d.name)} (${esc(d.kind)})</option>`)
  ].join('');

  $('#ruleTrigger').innerHTML = Object.entries(TRIGGER_LABELS).map(([k, v]) =>
    `<option value="${k}">${esc(v)}</option>`
  ).join('');

  $('#ruleActionType').innerHTML = Object.entries(ACTION_LABELS)
    .filter(([k]) => k !== 'macro')
    .map(([k, v]) => `<option value="${k}">${esc(v)}</option>`)
    .join('');

  const defaultProfile = !['all', 'active', 'internal', 'external', 'left'].includes(state.activeChip)
    ? state.activeChip
    : 'global';

  const r = rule || {
    title: '',
    note: '',
    profileId: defaultProfile,
    deviceScope: state.activeChip === 'internal' ? 'internal' : (state.activeChip === 'external' ? 'external' : 'all'),
    trigger: 'x1_click',
    modifiers: [],
    titleMatch: '',
    priority: defaultProfile === 'global' ? 2 : 10,
    enabled: true,
    action: { type: 'keys', value: 'Ctrl+Shift+T', steps: 3 },
    artStyle: 'poster',
    aspect: 'medium'
  };

  $('#ruleTitle').value = r.title;
  $('#ruleNote').value = r.note || '';
  $('#ruleProfile').value = r.profileId || 'global';
  $('#ruleDevice').value = r.deviceScope || 'all';
  $('#ruleTrigger').value = r.trigger;
  $('#rulePriority').value = r.priority ?? 10;
  $('#ruleTitleMatch').value = r.titleMatch || '';
  $('#ruleEnabled').checked = r.enabled !== false;
  $('#ruleArtStyle').value = r.artStyle || 'poster';
  $('#ruleAspect').value = r.aspect || 'medium';
  $('#ruleActionType').value = r.action?.type || 'keys';
  state.editorTrigger = r.trigger;

  const mods = new Set(r.modifiers || []);
  document.querySelectorAll('#ruleModifiers input').forEach((cb) => {
    cb.checked = mods.has(cb.value);
  });

  renderActionValueSlot(r.action?.type || 'keys', r.action?.value || '', r.action?.steps || 3);
  updateEditorVisual();
  $('#pinDialog').showModal();
}

async function openConfirmDialog(title, body) {
  const dlg = $('#confirmDialog');
  $('#confirmDialogTitle').textContent = title;
  $('#confirmDialogBody').textContent = body;
  dlg.returnValue = '';
  dlg.showModal();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => {
      const ok = dlg.returnValue === 'confirm';
      dlg.returnValue = '';
      resolve(ok);
    }, { once: true });
  });
}

async function openNewBoardDialog() {
  $('#appNameInput').value = '';
  $('#appExeInput').value = '';
  $('#appDescInput').value = '';
  $('#appColorInput').value = '#7C3AED';
  renderRunningAppsPicker();
  api('/api/apps/running').then((d) => {
    if (Array.isArray(d.apps)) state.runningApps = d.apps;
    renderRunningAppsPicker();
  }).catch(() => {});
  $('#appDialog').showModal();
}

function renderRunningAppsPicker() {
  const box = $('#runningAppsPicker');
  if (!state.runningApps.length) {
    box.innerHTML = `<span style="font-size:12px;color:var(--ink-3)">No open apps returned yet. Click Refresh or enter an .exe name below.</span>`;
    return;
  }
  box.innerHTML = state.runningApps.map((a) => `
    <button type="button" class="running-app-chip" data-pick-exe="${esc(a.exe)}" data-pick-title="${esc(a.title)}">
      ${esc(a.exe)}
    </button>
  `).join('');
  box.querySelectorAll('[data-pick-exe]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const exe = btn.dataset.pickExe;
      $('#appExeInput').value = exe;
      const pretty = exe.replace(/\.exe$/i, '').replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      $('#appNameInput').value = pretty;
    });
  });
}

/* =====================================================================
 * Event Wiring
 * ===================================================================== */
function bindViewEvents() {
  $('#emptyNewPinBtn')?.addEventListener('click', () => openPinEditor(null));
  $('#openNewBoardBtn')?.addEventListener('click', openNewBoardDialog);
  $('#rescanDevicesBtn')?.addEventListener('click', async () => {
    await api('/api/engine/rescan', 'POST');
    showToast('Rescanning connected mice & touchpads…');
  });
  $('#rescanDevicesBtnEmpty')?.addEventListener('click', async () => {
    await api('/api/engine/rescan', 'POST');
    showToast('Rescanning devices…');
  });

  $('#livePinToggleBtn')?.addEventListener('click', async () => {
    const next = !state.config.settings.feedPaused;
    const res = await api('/api/settings', 'PATCH', { feedPaused: next });
    state.config = res.config;
    render();
  });

  $('#liveViewPauseBtn')?.addEventListener('click', async () => {
    const next = !state.config.settings.feedPaused;
    const res = await api('/api/settings', 'PATCH', { feedPaused: next });
    state.config = res.config;
    render();
  });

  $('#liveViewClearBtn')?.addEventListener('click', () => {
    state.recentSignals = [];
    render();
  });

  /* Rule pin actions */
  document.querySelectorAll('[data-edit-rule]').forEach((el) => {
    el.addEventListener('click', () => {
      const rule = state.config.rules.find((r) => r.id === el.dataset.editRule);
      if (rule) openPinEditor(rule);
    });
  });

  document.querySelectorAll('[data-toggle-rule]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const rule = state.config.rules.find((r) => r.id === btn.dataset.toggleRule);
      if (!rule) return;
      const res = await api(`/api/rules/${encodeURIComponent(rule.id)}`, 'PATCH', { enabled: !rule.enabled });
      state.config = res.config;
      showToast(`${rule.title} ${!rule.enabled ? 'activated' : 'paused'}`);
      render(true);
    });
  });

  document.querySelectorAll('[data-dup-rule]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const res = await api(`/api/rules/${encodeURIComponent(btn.dataset.dupRule)}/duplicate`, 'POST', {});
      state.config = res.config;
      showToast('Duplicated pin to board');
      render(true);
    });
  });

  document.querySelectorAll('[data-sim-rule]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await api('/api/engine/simulate', 'POST', { ruleId: btn.dataset.simRule });
      showToast('Simulated signal preview fired');
    });
  });

  /* App Boards */
  document.querySelectorAll('[data-open-board]').forEach((el) => {
    const go = () => {
      state.activeChip = el.dataset.openBoard;
      state.view = 'board';
      render(true);
    };
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-delete-profile]')) return;
      go();
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
    });
  });

  document.querySelectorAll('[data-delete-profile]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const p = state.config.profiles.find((x) => x.id === btn.dataset.deleteProfile);
      if (!p) return;
      const ok = await openConfirmDialog(`Delete "${p.name}" board?`, `This also removes rules pinned only to ${p.name}.`);
      if (!ok) return;
      const res = await api(`/api/profiles/${encodeURIComponent(p.id)}`, 'DELETE');
      state.config = res.config;
      if (state.activeChip === p.id) state.activeChip = 'all';
      showToast(`Deleted ${p.name} board`);
      render(true);
    });
  });

  /* Devices save */
  document.querySelectorAll('[data-save-dev]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.saveDev;
      const alias = document.querySelector(`[data-dev-alias="${CSS.escape(id)}"]`)?.value || '';
      const kindOverride = document.querySelector(`[data-dev-override="${CSS.escape(id)}"]`)?.value || '';
      const enabled = document.querySelector(`[data-dev-enabled="${CSS.escape(id)}"]`)?.checked ?? true;
      const res = await api(`/api/devices/${encodeURIComponent(id)}`, 'PATCH', {
        alias, kindOverride, disabled: !enabled
      });
      state.devices = res.devices;
      state.config = res.config;
      showToast('Device settings saved');
      render();
    });
  });

  document.querySelectorAll('[data-dev-enabled]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const id = cb.dataset.devEnabled;
      const res = await api(`/api/devices/${encodeURIComponent(id)}`, 'PATCH', { disabled: !cb.checked });
      state.devices = res.devices;
      state.config = res.config;
      showToast(cb.checked ? 'Device remapping active' : 'Device remapping muted');
      render();
    });
  });

  /* Curated Packs */
  document.querySelectorAll('[data-install-pack]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pk = CURATED_PACKS.find((x) => x.id === btn.dataset.installPack);
      if (!pk) return;
      const res = await api('/api/presets/apply', 'POST', { rules: pk.rules });
      state.config = res.config;
      showToast(res.added > 0 ? `Added ${res.added} pins from ${pk.title}!` : 'All pins from this pack are already on your board.');
      state.view = 'board';
      render(true);
    });
  });

  /* Settings */
  $('#setEnabled')?.addEventListener('change', async (e) => {
    const res = await api('/api/settings', 'PATCH', { enabled: e.target.checked });
    state.config = res.config;
    showToast(e.target.checked ? 'Mouse remapping active' : 'Mouse remapping paused');
    updateHeaderStatus();
  });
  $('#setSelfProtect')?.addEventListener('change', async (e) => {
    const res = await api('/api/settings', 'PATCH', { selfProtect: e.target.checked });
    state.config = res.config;
    showToast(e.target.checked ? 'Self-protection enabled' : 'Self-protection disabled');
  });
  $('#setStrictDev')?.addEventListener('change', async (e) => {
    const res = await api('/api/settings', 'PATCH', { strictDeviceMatch: e.target.checked });
    state.config = res.config;
  });
  $('#setTargetMode')?.addEventListener('change', async (e) => {
    const res = await api('/api/settings', 'PATCH', { targetMode: e.target.value });
    state.config = res.config;
    showToast(`Targeting ${e.target.value === 'foreground' ? 'focused window' : 'window under cursor'}`);
  });
  $('#setCaptureMove')?.addEventListener('change', async (e) => {
    const res = await api('/api/settings', 'PATCH', { captureMove: e.target.checked });
    state.config = res.config;
  });
  document.querySelectorAll('[data-theme]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const theme = btn.dataset.theme;
      applyTheme(theme);
      const res = await api('/api/settings', 'PATCH', { theme });
      state.config = res.config;
      render();
    });
  });
  $('#exportCfgBtn')?.addEventListener('click', async () => {
    const data = await api('/api/config/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pinmouse-config.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Exported pinmouse-config.json');
  });
  $('#importCfgInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const res = await api('/api/config/import', 'POST', parsed);
      state.config = res.config;
      showToast('Configuration imported!');
      render(true);
    } catch (err) {
      showToast(`Import failed: ${err.message}`);
    }
  });
}

function wireGlobalControls() {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.nav;
      render(true);
    });
  });

  $('#newPinBtn').addEventListener('click', () => openPinEditor(null));
  $('#railCreateBtn').addEventListener('click', () => openPinEditor(null));

  $('#engineToggleBtn').addEventListener('click', async () => {
    const res = await api('/api/engine/toggle', 'POST');
    state.config.settings.enabled = res.enabled;
    state.status.enabled = res.enabled;
    updateHeaderStatus();
    showToast(res.enabled ? 'Mouse remapping resumed' : 'Mouse remapping paused');
  });

  $('#hotkeyHintBtn').addEventListener('click', () => {
    showToast(`Emergency Pause: press ${state.status.hotkey || 'Ctrl+Alt+Shift+P'} anytime from any app.`);
  });

  $('#filterChips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-chip]');
    if (!chip) return;
    state.activeChip = chip.dataset.chip;
    render(true);
  });

  const searchInput = $('#searchInput');
  const clearBtn = $('#searchClearBtn');
  searchInput.addEventListener('input', () => {
    state.search = searchInput.value;
    clearBtn.hidden = !state.search;
    if (state.view !== 'board') state.view = 'board';
    render(false);
  });
  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    state.search = '';
    clearBtn.hidden = true;
    render(true);
    searchInput.focus();
  });

  /* Pin Editor events */
  $('#pinDialogClose').addEventListener('click', () => closeTopLayer($('#pinDialog')));
  $('#ruleCancelBtn').addEventListener('click', () => closeTopLayer($('#pinDialog')));
  $('#ruleTrigger').addEventListener('change', (e) => {
    state.editorTrigger = e.target.value;
    updateEditorVisual();
  });
  $('#ruleProfile').addEventListener('change', updateEditorVisual);
  $('#ruleDevice').addEventListener('change', updateEditorVisual);
  $('#ruleModifiers').addEventListener('change', updateEditorVisual);
  $('#ruleActionType').addEventListener('change', (e) => {
    renderActionValueSlot(e.target.value, '', 3);
  });

  $('#pinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const prof = getProfile($('#ruleProfile').value);
    const actionType = $('#ruleActionType').value;
    const actionValue = $('#actionValueInput')?.value ?? '';
    const actionSteps = Number($('#actionStepsInput')?.value || 3);
    const modifiers = [...document.querySelectorAll('#ruleModifiers input:checked')].map((cb) => cb.value);

    const payload = {
      title: $('#ruleTitle').value.trim(),
      note: $('#ruleNote').value.trim(),
      profileId: prof.id,
      appExe: prof.appExe,
      deviceScope: $('#ruleDevice').value,
      trigger: $('#ruleTrigger').value,
      modifiers,
      titleMatch: $('#ruleTitleMatch').value.trim(),
      priority: Number($('#rulePriority').value || 0),
      enabled: $('#ruleEnabled').checked,
      artStyle: $('#ruleArtStyle').value,
      aspect: $('#ruleAspect').value,
      action: { type: actionType, value: actionValue, steps: actionSteps }
    };

    try {
      const res = state.editingRuleId
        ? await api(`/api/rules/${encodeURIComponent(state.editingRuleId)}`, 'PATCH', payload)
        : await api('/api/rules', 'POST', payload);
      state.config = res.config;
      await closeTopLayer($('#pinDialog'));
      showToast(state.editingRuleId ? 'Pin updated' : `Saved pin to ${prof.name} board`);
      render(true);
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  });

  $('#ruleDeleteBtn').addEventListener('click', async () => {
    if (!state.editingRuleId) return;
    const ok = await openConfirmDialog('Delete this rule pin?', 'This immediately stops intercepting that signal.');
    if (!ok) return;
    const res = await api(`/api/rules/${encodeURIComponent(state.editingRuleId)}`, 'DELETE');
    state.config = res.config;
    await closeTopLayer($('#pinDialog'));
    showToast('Rule pin deleted');
    render(true);
  });

  $('#ruleDuplicateBtn').addEventListener('click', async () => {
    if (!state.editingRuleId) return;
    const res = await api(`/api/rules/${encodeURIComponent(state.editingRuleId)}/duplicate`, 'POST', {});
    state.config = res.config;
    await closeTopLayer($('#pinDialog'));
    showToast('Duplicated pin');
    render(true);
  });

  $('#ruleSimulateBtn').addEventListener('click', async () => {
    if (!state.editingRuleId) return;
    await api('/api/engine/simulate', 'POST', { ruleId: state.editingRuleId });
    showToast('Simulated signal preview fired');
  });

  /* App Board Dialog events */
  $('#appDialogClose').addEventListener('click', () => closeTopLayer($('#appDialog')));
  $('#appCancelBtn').addEventListener('click', () => closeTopLayer($('#appDialog')));
  $('#refreshAppsBtn').addEventListener('click', async () => {
    const res = await api('/api/apps/running');
    state.runningApps = res.apps || [];
    renderRunningAppsPicker();
  });
  $('#browseExeBtn').addEventListener('click', async () => {
    const res = await api('/api/system/pick-exe', 'POST');
    if (!res.cancelled && res.exe) {
      $('#appExeInput').value = res.exe;
      if (!$('#appNameInput').value.trim()) {
        $('#appNameInput').value = res.exe.replace(/\.exe$/i, '').replace(/\b\w/g, (c) => c.toUpperCase());
      }
    }
  });
  $('#appForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/profiles', 'POST', {
        name: $('#appNameInput').value.trim(),
        appExe: $('#appExeInput').value.trim(),
        color: $('#appColorInput').value,
        icon: $('#appIconInput').value,
        description: $('#appDescInput').value.trim()
      });
      state.config = res.config;
      await closeTopLayer($('#appDialog'));
      showToast(`Created ${res.profile.name} board`);
      render(true);
    } catch (err) {
      showToast(`Error: ${err.message}`);
    }
  });
}

/* =====================================================================
 * Real-Time SSE Stream
 * ===================================================================== */
function pulseLiveZone(signal) {
  state.liveActiveZones[signal] = true;
  const wrap1 = $('#livePinMouseSvg');
  if (wrap1) wrap1.innerHTML = renderInteractiveMouse({ interactive: false, activeSignals: state.liveActiveZones });
  const wrap2 = $('#liveViewMouseWrap');
  if (wrap2) wrap2.innerHTML = renderInteractiveMouse({ interactive: false, activeSignals: state.liveActiveZones });

  setTimeout(() => {
    delete state.liveActiveZones[signal];
    const w1 = $('#livePinMouseSvg');
    if (w1) w1.innerHTML = renderInteractiveMouse({ interactive: false, activeSignals: state.liveActiveZones });
    const w2 = $('#liveViewMouseWrap');
    if (w2) w2.innerHTML = renderInteractiveMouse({ interactive: false, activeSignals: state.liveActiveZones });
  }, 260);
}

function pulseDeviceCard(deviceId) {
  if (!deviceId) return;
  state.pulsingDevices[deviceId] = true;
  const el = document.querySelector(`[data-device-card="${CSS.escape(deviceId)}"]`);
  if (el) el.classList.add('is-pulsing');
  setTimeout(() => {
    delete state.pulsingDevices[deviceId];
    const el2 = document.querySelector(`[data-device-card="${CSS.escape(deviceId)}"]`);
    if (el2) el2.classList.remove('is-pulsing');
  }, 300);
}

function connectSSE() {
  const es = new EventSource('/api/stream');

  es.addEventListener('init', (ev) => {
    const data = JSON.parse(ev.data);
    state.config = data.config;
    state.status = data.status;
    state.devices = data.devices || [];
    state.runningApps = data.runningApps || [];
    state.hitCounts = data.hitCounts || {};
    state.totalRemapped = data.totalRemapped || 0;
    state.totalBlocked = data.totalBlocked || 0;
    state.recentSignals = data.recentSignals || [];
    if (state.config.settings?.theme) applyTheme(state.config.settings.theme);
    render(false);
  });

  es.addEventListener('config', (ev) => {
    state.config = JSON.parse(ev.data);
    updateHeaderStatus();
    renderFilterChips();
  });

  es.addEventListener('status', (ev) => {
    const st = JSON.parse(ev.data);
    state.status = { ...state.status, ...st };
    if (st.reason === 'hotkey' || st.reason === 'tray') {
      state.config.settings.enabled = st.enabled;
      showToast(st.enabled ? 'Remapping resumed' : 'Remapping paused via emergency hotkey');
    }
    updateHeaderStatus();
  });

  es.addEventListener('devices', (ev) => {
    state.devices = JSON.parse(ev.data);
    if (state.view === 'devices' || state.view === 'board') render(false);
  });

  es.addEventListener('apps', (ev) => {
    state.runningApps = JSON.parse(ev.data);
    if ($('#appDialog').open) renderRunningAppsPicker();
  });

  es.addEventListener('move', (ev) => {
    if (state.config.settings.feedPaused) return;
    const m = JSON.parse(ev.data);
    state.liveMove = m;
    const lpApp = $('#lpApp'); if (lpApp) lpApp.textContent = m.app || '—';
    const lpDev = $('#lpDev'); if (lpDev) lpDev.textContent = m.deviceKind === 'internal' ? 'Internal' : (m.deviceKind === 'external' ? 'External' : 'Auto');
    const lvCoords = $('#lvCoords'); if (lvCoords) lvCoords.textContent = `${m.x}, ${m.y}`;
    const lvApp = $('#lvApp'); if (lvApp) lvApp.textContent = m.app || '—';
    const lvDev = $('#lvDev'); if (lvDev) lvDev.textContent = m.deviceKind || '—';
  });

  es.addEventListener('signal', (ev) => {
    const s = JSON.parse(ev.data);
    state.hitCounts = s.hitCounts || state.hitCounts;
    state.totalRemapped = s.totalRemapped ?? state.totalRemapped;
    state.totalBlocked = s.totalBlocked ?? state.totalBlocked;
    state.liveSignal = s;
    state.recentSignals.unshift(s);
    if (state.recentSignals.length > 100) state.recentSignals.pop();

    if (state.config.settings.feedPaused) return;

    pulseLiveZone(s.signal);
    pulseDeviceCard(s.deviceId);

    const lpLast = $('#lpLast');
    if (lpLast) lpLast.textContent = TRIGGER_LABELS[s.signal] || s.signal;

    const tbody = $('#liveSignalTbody');
    if (tbody) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><code>${esc(s.wallTime || '')}</code></td>
        <td><strong>${esc(TRIGGER_LABELS[s.signal] || s.signal)}</strong></td>
        <td><code>${esc(s.app || '—')}</code></td>
        <td>${esc(s.deviceKind === 'internal' ? 'Internal' : (s.deviceKind === 'external' ? 'External' : 'Auto'))} <span style="color:var(--ink-3)">${esc((s.deviceName || '').slice(0, 22))}</span></td>
        <td><span class="outcome-badge is-${esc(s.outcome)}">${esc(s.outcome.replace('_', ' '))}</span></td>
        <td>${esc(s.action || s.ruleTitle || '—')}</td>`;
      if (tbody.querySelector('td[colspan]')) tbody.innerHTML = '';
      tbody.prepend(tr);
      while (tbody.children.length > 60) tbody.lastElementChild.remove();
    }
  });
}

/* Boot */
wireDialogFallbacks();
wireGlobalControls();
connectSSE();
