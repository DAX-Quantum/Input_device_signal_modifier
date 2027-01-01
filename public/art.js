import { formatActionBadge, formatTriggerLine, TRIGGER_SHORT } from './presets.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mixHex(hex, whiteRatio) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#E60023';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  const nr = Math.round(r + (255 - r) * whiteRatio);
  const ng = Math.round(g + (255 - g) * whiteRatio);
  const nb = Math.round(b + (255 - b) * whiteRatio);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

function darkenHex(hex, factor = 0.22) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#E60023';
  const r = Math.round(parseInt(clean.slice(1, 3), 16) * (1 - factor));
  const g = Math.round(parseInt(clean.slice(3, 5), 16) * (1 - factor));
  const b = Math.round(parseInt(clean.slice(5, 7), 16) * (1 - factor));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function renderAppIcon(icon, color = '#E60023', size = 20) {
  const s = size;
  const map = {
    globe: `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>`,
    chrome: `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.6"/><path d="M12 8.4h8.2M8.9 13.8l-4.1-7M15.1 13.8l-4.1 7"/></svg>`,
    code: `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="8 7 3 12 8 17"/><polyline points="16 7 21 12 16 17"/><line x1="13.5" y1="5" x2="10.5" y2="19"/></svg>`,
    folder: `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
    edge: `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M19.5 14.5a7.5 7.5 0 1 1-3.2-9.8A5.5 5.5 0 0 1 19 11c0 2-1.8 3.2-4 3.2-2.6 0-4.2-1.7-4.2-3.7 0-1.5 1-2.8 2.4-3.1"/></svg>`,
    music: `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 10.2c2.8-.9 5.9-.7 8.4.6M8.7 13.2c2.2-.7 4.7-.5 6.7.5M9.5 16c1.6-.4 3.4-.3 4.8.4"/></svg>`,
    internal: `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20M9 12h6"/></svg>`,
    external: `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="6"/><path d="M12 6v4"/></svg>`
  };
  return `<span class="app-glyph" style="--glyph-bg:${esc(color)}">${map[icon] || map.globe}</span>`;
}

export function renderDeviceIllustration(kind = 'external', color = '#111111') {
  if (kind === 'internal') {
    return `
      <svg class="device-art" viewBox="0 0 180 120" fill="none" aria-hidden="true">
        <rect x="18" y="14" width="144" height="84" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.16" stroke-width="2"/>
        <rect x="28" y="22" width="124" height="58" rx="8" fill="${esc(mixHex(color, 0.88))}"/>
        <rect x="36" y="30" width="108" height="6" rx="3" fill="${esc(color)}" fill-opacity="0.22"/>
        <rect x="36" y="42" width="70" height="6" rx="3" fill="${esc(color)}" fill-opacity="0.14"/>
        <rect x="64" y="84" width="52" height="10" rx="5" fill="${esc(color)}" fill-opacity="0.88"/>
        <line x1="90" y1="84" x2="90" y2="94" stroke="#ffffff" stroke-width="1.5" stroke-opacity="0.85"/>
        <circle cx="77" cy="89" r="2.2" fill="#ffffff" fill-opacity="0.9"/>
        <circle cx="103" cy="89" r="2.2" fill="#ffffff" fill-opacity="0.9"/>
      </svg>`;
  }
  return `
    <svg class="device-art" viewBox="0 0 180 120" fill="none" aria-hidden="true">
      <ellipse cx="90" cy="104" rx="44" ry="8" fill="currentColor" fill-opacity="0.08"/>
      <rect x="60" y="14" width="60" height="88" rx="30" fill="#ffffff" stroke="currentColor" stroke-opacity="0.18" stroke-width="2.2"/>
      <path d="M61 48c0-18 13-33 29-33v36H61z" fill="${esc(mixHex(color, 0.84))}"/>
      <path d="M119 48c0-18-13-33-29-33v36h29z" fill="currentColor" fill-opacity="0.05"/>
      <line x1="90" y1="15" x2="90" y2="51" stroke="currentColor" stroke-opacity="0.18" stroke-width="1.8"/>
      <rect x="85" y="25" width="10" height="20" rx="5" fill="${esc(color)}"/>
      <rect x="54" y="54" width="6" height="16" rx="3" fill="${esc(color)}" fill-opacity="0.72"/>
      <rect x="54" y="74" width="6" height="14" rx="3" fill="${esc(color)}" fill-opacity="0.38"/>
      <path d="M90 14C90 6 105 4 114 8" stroke="${esc(color)}" stroke-opacity="0.45" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 4"/>
    </svg>`;
}

/**
 * Compact mouse silhouette highlighting the exact active trigger.
 */
function miniMouseSvg(trigger, accent, darkSurface = false) {
  const stroke = darkSurface ? 'rgba(255,255,255,0.42)' : 'rgba(17,17,17,0.20)';
  const baseFill = darkSurface ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.92)';
  const inactive = darkSurface ? 'rgba(255,255,255,0.06)' : 'rgba(17,17,17,0.035)';

  const isL = trigger === 'left_click' || trigger === 'left_double';
  const isR = trigger === 'right_click';
  const isM = trigger === 'middle_click' || trigger === 'scroll_up' || trigger === 'scroll_down' || trigger === 'scroll_left' || trigger === 'scroll_right';
  const isX1 = trigger === 'x1_click';
  const isX2 = trigger === 'x2_click';

  const scrollArrow =
    trigger === 'scroll_up' ? `<path d="M60 22l-4 5h8z" fill="${esc(accent)}"/>` :
    trigger === 'scroll_down' ? `<path d="M60 60l-4-5h8z" fill="${esc(accent)}"/>` :
    trigger === 'scroll_left' ? `<path d="M44 41l5-4v8z" fill="${esc(accent)}"/>` :
    trigger === 'scroll_right' ? `<path d="M76 41l-5-4v8z" fill="${esc(accent)}"/>` :
    trigger === 'left_double' ? `<text x="45" y="42" text-anchor="middle" font-size="11" font-weight="800" fill="#ffffff" font-family="system-ui">2×</text>` : '';

  return `
    <svg class="mini-mouse" viewBox="0 0 120 132" fill="none" aria-hidden="true">
      <rect x="28" y="10" width="64" height="110" rx="32" fill="${baseFill}" stroke="${stroke}" stroke-width="2.2"/>
      <path d="M29 56V42C29 24.5 42.8 11 60 11v45H29z" fill="${isL ? esc(accent) : inactive}"/>
      <path d="M91 56V42C91 24.5 77.2 11 60 11v45h31z" fill="${isR ? esc(accent) : inactive}"/>
      <line x1="60" y1="11" x2="60" y2="56" stroke="${stroke}" stroke-width="1.8"/>
      <line x1="29" y1="56" x2="91" y2="56" stroke="${stroke}" stroke-width="1.6"/>
      <rect x="53.5" y="28" width="13" height="24" rx="6.5" fill="${isM ? esc(accent) : (darkSurface ? 'rgba(255,255,255,0.28)' : '#d4d4d8')}"/>
      <rect x="20" y="64" width="8.5" height="21" rx="4.25" fill="${isX2 ? esc(accent) : (darkSurface ? 'rgba(255,255,255,0.22)' : '#e4e4e7')}"/>
      <rect x="20" y="88" width="8.5" height="20" rx="4.25" fill="${isX1 ? esc(accent) : (darkSurface ? 'rgba(255,255,255,0.22)' : '#e4e4e7')}"/>
      ${scrollArrow}
    </svg>`;
}

/**
 * Interactive SVG mouse picker for the Pin Editor modal and Live Visualizer.
 */
export function renderInteractiveMouse({ selectedTrigger = '', activeSignals = {}, interactive = true } = {}) {
  const act = (key) => {
    const isSel = selectedTrigger === key;
    const isLive = Boolean(activeSignals[key]);
    return `${isSel ? 'is-selected' : ''} ${isLive ? 'is-live' : ''}`;
  };
  const roleAttr = (label, key) => interactive
    ? `role="button" tabindex="0" data-pick-trigger="${key}" aria-label="Select ${label}" aria-pressed="${selectedTrigger === key}"`
    : `data-zone="${key}"`;

  return `
    <svg class="interactive-mouse ${interactive ? 'is-editable' : ''}" viewBox="0 0 260 320" fill="none" xmlns="http://www.w3.org/2000/svg" ${interactive ? 'role="group" aria-label="Interactive mouse signal picker"' : 'aria-hidden="true"'}>
      <defs>
        <filter id="pm-shadow" x="-15%" y="-10%" width="130%" height="130%">
          <feDropShadow dx="0" dy="16" stdDeviation="16" flood-color="#111111" flood-opacity="0.10"/>
        </filter>
      </defs>
      <!-- Cord hint -->
      <path d="M130 22C130 6 154 2 168 12" stroke="currentColor" stroke-opacity="0.22" stroke-width="4" stroke-linecap="round"/>
      <!-- Body shell -->
      <rect x="54" y="28" width="152" height="262" rx="76" class="im-shell" filter="url(#pm-shadow)"/>
      <!-- Left Click zone -->
      <path class="im-zone ${act('left_click')} ${activeSignals.left_double ? 'is-live' : ''}"
            d="M56 124V104C56 62.5 89 30 130 30v94H56z" ${roleAttr('Left Click', 'left_click')}/>
      <!-- Right Click zone -->
      <path class="im-zone ${act('right_click')}"
            d="M204 124V104C204 62.5 171 30 130 30v94h74z" ${roleAttr('Right Click', 'right_click')}/>
      <!-- Center divider -->
      <line x1="130" y1="30" x2="130" y2="124" class="im-seam"/>
      <line x1="56" y1="124" x2="204" y2="124" class="im-seam"/>
      <!-- Double-click badge on left -->
      <g class="im-pill-zone ${act('left_double')}" ${roleAttr('Double Left Click', 'left_double')}>
        <rect x="74" y="88" width="38" height="22" rx="11"/>
        <text x="93" y="103" text-anchor="middle">2× LMB</text>
      </g>
      <!-- Labels L / R -->
      <text x="92" y="76" text-anchor="middle" class="im-label">LMB</text>
      <text x="168" y="76" text-anchor="middle" class="im-label">RMB</text>
      <!-- Scroll Wheel housing -->
      <rect x="115" y="54" width="30" height="60" rx="15" class="im-wheel-well"/>
      <!-- Middle Click / Wheel -->
      <rect x="119" y="64" width="22" height="40" rx="11" class="im-zone im-wheel ${act('middle_click')}" ${roleAttr('Middle Click', 'middle_click')}/>
      <!-- Scroll Up arrow -->
      <g class="im-arrow-zone ${act('scroll_up')}" ${roleAttr('Scroll Up', 'scroll_up')}>
        <rect x="117" y="38" width="26" height="18" rx="9" fill="transparent"/>
        <path d="M130 41l-6.5 8h13z"/>
      </g>
      <!-- Scroll Down arrow -->
      <g class="im-arrow-zone ${act('scroll_down')}" ${roleAttr('Scroll Down', 'scroll_down')}>
        <rect x="117" y="112" width="26" height="18" rx="9" fill="transparent"/>
        <path d="M130 127l-6.5-8h13z"/>
      </g>
      <!-- Scroll Left arrow -->
      <g class="im-arrow-zone ${act('scroll_left')}" ${roleAttr('Scroll Left', 'scroll_left')}>
        <rect x="94" y="74" width="20" height="20" rx="10" fill="transparent"/>
        <path d="M98 84l8-6v12z"/>
      </g>
      <!-- Scroll Right arrow -->
      <g class="im-arrow-zone ${act('scroll_right')}" ${roleAttr('Scroll Right', 'scroll_right')}>
        <rect x="146" y="74" width="20" height="20" rx="10" fill="transparent"/>
        <path d="M162 84l-8-6v12z"/>
      </g>
      <!-- Side X2 (Forward) -->
      <rect x="34" y="142" width="20" height="48" rx="10" class="im-zone im-side ${act('x2_click')}" ${roleAttr('Side Forward (X2)', 'x2_click')}/>
      <text x="19" y="170" text-anchor="middle" class="im-side-label">X2</text>
      <!-- Side X1 (Back) -->
      <rect x="34" y="198" width="20" height="48" rx="10" class="im-zone im-side ${act('x1_click')}" ${roleAttr('Side Back (X1)', 'x1_click')}/>
      <text x="19" y="226" text-anchor="middle" class="im-side-label">X1</text>
      <!-- Palm logo arc -->
      <circle cx="130" cy="212" r="24" class="im-palm-ring"/>
      <circle cx="130" cy="212" r="8" class="im-palm-dot"/>
    </svg>`;
}

/**
 * Generates varied-height Pinterest-style Pin cover posters!
 */
export function renderPinPoster(rule, profile) {
  const color = profile?.color || '#E60023';
  const soft = mixHex(color, 0.88);
  const mid = mixHex(color, 0.72);
  const deep = darkenHex(color, 0.25);
  const style = rule.artStyle || 'poster';
  const triggerShort = TRIGGER_SHORT[rule.trigger] || rule.trigger;
  const mods = (rule.modifiers || []).map((m) => m[0].toUpperCase() + m.slice(1));
  const actionText = formatActionBadge(rule.action);
  const isBlocked = rule.action?.type === 'block';
  const isLeftWarn = rule.trigger === 'left_click' && rule.appExe === '*' && (!rule.modifiers || rule.modifiers.length === 0);

  const aspectClass = `aspect-${rule.aspect || 'medium'}`;
  const isDark = style === 'code' || style === 'neon' || style === 'blueprint';
  const bgStyle =
    style === 'code' ? `background: linear-gradient(155deg, #161822 0%, ${deep} 140%); color: #fff;` :
    style === 'neon' ? `background: linear-gradient(145deg, #111318 0%, #1E293B 55%, ${color} 150%); color: #fff;` :
    style === 'blueprint' ? `background-color: ${color}; background-image: linear-gradient(rgba(255,255,255,0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.14) 1px, transparent 1px); background-size: 20px 20px; color: #fff;` :
    style === 'wave' ? `background: linear-gradient(160deg, ${soft} 0%, ${mid} 100%); color: #111111;` :
    style === 'editorial' ? `background: linear-gradient(170deg, #FBF7F2 0%, ${soft} 100%); color: #111111;` :
    style === 'device' ? `background: linear-gradient(160deg, #F4F5F7 0%, ${soft} 100%); color: #111111;` :
    style === 'pill' ? `background: ${soft}; color: #111111;` :
    style === 'minimal' ? `background: linear-gradient(180deg, #FAFAFA 0%, #EFEFEF 100%); color: #111111;` :
    `background: linear-gradient(155deg, ${color} 0%, ${deep} 100%); color: #fff;`;

  const keyChips = [
    ...mods.map((m) => `<span class="poster-key">${esc(m)}</span>`),
    `<span class="poster-key is-trigger">${esc(triggerShort)}</span>`
  ].join('<span class="poster-plus">+</span>');

  const centerVisual =
    style === 'device'
      ? renderDeviceIllustration(rule.deviceScope === 'internal' ? 'internal' : 'external', color)
      : miniMouseSvg(rule.trigger, isDark ? '#FF4D67' : (style === 'poster' || style === 'blueprint' ? '#FFFFFF' : color), isDark || style === 'poster' || style === 'blueprint');

  const extraDecor =
    style === 'code' ? `<div class="poster-code-bar"><span></span><span></span><span></span><em>${esc(profile?.appExe || '*')}</em></div>` :
    style === 'wave' ? `<svg class="poster-wave-bg" viewBox="0 0 280 90" preserveAspectRatio="none" aria-hidden="true"><path d="M0 55 C55 15, 110 85, 170 40 C215 8, 250 62, 280 35 L280 90 L0 90 Z" fill="${esc(color)}" fill-opacity="0.16"/></svg>` :
    isLeftWarn ? `<span class="poster-safety-ribbon">⚠ Global LMB · Guardrail</span>` : '';

  const actionPillClass = isBlocked ? 'poster-action is-block' : 'poster-action';

  return `
    <div class="pin-poster ${aspectClass} style-${esc(style)}" style="${bgStyle}">
      ${extraDecor}
      <div class="poster-stage">
        ${centerVisual}
      </div>
      <div class="poster-mapping">
        <div class="poster-combo">${keyChips}</div>
        <span class="poster-arrow" aria-hidden="true">→</span>
        <div class="${actionPillClass}">${esc(actionText)}</div>
      </div>
    </div>`;
}

/**
 * Pinterest-style 3-tile collage cover for App Boards!
 */
export function renderBoardCollage(profile, boardRules) {
  const color = profile.color || '#E60023';
  const soft = mixHex(color, 0.85);
  const mid = mixHex(color, 0.65);
  const tiles = [0, 1, 2].map((i) => {
    const r = boardRules[i];
    if (!r) {
      return `<div class="collage-tile is-empty" style="background:${i === 0 ? color : (i === 1 ? soft : mid)}">
        ${i === 0 ? `<span class="collage-empty-icon">${renderAppIcon(profile.icon, 'rgba(255,255,255,0.2)', 28)}</span>` : ''}
      </div>`;
    }
    const label = TRIGGER_SHORT[r.trigger] || r.trigger;
    const out = formatActionBadge(r.action);
    const tileBg = i === 0 ? color : (i === 1 ? '#17171A' : soft);
    const tileFg = i === 2 ? '#111111' : '#FFFFFF';
    return `<div class="collage-tile" style="background:${tileBg};color:${tileFg}">
      <span class="ct-trigger">${esc(label)}</span>
      <span class="ct-arrow">→</span>
      <span class="ct-out">${esc(out)}</span>
    </div>`;
  });
  return `<div class="board-collage">${tiles[0]}<div class="collage-right">${tiles[1]}${tiles[2]}</div></div>`;
}

export function renderFullTriggerText(rule) {
  return formatTriggerLine(rule);
}
