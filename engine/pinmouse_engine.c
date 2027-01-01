#define UNICODE
#define _UNICODE
#define _WIN32_WINNT 0x0A00

#include <windows.h>
#include <windowsx.h>
#include <shellapi.h>
#include <cfgmgr32.h>
#include <initguid.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <stdbool.h>
#include <string.h>
#include <wchar.h>
#include <wctype.h>
#include <ctype.h>
#include <fcntl.h>
#include <io.h>

#ifndef HID_USAGE_PAGE_GENERIC
#define HID_USAGE_PAGE_GENERIC 0x01
#endif
#ifndef HID_USAGE_GENERIC_MOUSE
#define HID_USAGE_GENERIC_MOUSE 0x02
#endif
#ifndef WM_INPUT_DEVICE_CHANGE
#define WM_INPUT_DEVICE_CHANGE 0x00FE
#endif
#ifndef GIDC_ARRIVAL
#define GIDC_ARRIVAL 1
#endif
#ifndef GIDC_REMOVAL
#define GIDC_REMOVAL 2
#endif
#ifndef MOUSE_HWHEEL
#define MOUSE_HWHEEL 0x0008
#endif
#ifndef RI_MOUSE_WHEEL
#define RI_MOUSE_WHEEL 0x0400
#endif
#ifndef RI_MOUSE_HWHEEL
#define RI_MOUSE_HWHEEL 0x0800
#endif

#define PINMOUSE_MAGIC 0x50494E4DULL /* "PINM" */
#define MAX_DEVICES 64
#define MAX_RULES 256
#define MAX_OVERRIDES 128
#define MAX_RAW_RING 32
#define MAX_PID_CACHE 64
#define MAX_KEYS_IN_COMBO 8
#define MAX_MACRO_STEPS 8
#define MAX_QUEUE_ACTIONS 64

#define WM_TRAYICON (WM_APP + 10)
#define WM_ENGINE_CMD (WM_APP + 11)
#define HOTKEY_EMERGENCY_ID 1001
#define TIMER_HOUSEKEEP 2001

#define IDM_TRAY_OPEN 4001
#define IDM_TRAY_TOGGLE 4002
#define IDM_TRAY_RESCAN 4003
#define IDM_TRAY_EXIT 4004

/* ============================================================
 * Minimal safe JSON value parser (read-only DOM)
 * ============================================================ */
typedef enum {
    J_NULL,
    J_BOOL,
    J_NUM,
    J_STR,
    J_ARR,
    J_OBJ
} JType;

typedef struct JVal {
    JType type;
    bool bval;
    double nval;
    char *sval;
    struct JVal **items;
    char **keys;
    size_t len;
    size_t cap;
} JVal;

static void json_free(JVal *v) {
    if (!v) return;
    if (v->type == J_STR && v->sval) free(v->sval);
    if (v->type == J_ARR || v->type == J_OBJ) {
        for (size_t i = 0; i < v->len; i++) {
            json_free(v->items[i]);
            if (v->keys && v->keys[i]) free(v->keys[i]);
        }
        free(v->items);
        if (v->keys) free(v->keys);
    }
    free(v);
}

static JVal *j_new(JType t) {
    JVal *v = (JVal *)calloc(1, sizeof(JVal));
    if (v) v->type = t;
    return v;
}

static void j_skip_ws(const char **p) {
    while (**p && (**p == ' ' || **p == '\t' || **p == '\r' || **p == '\n')) (*p)++;
}

static void j_append_utf8(char **buf, size_t *len, size_t *cap, uint32_t cp) {
    if (*len + 8 >= *cap) {
        *cap = (*cap == 0) ? 64 : (*cap * 2);
        *buf = (char *)realloc(*buf, *cap);
    }
    if (cp <= 0x7F) {
        (*buf)[(*len)++] = (char)cp;
    } else if (cp <= 0x7FF) {
        (*buf)[(*len)++] = (char)(0xC0 | (cp >> 6));
        (*buf)[(*len)++] = (char)(0x80 | (cp & 0x3F));
    } else if (cp <= 0xFFFF) {
        (*buf)[(*len)++] = (char)(0xE0 | (cp >> 12));
        (*buf)[(*len)++] = (char)(0x80 | ((cp >> 6) & 0x3F));
        (*buf)[(*len)++] = (char)(0x80 | (cp & 0x3F));
    } else {
        (*buf)[(*len)++] = (char)(0xF0 | (cp >> 18));
        (*buf)[(*len)++] = (char)(0x80 | ((cp >> 12) & 0x3F));
        (*buf)[(*len)++] = (char)(0x80 | ((cp >> 6) & 0x3F));
        (*buf)[(*len)++] = (char)(0x80 | (cp & 0x3F));
    }
}

static int j_hex(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

static char *j_parse_raw_str(const char **p) {
    if (**p != '"') return NULL;
    (*p)++;
    size_t cap = 64, len = 0;
    char *buf = (char *)malloc(cap);
    if (!buf) return NULL;
    while (**p && **p != '"') {
        unsigned char c = (unsigned char)*(*p)++;
        if (c == '\\') {
            char e = *(*p)++;
            switch (e) {
                case '"': j_append_utf8(&buf, &len, &cap, '"'); break;
                case '\\': j_append_utf8(&buf, &len, &cap, '\\'); break;
                case '/': j_append_utf8(&buf, &len, &cap, '/'); break;
                case 'b': j_append_utf8(&buf, &len, &cap, '\b'); break;
                case 'f': j_append_utf8(&buf, &len, &cap, '\f'); break;
                case 'n': j_append_utf8(&buf, &len, &cap, '\n'); break;
                case 'r': j_append_utf8(&buf, &len, &cap, '\r'); break;
                case 't': j_append_utf8(&buf, &len, &cap, '\t'); break;
                case 'u': {
                    int h0 = j_hex((*p)[0]), h1 = j_hex((*p)[1]), h2 = j_hex((*p)[2]), h3 = j_hex((*p)[3]);
                    if (h0 < 0 || h1 < 0 || h2 < 0 || h3 < 0) { free(buf); return NULL; }
                    uint32_t cp = (uint32_t)((h0 << 12) | (h1 << 8) | (h2 << 4) | h3);
                    *p += 4;
                    if (cp >= 0xD800 && cp <= 0xDBFF && (*p)[0] == '\\' && (*p)[1] == 'u') {
                        int g0 = j_hex((*p)[2]), g1 = j_hex((*p)[3]), g2 = j_hex((*p)[4]), g3 = j_hex((*p)[5]);
                        if (g0 >= 0 && g1 >= 0 && g2 >= 0 && g3 >= 0) {
                            uint32_t low = (uint32_t)((g0 << 12) | (g1 << 8) | (g2 << 4) | g3);
                            if (low >= 0xDC00 && low <= 0xDFFF) {
                                cp = 0x10000 + (((cp - 0xD800) << 10) | (low - 0xDC00));
                                *p += 6;
                            }
                        }
                    }
                    j_append_utf8(&buf, &len, &cap, cp);
                    break;
                }
                default: free(buf); return NULL;
            }
        } else {
            if (len + 4 >= cap) { cap *= 2; buf = (char *)realloc(buf, cap); }
            buf[len++] = (char)c;
        }
    }
    if (**p != '"') { free(buf); return NULL; }
    (*p)++;
    if (len + 1 >= cap) { cap += 2; buf = (char *)realloc(buf, cap); }
    buf[len] = '\0';
    return buf;
}

static JVal *j_parse_val(const char **p, int depth) {
    if (depth > 32) return NULL;
    j_skip_ws(p);
    char c = **p;
    if (!c) return NULL;
    if (c == 'n' && strncmp(*p, "null", 4) == 0) { *p += 4; return j_new(J_NULL); }
    if (c == 't' && strncmp(*p, "true", 4) == 0) { *p += 4; JVal *v = j_new(J_BOOL); if (v) v->bval = true; return v; }
    if (c == 'f' && strncmp(*p, "false", 5) == 0) { *p += 5; JVal *v = j_new(J_BOOL); if (v) v->bval = false; return v; }
    if (c == '"') {
        char *s = j_parse_raw_str(p);
        if (!s) return NULL;
        JVal *v = j_new(J_STR);
        v->sval = s;
        return v;
    }
    if (c == '-' || (c >= '0' && c <= '9')) {
        char *end = NULL;
        double d = strtod(*p, &end);
        if (end == *p) return NULL;
        *p = end;
        JVal *v = j_new(J_NUM);
        v->nval = d;
        return v;
    }
    if (c == '[') {
        (*p)++;
        JVal *v = j_new(J_ARR);
        j_skip_ws(p);
        if (**p == ']') { (*p)++; return v; }
        while (**p) {
            JVal *item = j_parse_val(p, depth + 1);
            if (!item) { json_free(v); return NULL; }
            if (v->len == v->cap) {
                v->cap = (v->cap == 0) ? 8 : v->cap * 2;
                v->items = (JVal **)realloc(v->items, v->cap * sizeof(JVal *));
            }
            v->items[v->len++] = item;
            j_skip_ws(p);
            if (**p == ',') { (*p)++; continue; }
            if (**p == ']') { (*p)++; return v; }
            json_free(v);
            return NULL;
        }
        json_free(v);
        return NULL;
    }
    if (c == '{') {
        (*p)++;
        JVal *v = j_new(J_OBJ);
        j_skip_ws(p);
        if (**p == '}') { (*p)++; return v; }
        while (**p) {
            j_skip_ws(p);
            char *k = j_parse_raw_str(p);
            if (!k) { json_free(v); return NULL; }
            j_skip_ws(p);
            if (**p != ':') { free(k); json_free(v); return NULL; }
            (*p)++;
            JVal *item = j_parse_val(p, depth + 1);
            if (!item) { free(k); json_free(v); return NULL; }
            if (v->len == v->cap) {
                v->cap = (v->cap == 0) ? 8 : v->cap * 2;
                v->items = (JVal **)realloc(v->items, v->cap * sizeof(JVal *));
                v->keys = (char **)realloc(v->keys, v->cap * sizeof(char *));
            }
            v->keys[v->len] = k;
            v->items[v->len] = item;
            v->len++;
            j_skip_ws(p);
            if (**p == ',') { (*p)++; continue; }
            if (**p == '}') { (*p)++; return v; }
            json_free(v);
            return NULL;
        }
        json_free(v);
        return NULL;
    }
    return NULL;
}

static JVal *j_get(JVal *obj, const char *key) {
    if (!obj || obj->type != J_OBJ) return NULL;
    for (size_t i = 0; i < obj->len; i++) {
        if (strcmp(obj->keys[i], key) == 0) return obj->items[i];
    }
    return NULL;
}

static const char *j_str(JVal *obj, const char *key, const char *def) {
    JVal *v = j_get(obj, key);
    return (v && v->type == J_STR && v->sval) ? v->sval : def;
}

static bool j_bool(JVal *obj, const char *key, bool def) {
    JVal *v = j_get(obj, key);
    return (v && v->type == J_BOOL) ? v->bval : def;
}

static int j_int(JVal *obj, const char *key, int def) {
    JVal *v = j_get(obj, key);
    return (v && v->type == J_NUM) ? (int)v->nval : def;
}

/* ============================================================
 * String & JSON Output helpers
 * ============================================================ */
static void utf8_to_wide(const char *s, wchar_t *out, int outCap) {
    if (!out || outCap <= 0) return;
    out[0] = L'\0';
    if (!s || !*s) return;
    MultiByteToWideChar(CP_UTF8, 0, s, -1, out, outCap);
    out[outCap - 1] = L'\0';
}

static void wide_to_utf8(const wchar_t *w, char *out, int outCap) {
    if (!out || outCap <= 0) return;
    out[0] = '\0';
    if (!w || !*w) return;
    WideCharToMultiByte(CP_UTF8, 0, w, -1, out, outCap, NULL, NULL);
    out[outCap - 1] = '\0';
}

static void str_copy_lower(const char *src, char *dst, size_t dstCap) {
    if (!dstCap) return;
    size_t i = 0;
    while (src && src[i] && i + 1 < dstCap) {
        dst[i] = (char)tolower((unsigned char)src[i]);
        i++;
    }
    dst[i] = '\0';
}

static bool str_icontains(const char *hay, const char *needle) {
    if (!needle || !*needle) return true;
    if (!hay || !*hay) return false;
    size_t nlen = strlen(needle);
    for (size_t i = 0; hay[i]; i++) {
        size_t j = 0;
        while (j < nlen && hay[i + j] && tolower((unsigned char)hay[i + j]) == tolower((unsigned char)needle[j])) {
            j++;
        }
        if (j == nlen) return true;
    }
    return false;
}

static void json_escape_append(char *dst, size_t dstCap, size_t *pos, const char *s) {
    if (!s) return;
    for (const unsigned char *p = (const unsigned char *)s; *p; p++) {
        if (*pos + 8 >= dstCap) break;
        unsigned char c = *p;
        if (c == '"') { dst[(*pos)++] = '\\'; dst[(*pos)++] = '"'; }
        else if (c == '\\') { dst[(*pos)++] = '\\'; dst[(*pos)++] = '\\'; }
        else if (c == '\b') { dst[(*pos)++] = '\\'; dst[(*pos)++] = 'b'; }
        else if (c == '\f') { dst[(*pos)++] = '\\'; dst[(*pos)++] = 'f'; }
        else if (c == '\n') { dst[(*pos)++] = '\\'; dst[(*pos)++] = 'n'; }
        else if (c == '\r') { dst[(*pos)++] = '\\'; dst[(*pos)++] = 'r'; }
        else if (c == '\t') { dst[(*pos)++] = '\\'; dst[(*pos)++] = 't'; }
        else if (c < 0x20) {
            *pos += (size_t)snprintf(dst + *pos, dstCap - *pos, "\\u%04x", c);
        } else {
            dst[(*pos)++] = (char)c;
        }
    }
    if (*pos < dstCap) dst[*pos] = '\0';
}

/* ============================================================
 * Engine Data Structures
 * ============================================================ */
typedef struct {
    HANDLE hDevice;
    char id[260];
    char rawPath[320];
    char name[160];
    char vendor[64];
    char kind[16];          /* "internal", "external", "virtual" */
    char effectiveKind[16]; /* after user override */
    char connection[32];    /* "ACPI / I2C", "USB", "Bluetooth", "PS/2", "HID", "Virtual" */
    char ancestor[260];
    char confidence[12];    /* "high", "medium", "low" */
    uint16_t vid;
    uint16_t pid;
    int buttons;
    bool hasHWheel;
    bool active;
    bool disabled;          /* user muted remapping for this device */
    DWORD lastEventTick;
} DeviceInfo;

typedef struct {
    char id[260];
    char kindOverride[16];  /* "", "internal", "external" */
    bool disabled;
} DeviceOverride;

typedef enum {
    TRIG_NONE = 0,
    TRIG_LEFT_CLICK,
    TRIG_RIGHT_CLICK,
    TRIG_MIDDLE_CLICK,
    TRIG_X1_CLICK,
    TRIG_X2_CLICK,
    TRIG_LEFT_DOUBLE,
    TRIG_SCROLL_UP,
    TRIG_SCROLL_DOWN,
    TRIG_SCROLL_LEFT,
    TRIG_SCROLL_RIGHT
} TriggerType;

typedef enum {
    ACT_PASS = 0,
    ACT_BLOCK,
    ACT_MOUSE_CLICK,
    ACT_SCROLL,
    ACT_KEYS,
    ACT_TEXT,
    ACT_MEDIA,
    ACT_SYSTEM,
    ACT_MACRO,
    ACT_OPEN_URL,
    ACT_LAUNCH_APP
} ActionType;

typedef struct {
    ActionType type;
    char target[128];
    wchar_t text[128];
    int steps;
    int delayMs;
    WORD vks[MAX_KEYS_IN_COMBO];
    int vkCount;
} MacroStep;

typedef struct {
    char id[64];
    char title[128];
    char profileId[64];
    char appExe[128];       /* "*" or "chrome.exe" etc., lowercase */
    char titleMatch[128];   /* optional substring match */
    char deviceScope[260];  /* "all", "internal", "external", or specific device id */
    bool enabled;
    int priority;
    TriggerType trigger;
    uint8_t modMask;        /* bit 0=ctrl, 1=shift, 2=alt, 3=win */
    bool exactMods;
    ActionType actionType;
    char actionTarget[512]; /* button name, media/sys id, url, app path, or key label */
    wchar_t actionText[512];
    int actionSteps;
    WORD vks[MAX_KEYS_IN_COMBO];
    int vkCount;
    MacroStep macro[MAX_MACRO_STEPS];
    int macroCount;
} Rule;

typedef struct {
    Rule rules[MAX_RULES];
    int ruleCount;
    DeviceOverride overrides[MAX_OVERRIDES];
    int overrideCount;
    bool engineEnabled;
    bool selfProtect;
    bool strictDeviceMatch;
    bool captureMove;
    bool targetForeground; /* false = cursor window, true = foreground window */
    char emergencyHotkey[64];
} EngineConfig;

typedef struct {
    DWORD tick;
    HANDLE hDevice;
    int deviceIdx;
    USHORT buttonFlags;
    SHORT buttonData;
} RawRingEntry;

typedef struct {
    DWORD pid;
    DWORD tick;
    char exe[128];
    char fullPath[320];
    char title[160];
} PidCacheEntry;

typedef struct {
    ActionType type;
    char ruleId[64];
    char target[512];
    wchar_t text[512];
    int steps;
    WORD vks[MAX_KEYS_IN_COMBO];
    int vkCount;
    MacroStep macro[MAX_MACRO_STEPS];
    int macroCount;
} QueuedAction;

typedef struct {
    bool active;
    char ruleId[64];
    char targetBtn[32];
    bool isSynthesizedHold;
} SuppressedBtn;

/* ============================================================
 * Global State
 * ============================================================ */
static HINSTANCE g_hInst = NULL;
static HWND g_hwnd = NULL;
static HHOOK g_mouseHook = NULL;
static NOTIFYICONDATAW g_nid;
static bool g_stdioMode = false;
static volatile bool g_running = true;

static CRITICAL_SECTION g_stdoutLock;
static CRITICAL_SECTION g_cfgLock;
static CRITICAL_SECTION g_devLock;
static CRITICAL_SECTION g_actLock;
static HANDLE g_actEvent = NULL;
static HANDLE g_actThread = NULL;
static HANDLE g_stdinThread = NULL;

static EngineConfig g_cfg;
static DeviceInfo g_devices[MAX_DEVICES];
static int g_deviceCount = 0;

static RawRingEntry g_rawRing[MAX_RAW_RING];
static volatile LONG g_rawHead = 0;
static volatile int g_lastMoveDevIdx = -1;
static volatile DWORD g_lastMoveTick = 0;
static DWORD g_lastMoveEmitTick = 0;

static PidCacheEntry g_pidCache[MAX_PID_CACHE];
static int g_pidCacheCursor = 0;

static QueuedAction g_actQueue[MAX_QUEUE_ACTIONS];
static int g_actHead = 0;
static int g_actTail = 0;

static SuppressedBtn g_suppressed[6]; /* 1=L, 2=R, 3=M, 4=X1, 5=X2 */
static DWORD g_lastLeftDownTick = 0;
static POINT g_lastLeftDownPt = {0, 0};

static char g_curHotkeyStr[64] = "Ctrl+Alt+Shift+P";
static bool g_hotkeyRegistered = false;

/* ============================================================
 * JSON Emission
 * ============================================================ */
static void emit_line(const char *line) {
    EnterCriticalSection(&g_stdoutLock);
    fputs(line, stdout);
    fputc('\n', stdout);
    fflush(stdout);
    LeaveCriticalSection(&g_stdoutLock);
}

static void emit_status(const char *reason) {
    char buf[512];
    size_t pos = 0;
    EnterCriticalSection(&g_cfgLock);
    bool en = g_cfg.engineEnabled;
    bool sp = g_cfg.selfProtect;
    bool tf = g_cfg.targetForeground;
    int rc = g_cfg.ruleCount;
    char hk[64];
    strncpy(hk, g_curHotkeyStr, sizeof(hk) - 1);
    hk[sizeof(hk) - 1] = '\0';
    LeaveCriticalSection(&g_cfgLock);

    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos,
        "{\"event\":\"status\",\"enabled\":%s,\"selfProtect\":%s,\"targetMode\":\"%s\",\"ruleCount\":%d,\"hotkeyRegistered\":%s,\"hotkey\":\"",
        en ? "true" : "false",
        sp ? "true" : "false",
        tf ? "foreground" : "cursor",
        rc,
        g_hotkeyRegistered ? "true" : "false");
    json_escape_append(buf, sizeof(buf), &pos, hk);
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"reason\":\"");
    json_escape_append(buf, sizeof(buf), &pos, reason ? reason : "update");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\"}");
    emit_line(buf);
}

static void emit_devices(void) {
    char *buf = (char *)malloc(65536);
    if (!buf) return;
    size_t pos = 0;
    pos += (size_t)snprintf(buf + pos, 65536 - pos, "{\"event\":\"devices\",\"devices\":[");
    EnterCriticalSection(&g_devLock);
    for (int i = 0; i < g_deviceCount; i++) {
        DeviceInfo *d = &g_devices[i];
        if (i > 0) pos += (size_t)snprintf(buf + pos, 65536 - pos, ",");
        pos += (size_t)snprintf(buf + pos, 65536 - pos, "{\"id\":\"");
        json_escape_append(buf, 65536, &pos, d->id);
        pos += (size_t)snprintf(buf + pos, 65536 - pos, "\",\"name\":\"");
        json_escape_append(buf, 65536, &pos, d->name);
        pos += (size_t)snprintf(buf + pos, 65536 - pos, "\",\"vendor\":\"");
        json_escape_append(buf, 65536, &pos, d->vendor);
        pos += (size_t)snprintf(buf + pos, 65536 - pos, "\",\"kind\":\"");
        json_escape_append(buf, 65536, &pos, d->effectiveKind);
        pos += (size_t)snprintf(buf + pos, 65536 - pos, "\",\"detectedKind\":\"");
        json_escape_append(buf, 65536, &pos, d->kind);
        pos += (size_t)snprintf(buf + pos, 65536 - pos, "\",\"connection\":\"");
        json_escape_append(buf, 65536, &pos, d->connection);
        pos += (size_t)snprintf(buf + pos, 65536 - pos, "\",\"confidence\":\"");
        json_escape_append(buf, 65536, &pos, d->confidence);
        pos += (size_t)snprintf(buf + pos, 65536 - pos, "\",\"ancestor\":\"");
        json_escape_append(buf, 65536, &pos, d->ancestor);
        pos += (size_t)snprintf(buf + pos, 65536 - pos,
            "\",\"vid\":\"%04X\",\"pid\":\"%04X\",\"buttons\":%d,\"hasHWheel\":%s,\"active\":%s,\"disabled\":%s}",
            d->vid, d->pid, d->buttons,
            d->hasHWheel ? "true" : "false",
            d->active ? "true" : "false",
            d->disabled ? "true" : "false");
    }
    LeaveCriticalSection(&g_devLock);
    pos += (size_t)snprintf(buf + pos, 65536 - pos, "]}");
    emit_line(buf);
    free(buf);
}

static void emit_signal(
    const char *signalName,
    const char *phase,
    int x, int y,
    int delta,
    const char *appExe,
    const char *appTitle,
    const char *deviceId,
    const char *deviceName,
    const char *deviceKind,
    const char *outcome,
    const char *ruleId,
    const char *ruleTitle,
    const char *actionLabel
) {
    char buf[2048];
    size_t pos = 0;
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos,
        "{\"event\":\"signal\",\"ts\":%lu,\"signal\":\"", (unsigned long)GetTickCount());
    json_escape_append(buf, sizeof(buf), &pos, signalName);
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"phase\":\"");
    json_escape_append(buf, sizeof(buf), &pos, phase);
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"x\":%d,\"y\":%d,\"delta\":%d,\"app\":\"", x, y, delta);
    json_escape_append(buf, sizeof(buf), &pos, appExe ? appExe : "");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"title\":\"");
    json_escape_append(buf, sizeof(buf), &pos, appTitle ? appTitle : "");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"deviceId\":\"");
    json_escape_append(buf, sizeof(buf), &pos, deviceId ? deviceId : "unknown");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"deviceName\":\"");
    json_escape_append(buf, sizeof(buf), &pos, deviceName ? deviceName : "Pointer Device");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"deviceKind\":\"");
    json_escape_append(buf, sizeof(buf), &pos, deviceKind ? deviceKind : "all");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"outcome\":\"");
    json_escape_append(buf, sizeof(buf), &pos, outcome ? outcome : "pass");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"ruleId\":\"");
    json_escape_append(buf, sizeof(buf), &pos, ruleId ? ruleId : "");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"ruleTitle\":\"");
    json_escape_append(buf, sizeof(buf), &pos, ruleTitle ? ruleTitle : "");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"action\":\"");
    json_escape_append(buf, sizeof(buf), &pos, actionLabel ? actionLabel : "");
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\"}");
    emit_line(buf);
}

/* ============================================================
 * Vendor Lookup & Device Enumeration (walks full PnP chain!)
 * ============================================================ */
static const char *lookup_vendor(uint16_t vid) {
    switch (vid) {
        case 0x046D: return "Logitech";
        case 0x1532: return "Razer";
        case 0x045E: return "Microsoft";
        case 0x04F3: return "ELAN";
        case 0x06CB: return "Synaptics";
        case 0x0488: return "Cirque / Alps";
        case 0x17EF: return "Lenovo";
        case 0x1038: return "SteelSeries";
        case 0x1B1C: return "Corsair";
        case 0x0B05: return "ASUS";
        case 0x05AC: return "Apple";
        case 0x04B4: return "Cypress";
        case 0x258A: return "BY Tech";
        case 0x32C2: return "Keychron / OEM";
        case 0x1D57: return "Xenta";
        case 0x093A: return "PixArt";
        case 0x24AE: return "Rapoo";
        case 0x03F0: return "HP";
        case 0x413C: return "Dell";
        case 0x1028: return "Dell";
        case 0x2717: return "Xiaomi";
        case 0x30FA: return "Instant Micro";
        case 0x18F8: return "Maxxter";
        case 0x04CA: return "Lite-On";
        case 0x2C2F: return "Glacier";
        case 0x1050: return "Yubico";
        case 0x3554: return "Compx / Wireless";
        case 0x25A7: return "Areson / 2.4G";
        case 0x1EA7: return "SHARKOON";
        case 0x056A: return "Wacom";
        default: return "";
    }
}

static void extract_vid_pid(const char *s, uint16_t *vid, uint16_t *pid) {
    *vid = 0; *pid = 0;
    const char *v = strstr(s, "vid_");
    if (!v) v = strstr(s, "VID_");
    if (v) *vid = (uint16_t)strtoul(v + 4, NULL, 16);
    const char *p = strstr(s, "pid_");
    if (!p) p = strstr(s, "PID_");
    if (p) *pid = (uint16_t)strtoul(p + 4, NULL, 16);
}

static void raw_path_to_instance_id(const char *rawPath, char *outId, size_t outCap) {
    /* \\?\HID#DELL08B8&Col01#5&506df4&0&0000#{378de44c-...} -> HID\DELL08B8&Col01\5&506df4&0&0000 */
    const char *start = rawPath;
    if (strncmp(start, "\\\\?\\", 4) == 0 || strncmp(start, "\\\\.\\", 4) == 0) start += 4;
    size_t i = 0;
    while (start[i] && start[i] != '{' && i + 1 < outCap) {
        outId[i] = (start[i] == '#') ? '\\' : start[i];
        i++;
    }
    while (i > 0 && outId[i - 1] == '\\') i--;
    outId[i] = '\0';
}

static void get_devnode_prop_utf8(DEVINST dev, ULONG prop, char *out, int outCap) {
    out[0] = '\0';
    wchar_t wbuf[512];
    ULONG sz = sizeof(wbuf);
    if (CM_Get_DevNode_Registry_PropertyW(dev, prop, NULL, wbuf, &sz, 0) == CR_SUCCESS) {
        wbuf[511] = L'\0';
        wide_to_utf8(wbuf, out, outCap);
    }
}

static bool has_internal_keyword(const char *s) {
    if (!s || !*s) return false;
    return str_icontains(s, "touchpad") ||
           str_icontains(s, "touch pad") ||
           str_icontains(s, "trackpad") ||
           str_icontains(s, "glidepoint") ||
           str_icontains(s, "trackpoint") ||
           str_icontains(s, "pointing stick") ||
           str_icontains(s, "synaptics") ||
           str_icontains(s, "elan") ||
           str_icontains(s, "alps") ||
           str_icontains(s, "ps/2") ||
           str_icontains(s, "precision touch") ||
           str_icontains(s, "internal");
}

static bool check_siblings_for_touchpad(DEVINST parent) {
    DEVINST child = 0;
    if (CM_Get_Child(&child, parent, 0) != CR_SUCCESS) return false;
    for (int i = 0; i < 16; i++) {
        char desc[256] = {0}, fname[256] = {0};
        get_devnode_prop_utf8(child, CM_DRP_DEVICEDESC, desc, sizeof(desc));
        get_devnode_prop_utf8(child, CM_DRP_FRIENDLYNAME, fname, sizeof(fname));
        if (has_internal_keyword(desc) || has_internal_keyword(fname)) return true;
        DEVINST next = 0;
        if (CM_Get_Sibling(&next, child, 0) != CR_SUCCESS) break;
        child = next;
    }
    return false;
}

static void apply_device_overrides_locked(DeviceInfo *d) {
    strcpy(d->effectiveKind, d->kind);
    d->disabled = false;
    for (int i = 0; i < g_cfg.overrideCount; i++) {
        if (_stricmp(g_cfg.overrides[i].id, d->id) == 0) {
            if (g_cfg.overrides[i].kindOverride[0]) {
                strncpy(d->effectiveKind, g_cfg.overrides[i].kindOverride, sizeof(d->effectiveKind) - 1);
                d->effectiveKind[sizeof(d->effectiveKind) - 1] = '\0';
            }
            d->disabled = g_cfg.overrides[i].disabled;
            break;
        }
    }
}

static void classify_device(DeviceInfo *d, const char *instanceId) {
    strcpy(d->kind, "external");
    strcpy(d->connection, "HID");
    strcpy(d->confidence, "low");
    d->ancestor[0] = '\0';

    if (str_icontains(instanceId, "RDP_") || str_icontains(instanceId, "ROOT\\")) {
        strcpy(d->kind, "virtual");
        strcpy(d->connection, "Virtual");
        strcpy(d->confidence, "high");
        strcpy(d->name, "Virtual Pointer");
        return;
    }

    wchar_t winst[320];
    utf8_to_wide(instanceId, winst, 320);

    DEVINST cur = 0;
    bool foundInternal = false;
    bool foundBT = false;
    bool foundUSB = false;
    bool foundPS2 = false;
    bool foundI2C = false;
    bool foundACPI = false;
    char bestName[160] = {0};
    char bestVendor[64] = {0};

    if (CM_Locate_DevNodeW(&cur, winst, CM_LOCATE_DEVNODE_NORMAL) == CR_SUCCESS) {
        DEVINST node = cur;
        for (int depth = 0; depth < 10; depth++) {
            wchar_t wnid[320];
            char nid[320] = {0};
            if (CM_Get_Device_IDW(node, wnid, 320, 0) == CR_SUCCESS) {
                wide_to_utf8(wnid, nid, sizeof(nid));
            }
            char desc[256] = {0}, fname[256] = {0}, mfg[128] = {0};
            get_devnode_prop_utf8(node, CM_DRP_FRIENDLYNAME, fname, sizeof(fname));
            get_devnode_prop_utf8(node, CM_DRP_DEVICEDESC, desc, sizeof(desc));
            get_devnode_prop_utf8(node, CM_DRP_MFG, mfg, sizeof(mfg));

            if (depth == 1) {
                strncpy(d->ancestor, nid, sizeof(d->ancestor) - 1);
            }

            if (has_internal_keyword(desc) || has_internal_keyword(fname) || has_internal_keyword(mfg)) {
                foundInternal = true;
            }
            if (_strnicmp(nid, "ACPI\\", 5) == 0) {
                foundACPI = true;
                if (str_icontains(nid, "PNP0F") || str_icontains(nid, "MSF") || str_icontains(nid, "SYN") ||
                    str_icontains(nid, "ETD") || str_icontains(nid, "ELAN") || str_icontains(nid, "DLL") ||
                    str_icontains(nid, "DELL") || str_icontains(nid, "ALPS") || str_icontains(nid, "ALP") ||
                    str_icontains(nid, "FTCS") || str_icontains(nid, "GXTP") || str_icontains(nid, "CUST")) {
                    foundInternal = true;
                }
            }
            if (_strnicmp(nid, "I2C\\", 4) == 0 || str_icontains(desc, "I2C HID")) foundI2C = true;
            if (_strnicmp(nid, "SERIO\\", 6) == 0 || str_icontains(nid, "PNP0F")) foundPS2 = true;
            if (_strnicmp(nid, "BTHENUM\\", 8) == 0 || _strnicmp(nid, "BTHLE", 5) == 0 || _strnicmp(nid, "BTH\\", 4) == 0) foundBT = true;
            if (_strnicmp(nid, "USB\\", 4) == 0 || str_icontains(desc, "USB Input")) foundUSB = true;

            /* Check sibling HID collections of parent (e.g. DELL08B8 Col02/Col03 Touchpad!) */
            if (depth == 1 && check_siblings_for_touchpad(node)) {
                foundInternal = true;
            }

            /* Prefer descriptive non-generic names */
            const char *cand = fname[0] ? fname : desc;
            if (cand[0] &&
                !str_icontains(cand, "HID-compliant mouse") &&
                !str_icontains(cand, "USB Input Device") &&
                !str_icontains(cand, "I2C HID Device") &&
                !str_icontains(cand, "PCI Express") &&
                !str_icontains(cand, "Root Complex") &&
                !str_icontains(cand, "Microsoft ACPI") &&
                !str_icontains(cand, "Serial IO") &&
                !str_icontains(cand, "Composite Device") &&
                depth <= 3 && !bestName[0]) {
                strncpy(bestName, cand, sizeof(bestName) - 1);
            }
            if (!bestVendor[0] && mfg[0] &&
                !str_icontains(mfg, "(Standard") &&
                !str_icontains(mfg, "Microsoft") &&
                !str_icontains(mfg, "Intel") &&
                depth <= 2) {
                strncpy(bestVendor, mfg, sizeof(bestVendor) - 1);
            }

            if (foundACPI && depth >= 2) break;
            if (depth >= 4 && (foundUSB || foundBT) && bestName[0]) break;

            DEVINST parent = 0;
            if (CM_Get_Parent(&parent, node, 0) != CR_SUCCESS || parent == node) break;
            node = parent;
        }
    }

    const char *vidVendor = lookup_vendor(d->vid);
    if (vidVendor[0]) strncpy(d->vendor, vidVendor, sizeof(d->vendor) - 1);
    else if (bestVendor[0]) strncpy(d->vendor, bestVendor, sizeof(d->vendor) - 1);
    else strcpy(d->vendor, foundInternal ? "Integrated" : "Generic HID");

    if (foundInternal || (foundACPI && !foundUSB && !foundBT) || foundPS2) {
        strcpy(d->kind, "internal");
        strcpy(d->confidence, "high");
        if (foundPS2) strcpy(d->connection, "PS/2");
        else if (foundI2C || foundACPI) strcpy(d->connection, "ACPI / I2C");
        else strcpy(d->connection, "Internal HID");
    } else if (foundBT) {
        strcpy(d->kind, "external");
        strcpy(d->connection, "Bluetooth");
        strcpy(d->confidence, "high");
    } else if (foundUSB) {
        strcpy(d->kind, "external");
        strcpy(d->connection, "USB");
        strcpy(d->confidence, "high");
    } else if (d->vid != 0) {
        strcpy(d->kind, "external");
        strcpy(d->connection, "HID Wireless/USB");
        strcpy(d->confidence, "medium");
    }

    if (bestName[0]) {
        strncpy(d->name, bestName, sizeof(d->name) - 1);
    } else if (strcmp(d->kind, "internal") == 0) {
        if (d->vendor[0] && strcmp(d->vendor, "Integrated") != 0)
            snprintf(d->name, sizeof(d->name), "%s Internal Touchpad", d->vendor);
        else
            strcpy(d->name, "Internal Touchpad");
    } else if (vidVendor[0]) {
        snprintf(d->name, sizeof(d->name), "%s Mouse (%04X:%04X)", vidVendor, d->vid, d->pid);
    } else if (d->vid != 0) {
        snprintf(d->name, sizeof(d->name), "External Mouse (%04X:%04X)", d->vid, d->pid);
    } else {
        strcpy(d->name, "HID Pointer Device");
    }
}

static void rescan_devices(void) {
    UINT numDevices = 0;
    if (GetRawInputDeviceList(NULL, &numDevices, sizeof(RAWINPUTDEVICELIST)) != 0 || numDevices == 0) {
        EnterCriticalSection(&g_devLock);
        g_deviceCount = 0;
        LeaveCriticalSection(&g_devLock);
        emit_devices();
        return;
    }

    RAWINPUTDEVICELIST *list = (RAWINPUTDEVICELIST *)calloc(numDevices, sizeof(RAWINPUTDEVICELIST));
    if (!list) return;
    UINT fetched = GetRawInputDeviceList(list, &numDevices, sizeof(RAWINPUTDEVICELIST));
    if (fetched == (UINT)-1) { free(list); return; }

    DeviceInfo temp[MAX_DEVICES];
    int count = 0;
    memset(temp, 0, sizeof(temp));

    for (UINT i = 0; i < fetched && count < MAX_DEVICES; i++) {
        if (list[i].dwType != RIM_TYPEMOUSE) continue;

        UINT pathLen = 0;
        GetRawInputDeviceInfoW(list[i].hDevice, RIDI_DEVICENAME, NULL, &pathLen);
        if (pathLen == 0 || pathLen > 310) continue;

        wchar_t wpath[320] = {0};
        if ((int)GetRawInputDeviceInfoW(list[i].hDevice, RIDI_DEVICENAME, wpath, &pathLen) <= 0) continue;

        char rawPath[320] = {0};
        wide_to_utf8(wpath, rawPath, sizeof(rawPath));
        char instId[260] = {0};
        raw_path_to_instance_id(rawPath, instId, sizeof(instId));
        if (!instId[0]) continue;

        DeviceInfo *d = &temp[count];
        d->hDevice = list[i].hDevice;
        strncpy(d->rawPath, rawPath, sizeof(d->rawPath) - 1);
        str_copy_lower(instId, d->id, sizeof(d->id));
        extract_vid_pid(instId, &d->vid, &d->pid);

        RID_DEVICE_INFO rdi;
        rdi.cbSize = sizeof(rdi);
        UINT rdiSz = sizeof(rdi);
        if (GetRawInputDeviceInfoW(list[i].hDevice, RIDI_DEVICEINFO, &rdi, &rdiSz) > 0 && rdi.dwType == RIM_TYPEMOUSE) {
            d->buttons = (int)rdi.mouse.dwNumberOfButtons;
            d->hasHWheel = rdi.mouse.fHasHorizontalWheel ? true : false;
        } else {
            d->buttons = 3;
        }
        d->active = true;
        classify_device(d, instId);
        count++;
    }
    free(list);

    EnterCriticalSection(&g_cfgLock);
    for (int i = 0; i < count; i++) apply_device_overrides_locked(&temp[i]);
    LeaveCriticalSection(&g_cfgLock);

    EnterCriticalSection(&g_devLock);
    memcpy(g_devices, temp, (size_t)count * sizeof(DeviceInfo));
    g_deviceCount = count;
    LeaveCriticalSection(&g_devLock);

    emit_devices();
}

static int find_device_idx_by_handle(HANDLE hDevice) {
    for (int i = 0; i < g_deviceCount; i++) {
        if (g_devices[i].hDevice == hDevice) return i;
    }
    return -1;
}

/* ============================================================
 * Foreground / Cursor Window & PID Cache
 * ============================================================ */
static void query_hwnd_app(HWND hwnd, char *outExe, size_t exeCap, char *outTitle, size_t titleCap, DWORD *outPid) {
    outExe[0] = '\0';
    outTitle[0] = '\0';
    if (outPid) *outPid = 0;
    if (!hwnd) return;

    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (!pid) return;
    if (outPid) *outPid = pid;

    wchar_t wtitle[160] = {0};
    GetWindowTextW(hwnd, wtitle, 160);
    wide_to_utf8(wtitle, outTitle, (int)titleCap);

    DWORD now = GetTickCount();
    for (int i = 0; i < MAX_PID_CACHE; i++) {
        if (g_pidCache[i].pid == pid && (now - g_pidCache[i].tick) < 4000) {
            strncpy(outExe, g_pidCache[i].exe, exeCap - 1);
            outExe[exeCap - 1] = '\0';
            return;
        }
    }

    char exeName[128] = {0};
    char fullPath[320] = {0};
    HANDLE hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (hProc) {
        wchar_t wpath[320] = {0};
        DWORD len = 320;
        if (QueryFullProcessImageNameW(hProc, 0, wpath, &len)) {
            wide_to_utf8(wpath, fullPath, sizeof(fullPath));
            const char *slash = strrchr(fullPath, '\\');
            str_copy_lower(slash ? slash + 1 : fullPath, exeName, sizeof(exeName));
        }
        CloseHandle(hProc);
    }

    if (!exeName[0]) strcpy(exeName, "unknown.exe");
    PidCacheEntry *e = &g_pidCache[g_pidCacheCursor % MAX_PID_CACHE];
    g_pidCacheCursor++;
    e->pid = pid;
    e->tick = now;
    strncpy(e->exe, exeName, sizeof(e->exe) - 1);
    strncpy(e->fullPath, fullPath, sizeof(e->fullPath) - 1);
    strncpy(e->title, outTitle, sizeof(e->title) - 1);

    strncpy(outExe, exeName, exeCap - 1);
    outExe[exeCap - 1] = '\0';
}

/* ============================================================
 * Enumerate visible running apps (sent over JSON IPC)
 * ============================================================ */
typedef struct {
    char exe[128];
    char title[160];
    char path[320];
} AppItem;

typedef struct {
    AppItem items[64];
    int count;
} EnumAppsCtx;

static BOOL CALLBACK enum_windows_cb(HWND hwnd, LPARAM lParam) {
    EnumAppsCtx *ctx = (EnumAppsCtx *)lParam;
    if (ctx->count >= 64) return FALSE;
    if (!IsWindowVisible(hwnd)) return TRUE;
    LONG exStyle = GetWindowLongW(hwnd, GWL_EXSTYLE);
    if (exStyle & WS_EX_TOOLWINDOW) return TRUE;
    if (GetWindow(hwnd, GW_OWNER) != NULL) return TRUE;

    int titleLen = GetWindowTextLengthW(hwnd);
    if (titleLen <= 0) return TRUE;

    DWORD pid = 0;
    GetWindowThreadProcessId(hwnd, &pid);
    if (!pid) return TRUE;

    char fullPath[320] = {0}, exe[128] = {0}, title[160] = {0};
    wchar_t wtitle[160] = {0};
    GetWindowTextW(hwnd, wtitle, 160);
    wide_to_utf8(wtitle, title, sizeof(title));

    HANDLE hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
    if (hProc) {
        wchar_t wpath[320] = {0};
        DWORD len = 320;
        if (QueryFullProcessImageNameW(hProc, 0, wpath, &len)) {
            wide_to_utf8(wpath, fullPath, sizeof(fullPath));
            const char *slash = strrchr(fullPath, '\\');
            str_copy_lower(slash ? slash + 1 : fullPath, exe, sizeof(exe));
        }
        CloseHandle(hProc);
    }
    if (!exe[0] || strcmp(exe, "textinputhost.exe") == 0 || strcmp(exe, "applicationframehost.exe") == 0)
        return TRUE;

    /* Skip duplicate exe unless it's PinMouse? Actually group by exe */
    for (int i = 0; i < ctx->count; i++) {
        if (strcmp(ctx->items[i].exe, exe) == 0) return TRUE;
    }
    AppItem *a = &ctx->items[ctx->count++];
    strncpy(a->exe, exe, sizeof(a->exe) - 1);
    strncpy(a->title, title, sizeof(a->title) - 1);
    strncpy(a->path, fullPath, sizeof(a->path) - 1);
    return TRUE;
}

static void emit_running_apps(void) {
    EnumAppsCtx ctx;
    memset(&ctx, 0, sizeof(ctx));
    EnumWindows(enum_windows_cb, (LPARAM)&ctx);

    char *buf = (char *)malloc(32768);
    if (!buf) return;
    size_t pos = 0;
    pos += (size_t)snprintf(buf + pos, 32768 - pos, "{\"event\":\"apps\",\"apps\":[");
    for (int i = 0; i < ctx.count; i++) {
        if (i > 0) pos += (size_t)snprintf(buf + pos, 32768 - pos, ",");
        pos += (size_t)snprintf(buf + pos, 32768 - pos, "{\"exe\":\"");
        json_escape_append(buf, 32768, &pos, ctx.items[i].exe);
        pos += (size_t)snprintf(buf + pos, 32768 - pos, "\",\"title\":\"");
        json_escape_append(buf, 32768, &pos, ctx.items[i].title);
        pos += (size_t)snprintf(buf + pos, 32768 - pos, "\",\"path\":\"");
        json_escape_append(buf, 32768, &pos, ctx.items[i].path);
        pos += (size_t)snprintf(buf + pos, 32768 - pos, "\"}");
    }
    pos += (size_t)snprintf(buf + pos, 32768 - pos, "]}");
    emit_line(buf);
    free(buf);
}

/* ============================================================
 * Key Name -> Virtual Key Code Mapping
 * ============================================================ */
static WORD key_name_to_vk(const char *raw) {
    if (!raw || !*raw) return 0;
    char k[64];
    str_copy_lower(raw, k, sizeof(k));

    if (strcmp(k, "ctrl") == 0 || strcmp(k, "control") == 0 || strcmp(k, "lctrl") == 0) return VK_CONTROL;
    if (strcmp(k, "rctrl") == 0) return VK_RCONTROL;
    if (strcmp(k, "shift") == 0 || strcmp(k, "lshift") == 0) return VK_SHIFT;
    if (strcmp(k, "rshift") == 0) return VK_RSHIFT;
    if (strcmp(k, "alt") == 0 || strcmp(k, "lalt") == 0) return VK_MENU;
    if (strcmp(k, "ralt") == 0) return VK_RMENU;
    if (strcmp(k, "win") == 0 || strcmp(k, "meta") == 0 || strcmp(k, "super") == 0 || strcmp(k, "lwin") == 0) return VK_LWIN;
    if (strcmp(k, "enter") == 0 || strcmp(k, "return") == 0) return VK_RETURN;
    if (strcmp(k, "esc") == 0 || strcmp(k, "escape") == 0) return VK_ESCAPE;
    if (strcmp(k, "tab") == 0) return VK_TAB;
    if (strcmp(k, "space") == 0 || strcmp(k, " ") == 0) return VK_SPACE;
    if (strcmp(k, "backspace") == 0 || strcmp(k, "bksp") == 0) return VK_BACK;
    if (strcmp(k, "delete") == 0 || strcmp(k, "del") == 0) return VK_DELETE;
    if (strcmp(k, "insert") == 0 || strcmp(k, "ins") == 0) return VK_INSERT;
    if (strcmp(k, "home") == 0) return VK_HOME;
    if (strcmp(k, "end") == 0) return VK_END;
    if (strcmp(k, "pageup") == 0 || strcmp(k, "pgup") == 0) return VK_PRIOR;
    if (strcmp(k, "pagedown") == 0 || strcmp(k, "pgdn") == 0) return VK_NEXT;
    if (strcmp(k, "up") == 0 || strcmp(k, "arrowup") == 0) return VK_UP;
    if (strcmp(k, "down") == 0 || strcmp(k, "arrowdown") == 0) return VK_DOWN;
    if (strcmp(k, "left") == 0 || strcmp(k, "arrowleft") == 0) return VK_LEFT;
    if (strcmp(k, "right") == 0 || strcmp(k, "arrowright") == 0) return VK_RIGHT;
    if (strcmp(k, "capslock") == 0) return VK_CAPITAL;
    if (strcmp(k, "printscreen") == 0 || strcmp(k, "prtsc") == 0) return VK_SNAPSHOT;
    if (strcmp(k, "plus") == 0 || strcmp(k, "=") == 0 || strcmp(k, "equal") == 0) return VK_OEM_PLUS;
    if (strcmp(k, "minus") == 0 || strcmp(k, "-") == 0) return VK_OEM_MINUS;
    if (strcmp(k, "/") == 0 || strcmp(k, "slash") == 0) return VK_OEM_2;
    if (strcmp(k, "\\") == 0 || strcmp(k, "backslash") == 0) return VK_OEM_5;
    if (strcmp(k, "`") == 0 || strcmp(k, "backtick") == 0 || strcmp(k, "tilde") == 0) return VK_OEM_3;
    if (strcmp(k, "[") == 0 || strcmp(k, "bracketleft") == 0) return VK_OEM_4;
    if (strcmp(k, "]") == 0 || strcmp(k, "bracketright") == 0) return VK_OEM_6;
    if (strcmp(k, ";") == 0 || strcmp(k, "semicolon") == 0) return VK_OEM_1;
    if (strcmp(k, "'") == 0 || strcmp(k, "quote") == 0) return VK_OEM_7;
    if (strcmp(k, ",") == 0 || strcmp(k, "comma") == 0) return VK_OEM_COMMA;
    if (strcmp(k, ".") == 0 || strcmp(k, "period") == 0) return VK_OEM_PERIOD;

    if (k[0] == 'f' && isdigit((unsigned char)k[1])) {
        int fn = atoi(k + 1);
        if (fn >= 1 && fn <= 24) return (WORD)(VK_F1 + fn - 1);
    }
    if (strlen(k) == 1) {
        char c = k[0];
        if (c >= 'a' && c <= 'z') return (WORD)toupper((unsigned char)c);
        if (c >= '0' && c <= '9') return (WORD)c;
    }
    return 0;
}

static int parse_key_combo(const char *comboStr, WORD outVks[MAX_KEYS_IN_COMBO]) {
    if (!comboStr || !*comboStr) return 0;
    char copy[256];
    strncpy(copy, comboStr, sizeof(copy) - 1);
    copy[sizeof(copy) - 1] = '\0';
    int count = 0;
    char *tok = strtok(copy, "+");
    while (tok && count < MAX_KEYS_IN_COMBO) {
        while (*tok == ' ') tok++;
        size_t len = strlen(tok);
        while (len > 0 && tok[len - 1] == ' ') tok[--len] = '\0';
        WORD vk = key_name_to_vk(tok);
        if (vk) outVks[count++] = vk;
        tok = strtok(NULL, "+");
    }
    return count;
}

static TriggerType parse_trigger(const char *s) {
    if (!s) return TRIG_NONE;
    if (_stricmp(s, "left_click") == 0) return TRIG_LEFT_CLICK;
    if (_stricmp(s, "right_click") == 0) return TRIG_RIGHT_CLICK;
    if (_stricmp(s, "middle_click") == 0) return TRIG_MIDDLE_CLICK;
    if (_stricmp(s, "x1_click") == 0) return TRIG_X1_CLICK;
    if (_stricmp(s, "x2_click") == 0) return TRIG_X2_CLICK;
    if (_stricmp(s, "left_double") == 0) return TRIG_LEFT_DOUBLE;
    if (_stricmp(s, "scroll_up") == 0) return TRIG_SCROLL_UP;
    if (_stricmp(s, "scroll_down") == 0) return TRIG_SCROLL_DOWN;
    if (_stricmp(s, "scroll_left") == 0) return TRIG_SCROLL_LEFT;
    if (_stricmp(s, "scroll_right") == 0) return TRIG_SCROLL_RIGHT;
    return TRIG_NONE;
}

static ActionType parse_action_type(const char *s) {
    if (!s) return ACT_PASS;
    if (_stricmp(s, "pass") == 0) return ACT_PASS;
    if (_stricmp(s, "block") == 0) return ACT_BLOCK;
    if (_stricmp(s, "mouse_click") == 0) return ACT_MOUSE_CLICK;
    if (_stricmp(s, "scroll") == 0) return ACT_SCROLL;
    if (_stricmp(s, "keys") == 0) return ACT_KEYS;
    if (_stricmp(s, "text") == 0) return ACT_TEXT;
    if (_stricmp(s, "media") == 0) return ACT_MEDIA;
    if (_stricmp(s, "system") == 0) return ACT_SYSTEM;
    if (_stricmp(s, "macro") == 0) return ACT_MACRO;
    if (_stricmp(s, "open_url") == 0) return ACT_OPEN_URL;
    if (_stricmp(s, "launch_app") == 0) return ACT_LAUNCH_APP;
    return ACT_PASS;
}

static uint8_t parse_mod_array(JVal *arr) {
    if (!arr || arr->type != J_ARR) return 0;
    uint8_t mask = 0;
    for (size_t i = 0; i < arr->len; i++) {
        if (arr->items[i]->type != J_STR) continue;
        const char *m = arr->items[i]->sval;
        if (_stricmp(m, "ctrl") == 0) mask |= 1;
        else if (_stricmp(m, "shift") == 0) mask |= 2;
        else if (_stricmp(m, "alt") == 0) mask |= 4;
        else if (_stricmp(m, "win") == 0) mask |= 8;
    }
    return mask;
}

static uint8_t current_mod_mask(void) {
    uint8_t m = 0;
    if (GetAsyncKeyState(VK_CONTROL) & 0x8000) m |= 1;
    if (GetAsyncKeyState(VK_SHIFT) & 0x8000) m |= 2;
    if (GetAsyncKeyState(VK_MENU) & 0x8000) m |= 4;
    if ((GetAsyncKeyState(VK_LWIN) & 0x8000) || (GetAsyncKeyState(VK_RWIN) & 0x8000)) m |= 8;
    return m;
}

/* ============================================================
 * SendInput Helpers (always tagged with PINMOUSE_MAGIC)
 * ============================================================ */
static bool is_extended_vk(WORD vk) {
    switch (vk) {
        case VK_RCONTROL: case VK_RMENU: case VK_LWIN: case VK_RWIN:
        case VK_INSERT: case VK_DELETE: case VK_HOME: case VK_END:
        case VK_PRIOR: case VK_NEXT: case VK_LEFT: case VK_RIGHT:
        case VK_UP: case VK_DOWN: case VK_SNAPSHOT:
        case VK_VOLUME_MUTE: case VK_VOLUME_DOWN: case VK_VOLUME_UP:
        case VK_MEDIA_NEXT_TRACK: case VK_MEDIA_PREV_TRACK: case VK_MEDIA_PLAY_PAUSE:
            return true;
        default:
            return false;
    }
}

static void send_key_event(WORD vk, bool up) {
    INPUT in;
    memset(&in, 0, sizeof(in));
    in.type = INPUT_KEYBOARD;
    in.ki.wVk = vk;
    in.ki.dwFlags = (up ? KEYEVENTF_KEYUP : 0) | (is_extended_vk(vk) ? KEYEVENTF_EXTENDEDKEY : 0);
    in.ki.dwExtraInfo = (ULONG_PTR)PINMOUSE_MAGIC;
    SendInput(1, &in, sizeof(INPUT));
}

static void send_vk_combo(const WORD *vks, int count) {
    if (count <= 0) return;
    INPUT ins[MAX_KEYS_IN_COMBO * 2];
    int n = 0;
    for (int i = 0; i < count && n < MAX_KEYS_IN_COMBO; i++) {
        memset(&ins[n], 0, sizeof(INPUT));
        ins[n].type = INPUT_KEYBOARD;
        ins[n].ki.wVk = vks[i];
        ins[n].ki.dwFlags = is_extended_vk(vks[i]) ? KEYEVENTF_EXTENDEDKEY : 0;
        ins[n].ki.dwExtraInfo = (ULONG_PTR)PINMOUSE_MAGIC;
        n++;
    }
    for (int i = count - 1; i >= 0 && n < MAX_KEYS_IN_COMBO * 2; i--) {
        memset(&ins[n], 0, sizeof(INPUT));
        ins[n].type = INPUT_KEYBOARD;
        ins[n].ki.wVk = vks[i];
        ins[n].ki.dwFlags = KEYEVENTF_KEYUP | (is_extended_vk(vks[i]) ? KEYEVENTF_EXTENDEDKEY : 0);
        ins[n].ki.dwExtraInfo = (ULONG_PTR)PINMOUSE_MAGIC;
        n++;
    }
    SendInput((UINT)n, ins, sizeof(INPUT));
}

static void send_unicode_text(const wchar_t *text) {
    if (!text || !*text) return;
    for (size_t i = 0; text[i]; i++) {
        INPUT ins[2];
        memset(ins, 0, sizeof(ins));
        ins[0].type = INPUT_KEYBOARD;
        ins[0].ki.wScan = text[i];
        ins[0].ki.dwFlags = KEYEVENTF_UNICODE;
        ins[0].ki.dwExtraInfo = (ULONG_PTR)PINMOUSE_MAGIC;
        ins[1].type = INPUT_KEYBOARD;
        ins[1].ki.wScan = text[i];
        ins[1].ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
        ins[1].ki.dwExtraInfo = (ULONG_PTR)PINMOUSE_MAGIC;
        SendInput(2, ins, sizeof(INPUT));
    }
}

static void send_mouse_btn_phase(const char *btn, bool down) {
    INPUT in;
    memset(&in, 0, sizeof(in));
    in.type = INPUT_MOUSE;
    in.mi.dwExtraInfo = (ULONG_PTR)PINMOUSE_MAGIC;
    if (_stricmp(btn, "left") == 0) in.mi.dwFlags = down ? MOUSEEVENTF_LEFTDOWN : MOUSEEVENTF_LEFTUP;
    else if (_stricmp(btn, "right") == 0) in.mi.dwFlags = down ? MOUSEEVENTF_RIGHTDOWN : MOUSEEVENTF_RIGHTUP;
    else if (_stricmp(btn, "middle") == 0) in.mi.dwFlags = down ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_MIDDLEUP;
    else if (_stricmp(btn, "x1") == 0) { in.mi.dwFlags = down ? MOUSEEVENTF_XDOWN : MOUSEEVENTF_XUP; in.mi.mouseData = XBUTTON1; }
    else if (_stricmp(btn, "x2") == 0) { in.mi.dwFlags = down ? MOUSEEVENTF_XDOWN : MOUSEEVENTF_XUP; in.mi.mouseData = XBUTTON2; }
    else return;
    SendInput(1, &in, sizeof(INPUT));
}

static bool is_holdable_mouse_target(const char *target) {
    return _stricmp(target, "left") == 0 ||
           _stricmp(target, "right") == 0 ||
           _stricmp(target, "middle") == 0 ||
           _stricmp(target, "x1") == 0 ||
           _stricmp(target, "x2") == 0;
}

static void send_mouse_click_action(const char *target) {
    if (_stricmp(target, "double_left") == 0) {
        send_mouse_btn_phase("left", true); send_mouse_btn_phase("left", false);
        Sleep(40);
        send_mouse_btn_phase("left", true); send_mouse_btn_phase("left", false);
    } else if (_stricmp(target, "triple_left") == 0) {
        for (int i = 0; i < 3; i++) {
            send_mouse_btn_phase("left", true); send_mouse_btn_phase("left", false);
            if (i < 2) Sleep(35);
        }
    } else {
        send_mouse_btn_phase(target, true);
        send_mouse_btn_phase(target, false);
    }
}

static void send_scroll_action(const char *dir, int steps) {
    if (steps <= 0) steps = 3;
    if (steps > 20) steps = 20;
    INPUT in;
    memset(&in, 0, sizeof(in));
    in.type = INPUT_MOUSE;
    in.mi.dwExtraInfo = (ULONG_PTR)PINMOUSE_MAGIC;
    int delta = steps * WHEEL_DELTA;
    if (_stricmp(dir, "up") == 0) { in.mi.dwFlags = MOUSEEVENTF_WHEEL; in.mi.mouseData = (DWORD)delta; }
    else if (_stricmp(dir, "down") == 0) { in.mi.dwFlags = MOUSEEVENTF_WHEEL; in.mi.mouseData = (DWORD)(-delta); }
    else if (_stricmp(dir, "right") == 0) { in.mi.dwFlags = MOUSEEVENTF_HWHEEL; in.mi.mouseData = (DWORD)delta; }
    else if (_stricmp(dir, "left") == 0) { in.mi.dwFlags = MOUSEEVENTF_HWHEEL; in.mi.mouseData = (DWORD)(-delta); }
    else return;
    SendInput(1, &in, sizeof(INPUT));
}

static void send_media_action(const char *target) {
    WORD vk = 0;
    if (_stricmp(target, "vol_up") == 0) vk = VK_VOLUME_UP;
    else if (_stricmp(target, "vol_down") == 0) vk = VK_VOLUME_DOWN;
    else if (_stricmp(target, "vol_mute") == 0) vk = VK_VOLUME_MUTE;
    else if (_stricmp(target, "play_pause") == 0) vk = VK_MEDIA_PLAY_PAUSE;
    else if (_stricmp(target, "next_track") == 0) vk = VK_MEDIA_NEXT_TRACK;
    else if (_stricmp(target, "prev_track") == 0) vk = VK_MEDIA_PREV_TRACK;
    if (vk) { send_key_event(vk, false); send_key_event(vk, true); }
}

static void send_system_action(const char *target) {
    if (_stricmp(target, "task_view") == 0) { WORD v[] = {VK_LWIN, VK_TAB}; send_vk_combo(v, 2); }
    else if (_stricmp(target, "show_desktop") == 0) { WORD v[] = {VK_LWIN, 'D'}; send_vk_combo(v, 2); }
    else if (_stricmp(target, "screenshot") == 0) { WORD v[] = {VK_LWIN, VK_SHIFT, 'S'}; send_vk_combo(v, 3); }
    else if (_stricmp(target, "snap_left") == 0) { WORD v[] = {VK_LWIN, VK_LEFT}; send_vk_combo(v, 2); }
    else if (_stricmp(target, "snap_right") == 0) { WORD v[] = {VK_LWIN, VK_RIGHT}; send_vk_combo(v, 2); }
    else if (_stricmp(target, "maximize_window") == 0) { WORD v[] = {VK_LWIN, VK_UP}; send_vk_combo(v, 2); }
    else if (_stricmp(target, "minimize_window") == 0) { WORD v[] = {VK_LWIN, VK_DOWN}; send_vk_combo(v, 2); }
    else if (_stricmp(target, "close_window") == 0) { WORD v[] = {VK_MENU, VK_F4}; send_vk_combo(v, 2); }
    else if (_stricmp(target, "desk_next") == 0) { WORD v[] = {VK_LWIN, VK_CONTROL, VK_RIGHT}; send_vk_combo(v, 3); }
    else if (_stricmp(target, "desk_prev") == 0) { WORD v[] = {VK_LWIN, VK_CONTROL, VK_LEFT}; send_vk_combo(v, 3); }
    else if (_stricmp(target, "alt_tab") == 0) { WORD v[] = {VK_MENU, VK_TAB}; send_vk_combo(v, 2); }
}

static void emit_action_request(const char *typeStr, const char *ruleId, const char *target) {
    char buf[1024];
    size_t pos = 0;
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "{\"event\":\"action_request\",\"type\":\"");
    json_escape_append(buf, sizeof(buf), &pos, typeStr);
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"ruleId\":\"");
    json_escape_append(buf, sizeof(buf), &pos, ruleId);
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\",\"target\":\"");
    json_escape_append(buf, sizeof(buf), &pos, target);
    pos += (size_t)snprintf(buf + pos, sizeof(buf) - pos, "\"}");
    emit_line(buf);
}

static void enqueue_action(const QueuedAction *qa) {
    EnterCriticalSection(&g_actLock);
    int next = (g_actTail + 1) % MAX_QUEUE_ACTIONS;
    if (next != g_actHead) {
        g_actQueue[g_actTail] = *qa;
        g_actTail = next;
    }
    LeaveCriticalSection(&g_actLock);
    SetEvent(g_actEvent);
}

static DWORD WINAPI action_worker_proc(LPVOID unused) {
    (void)unused;
    QueuedAction *qaPtr = (QueuedAction *)calloc(1, sizeof(QueuedAction));
    if (!qaPtr) return 1;
    while (g_running) {
        WaitForSingleObject(g_actEvent, 200);
        while (g_running) {
            bool hasItem = false;
            EnterCriticalSection(&g_actLock);
            if (g_actHead != g_actTail) {
                *qaPtr = g_actQueue[g_actHead];
                g_actHead = (g_actHead + 1) % MAX_QUEUE_ACTIONS;
                hasItem = true;
            }
            LeaveCriticalSection(&g_actLock);
            if (!hasItem) break;
            QueuedAction qa = *qaPtr;

            switch (qa.type) {
                case ACT_MOUSE_CLICK:
                    send_mouse_click_action(qa.target);
                    break;
                case ACT_SCROLL:
                    send_scroll_action(qa.target, qa.steps);
                    break;
                case ACT_KEYS:
                    send_vk_combo(qa.vks, qa.vkCount);
                    break;
                case ACT_TEXT:
                    send_unicode_text(qa.text);
                    break;
                case ACT_MEDIA:
                    send_media_action(qa.target);
                    break;
                case ACT_SYSTEM:
                    send_system_action(qa.target);
                    break;
                case ACT_OPEN_URL:
                    emit_action_request("open_url", qa.ruleId, qa.target);
                    break;
                case ACT_LAUNCH_APP:
                    emit_action_request("launch_app", qa.ruleId, qa.target);
                    break;
                case ACT_MACRO:
                    for (int i = 0; i < qa.macroCount; i++) {
                        MacroStep *st = &qa.macro[i];
                        if (st->delayMs > 0) Sleep((DWORD)min(st->delayMs, 3000));
                        switch (st->type) {
                            case ACT_KEYS: send_vk_combo(st->vks, st->vkCount); break;
                            case ACT_TEXT: send_unicode_text(st->text); break;
                            case ACT_MOUSE_CLICK: send_mouse_click_action(st->target); break;
                            case ACT_SCROLL: send_scroll_action(st->target, st->steps); break;
                            case ACT_MEDIA: send_media_action(st->target); break;
                            case ACT_SYSTEM: send_system_action(st->target); break;
                            default: break;
                        }
                    }
                    break;
                default:
                    break;
            }
        }
    }
    return 0;
}

/* ============================================================
 * Device Attribution (correlates WM_INPUT -> WH_MOUSE_LL)
 * ============================================================ */
static void attribute_device(USHORT expectedFlags, char *outId, size_t idCap, char *outName, size_t nameCap, char *outKind, size_t kindCap, bool *outDisabled) {
    DWORD now = GetTickCount();
    int foundIdx = -1;

    LONG head = g_rawHead;
    for (int i = 1; i <= MAX_RAW_RING; i++) {
        int slot = (head - i + MAX_RAW_RING * 4) % MAX_RAW_RING;
        RawRingEntry *e = &g_rawRing[slot];
        if (e->tick == 0 || (now - e->tick) > 90) continue;
        if (expectedFlags != 0 && (e->buttonFlags & expectedFlags)) {
            foundIdx = e->deviceIdx;
            break;
        }
    }
    if (foundIdx < 0 && g_lastMoveDevIdx >= 0 && (now - g_lastMoveTick) < 4000) {
        foundIdx = g_lastMoveDevIdx;
    }

    EnterCriticalSection(&g_devLock);
    if (foundIdx >= 0 && foundIdx < g_deviceCount) {
        DeviceInfo *d = &g_devices[foundIdx];
        d->lastEventTick = now;
        strncpy(outId, d->id, idCap - 1); outId[idCap - 1] = '\0';
        strncpy(outName, d->name, nameCap - 1); outName[nameCap - 1] = '\0';
        strncpy(outKind, d->effectiveKind, kindCap - 1); outKind[kindCap - 1] = '\0';
        *outDisabled = d->disabled;
    } else {
        strncpy(outId, "unknown", idCap - 1);
        strncpy(outName, "Pointer Device", nameCap - 1);
        strncpy(outKind, "unknown", kindCap - 1);
        *outDisabled = false;
    }
    LeaveCriticalSection(&g_devLock);
}

/* ============================================================
 * Rule Matching Engine
 * ============================================================ */
static bool match_best_rule_locked(
    TriggerType trig,
    uint8_t curMods,
    const char *appExe,
    const char *appTitle,
    const char *devId,
    const char *devKind,
    Rule *outRule
) {
    int bestScore = -1;
    int bestIdx = -1;

    for (int i = 0; i < g_cfg.ruleCount; i++) {
        Rule *r = &g_cfg.rules[i];
        if (!r->enabled) continue;
        if (r->trigger != trig) continue;

        /* Modifier check */
        if (r->exactMods) {
            if (curMods != r->modMask) continue;
        } else {
            if ((curMods & r->modMask) != r->modMask) continue;
        }

        /* App match */
        int score = r->priority * 10;
        if (r->appExe[0] && strcmp(r->appExe, "*") != 0) {
            if (_stricmp(r->appExe, appExe) != 0) continue;
            score += 500;
        }
        if (r->titleMatch[0]) {
            if (!str_icontains(appTitle, r->titleMatch)) continue;
            score += 1000;
        }

        /* Device match */
        if (r->deviceScope[0] && _stricmp(r->deviceScope, "all") != 0) {
            if (_stricmp(r->deviceScope, "internal") == 0 || _stricmp(r->deviceScope, "external") == 0) {
                if (strcmp(devKind, "unknown") == 0) {
                    if (g_cfg.strictDeviceMatch) continue;
                    /* Non-strict fallback: skip when clearly another device exists; prefer explicit all */
                    continue;
                }
                if (_stricmp(r->deviceScope, devKind) != 0) continue;
                score += 100;
            } else {
                if (_stricmp(r->deviceScope, devId) != 0) continue;
                score += 200;
            }
        }

        /* Modifier specificity */
        int modCount = 0;
        for (int b = 0; b < 4; b++) if (r->modMask & (1 << b)) modCount++;
        score += modCount * 20;

        if (score > bestScore) {
            bestScore = score;
            bestIdx = i;
        }
    }

    if (bestIdx >= 0) {
        *outRule = g_cfg.rules[bestIdx];
        return true;
    }
    return false;
}

static const char *trigger_to_name(TriggerType t) {
    switch (t) {
        case TRIG_LEFT_CLICK: return "left_click";
        case TRIG_RIGHT_CLICK: return "right_click";
        case TRIG_MIDDLE_CLICK: return "middle_click";
        case TRIG_X1_CLICK: return "x1_click";
        case TRIG_X2_CLICK: return "x2_click";
        case TRIG_LEFT_DOUBLE: return "left_double";
        case TRIG_SCROLL_UP: return "scroll_up";
        case TRIG_SCROLL_DOWN: return "scroll_down";
        case TRIG_SCROLL_LEFT: return "scroll_left";
        case TRIG_SCROLL_RIGHT: return "scroll_right";
        default: return "unknown";
    }
}

static void describe_rule_action(const Rule *r, char *out, size_t cap) {
    switch (r->actionType) {
        case ACT_PASS: snprintf(out, cap, "Pass Through"); break;
        case ACT_BLOCK: snprintf(out, cap, "Blocked"); break;
        case ACT_MOUSE_CLICK: snprintf(out, cap, "Mouse: %s", r->actionTarget); break;
        case ACT_SCROLL: snprintf(out, cap, "Scroll %s x%d", r->actionTarget, r->actionSteps); break;
        case ACT_KEYS: snprintf(out, cap, "Keys: %s", r->actionTarget); break;
        case ACT_TEXT: snprintf(out, cap, "Type Text"); break;
        case ACT_MEDIA: snprintf(out, cap, "Media: %s", r->actionTarget); break;
        case ACT_SYSTEM: snprintf(out, cap, "System: %s", r->actionTarget); break;
        case ACT_MACRO: snprintf(out, cap, "Macro (%d steps)", r->macroCount); break;
        case ACT_OPEN_URL: snprintf(out, cap, "Open URL"); break;
        case ACT_LAUNCH_APP: snprintf(out, cap, "Launch App"); break;
        default: snprintf(out, cap, "Custom"); break;
    }
}

/* ============================================================
 * WH_MOUSE_LL Low-Level Mouse Hook
 * ============================================================ */
static LRESULT CALLBACK low_level_mouse_proc(int nCode, WPARAM wParam, LPARAM lParam) {
    if (nCode != HC_ACTION) return CallNextHookEx(g_mouseHook, nCode, wParam, lParam);

    MSLLHOOKSTRUCT *info = (MSLLHOOKSTRUCT *)lParam;
    /* Never intercept our own injected events (prevents recursion).
       Do NOT filter generic LLMHF_INJECTED because Precision Touchpad taps may set it! */
    if (info->dwExtraInfo == (ULONG_PTR)PINMOUSE_MAGIC) {
        return CallNextHookEx(g_mouseHook, nCode, wParam, lParam);
    }

    int btnIdx = 0; /* 1=L, 2=R, 3=M, 4=X1, 5=X2 */
    bool isDown = false;
    bool isUp = false;
    bool isMove = false;
    bool isWheel = false;
    int delta = 0;
    USHORT rawFlag = 0;
    TriggerType trig = TRIG_NONE;
    const char *phase = "tap";

    switch (wParam) {
        case WM_MOUSEMOVE:
            isMove = true;
            break;
        case WM_LBUTTONDOWN:
            btnIdx = 1; isDown = true; phase = "down"; trig = TRIG_LEFT_CLICK; rawFlag = RI_MOUSE_LEFT_BUTTON_DOWN;
            break;
        case WM_LBUTTONUP:
            btnIdx = 1; isUp = true; phase = "up"; trig = TRIG_LEFT_CLICK; rawFlag = RI_MOUSE_LEFT_BUTTON_UP;
            break;
        case WM_RBUTTONDOWN:
            btnIdx = 2; isDown = true; phase = "down"; trig = TRIG_RIGHT_CLICK; rawFlag = RI_MOUSE_RIGHT_BUTTON_DOWN;
            break;
        case WM_RBUTTONUP:
            btnIdx = 2; isUp = true; phase = "up"; trig = TRIG_RIGHT_CLICK; rawFlag = RI_MOUSE_RIGHT_BUTTON_UP;
            break;
        case WM_MBUTTONDOWN:
            btnIdx = 3; isDown = true; phase = "down"; trig = TRIG_MIDDLE_CLICK; rawFlag = RI_MOUSE_MIDDLE_BUTTON_DOWN;
            break;
        case WM_MBUTTONUP:
            btnIdx = 3; isUp = true; phase = "up"; trig = TRIG_MIDDLE_CLICK; rawFlag = RI_MOUSE_MIDDLE_BUTTON_UP;
            break;
        case WM_XBUTTONDOWN: {
            WORD xb = HIWORD(info->mouseData);
            if (xb == XBUTTON1) { btnIdx = 4; trig = TRIG_X1_CLICK; rawFlag = RI_MOUSE_BUTTON_4_DOWN; }
            else if (xb == XBUTTON2) { btnIdx = 5; trig = TRIG_X2_CLICK; rawFlag = RI_MOUSE_BUTTON_5_DOWN; }
            isDown = true; phase = "down";
            break;
        }
        case WM_XBUTTONUP: {
            WORD xb = HIWORD(info->mouseData);
            if (xb == XBUTTON1) { btnIdx = 4; trig = TRIG_X1_CLICK; rawFlag = RI_MOUSE_BUTTON_4_UP; }
            else if (xb == XBUTTON2) { btnIdx = 5; trig = TRIG_X2_CLICK; rawFlag = RI_MOUSE_BUTTON_5_UP; }
            isUp = true; phase = "up";
            break;
        }
        case WM_MOUSEWHEEL: {
            isWheel = true;
            delta = (SHORT)HIWORD(info->mouseData);
            rawFlag = RI_MOUSE_WHEEL;
            trig = (delta > 0) ? TRIG_SCROLL_UP : TRIG_SCROLL_DOWN;
            phase = "scroll";
            break;
        }
        case WM_MOUSEHWHEEL: {
            isWheel = true;
            delta = (SHORT)HIWORD(info->mouseData);
            rawFlag = RI_MOUSE_HWHEEL;
            trig = (delta > 0) ? TRIG_SCROLL_RIGHT : TRIG_SCROLL_LEFT;
            phase = "scroll";
            break;
        }
        default:
            return CallNextHookEx(g_mouseHook, nCode, wParam, lParam);
    }

    /* Handle matching UP for a button whose DOWN was suppressed */
    if (isUp && btnIdx >= 1 && btnIdx <= 5 && g_suppressed[btnIdx].active) {
        SuppressedBtn sb = g_suppressed[btnIdx];
        g_suppressed[btnIdx].active = false;
        if (sb.isSynthesizedHold && sb.targetBtn[0]) {
            send_mouse_btn_phase(sb.targetBtn, false);
        }
        return 1;
    }

    /* Throttle pure move telemetry */
    if (isMove) {
        DWORD now = GetTickCount();
        if ((now - g_lastMoveEmitTick) < 120) {
            return CallNextHookEx(g_mouseHook, nCode, wParam, lParam);
        }
        bool wantMove = false;
        EnterCriticalSection(&g_cfgLock);
        wantMove = g_cfg.captureMove;
        LeaveCriticalSection(&g_cfgLock);
        if (!wantMove) return CallNextHookEx(g_mouseHook, nCode, wParam, lParam);
        g_lastMoveEmitTick = now;

        char devId[260], devName[160], devKind[16];
        bool devDisabled = false;
        attribute_device(0, devId, sizeof(devId), devName, sizeof(devName), devKind, sizeof(devKind), &devDisabled);

        HWND hw = WindowFromPoint(info->pt);
        HWND root = hw ? GetAncestor(hw, GA_ROOT) : NULL;
        char appExe[128], appTitle[160];
        query_hwnd_app(root ? root : GetForegroundWindow(), appExe, sizeof(appExe), appTitle, sizeof(appTitle), NULL);
        emit_signal("move", "move", info->pt.x, info->pt.y, 0, appExe, appTitle, devId, devName, devKind, "pass", "", "", "");
        return CallNextHookEx(g_mouseHook, nCode, wParam, lParam);
    }

    /* Button / wheel event */
    if (trig == TRIG_NONE) return CallNextHookEx(g_mouseHook, nCode, wParam, lParam);

    /* Identify device */
    char devId[260], devName[160], devKind[16];
    bool devDisabled = false;
    attribute_device(rawFlag, devId, sizeof(devId), devName, sizeof(devName), devKind, sizeof(devKind), &devDisabled);

    /* Identify target app */
    bool targetFg = false;
    bool enabled = false;
    bool selfProtect = true;
    EnterCriticalSection(&g_cfgLock);
    targetFg = g_cfg.targetForeground;
    enabled = g_cfg.engineEnabled;
    selfProtect = g_cfg.selfProtect;
    LeaveCriticalSection(&g_cfgLock);

    HWND targetHwnd = NULL;
    if (targetFg) {
        targetHwnd = GetForegroundWindow();
    } else {
        HWND ptHwnd = WindowFromPoint(info->pt);
        targetHwnd = ptHwnd ? GetAncestor(ptHwnd, GA_ROOT) : NULL;
        if (!targetHwnd) targetHwnd = GetForegroundWindow();
    }

    char appExe[128], appTitle[160];
    query_hwnd_app(targetHwnd, appExe, sizeof(appExe), appTitle, sizeof(appTitle), NULL);

    /* Double-click detection for left button */
    TriggerType effectiveTrig = trig;
    if (btnIdx == 1 && isDown) {
        DWORD now = GetTickCount();
        DWORD dblMs = GetDoubleClickTime();
        int dx = abs(info->pt.x - g_lastLeftDownPt.x);
        int dy = abs(info->pt.y - g_lastLeftDownPt.y);
        int maxX = GetSystemMetrics(SM_CXDOUBLECLK) / 2 + 2;
        int maxY = GetSystemMetrics(SM_CYDOUBLECLK) / 2 + 2;
        if ((now - g_lastLeftDownTick) <= dblMs && dx <= maxX && dy <= maxY) {
            effectiveTrig = TRIG_LEFT_DOUBLE;
        }
        g_lastLeftDownTick = now;
        g_lastLeftDownPt = info->pt;
    }

    /* Check self-protection (never lock user out of PinMouse Studio UI!) */
    bool isSelfWindow = (strstr(appTitle, "PinMouse Studio") != NULL);

    /* Match rule only on DOWN or SCROLL */
    if ((isDown || isWheel) && enabled && !devDisabled && !(selfProtect && isSelfWindow)) {
        uint8_t mods = current_mod_mask();
        static Rule matched;
        bool hasRule = false;

        EnterCriticalSection(&g_cfgLock);
        if (effectiveTrig == TRIG_LEFT_DOUBLE) {
            hasRule = match_best_rule_locked(TRIG_LEFT_DOUBLE, mods, appExe, appTitle, devId, devKind, &matched);
        }
        if (!hasRule) {
            hasRule = match_best_rule_locked(trig, mods, appExe, appTitle, devId, devKind, &matched);
        }
        LeaveCriticalSection(&g_cfgLock);

        if (hasRule && matched.actionType != ACT_PASS) {
            char actionDesc[128];
            describe_rule_action(&matched, actionDesc, sizeof(actionDesc));
            emit_signal(
                trigger_to_name(matched.trigger), phase, info->pt.x, info->pt.y, delta,
                appExe, appTitle, devId, devName, devKind,
                matched.actionType == ACT_BLOCK ? "blocked" : "remapped",
                matched.id, matched.title, actionDesc
            );

            if (matched.actionType == ACT_BLOCK) {
                if (isDown && btnIdx >= 1 && btnIdx <= 5) {
                    g_suppressed[btnIdx].active = true;
                    g_suppressed[btnIdx].isSynthesizedHold = false;
                    g_suppressed[btnIdx].targetBtn[0] = '\0';
                }
                return 1;
            }

            /* Direct hold-friendly button-to-button remap so dragging works! */
            if (isDown && btnIdx >= 1 && btnIdx <= 5 &&
                matched.actionType == ACT_MOUSE_CLICK && is_holdable_mouse_target(matched.actionTarget)) {
                g_suppressed[btnIdx].active = true;
                g_suppressed[btnIdx].isSynthesizedHold = true;
                strncpy(g_suppressed[btnIdx].targetBtn, matched.actionTarget, sizeof(g_suppressed[btnIdx].targetBtn) - 1);
                send_mouse_btn_phase(matched.actionTarget, true);
                return 1;
            }

            if (isDown && btnIdx >= 1 && btnIdx <= 5) {
                g_suppressed[btnIdx].active = true;
                g_suppressed[btnIdx].isSynthesizedHold = false;
                g_suppressed[btnIdx].targetBtn[0] = '\0';
            }

            static QueuedAction qa;
            memset(&qa, 0, sizeof(qa));
            qa.type = matched.actionType;
            strncpy(qa.ruleId, matched.id, sizeof(qa.ruleId) - 1);
            strncpy(qa.target, matched.actionTarget, sizeof(qa.target) - 1);
            wcsncpy(qa.text, matched.actionText, 511);
            qa.steps = matched.actionSteps;
            memcpy(qa.vks, matched.vks, sizeof(qa.vks));
            qa.vkCount = matched.vkCount;
            memcpy(qa.macro, matched.macro, sizeof(qa.macro));
            qa.macroCount = matched.macroCount;
            enqueue_action(&qa);
            return 1;
        }
    }

    if (isDown || isWheel) {
        const char *outcome = !enabled ? "paused" : (selfProtect && isSelfWindow ? "self_protected" : "pass");
        emit_signal(trigger_to_name(trig), phase, info->pt.x, info->pt.y, delta,
                    appExe, appTitle, devId, devName, devKind, outcome, "", "", "");
    }
    return CallNextHookEx(g_mouseHook, nCode, wParam, lParam);
}

/* ============================================================
 * Emergency Hotkey Registration
 * ============================================================ */
static void update_emergency_hotkey(const char *hotkeyStr) {
    if (!g_hwnd) return;
    if (g_hotkeyRegistered) {
        UnregisterHotKey(g_hwnd, HOTKEY_EMERGENCY_ID);
        g_hotkeyRegistered = false;
    }
    const char *src = (hotkeyStr && *hotkeyStr) ? hotkeyStr : "Ctrl+Alt+Shift+P";
    char copy[64];
    strncpy(copy, src, sizeof(copy) - 1);
    copy[sizeof(copy) - 1] = '\0';
    UINT mods = MOD_NOREPEAT;
    UINT vk = 0;
    char *tok = strtok(copy, "+");
    while (tok) {
        while (*tok == ' ') tok++;
        if (_stricmp(tok, "ctrl") == 0 || _stricmp(tok, "control") == 0) mods |= MOD_CONTROL;
        else if (_stricmp(tok, "alt") == 0) mods |= MOD_ALT;
        else if (_stricmp(tok, "shift") == 0) mods |= MOD_SHIFT;
        else if (_stricmp(tok, "win") == 0) mods |= MOD_WIN;
        else vk = key_name_to_vk(tok);
        tok = strtok(NULL, "+");
    }
    if (vk == 0) { mods = MOD_CONTROL | MOD_ALT | MOD_SHIFT | MOD_NOREPEAT; vk = 'P'; src = "Ctrl+Alt+Shift+P"; }
    if (RegisterHotKey(g_hwnd, HOTKEY_EMERGENCY_ID, mods, vk)) {
        g_hotkeyRegistered = true;
        strncpy(g_curHotkeyStr, src, sizeof(g_curHotkeyStr) - 1);
    } else {
        /* Fallback hotkey if primary is already taken */
        if (RegisterHotKey(g_hwnd, HOTKEY_EMERGENCY_ID, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, VK_PAUSE)) {
            g_hotkeyRegistered = true;
            strcpy(g_curHotkeyStr, "Ctrl+Alt+Pause");
        }
    }
}

/* ============================================================
 * System Tray Icon (built programmatically with GDI)
 * ============================================================ */
static HICON create_pinmouse_icon(bool active) {
    int sz = 32;
    HDC screen = GetDC(NULL);
    HDC mem = CreateCompatibleDC(screen);
    BITMAPINFO bi;
    memset(&bi, 0, sizeof(bi));
    bi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bi.bmiHeader.biWidth = sz;
    bi.bmiHeader.biHeight = -sz;
    bi.bmiHeader.biPlanes = 1;
    bi.bmiHeader.biBitCount = 32;
    bi.bmiHeader.biCompression = BI_RGB;
    void *bits = NULL;
    HBITMAP hColor = CreateDIBSection(mem, &bi, DIB_RGB_COLORS, &bits, NULL, 0);
    HBITMAP hMask = CreateBitmap(sz, sz, 1, 1, NULL);
    HGDIOBJ old = SelectObject(mem, hColor);

    /* Clear transparent */
    memset(bits, 0, (size_t)(sz * sz * 4));

    COLORREF bg = active ? RGB(230, 0, 35) : RGB(105, 105, 112);
    HBRUSH brBg = CreateSolidBrush(bg);
    HPEN penNone = CreatePen(PS_NULL, 0, 0);
    SelectObject(mem, brBg);
    SelectObject(mem, penNone);
    Ellipse(mem, 1, 1, 31, 31);
    DeleteObject(brBg);

    /* White mouse pill silhouette */
    HBRUSH brW = CreateSolidBrush(RGB(255, 255, 255));
    SelectObject(mem, brW);
    RoundRect(mem, 10, 7, 22, 25, 10, 10);
    DeleteObject(brW);

    /* Scroll wheel notch */
    HBRUSH brN = CreateSolidBrush(bg);
    SelectObject(mem, brN);
    RoundRect(mem, 15, 10, 17, 15, 2, 2);
    DeleteObject(brN);
    DeleteObject(penNone);

    /* Set alpha channel opaque where colored */
    uint32_t *px = (uint32_t *)bits;
    for (int i = 0; i < sz * sz; i++) {
        if (px[i] != 0) px[i] |= 0xFF000000U;
    }

    SelectObject(mem, old);
    DeleteDC(mem);
    ReleaseDC(NULL, screen);

    ICONINFO ii;
    memset(&ii, 0, sizeof(ii));
    ii.fIcon = TRUE;
    ii.hbmColor = hColor;
    ii.hbmMask = hMask;
    HICON hIcon = CreateIconIndirect(&ii);
    DeleteObject(hColor);
    DeleteObject(hMask);
    return hIcon;
}

static void update_tray_icon(void) {
    bool active = false;
    EnterCriticalSection(&g_cfgLock);
    active = g_cfg.engineEnabled;
    LeaveCriticalSection(&g_cfgLock);
    HICON oldIcon = g_nid.hIcon;
    g_nid.hIcon = create_pinmouse_icon(active);
    swprintf(g_nid.szTip, 128, L"PinMouse Studio — %s (%S)",
             active ? L"Active" : L"Paused", g_curHotkeyStr);
    Shell_NotifyIconW(NIM_MODIFY, &g_nid);
    if (oldIcon) DestroyIcon(oldIcon);
}

static void toggle_engine_enabled(const char *reason) {
    EnterCriticalSection(&g_cfgLock);
    g_cfg.engineEnabled = !g_cfg.engineEnabled;
    LeaveCriticalSection(&g_cfgLock);
    for (int i = 1; i <= 5; i++) {
        if (g_suppressed[i].active && g_suppressed[i].isSynthesizedHold && g_suppressed[i].targetBtn[0]) {
            send_mouse_btn_phase(g_suppressed[i].targetBtn, false);
        }
        g_suppressed[i].active = false;
    }
    update_tray_icon();
    emit_status(reason);
}

/* ============================================================
 * Window Procedure (WM_INPUT, Hotkey, Hot-Plug, Tray Menu)
 * ============================================================ */
static LRESULT CALLBACK wnd_proc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
        case WM_INPUT: {
            UINT sz = 0;
            GetRawInputData((HRAWINPUT)lParam, RID_INPUT, NULL, &sz, sizeof(RAWINPUTHEADER));
            if (sz > 0 && sz <= 256) {
                BYTE rawBuf[256];
                if (GetRawInputData((HRAWINPUT)lParam, RID_INPUT, rawBuf, &sz, sizeof(RAWINPUTHEADER)) == sz) {
                    RAWINPUT *ri = (RAWINPUT *)rawBuf;
                    if (ri->header.dwType == RIM_TYPEMOUSE) {
                        int idx = find_device_idx_by_handle(ri->header.hDevice);
                        if (idx >= 0) {
                            DWORD now = GetTickCount();
                            USHORT flags = ri->data.mouse.usButtonFlags;
                            if (ri->data.mouse.lLastX != 0 || ri->data.mouse.lLastY != 0) {
                                g_lastMoveDevIdx = idx;
                                g_lastMoveTick = now;
                            }
                            if (flags != 0) {
                                LONG slot = InterlockedIncrement(&g_rawHead) % MAX_RAW_RING;
                                g_rawRing[slot].tick = now;
                                g_rawRing[slot].hDevice = ri->header.hDevice;
                                g_rawRing[slot].deviceIdx = idx;
                                g_rawRing[slot].buttonFlags = flags;
                                g_rawRing[slot].buttonData = (SHORT)ri->data.mouse.usButtonData;
                                g_lastMoveDevIdx = idx;
                                g_lastMoveTick = now;
                            }
                        }
                    }
                }
            }
            return DefWindowProcW(hwnd, msg, wParam, lParam);
        }
        case WM_INPUT_DEVICE_CHANGE: {
            if (wParam == GIDC_ARRIVAL || wParam == GIDC_REMOVAL) {
                rescan_devices();
            }
            return 0;
        }
        case WM_HOTKEY: {
            if (wParam == HOTKEY_EMERGENCY_ID) {
                toggle_engine_enabled("hotkey");
            }
            return 0;
        }
        case WM_TRAYICON: {
            if (lParam == WM_RBUTTONUP || lParam == WM_CONTEXTMENU) {
                POINT pt;
                GetCursorPos(&pt);
                SetForegroundWindow(hwnd);
                HMENU menu = CreatePopupMenu();
                bool en = false;
                EnterCriticalSection(&g_cfgLock);
                en = g_cfg.engineEnabled;
                LeaveCriticalSection(&g_cfgLock);
                AppendMenuW(menu, MF_STRING, IDM_TRAY_OPEN, L"Open PinMouse Studio");
                AppendMenuW(menu, MF_STRING, IDM_TRAY_TOGGLE, en ? L"Pause Remapping" : L"Resume Remapping");
                AppendMenuW(menu, MF_STRING, IDM_TRAY_RESCAN, L"Rescan Mouse Devices");
                AppendMenuW(menu, MF_SEPARATOR, 0, NULL);
                AppendMenuW(menu, MF_STRING, IDM_TRAY_EXIT, L"Exit PinMouse");
                UINT cmd = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON, pt.x, pt.y, 0, hwnd, NULL);
                DestroyMenu(menu);
                if (cmd == IDM_TRAY_OPEN) emit_line("{\"event\":\"open_ui\"}");
                else if (cmd == IDM_TRAY_TOGGLE) toggle_engine_enabled("tray");
                else if (cmd == IDM_TRAY_RESCAN) rescan_devices();
                else if (cmd == IDM_TRAY_EXIT) PostQuitMessage(0);
            } else if (lParam == WM_LBUTTONDBLCLK) {
                emit_line("{\"event\":\"open_ui\"}");
            }
            return 0;
        }
        case WM_ENGINE_CMD: {
            if (wParam == 1) update_tray_icon();
            else if (wParam == 2) {
                char hk[64];
                EnterCriticalSection(&g_cfgLock);
                strncpy(hk, g_cfg.emergencyHotkey, sizeof(hk) - 1);
                hk[sizeof(hk) - 1] = '\0';
                LeaveCriticalSection(&g_cfgLock);
                update_emergency_hotkey(hk);
                update_tray_icon();
                emit_status("hotkey_updated");
            } else if (wParam == 3) {
                rescan_devices();
            } else if (wParam == 4) {
                emit_running_apps();
            }
            return 0;
        }
        case WM_DESTROY:
            PostQuitMessage(0);
            return 0;
        default:
            return DefWindowProcW(hwnd, msg, wParam, lParam);
    }
}

/* ============================================================
 * JSON IPC Command Handler (stdin thread)
 * ============================================================ */
static void load_config_from_json(JVal *root) {
    EngineConfig *nc = (EngineConfig *)calloc(1, sizeof(EngineConfig));
    if (!nc) return;
    nc->engineEnabled = j_bool(root, "enabled", true);
    nc->selfProtect = j_bool(root, "selfProtect", true);
    nc->strictDeviceMatch = j_bool(root, "strictDeviceMatch", false);
    nc->captureMove = j_bool(root, "captureMove", true);
    nc->targetForeground = (_stricmp(j_str(root, "targetMode", "cursor"), "foreground") == 0);
    snprintf(nc->emergencyHotkey, sizeof(nc->emergencyHotkey), "%s", j_str(root, "emergencyHotkey", "Ctrl+Alt+Shift+P"));

    JVal *ovs = j_get(root, "deviceOverrides");
    if (ovs && ovs->type == J_ARR) {
        for (size_t i = 0; i < ovs->len && nc->overrideCount < MAX_OVERRIDES; i++) {
            JVal *o = ovs->items[i];
            if (!o || o->type != J_OBJ) continue;
            DeviceOverride *ov = &nc->overrides[nc->overrideCount++];
            snprintf(ov->id, sizeof(ov->id), "%s", j_str(o, "id", ""));
            snprintf(ov->kindOverride, sizeof(ov->kindOverride), "%s", j_str(o, "kindOverride", ""));
            ov->disabled = j_bool(o, "disabled", false);
        }
    }

    JVal *rules = j_get(root, "rules");
    if (rules && rules->type == J_ARR) {
        for (size_t i = 0; i < rules->len && nc->ruleCount < MAX_RULES; i++) {
            JVal *ro = rules->items[i];
            if (!ro || ro->type != J_OBJ) continue;
            Rule *r = &nc->rules[nc->ruleCount++];
            memset(r, 0, sizeof(*r));
            snprintf(r->id, sizeof(r->id), "%s", j_str(ro, "id", ""));
            snprintf(r->title, sizeof(r->title), "%s", j_str(ro, "title", "Rule Pin"));
            snprintf(r->profileId, sizeof(r->profileId), "%s", j_str(ro, "profileId", "global"));
            str_copy_lower(j_str(ro, "appExe", "*"), r->appExe, sizeof(r->appExe));
            snprintf(r->titleMatch, sizeof(r->titleMatch), "%s", j_str(ro, "titleMatch", ""));
            snprintf(r->deviceScope, sizeof(r->deviceScope), "%s", j_str(ro, "deviceScope", "all"));
            r->enabled = j_bool(ro, "enabled", true);
            r->priority = j_int(ro, "priority", 0);
            r->trigger = parse_trigger(j_str(ro, "trigger", ""));
            r->modMask = parse_mod_array(j_get(ro, "modifiers"));
            r->exactMods = j_bool(ro, "exactModifiers", true);

            JVal *act = j_get(ro, "action");
            if (act && act->type == J_OBJ) {
                r->actionType = parse_action_type(j_str(act, "type", "pass"));
                snprintf(r->actionTarget, sizeof(r->actionTarget), "%s", j_str(act, "value", ""));
                r->actionSteps = j_int(act, "steps", 3);
                if (r->actionType == ACT_TEXT) {
                    utf8_to_wide(r->actionTarget, r->actionText, 512);
                } else if (r->actionType == ACT_KEYS) {
                    r->vkCount = parse_key_combo(r->actionTarget, r->vks);
                } else if (r->actionType == ACT_MACRO) {
                    JVal *steps = j_get(act, "stepsList");
                    if (steps && steps->type == J_ARR) {
                        for (size_t s = 0; s < steps->len && r->macroCount < MAX_MACRO_STEPS; s++) {
                            JVal *so = steps->items[s];
                            if (!so || so->type != J_OBJ) continue;
                            MacroStep *ms = &r->macro[r->macroCount++];
                            ms->type = parse_action_type(j_str(so, "type", "keys"));
                            snprintf(ms->target, sizeof(ms->target), "%s", j_str(so, "value", ""));
                            ms->steps = j_int(so, "steps", 3);
                            ms->delayMs = j_int(so, "delayMs", 0);
                            if (ms->type == ACT_KEYS) ms->vkCount = parse_key_combo(ms->target, ms->vks);
                            else if (ms->type == ACT_TEXT) utf8_to_wide(ms->target, ms->text, 128);
                        }
                    }
                }
            }
        }
    }

    char prevHk[64];
    char newHk[64];
    snprintf(newHk, sizeof(newHk), "%s", nc->emergencyHotkey);
    EnterCriticalSection(&g_cfgLock);
    snprintf(prevHk, sizeof(prevHk), "%s", g_cfg.emergencyHotkey);
    memcpy(&g_cfg, nc, sizeof(EngineConfig));
    LeaveCriticalSection(&g_cfgLock);
    free(nc);

    EnterCriticalSection(&g_devLock);
    EnterCriticalSection(&g_cfgLock);
    for (int i = 0; i < g_deviceCount; i++) apply_device_overrides_locked(&g_devices[i]);
    LeaveCriticalSection(&g_cfgLock);
    LeaveCriticalSection(&g_devLock);

    if (_stricmp(prevHk, newHk) != 0) {
        PostMessageW(g_hwnd, WM_ENGINE_CMD, 2, 0);
    } else {
        PostMessageW(g_hwnd, WM_ENGINE_CMD, 1, 0);
        emit_status("config_applied");
    }
    emit_devices();
}

static DWORD WINAPI stdin_reader_proc(LPVOID unused) {
    (void)unused;
    size_t cap = 65536;
    char *line = (char *)malloc(cap);
    if (!line) return 0;

    while (g_running) {
        size_t len = 0;
        int ch;
        while ((ch = fgetc(stdin)) != EOF && ch != '\n') {
            if (len + 2 >= cap) {
                cap *= 2;
                if (cap > 4 * 1024 * 1024) break;
                line = (char *)realloc(line, cap);
                if (!line) return 0;
            }
            line[len++] = (char)ch;
        }
        if (ch == EOF && len == 0) {
            PostMessageW(g_hwnd, WM_CLOSE, 0, 0);
            break;
        }
        line[len] = '\0';
        if (len == 0) continue;

        const char *p = line;
        JVal *root = j_parse_val(&p, 0);
        if (!root || root->type != J_OBJ) {
            json_free(root);
            continue;
        }

        const char *cmd = j_str(root, "cmd", "");
        if (strcmp(cmd, "set_config") == 0) {
            load_config_from_json(root);
        } else if (strcmp(cmd, "set_enabled") == 0) {
            bool en = j_bool(root, "enabled", true);
            EnterCriticalSection(&g_cfgLock);
            g_cfg.engineEnabled = en;
            LeaveCriticalSection(&g_cfgLock);
            PostMessageW(g_hwnd, WM_ENGINE_CMD, 1, 0);
            emit_status("set_enabled");
        } else if (strcmp(cmd, "rescan_devices") == 0) {
            PostMessageW(g_hwnd, WM_ENGINE_CMD, 3, 0);
        } else if (strcmp(cmd, "list_apps") == 0) {
            PostMessageW(g_hwnd, WM_ENGINE_CMD, 4, 0);
        } else if (strcmp(cmd, "ping") == 0) {
            emit_line("{\"event\":\"pong\"}");
        } else if (strcmp(cmd, "shutdown") == 0) {
            json_free(root);
            PostMessageW(g_hwnd, WM_CLOSE, 0, 0);
            break;
        }
        json_free(root);
    }
    free(line);
    return 0;
}

/* ============================================================
 * Entry Point
 * ============================================================ */
int main(int argc, char **argv) {
    HINSTANCE hInstance = GetModuleHandleW(NULL);
    g_hInst = hInstance;
    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--stdio") == 0) g_stdioMode = true;
    }
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
    setvbuf(stdout, NULL, _IONBF, 0);

    InitializeCriticalSection(&g_stdoutLock);
    InitializeCriticalSection(&g_cfgLock);
    InitializeCriticalSection(&g_devLock);
    InitializeCriticalSection(&g_actLock);
    g_actEvent = CreateEventW(NULL, FALSE, FALSE, NULL);

    memset(&g_cfg, 0, sizeof(g_cfg));
    g_cfg.engineEnabled = true;
    g_cfg.selfProtect = true;
    g_cfg.captureMove = true;
    strcpy(g_cfg.emergencyHotkey, "Ctrl+Alt+Shift+P");

    WNDCLASSW wc;
    memset(&wc, 0, sizeof(wc));
    wc.lpfnWndProc = wnd_proc;
    wc.hInstance = hInstance;
    wc.lpszClassName = L"PinMouseEngineWnd";
    RegisterClassW(&wc);

    g_hwnd = CreateWindowExW(
        WS_EX_TOOLWINDOW, L"PinMouseEngineWnd", L"PinMouse Engine",
        WS_POPUP, 0, 0, 0, 0, NULL, NULL, hInstance, NULL
    );
    if (!g_hwnd) return 1;

    /* Register Raw Input for BOTH internal touchpads and external mice + hot-plug */
    RAWINPUTDEVICE rid;
    memset(&rid, 0, sizeof(rid));
    rid.usUsagePage = HID_USAGE_PAGE_GENERIC;
    rid.usUsage = HID_USAGE_GENERIC_MOUSE;
    rid.dwFlags = RIDEV_INPUTSINK | RIDEV_DEVNOTIFY;
    rid.hwndTarget = g_hwnd;
    RegisterRawInputDevices(&rid, 1, sizeof(rid));

    /* Tray icon */
    memset(&g_nid, 0, sizeof(g_nid));
    g_nid.cbSize = sizeof(g_nid);
    g_nid.hWnd = g_hwnd;
    g_nid.uID = 1;
    g_nid.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
    g_nid.uCallbackMessage = WM_TRAYICON;
    g_nid.hIcon = create_pinmouse_icon(true);
    wcscpy(g_nid.szTip, L"PinMouse Studio — Active");
    Shell_NotifyIconW(NIM_ADD, &g_nid);

    /* Global Emergency Kill Switch */
    update_emergency_hotkey("Ctrl+Alt+Shift+P");

    /* Low-level Mouse Hook */
    g_mouseHook = SetWindowsHookExW(WH_MOUSE_LL, low_level_mouse_proc, hInstance, 0);

    /* Worker threads */
    g_actThread = CreateThread(NULL, 0, action_worker_proc, NULL, 0, NULL);
    if (g_stdioMode) {
        g_stdinThread = CreateThread(NULL, 0, stdin_reader_proc, NULL, 0, NULL);
    }

    /* Emit ready + initial hardware scan */
    char readyBuf[256];
    snprintf(readyBuf, sizeof(readyBuf),
        "{\"event\":\"ready\",\"hookInstalled\":%s,\"hotkey\":\"%s\",\"hotkeyRegistered\":%s,\"pid\":%lu}",
        g_mouseHook ? "true" : "false",
        g_curHotkeyStr,
        g_hotkeyRegistered ? "true" : "false",
        (unsigned long)GetCurrentProcessId());
    emit_line(readyBuf);
    rescan_devices();
    emit_status("startup");

    MSG msg;
    while (GetMessageW(&msg, NULL, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    g_running = false;
    SetEvent(g_actEvent);
    if (g_mouseHook) UnhookWindowsHookEx(g_mouseHook);
    if (g_hotkeyRegistered) UnregisterHotKey(g_hwnd, HOTKEY_EMERGENCY_ID);
    Shell_NotifyIconW(NIM_DELETE, &g_nid);
    if (g_nid.hIcon) DestroyIcon(g_nid.hIcon);

    /* Release any held synthesized buttons on exit */
    for (int i = 1; i <= 5; i++) {
        if (g_suppressed[i].active && g_suppressed[i].isSynthesizedHold && g_suppressed[i].targetBtn[0]) {
            send_mouse_btn_phase(g_suppressed[i].targetBtn, false);
        }
    }

    if (g_actThread) { WaitForSingleObject(g_actThread, 500); CloseHandle(g_actThread); }
    CloseHandle(g_actEvent);
    DeleteCriticalSection(&g_stdoutLock);
    DeleteCriticalSection(&g_cfgLock);
    DeleteCriticalSection(&g_devLock);
    DeleteCriticalSection(&g_actLock);
    return 0;
}
