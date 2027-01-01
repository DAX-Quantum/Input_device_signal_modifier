export const CURATED_PACKS = [
  {
    id: 'pack-chrome-pro',
    title: 'Chrome Tab Master Pack',
    subtitle: '4 pins · Supercharge browsing without touching the keyboard',
    appExe: 'chrome.exe',
    profileId: 'chrome',
    color: '#1A73E8',
    accent: '#E8F0FE',
    badge: 'Popular',
    rules: [
      {
        title: 'Middle Click → New Tab',
        note: 'Opens a clean new browser tab instantly.',
        profileId: 'chrome',
        appExe: 'chrome.exe',
        deviceScope: 'all',
        trigger: 'middle_click',
        modifiers: [],
        action: { type: 'keys', value: 'Ctrl+T', steps: 1 },
        enabled: true,
        priority: 12,
        artStyle: 'pill',
        aspect: 'short',
        tags: ['chrome', 'tabs']
      },
      {
        title: 'Shift + Left Click → Incognito Link',
        note: 'Opens a fresh incognito window when Shift-clicking.',
        profileId: 'chrome',
        appExe: 'chrome.exe',
        deviceScope: 'all',
        trigger: 'x1_click',
        modifiers: ['shift'],
        action: { type: 'keys', value: 'Ctrl+Shift+N', steps: 1 },
        enabled: true,
        priority: 12,
        artStyle: 'neon',
        aspect: 'medium',
        tags: ['chrome', 'privacy']
      },
      {
        title: 'Alt + Wheel Up → Hard Refresh',
        note: 'Force reload cached web assets while developing.',
        profileId: 'chrome',
        appExe: 'chrome.exe',
        deviceScope: 'all',
        trigger: 'middle_click',
        modifiers: ['ctrl'],
        action: { type: 'keys', value: 'Ctrl+Shift+R', steps: 1 },
        enabled: true,
        priority: 12,
        artStyle: 'code',
        aspect: 'square',
        tags: ['chrome', 'dev']
      }
    ]
  },
  {
    id: 'pack-vscode-flow',
    title: 'VS Code Deep Flow Pack',
    subtitle: '3 pins · Refactor, format, and jump across files effortlessly',
    appExe: 'code.exe',
    profileId: 'vscode',
    color: '#0078D4',
    accent: '#E5F2FC',
    badge: 'Dev Favorite',
    rules: [
      {
        title: 'Ctrl + Middle → Format Document',
        note: 'Cleans up indentation & formatting in a single click.',
        profileId: 'vscode',
        appExe: 'code.exe',
        deviceScope: 'all',
        trigger: 'middle_click',
        modifiers: ['ctrl'],
        action: { type: 'keys', value: 'Shift+Alt+F', steps: 1 },
        enabled: true,
        priority: 14,
        artStyle: 'code',
        aspect: 'medium',
        tags: ['vscode', 'format']
      },
      {
        title: 'Shift + X2 → Command Palette',
        note: 'Launches VS Code Command Palette right under your cursor.',
        profileId: 'vscode',
        appExe: 'code.exe',
        deviceScope: 'all',
        trigger: 'x2_click',
        modifiers: ['shift'],
        action: { type: 'keys', value: 'Ctrl+Shift+P', steps: 1 },
        enabled: true,
        priority: 14,
        artStyle: 'blueprint',
        aspect: 'tall',
        tags: ['vscode', 'palette']
      },
      {
        title: 'Shift + X1 → Toggle Terminal',
        note: 'Shows or hides the integrated terminal instantly.',
        profileId: 'vscode',
        appExe: 'code.exe',
        deviceScope: 'all',
        trigger: 'x1_click',
        modifiers: ['shift'],
        action: { type: 'keys', value: 'Ctrl+`', steps: 1 },
        enabled: true,
        priority: 14,
        artStyle: 'minimal',
        aspect: 'short',
        tags: ['vscode', 'terminal']
      }
    ]
  },
  {
    id: 'pack-touchpad-desk',
    title: 'Laptop Touchpad Zen Pack',
    subtitle: '3 pins · Tailored specifically for internal touchpads',
    appExe: '*',
    profileId: 'global',
    color: '#E60023',
    accent: '#FDECEE',
    badge: 'Internal',
    rules: [
      {
        title: 'Touchpad Ctrl + Alt + Scroll Up → Next Desktop',
        note: 'Slide smoothly between Windows virtual desktops.',
        profileId: 'global',
        appExe: '*',
        deviceScope: 'internal',
        trigger: 'scroll_up',
        modifiers: ['ctrl', 'alt'],
        action: { type: 'system', value: 'desk_next', steps: 1 },
        enabled: true,
        priority: 9,
        artStyle: 'device',
        aspect: 'medium',
        tags: ['internal', 'desktops']
      },
      {
        title: 'Touchpad Ctrl + Alt + Scroll Down → Prev Desktop',
        note: 'Glide back to your previous virtual desktop workspace.',
        profileId: 'global',
        appExe: '*',
        deviceScope: 'internal',
        trigger: 'scroll_down',
        modifiers: ['ctrl', 'alt'],
        action: { type: 'system', value: 'desk_prev', steps: 1 },
        enabled: true,
        priority: 9,
        artStyle: 'wave',
        aspect: 'short',
        tags: ['internal', 'desktops']
      }
    ]
  }
];

export const TRIGGER_LABELS = {
  left_click: 'Left Click',
  right_click: 'Right Click',
  middle_click: 'Middle Click',
  x1_click: 'Side Back (X1)',
  x2_click: 'Side Forward (X2)',
  left_double: 'Double Left Click',
  scroll_up: 'Scroll Up',
  scroll_down: 'Scroll Down',
  scroll_left: 'Scroll Left',
  scroll_right: 'Scroll Right'
};

export const TRIGGER_SHORT = {
  left_click: 'LMB',
  right_click: 'RMB',
  middle_click: 'MMB',
  x1_click: 'X1',
  x2_click: 'X2',
  left_double: '2× LMB',
  scroll_up: 'Scroll ↑',
  scroll_down: 'Scroll ↓',
  scroll_left: 'Scroll ←',
  scroll_right: 'Scroll →'
};

export const ACTION_LABELS = {
  pass: 'Pass Through',
  block: 'Block Signal',
  mouse_click: 'Mouse Click',
  scroll: 'Scroll Wheel',
  keys: 'Keyboard Shortcut',
  text: 'Type Text',
  media: 'Media Control',
  system: 'Windows Action',
  macro: 'Macro Sequence',
  open_url: 'Open URL',
  launch_app: 'Launch App'
};

export const MEDIA_OPTIONS = [
  { value: 'vol_up', label: 'Volume Up' },
  { value: 'vol_down', label: 'Volume Down' },
  { value: 'vol_mute', label: 'Mute / Unmute' },
  { value: 'play_pause', label: 'Play / Pause' },
  { value: 'next_track', label: 'Next Track' },
  { value: 'prev_track', label: 'Previous Track' }
];

export const SYSTEM_OPTIONS = [
  { value: 'task_view', label: 'Task View (Win+Tab)' },
  { value: 'show_desktop', label: 'Show Desktop (Win+D)' },
  { value: 'screenshot', label: 'Screenshot (Win+Shift+S)' },
  { value: 'snap_left', label: 'Snap Window Left' },
  { value: 'snap_right', label: 'Snap Window Right' },
  { value: 'maximize_window', label: 'Maximize Window' },
  { value: 'minimize_window', label: 'Minimize Window' },
  { value: 'close_window', label: 'Close Window (Alt+F4)' },
  { value: 'desk_next', label: 'Next Virtual Desktop' },
  { value: 'desk_prev', label: 'Prev Virtual Desktop' },
  { value: 'alt_tab', label: 'Switch App (Alt+Tab)' }
];

export const MOUSE_TARGET_OPTIONS = [
  { value: 'left', label: 'Left Click (hold-safe)' },
  { value: 'right', label: 'Right Click (hold-safe)' },
  { value: 'middle', label: 'Middle Click (hold-safe)' },
  { value: 'double_left', label: 'Double Left Click' },
  { value: 'triple_left', label: 'Triple Left Click' },
  { value: 'x1', label: 'Back Button (X1)' },
  { value: 'x2', label: 'Forward Button (X2)' }
];

export const SCROLL_TARGET_OPTIONS = [
  { value: 'up', label: 'Scroll Up' },
  { value: 'down', label: 'Scroll Down' },
  { value: 'left', label: 'Scroll Left' },
  { value: 'right', label: 'Scroll Right' }
];

export function formatActionBadge(action) {
  if (!action) return 'Pass Through';
  switch (action.type) {
    case 'pass': return 'Original Signal';
    case 'block': return 'Blocked';
    case 'keys': return action.value || 'Keys';
    case 'text': return action.value ? `"${action.value.slice(0, 18)}${action.value.length > 18 ? '…' : ''}"` : 'Text';
    case 'mouse_click': {
      const m = MOUSE_TARGET_OPTIONS.find((o) => o.value === action.value);
      return m ? m.label.replace(' (hold-safe)', '') : action.value;
    }
    case 'scroll': {
      const s = SCROLL_TARGET_OPTIONS.find((o) => o.value === action.value);
      return `${s ? s.label : action.value} ×${action.steps || 3}`;
    }
    case 'media': {
      const m = MEDIA_OPTIONS.find((o) => o.value === action.value);
      return m ? m.label : action.value;
    }
    case 'system': {
      const s = SYSTEM_OPTIONS.find((o) => o.value === action.value);
      return s ? s.label.replace(/\s*\([^)]*\)/, '') : action.value;
    }
    case 'open_url': return 'Open URL';
    case 'launch_app': return 'Launch App';
    case 'macro': return `Macro (${action.stepsList?.length || 0} steps)`;
    default: return action.type;
  }
}

export function formatTriggerLine(rule) {
  const mods = (rule.modifiers || []).map((m) => m[0].toUpperCase() + m.slice(1));
  const t = TRIGGER_LABELS[rule.trigger] || rule.trigger;
  return [...mods, t].join(' + ');
}
