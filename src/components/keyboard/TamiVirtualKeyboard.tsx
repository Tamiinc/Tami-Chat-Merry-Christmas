import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  isEligibleEditableElement,
  isSecureContextMode,
  resolveKeyboardContext,
  useIsPhoneOrIpad,
  type ActiveEditableElement,
  type TamiKeyboardContextMode,
} from '@/src/lib/keyboard/deviceGuard';
import {
  capKey,
  KB_ALT,
  KB_LANGS,
  KB_ROWS,
  KB_SPEECH_LOCALE,
  nextKbLang,
  type TamiKbLang,
} from '@/src/lib/keyboard/imeEngine';
import {
  KB_EMOJI_CATEGORIES,
  KB_ICON,
  TAMI_CLOUD_SHIELD_SVG,
} from '@/src/lib/keyboard/keyboardIcons';
import { playKbClick, unlockKbAudio } from '@/src/lib/keyboard/soundEngine';
import {
  applyFormatOrMarkdown,
  backspaceAtCursor,
  createCompositionState,
  getWordBeforeCursor,
  insertPlainTextAtCursor,
  isInternalKeyboardMutation,
  resetCompositionState,
  triggerEnterAction,
  typeCharacterAtCursor,
} from '@/src/lib/keyboard/textBridge';

type KbMode = 'abc' | 'num' | 'sym';
type KbOverlay = null | 'emo' | 'hand' | 'voice';

interface KeySpec {
  id: string;
  ch?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  flat?: boolean;
  cls?: string;
  html?: string;
}

interface ActivePointerState {
  key: KeySpec;
  startX: number;
  done: boolean;
  alts: string[] | null;
  altSel: number;
  timeoutId?: number;
  repeatId?: number;
}

const Y_ROWS = [34, 114, 194, 274] as const;

const kbStore = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors
    }
  },
};

function px(n: number): string {
  return `calc(var(--tami-kb-u) * ${n})`;
}

function makeCharRow(chars: string[], x: number, y: number, w: number, pitch: number): KeySpec[] {
  return chars.map((ch, i) => ({
    id: ch,
    ch,
    x: x + i * pitch,
    y,
    w,
    h: 70,
  }));
}

function buildKeyboardLayout(params: {
  mode: KbMode;
  lang: TamiKbLang;
  shift: number;
  contextMode: TamiKeyboardContextMode;
  overlay: KbOverlay;
  isLight: boolean;
}): KeySpec[] {
  const { mode, lang, shift, contextMode, overlay, isLight } = params;
  const isSecure = isSecureContextMode(contextMode);
  const isPasswordMode = contextMode === 'secure-password';
  const effectiveLang: TamiKbLang = isPasswordMode ? 'en' : lang;

  const bottom: KeySpec[] = isPasswordMode
    ? []
    : isSecure
      ? [
          {
            id: 'emoji',
            x: 33,
            y: 422,
            w: 56,
            h: 54,
            flat: true,
            html: KB_ICON.smile,
          },
          {
            id: 'mic',
            x: 495,
            y: 422,
            w: 56,
            h: 54,
            flat: true,
            html: KB_ICON.mic(isLight),
          },
        ]
      : [
          {
            id: 'emoji',
            x: 33,
            y: 369,
            w: 60,
            h: 60,
            flat: true,
            html: KB_ICON.smile,
          },
          {
            id: 'mic',
            x: 490,
            y: 369,
            w: 60,
            h: 60,
            flat: true,
            html: KB_ICON.mic(isLight),
          },
        ];

  const makeLastRow = (label: string): KeySpec[] => [
    { id: 'mode', x: 13, y: Y_ROWS[3], w: 132, h: 70, html: label, cls: 'small' },
    { id: 'space', x: 155, y: Y_ROWS[3], w: 273, h: 70, html: '' },
    { id: 'enter', x: 438, y: Y_ROWS[3], w: 133, h: 70, html: KB_ICON.ret },
  ];

  const delKey: KeySpec = {
    id: 'del',
    x: 495.8,
    y: Y_ROWS[2],
    w: 75.2,
    h: 70,
    html: KB_ICON.del,
  };

  let keys: KeySpec[];
  if (mode === 'abc') {
    const [a, b, c] = KB_ROWS[effectiveLang] || KB_ROWS.en!;
    const makeLine = (text: string, y: number): KeySpec[] => {
      const n = text.length;
      const w = n > 10 ? (558 - (n - 1) * 10) / n : 46.8;
      return makeCharRow([...text], 292 - (n * w + (n - 1) * 10) / 2, y, w, w + 10);
    };
    const n = c.length;
    const w = n > 7 ? (434 - (n - 1) * 10) / n : 46.8;
    const x = 292 - (n * w + (n - 1) * 10) / 2;
    const side = x - 23;
    keys = [
      ...makeLine(a, Y_ROWS[0]),
      ...makeLine(b, Y_ROWS[1]),
      { id: 'shift', x: 13, y: Y_ROWS[2], w: side, h: 70, html: KB_ICON.shift(shift) },
      ...makeCharRow([...c], x, Y_ROWS[2], w, w + 10),
      { ...delKey, x: 571 - side, w: side },
      ...makeLastRow('123'),
    ];
  } else {
    const row0 =
      mode === 'num'
        ? isPasswordMode
          ? '[]{}#%^*+='
          : '1234567890'
        : '[]{}#%^*+=';
    const row1 =
      mode === 'num'
        ? ['-', '/', ':', ';', '(', ')', '₫', '&', '@', '"']
        : ['_', '\\', '|', '~', '<', '>', '$', '€', '£', '•'];

    keys = [
      ...makeCharRow([...row0], 13, Y_ROWS[0], 46.8, 56.8),
      ...makeCharRow(row1, 13, Y_ROWS[1], 46.8, 56.8),
      {
        id: 'sym',
        x: 13,
        y: Y_ROWS[2],
        w: 75.2,
        h: 70,
        html: mode === 'num' ? '#+=' : '123',
        cls: 'small',
      },
      ...makeCharRow(['.', ',', '?', '!', "'"], 98.2, Y_ROWS[2], 69.52, 79.52),
      delKey,
      ...makeLastRow('ABC'),
    ];
  }

  if (isSecure) {
    keys = keys.map((k) => {
      const idx = Y_ROWS.indexOf(k.y as (typeof Y_ROWS)[number]);
      return {
        ...k,
        y: idx >= 0 ? 146 + idx * 70 : k.y,
        h: 60,
      };
    });
    const topNums = makeCharRow([...'1234567890'], 13, 76, 46.8, 56.8).map((k) => ({
      ...k,
      h: 60,
    }));
    keys.push(...topNums);
  }

  // Append bottom row after row coordinate shift so secure-private emoji/mic keep exact spot
  keys.push(...bottom);

  // When an overlay (emoji / handwriting / voice) is open, reposition bottom utility keys cleanly
  if (overlay) {
    const baseY = isSecure ? 146 + 3 * 70 : Y_ROWS[3];
    keys = keys.map((k) => {
      if (k.id === 'mode') return { ...k, html: 'ABC' };
      if (k.id === 'del') return { ...k, x: 383, y: baseY, w: 80, h: isSecure ? 60 : 70 };
      if (k.id === 'space') return { ...k, x: 155, y: baseY, w: 218, h: isSecure ? 60 : 70 };
      if (k.id === 'enter') return { ...k, x: 473, y: baseY, w: 98, h: isSecure ? 60 : 70 };
      return k;
    });
  }

  return keys;
}

function scrollActiveInputAboveKeyboard(el: ActiveEditableElement, dockHeight: number): void {
  if (!el || !el.isConnected) return;
  try {
    const rect = el.getBoundingClientRect();
    const visibleBottom = window.innerHeight - dockHeight - 18;
    if (rect.bottom > visibleBottom || rect.top < 12) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }
  } catch {
    // Ignore scroll errors on detached nodes
  }
}

export const TamiVirtualKeyboard: React.FC = () => {
  const isPhoneOrIpad = useIsPhoneOrIpad();

  const [isOpen, setIsOpen] = useState(false);
  const [contextMode, setContextMode] = useState<TamiKeyboardContextMode>('regular');
  const [lang, setLang] = useState<TamiKbLang>(() => {
    const saved = kbStore.get('kb.lang') as TamiKbLang | null;
    return saved && KB_LANGS.includes(saved) ? saved : 'vi';
  });
  const [isLight, setIsLight] = useState<boolean>(() => kbStore.get('kb.theme') === 'light');
  const [soundProfile, setSoundProfile] = useState<number>(() => {
    const saved = kbStore.get('kb.sound');
    if (saved === null) return 1;
    const n = Number(saved);
    return Number.isFinite(n) && n >= 0 && n <= 3 ? n : 1;
  });

  const [mode, setMode] = useState<KbMode>('abc');
  const [shift, setShift] = useState<number>(0);
  const [overlay, setOverlay] = useState<KbOverlay>(null);
  const [fmtBarOpen, setFmtBarOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [langBadgeVisible, setLangBadgeVisible] = useState(true);
  const [emojiCat, setEmojiCat] = useState(1);
  const [recentEmojis, setRecentEmojis] = useState<string>(() => kbStore.get('kb.recent') || '');

  // Handwriting state
  const [handCands, setHandCands] = useState<string[]>([]);
  const [handNote, setHandNote] = useState<string>('Viết chữ vào ô bên dưới');

  // Voice dictation state
  const [voiceText, setVoiceText] = useState<string>('Đang nghe…');
  const [voiceActive, setVoiceActive] = useState(false);

  // Visual key feedback state
  const [pressedKeyId, setPressedKeyId] = useState<string | null>(null);
  const [popupKey, setPopupKey] = useState<KeySpec | null>(null);
  const [altState, setAltState] = useState<{
    items: string[];
    selected: number;
    left: string;
    top: string;
  } | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeInputRef = useRef<ActiveEditableElement | null>(null);
  const compRef = useRef(createCompositionState());
  const livePointersRef = useRef<Map<number, ActivePointerState>>(new Map());
  const lastShiftRef = useRef(0);
  const langTimerRef = useRef<number | null>(null);

  // Refs synced with latest state for event handlers
  const isOpenRef = useRef(isOpen);
  const contextModeRef = useRef(contextMode);
  const langRef = useRef(lang);
  const shiftRef = useRef(shift);
  const modeRef = useRef(mode);
  const overlayRef = useRef(overlay);
  const soundRef = useRef(soundProfile);
  const isLightRef = useRef(isLight);

  isOpenRef.current = isOpen;
  contextModeRef.current = contextMode;
  langRef.current = lang;
  shiftRef.current = shift;
  modeRef.current = mode;
  overlayRef.current = overlay;
  soundRef.current = soundProfile;
  isLightRef.current = isLight;

  // Handwriting refs
  const inkRef = useRef<number[][][]>([]);
  const strokeRef = useRef<number[][] | null>(null);
  const inkT0Ref = useRef(0);
  const inkTimerRef = useRef<number | null>(null);
  const inkSeqRef = useRef(0);

  // SpeechRecognition ref
  const speechRecRef = useRef<any>(null);

  const isSecure = isSecureContextMode(contextMode);
  const isPasswordMode = contextMode === 'secure-password';
  const effectiveLang: TamiKbLang = isPasswordMode ? 'en' : lang;

  const keys = buildKeyboardLayout({
    mode,
    lang,
    shift,
    contextMode,
    overlay,
    isLight,
  });
  const keysRef = useRef(keys);
  keysRef.current = keys;

  // Flash language indicator briefly on spacebar when changing lang or opening
  const flashLangBadge = useCallback(() => {
    setLangBadgeVisible(true);
    if (langTimerRef.current !== null) window.clearTimeout(langTimerRef.current);
    langTimerRef.current = window.setTimeout(() => setLangBadgeVisible(false), 1600);
  }, []);

  const stopVoice = useCallback(() => {
    if (speechRecRef.current) {
      const rec = speechRecRef.current;
      speechRecRef.current = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop error
      }
    }
    setVoiceActive(false);
    setOverlay((prev) => (prev === 'voice' ? null : prev));
  }, []);

  const setActiveInputMarker = useCallback((el: ActiveEditableElement | null) => {
    const prev = activeInputRef.current;
    if (prev && prev !== el) {
      prev.removeAttribute('data-tami-kb-active');
    }
    activeInputRef.current = el;
    if (el) {
      el.setAttribute('data-tami-kb-active', 'true');
    }
  }, []);

  const closeKeyboard = useCallback(() => {
    stopVoice();
    setOverlay(null);
    setLangMenuOpen(false);
    setFmtBarOpen(false);
    setPressedKeyId(null);
    setPopupKey(null);
    setAltState(null);
    setIsOpen(false);
    resetCompositionState(compRef.current);
    shiftRef.current = 0;
    lastShiftRef.current = 0;
    setShift(0);
    const current = activeInputRef.current;
    current?.removeAttribute('data-tami-kb-active');
    current?.blur?.();
    activeInputRef.current = null;
  }, [stopVoice]);

  const setLanguage = useCallback(
    (next: TamiKbLang) => {
      if (contextModeRef.current === 'secure-password') return;
      setLang(next);
      kbStore.set('kb.lang', next);
      resetCompositionState(compRef.current);
      flashLangBadge();
    },
    [flashLangBadge]
  );

  const toggleTheme = useCallback(() => {
    setIsLight((prev) => {
      const next = !prev;
      kbStore.set('kb.theme', next ? 'light' : 'dark');
      return next;
    });
  }, []);

  const cycleSound = useCallback(() => {
    setSoundProfile((prev) => {
      const next = (prev + 1) % 4;
      kbStore.set('kb.sound', String(next));
      if (next) playKbClick(next);
      return next;
    });
  }, []);

  // ---------- 1. Hard-block phone/iPad system keyboard + Focus tracking + External keyboard blocker ----------
  useEffect(() => {
    if (!isPhoneOrIpad) {
      document.documentElement.style.setProperty('--tami-kb-height', '0px');
      document.body.classList.remove('tami-kb-open');
      return;
    }

    const vk = (navigator as unknown as {
      virtualKeyboard?: { overlaysContent?: boolean; hide?: () => void };
    }).virtualKeyboard;

    const hideNativeVirtualKeyboard = () => {
      if (!vk) return;
      try {
        vk.overlaysContent = true;
        vk.hide?.();
      } catch {
        // Ignore VirtualKeyboard API errors
      }
    };

    hideNativeVirtualKeyboard();

    let isApplyingLock = false;

    const lockFieldAgainstSystemKeyboard = (el: HTMLElement) => {
      if (!isEligibleEditableElement(el)) return;

      isApplyingLock = true;
      try {
        if (!el.hasAttribute('data-tami-orig-inputmode')) {
          el.setAttribute('data-tami-orig-inputmode', el.getAttribute('inputmode') ?? '__NONE__');
        }
        if (el.getAttribute('inputmode') !== 'none') {
          el.setAttribute('inputmode', 'none');
        }

        if (!el.hasAttribute('data-tami-orig-vkp')) {
          el.setAttribute('data-tami-orig-vkp', el.getAttribute('virtualkeyboardpolicy') ?? '__NONE__');
        }
        if (el.getAttribute('virtualkeyboardpolicy') !== 'manual') {
          el.setAttribute('virtualkeyboardpolicy', 'manual');
        }

        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
          if (!el.hasAttribute('data-tami-orig-readonly')) {
            el.setAttribute('data-tami-orig-readonly', el.readOnly ? 'true' : 'false');
          }
          // readOnly=true is the only 100% reliable block against native keyboards on iOS Safari
          // (especially for type="password", iframes, and PWAs) and Android OEM keyboards.
          if (!el.readOnly) {
            el.readOnly = true;
          }
          if (el.dataset.tamiKbReadonly !== 'true') {
            el.dataset.tamiKbReadonly = 'true';
          }

          if (!el.hasAttribute('data-tami-orig-autocomplete')) {
            el.setAttribute('data-tami-orig-autocomplete', el.getAttribute('autocomplete') ?? '__NONE__');
          }
          if (el.getAttribute('autocomplete') !== 'off') {
            el.setAttribute('autocomplete', 'off');
          }

          if (el.getAttribute('autocorrect') !== 'off') el.setAttribute('autocorrect', 'off');
          if (el.getAttribute('autocapitalize') !== 'off') el.setAttribute('autocapitalize', 'off');
          if (el.getAttribute('spellcheck') !== 'false') el.setAttribute('spellcheck', 'false');
          if (el.getAttribute('data-lpignore') !== 'true') el.setAttribute('data-lpignore', 'true');
          if (el.getAttribute('data-1p-ignore') !== 'true') el.setAttribute('data-1p-ignore', 'true');
          if (el.getAttribute('data-form-type') !== 'other') el.setAttribute('data-form-type', 'other');
        }
      } finally {
        isApplyingLock = false;
      }
    };

    const scanAllEditables = (root: ParentNode = document) => {
      const nodes = root.querySelectorAll('input, textarea, [contenteditable="true"], [contenteditable=""]');
      nodes.forEach((n) => {
        if (n instanceof HTMLElement) lockFieldAgainstSystemKeyboard(n);
      });
    };

    scanAllEditables();

    const observer = new MutationObserver((mutations) => {
      if (isApplyingLock) return;
      for (const m of mutations) {
        if (m.type === 'childList') {
          m.addedNodes.forEach((node) => {
            if (node instanceof HTMLElement) {
              lockFieldAgainstSystemKeyboard(node);
              scanAllEditables(node);
            }
          });
        } else if (m.type === 'attributes' && m.target instanceof HTMLElement) {
          lockFieldAgainstSystemKeyboard(m.target);
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['readonly', 'inputmode', 'virtualkeyboardpolicy', 'contenteditable', 'type'],
    });

    const activateKeyboardForElement = (target: ActiveEditableElement) => {
      lockFieldAgainstSystemKeyboard(target);
      hideNativeVirtualKeyboard();

      const nextCtx = resolveKeyboardContext(target);
      const changedField = activeInputRef.current !== target;
      setActiveInputMarker(target);
      if (changedField) {
        resetCompositionState(compRef.current);
      }
      setContextMode(nextCtx);
      setIsOpen(true);
      setLangMenuOpen(false);
      if (nextCtx === 'secure-password') {
        setOverlay(null);
        setFmtBarOpen(false);
        setMode('abc');
        shiftRef.current = 0;
        lastShiftRef.current = 0;
        setShift(0);
      } else {
        flashLangBadge();
      }

      window.requestAnimationFrame(() => hideNativeVirtualKeyboard());
      window.setTimeout(() => {
        hideNativeVirtualKeyboard();
        const h = dockRef.current?.getBoundingClientRect().height || 320;
        scrollActiveInputAboveKeyboard(target, h);
      }, 90);
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!isEligibleEditableElement(target)) return;
      activateKeyboardForElement(target);
    };

    // Synchronous pre-focus lock on touchstart/pointerdown/mousedown so the very first tap
    // NEVER pops up the phone keyboard even on dynamically rendered inputs.
    const onPreTapLock = (e: Event) => {
      const target = e.target;
      if (!isEligibleEditableElement(target)) return;
      lockFieldAgainstSystemKeyboard(target);
      hideNativeVirtualKeyboard();
    };

    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (rootRef.current?.contains(target)) return;
      if (isEligibleEditableElement(target)) {
        lockFieldAgainstSystemKeyboard(target);
        hideNativeVirtualKeyboard();
        if (target !== activeInputRef.current) {
          resetCompositionState(compRef.current);
        }
        // Ensure keyboard opens even on browsers (like iOS Safari) that may skip focusin on readonly fields
        activateKeyboardForElement(target);
        if (document.activeElement !== target) {
          try {
            target.focus({ preventScroll: true });
          } catch {
            // Ignore focus errors
          }
        }
        return;
      }
      if (isOpenRef.current) {
        const el = target instanceof HTMLElement ? target : null;
        if (el?.closest('button[type="submit"], [data-tami-kb-keep="true"]')) {
          return;
        }
        closeKeyboard();
      }
    };

    // Capture-level external hardware keyboard / third-party IME / paste blocker
    const blockExternalInput = (e: Event) => {
      if (isInternalKeyboardMutation()) return;
      const target = e.target;
      if (!isEligibleEditableElement(target)) return;

      e.preventDefault();
      e.stopImmediatePropagation();
      hideNativeVirtualKeyboard();
    };

    const onBeforeInput = (e: InputEvent) => {
      if (isInternalKeyboardMutation()) return;
      if (!isEligibleEditableElement(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      hideNativeVirtualKeyboard();
    };

    const onSelectionChange = () => {
      if (isInternalKeyboardMutation()) return;
      if (activeInputRef.current && document.activeElement === activeInputRef.current) {
        compRef.current.shown = null;
      }
    };

    const origFocus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function tamiGuardedFocus(options?: FocusOptions) {
      if (isEligibleEditableElement(this)) {
        lockFieldAgainstSystemKeyboard(this);
        hideNativeVirtualKeyboard();
      }
      return origFocus.call(this, options);
    };

    const unlockAudioEvents = ['touchend', 'pointerup', 'click'] as const;
    unlockAudioEvents.forEach((evt) => document.addEventListener(evt, unlockKbAudio, true));

    document.addEventListener('touchstart', onPreTapLock, { capture: true, passive: true });
    document.addEventListener('mousedown', onPreTapLock, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('pointerdown', onPointerDownOutside, true);
    document.addEventListener('keydown', blockExternalInput, true);
    document.addEventListener('keypress', blockExternalInput, true);
    document.addEventListener('beforeinput', onBeforeInput as EventListener, true);
    document.addEventListener('paste', blockExternalInput, true);
    document.addEventListener('drop', blockExternalInput, true);
    document.addEventListener('selectionchange', onSelectionChange, true);

    return () => {
      observer.disconnect();
      HTMLElement.prototype.focus = origFocus;
      unlockAudioEvents.forEach((evt) => document.removeEventListener(evt, unlockKbAudio, true));
      document.removeEventListener('touchstart', onPreTapLock, true);
      document.removeEventListener('mousedown', onPreTapLock, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('pointerdown', onPointerDownOutside, true);
      document.removeEventListener('keydown', blockExternalInput, true);
      document.removeEventListener('keypress', blockExternalInput, true);
      document.removeEventListener('beforeinput', onBeforeInput as EventListener, true);
      document.removeEventListener('paste', blockExternalInput, true);
      document.removeEventListener('drop', blockExternalInput, true);
      document.removeEventListener('selectionchange', onSelectionChange, true);

      // Restore original attributes when unmounted or switching away from phone/iPad
      document.querySelectorAll('[data-tami-orig-inputmode]').forEach((node) => {
        const orig = node.getAttribute('data-tami-orig-inputmode');
        if (orig && orig !== '__NONE__') node.setAttribute('inputmode', orig);
        else node.removeAttribute('inputmode');
        node.removeAttribute('data-tami-orig-inputmode');
      });
      document.querySelectorAll('[data-tami-orig-vkp]').forEach((node) => {
        const orig = node.getAttribute('data-tami-orig-vkp');
        if (orig && orig !== '__NONE__') node.setAttribute('virtualkeyboardpolicy', orig);
        else node.removeAttribute('virtualkeyboardpolicy');
        node.removeAttribute('data-tami-orig-vkp');
      });
      document.querySelectorAll('[data-tami-orig-readonly]').forEach((node) => {
        const orig = node.getAttribute('data-tami-orig-readonly');
        if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
          node.readOnly = orig === 'true';
        }
        node.removeAttribute('data-tami-orig-readonly');
        node.removeAttribute('data-tami-kb-readonly');
      });
      document.querySelectorAll('[data-tami-orig-autocomplete]').forEach((node) => {
        const orig = node.getAttribute('data-tami-orig-autocomplete');
        if (orig && orig !== '__NONE__') node.setAttribute('autocomplete', orig);
        else node.removeAttribute('autocomplete');
        node.removeAttribute('data-tami-orig-autocomplete');
      });
      document.querySelectorAll('[data-tami-kb-active]').forEach((node) => {
        node.removeAttribute('data-tami-kb-active');
      });
      if (vk) {
        try {
          vk.overlaysContent = false;
        } catch {
          // Ignore
        }
      }
      document.documentElement.style.setProperty('--tami-kb-height', '0px');
      document.body.classList.remove('tami-kb-open');
    };
  }, [closeKeyboard, flashLangBadge, isPhoneOrIpad, setActiveInputMarker]);

  // Sync CSS variable --tami-kb-height for smooth auto-scroll & layout clearance
  useEffect(() => {
    if (!isPhoneOrIpad || !isOpen) {
      document.documentElement.style.setProperty('--tami-kb-height', '0px');
      document.body.classList.remove('tami-kb-open');
      return;
    }

    const updateHeight = () => {
      const h = dockRef.current?.getBoundingClientRect().height || 0;
      document.documentElement.style.setProperty('--tami-kb-height', `${Math.round(h)}px`);
      document.body.classList.add('tami-kb-open');
      if (activeInputRef.current) {
        scrollActiveInputAboveKeyboard(activeInputRef.current, h);
      }
    };

    const raf = window.requestAnimationFrame(updateHeight);
    window.addEventListener('resize', updateHeight);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', updateHeight);
    };
  }, [isOpen, isPhoneOrIpad, isSecure]);

  // ---------- 2. Core typing actions wired to activeInput ----------
  const ensureActiveInputFocus = useCallback((): ActiveEditableElement | null => {
    const el = activeInputRef.current;
    if (!el || !el.isConnected) return null;
    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }
    return el;
  }, []);

  const handleTypeChar = useCallback(
    (ch: string) => {
      const el = ensureActiveInputFocus();
      if (!el) return;
      const pwdMode = contextModeRef.current === 'secure-password';
      typeCharacterAtCursor(el, ch, langRef.current, pwdMode, compRef.current);
    },
    [ensureActiveInputFocus]
  );

  const handleInsertPlain = useCallback(
    (text: string) => {
      const el = ensureActiveInputFocus();
      if (!el) return;
      insertPlainTextAtCursor(el, text, compRef.current);
    },
    [ensureActiveInputFocus]
  );

  const handleBackspace = useCallback(() => {
    const el = ensureActiveInputFocus();
    if (!el) return;
    backspaceAtCursor(el, compRef.current);
  }, [ensureActiveInputFocus]);

  const handleEnter = useCallback(() => {
    const el = ensureActiveInputFocus();
    if (!el) return;
    if (contextModeRef.current === 'secure-password') {
      triggerEnterAction(el, compRef.current, { closeKeyboard });
      return;
    }
    triggerEnterAction(el, compRef.current);
  }, [closeKeyboard, ensureActiveInputFocus]);

  // ---------- 3. Voice Dictation ----------
  const startVoice = useCallback(() => {
    if (contextModeRef.current === 'secure-password') return;
    setOverlay('voice');
    setVoiceActive(true);
    setVoiceText('Đang nghe… (bấm micro để dừng)');

    const SR =
      (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;

    if (!SR) {
      setVoiceActive(false);
      setVoiceText('Trình duyệt này chưa hỗ trợ nhận giọng nói. Hãy mở bằng Chrome hoặc Safari.');
      return;
    }

    const rec = new SR();
    speechRecRef.current = rec;
    rec.lang = KB_SPEECH_LOCALE[langRef.current] || 'vi-VN';
    rec.continuous = true;
    rec.interimResults = true;
    let failed = false;

    rec.onresult = (e: any) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const transcript = e.results[i][0].transcript;
        if (e.results[i].isFinal) {
          const el = ensureActiveInputFocus();
          if (el) {
            const w = getWordBeforeCursor(el);
            insertPlainTextAtCursor(el, (w ? ' ' : '') + transcript.trim() + ' ', compRef.current);
          }
        } else {
          interim += transcript;
        }
      }
      if (interim) setVoiceText(interim);
    };

    rec.onerror = (e: any) => {
      failed = true;
      setVoiceActive(false);
      const map: Record<string, string> = {
        'not-allowed': 'Chưa được cấp quyền micro. Hãy cho phép micro rồi bấm lại.',
        'service-not-allowed': 'Thiết bị đang tắt nhận giọng nói (iPhone: bật Siri và Đọc chính tả).',
        network: 'Cần có mạng để nhận giọng nói.',
        'no-speech': 'Chưa nghe thấy giọng nói.',
      };
      setVoiceText(map[e.error] || `Không nhận được giọng nói (${e.error}).`);
    };

    rec.onend = () => {
      if (speechRecRef.current !== rec) return;
      speechRecRef.current = null;
      setVoiceActive(false);
      if (!failed && overlayRef.current === 'voice') {
        setOverlay(null);
      }
    };

    try {
      rec.start();
    } catch {
      setVoiceActive(false);
      setVoiceText('Không mở được micro.');
    }
  }, [ensureActiveInputFocus]);

  // ---------- 4. Handwriting Canvas ----------
  const wipeHandwriting = useCallback(() => {
    inkSeqRef.current += 1;
    if (inkTimerRef.current !== null) window.clearTimeout(inkTimerRef.current);
    inkRef.current = [];
    strokeRef.current = null;
    const cv = canvasRef.current;
    if (cv) {
      const ctx = cv.getContext('2d');
      ctx?.clearRect(0, 0, cv.width, cv.height);
    }
    setHandCands([]);
    setHandNote(`Viết chữ vào ô bên dưới (${effectiveLang.toUpperCase()})`);
  }, [effectiveLang]);

  useEffect(() => {
    if (overlay !== 'hand') return;
    const cv = canvasRef.current;
    if (!cv) return;
    const raf = window.requestAnimationFrame(() => {
      const r = cv.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      cv.width = Math.max(1, r.width * dpr);
      cv.height = Math.max(1, r.height * dpr);
      const ctx = cv.getContext('2d');
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      wipeHandwriting();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [overlay, wipeHandwriting]);

  const recognizeHandwriting = useCallback(async () => {
    const cv = canvasRef.current;
    if (!cv || inkRef.current.length === 0) return;
    const mySeq = ++inkSeqRef.current;
    setHandNote('Đang nhận dạng…');
    try {
      const res = await fetch(
        'https://inputtools.google.com/request?ime=handwriting&app=mobilesearch&cs=1&oe=UTF-8',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            options: 'enable_pre_space',
            requests: [
              {
                writing_guide: {
                  writing_area_width: cv.clientWidth,
                  writing_area_height: cv.clientHeight,
                },
                ink: inkRef.current,
                language: langRef.current,
                max_num_results: 8,
              },
            ],
          }),
        }
      );
      const json = await res.json();
      if (mySeq !== inkSeqRef.current) return;
      if (json[0] !== 'SUCCESS') throw new Error('failed');
      setHandCands(json[1][0][1] || []);
    } catch {
      if (mySeq === inkSeqRef.current) {
        setHandCands([]);
        setHandNote('Không nhận dạng được. Hãy kiểm tra mạng.');
      }
    }
  }, []);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const cv = canvasRef.current;
    if (!cv) return;
    try {
      cv.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (inkTimerRef.current !== null) window.clearTimeout(inkTimerRef.current);
    if (!inkRef.current.length) inkT0Ref.current = Date.now();
    const rect = cv.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    strokeRef.current = [[x], [y], [Date.now() - inkT0Ref.current]];
    const ctx = cv.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.1, y);
      ctx.strokeStyle = isLight ? '#000000' : '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!strokeRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    strokeRef.current[0].push(x);
    strokeRef.current[1].push(y);
    strokeRef.current[2].push(Date.now() - inkT0Ref.current);
    const ctx = canvasRef.current.getContext('2d');
    if (ctx) {
      ctx.lineTo(x, y);
      ctx.stroke();
    }
  };

  const handleCanvasPointerEnd = () => {
    if (!strokeRef.current) return;
    inkRef.current.push(strokeRef.current);
    strokeRef.current = null;
    if (inkTimerRef.current !== null) window.clearTimeout(inkTimerRef.current);
    inkTimerRef.current = window.setTimeout(() => {
      void recognizeHandwriting();
    }, 600);
  };

  // ---------- 5. Key Panel Pointer Engine (0ms latency, 2-finger typing, alt accents, swipe space) ----------
  const getUnit = () => {
    const w = panelRef.current?.getBoundingClientRect().width || 375;
    return w / 584;
  };

  const findKeyAt = (clientX: number, clientY: number): KeySpec | null => {
    const panel = panelRef.current;
    if (!panel) return null;
    const r = panel.getBoundingClientRect();
    const u = getUnit();
    const x = (clientX - r.left) / u;
    const y = (clientY - r.top) / u;
    let best: KeySpec | null = null;
    let bestDist = Infinity;
    for (const k of keysRef.current) {
      if (overlayRef.current && k.y < (isSecureContextMode(contextModeRef.current) ? 146 + 3 * 70 : Y_ROWS[3])) {
        continue;
      }
      const d = Math.hypot(
        Math.max(k.x - x, 0, x - k.x - k.w),
        Math.max(k.y - y, 0, y - k.y - k.h)
      );
      if (d < bestDist) {
        bestDist = d;
        best = k;
      }
    }
    return bestDist < 40 ? best : null;
  };

  const armAltAccents = (ptr: ActivePointerState) => {
    if (ptr.timeoutId) window.clearTimeout(ptr.timeoutId);
    ptr.alts = null;
    const pwdMode = contextModeRef.current === 'secure-password';
    const altStr = !pwdMode && ptr.key.ch ? KB_ALT[langRef.current]?.[ptr.key.ch] : undefined;
    if (!altStr) return;

    ptr.timeoutId = window.setTimeout(() => {
      if (ptr.done) return;
      setPopupKey(null);
      const items = [...altStr];
      ptr.alts = items;
      ptr.altSel = 0;
      const w = items.length * 56;
      setAltState({
        items,
        selected: 0,
        left: px(Math.max(6, Math.min(578 - w, ptr.key.x + ptr.key.w / 2 - w / 2))),
        top: px(ptr.key.y - 78),
      });
    }, 350);
  };

  const commitPointer = useCallback(
    (ptr: ActivePointerState) => {
      if (ptr.done) return;
      ptr.done = true;
      if (ptr.timeoutId) window.clearTimeout(ptr.timeoutId);
      if (ptr.repeatId) window.clearInterval(ptr.repeatId);
      setPressedKeyId(null);
      setPopupKey(null);
      setAltState(null);

      if (ptr.key.ch) {
        const ch = ptr.alts ? ptr.alts[ptr.altSel] : ptr.key.ch;
        const pwdMode = contextModeRef.current === 'secure-password';
        const outCh = shiftRef.current ? capKey(ch, langRef.current, pwdMode) : ch;
        handleTypeChar(outCh);
        if (shiftRef.current === 1) {
          shiftRef.current = 0;
          setShift(0);
        }
      }
    },
    [handleTypeChar]
  );

  const handlePanelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('.tami-kb-menu') || target.closest('.tami-kb-over')) return;
    e.preventDefault();

    if (langMenuOpen) {
      setLangMenuOpen(false);
      return;
    }

    const k = findKeyAt(e.clientX, e.clientY);
    if (!k) return;
    if (overlayRef.current && !['emoji', 'mic', 'mode', 'space', 'enter', 'del'].includes(k.id)) {
      return;
    }

    // Flush any pending multi-touch letter presses so 2-finger fast typing never drops a char
    livePointersRef.current.forEach((p) => {
      if (p.key.ch) commitPointer(p);
    });

    playKbClick(soundRef.current);

    const ptr: ActivePointerState = {
      key: k,
      startX: e.clientX,
      done: false,
      alts: null,
      altSel: 0,
    };
    livePointersRef.current.set(e.pointerId, ptr);
    try {
      panelRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    setPressedKeyId(k.id);
    if (!isSecureContextMode(contextModeRef.current) && k.ch) {
      setPopupKey(k);
    } else {
      setPopupKey(null);
    }

    if (k.id === 'shift') {
      const now = Date.now();
      const isDoubleTap = now - lastShiftRef.current < 300;
      lastShiftRef.current = now;
      const nextShift = isDoubleTap ? 2 : shiftRef.current ? 0 : 1;
      shiftRef.current = nextShift;
      setShift(nextShift);
      ptr.done = true;
    } else if (k.id === 'mode') {
      const hasOverlay = Boolean(overlayRef.current);
      setMode((prev) => (prev === 'abc' && !hasOverlay ? 'num' : 'abc'));
      setOverlay(null);
      ptr.done = true;
    } else if (k.id === 'sym') {
      setMode((prev) => (prev === 'num' ? 'sym' : 'num'));
      ptr.done = true;
    } else if (k.id === 'del') {
      handleBackspace();
      ptr.timeoutId = window.setTimeout(() => {
        ptr.repeatId = window.setInterval(() => {
          playKbClick(soundRef.current);
          handleBackspace();
        }, 80);
      }, 450);
    } else if ((k.id === 'space' || k.id === 'emoji') && contextModeRef.current !== 'secure-password') {
      ptr.timeoutId = window.setTimeout(() => {
        ptr.done = true;
        setPressedKeyId(null);
        setPopupKey(null);
        setLangMenuOpen(true);
      }, 500);
    } else if (k.ch) {
      armAltAccents(ptr);
    }
  };

  const handlePanelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ptr = livePointersRef.current.get(e.pointerId);
    if (!ptr || ptr.done || !ptr.key.ch) return;

    if (ptr.alts) {
      const altsEl = panelRef.current?.querySelector('.tami-kb-alts');
      if (altsEl) {
        const r = altsEl.getBoundingClientRect();
        const idx = Math.max(
          0,
          Math.min(ptr.alts.length - 1, Math.floor(((e.clientX - r.left) / r.width) * ptr.alts.length))
        );
        ptr.altSel = idx;
        setAltState((prev) => (prev ? { ...prev, selected: idx } : null));
      }
      return;
    }

    const k = findKeyAt(e.clientX, e.clientY);
    if (k && k.ch && k.id !== ptr.key.id) {
      ptr.key = k;
      setPressedKeyId(k.id);
      if (!isSecureContextMode(contextModeRef.current)) {
        setPopupKey(k);
      }
      armAltAccents(ptr);
    }
  };

  const handlePanelPointerEnd = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    const ptr = livePointersRef.current.get(e.pointerId);
    if (!ptr) return;
    livePointersRef.current.delete(e.pointerId);
    if (ptr.timeoutId) window.clearTimeout(ptr.timeoutId);
    if (ptr.repeatId) window.clearInterval(ptr.repeatId);
    setPressedKeyId(null);

    if (ptr.done || cancelled) {
      setPopupKey(null);
      setAltState(null);
      return;
    }

    const id = ptr.key.id;
    if (ptr.key.ch) {
      commitPointer(ptr);
    } else if (id === 'space') {
      if (
        contextModeRef.current !== 'secure-password' &&
        Math.abs(e.clientX - ptr.startX) > 60 * getUnit()
      ) {
        setLanguage(nextKbLang(langRef.current, e.clientX > ptr.startX ? 1 : -1));
      } else {
        handleTypeChar(' ');
      }
    } else if (id === 'enter') {
      handleEnter();
    } else if (id === 'emoji') {
      setOverlay((prev) => (prev === 'emo' ? null : 'emo'));
    } else if (id === 'mic') {
      if (voiceActive) stopVoice();
      else startVoice();
    }
  };

  // Popup SVG path calculation
  const popupGeometry = (() => {
    if (!popupKey || !popupKey.ch || isSecure) return null;
    const x = popupKey.x;
    const w = popupKey.w;
    const y = popupKey.y;
    const h = popupKey.h;
    const top = y - 100;
    const r = 20;
    const a = Math.max(-6, x - 18.5);
    const b = Math.min(590, x + w + 18.5);
    const d = `M${a + r} ${top}H${b - r}Q${b} ${top} ${b} ${top + r}V${top + 62}C${b} ${top + 82} ${x + w} ${top + 80} ${x + w} ${top + 102}V${y + h - 11}Q${x + w} ${y + h} ${x + w - 11} ${y + h}H${x + 11}Q${x} ${y + h} ${x} ${y + h - 11}V${top + 102}C${x} ${top + 80} ${a} ${top + 82} ${a} ${top + 62}V${top + r}Q${a} ${top} ${a + r} ${top}Z`;
    const label = shift ? capKey(popupKey.ch, effectiveLang, isPasswordMode) : popupKey.ch;
    return { d, textX: (a + b) / 2, textY: top + 60, label };
  })();

  if (!isPhoneOrIpad || !isOpen) {
    return null;
  }

  const emojiItems = (
    emojiCat ? KB_EMOJI_CATEGORIES[emojiCat]?.items || '' : recentEmojis
  )
    .split(' ')
    .filter(Boolean);

  return (
    <div
      ref={rootRef}
      data-tami-keyboard-root="true"
      className={`tami-kb-root${isLight ? ' light' : ''}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div ref={dockRef} className="tami-kb-dock">
        {/* Top Floating Glassmorphic Toolbar */}
        <div
          className={`tami-kb-bar tami-kb-glass${isPasswordMode ? ' bare' : ''}`}
          onPointerDown={(e) => e.preventDefault()}
        >
          {isPasswordMode ? (
            <div className="tami-kb-secbar">
              <button
                type="button"
                className="tami-kb-sec-done"
                onClick={() => {
                  playKbClick(soundProfile);
                  closeKeyboard();
                }}
              >
                Xong
              </button>
            </div>
          ) : isSecure ? (
            <div className="tami-kb-secbar">
              <button
                type="button"
                title="Đổi ngôn ngữ"
                aria-label="Đổi ngôn ngữ"
                className="tami-kb-sec-tool"
                onClick={() => {
                  playKbClick(soundProfile);
                  setLanguage(nextKbLang(lang, 1));
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.globe }}
              />
              <button
                type="button"
                title="Viết tay"
                aria-label="Viết tay"
                className="tami-kb-sec-tool"
                onClick={() => {
                  playKbClick(soundProfile);
                  stopVoice();
                  setMode('abc');
                  setOverlay((prev) => (prev === 'hand' ? null : 'hand'));
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.pen }}
              />
              <button
                type="button"
                title="Sáng / tối"
                aria-label="Sáng / tối"
                className="tami-kb-sec-tool"
                onClick={() => {
                  playKbClick(soundProfile);
                  toggleTheme();
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.theme }}
              />
              <button
                type="button"
                title={soundProfile ? 'Đổi/tắt âm phím' : 'Bật âm phím'}
                aria-label="Âm phím"
                className="tami-kb-sec-tool"
                onClick={cycleSound}
                dangerouslySetInnerHTML={{
                  __html: soundProfile ? KB_ICON.sound : KB_ICON.soundOff,
                }}
              />
              <span className="tami-kb-sec-lang">{lang.toUpperCase()}</span>
              <button
                type="button"
                className="tami-kb-sec-done"
                onClick={() => {
                  playKbClick(soundProfile);
                  closeKeyboard();
                }}
              >
                Xong
              </button>
            </div>
          ) : !fmtBarOpen ? (
            <div className="tami-kb-tools">
              <button
                type="button"
                aria-label="Định dạng"
                title="Định dạng"
                onClick={() => {
                  playKbClick(soundProfile);
                  setFmtBarOpen(true);
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.text }}
              />
              <button
                type="button"
                aria-label="Danh sách việc"
                title="Danh sách việc"
                onClick={() => {
                  playKbClick(soundProfile);
                  const el = ensureActiveInputFocus();
                  if (el) applyFormatOrMarkdown(el, 'checklist', compRef.current);
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.checklist }}
              />
              <button
                type="button"
                aria-label="Viết tay"
                title="Viết tay"
                onClick={() => {
                  playKbClick(soundProfile);
                  stopVoice();
                  setMode('abc');
                  setOverlay((prev) => (prev === 'hand' ? null : 'hand'));
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.handCircle }}
              />
              <button
                type="button"
                aria-label="Đổi ngôn ngữ"
                title="Đổi ngôn ngữ"
                onClick={() => {
                  playKbClick(soundProfile);
                  setLanguage(nextKbLang(lang, 1));
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.globe }}
              />
              <button
                type="button"
                aria-label="Âm phím"
                title={soundProfile ? 'Đổi/tắt âm phím' : 'Bật âm phím'}
                onClick={cycleSound}
                dangerouslySetInnerHTML={{
                  __html: soundProfile ? KB_ICON.sound : KB_ICON.soundOff,
                }}
              />
              <button
                type="button"
                aria-label="Sáng / tối"
                title="Sáng / tối"
                onClick={() => {
                  playKbClick(soundProfile);
                  toggleTheme();
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.theme }}
              />
              <button
                type="button"
                aria-label="Ẩn bàn phím"
                title="Ẩn bàn phím"
                onClick={() => {
                  playKbClick(soundProfile);
                  closeKeyboard();
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.down }}
              />
            </div>
          ) : (
            <div className="tami-kb-tools">
              <button
                type="button"
                aria-label="Đậm"
                title="Đậm"
                onClick={() => {
                  playKbClick(soundProfile);
                  const el = ensureActiveInputFocus();
                  if (el) applyFormatOrMarkdown(el, 'bold', compRef.current);
                }}
                dangerouslySetInnerHTML={{ __html: `<span>${KB_ICON.bold}</span>` }}
              />
              <button
                type="button"
                aria-label="Nghiêng"
                title="Nghiêng"
                onClick={() => {
                  playKbClick(soundProfile);
                  const el = ensureActiveInputFocus();
                  if (el) applyFormatOrMarkdown(el, 'italic', compRef.current);
                }}
                dangerouslySetInnerHTML={{ __html: `<span>${KB_ICON.italic}</span>` }}
              />
              <button
                type="button"
                aria-label="Gạch chân"
                title="Gạch chân"
                onClick={() => {
                  playKbClick(soundProfile);
                  const el = ensureActiveInputFocus();
                  if (el) applyFormatOrMarkdown(el, 'underline', compRef.current);
                }}
                dangerouslySetInnerHTML={{ __html: `<span>${KB_ICON.under}</span>` }}
              />
              <button
                type="button"
                aria-label="Gạch ngang"
                title="Gạch ngang"
                onClick={() => {
                  playKbClick(soundProfile);
                  const el = ensureActiveInputFocus();
                  if (el) applyFormatOrMarkdown(el, 'strike', compRef.current);
                }}
                dangerouslySetInnerHTML={{ __html: `<span>${KB_ICON.strike}</span>` }}
              />
              <button
                type="button"
                aria-label="Đóng định dạng"
                title="Đóng định dạng"
                onClick={() => {
                  playKbClick(soundProfile);
                  setFmtBarOpen(false);
                }}
                dangerouslySetInnerHTML={{ __html: KB_ICON.close }}
              />
            </div>
          )}
        </div>

        {/* Main Keyboard Glass Panel */}
        <div
          ref={panelRef}
          className={`tami-kb-panel tami-kb-glass${isSecure ? ' sec' : ''}`}
          onPointerDown={handlePanelPointerDown}
          onPointerMove={handlePanelPointerMove}
          onPointerUp={(e) => handlePanelPointerEnd(e, false)}
          onPointerCancel={(e) => handlePanelPointerEnd(e, true)}
        >
          {/* Secured by Tami Cloud Badge (Password & Private Chats) */}
          {isSecure && (
            <div className="tami-kb-brand">
              <span
                className="tami-kb-brand-svg"
                dangerouslySetInnerHTML={{ __html: TAMI_CLOUD_SHIELD_SVG }}
              />
              <span>Secured by Tami Cloud</span>
            </div>
          )}

          {/* Keys Layer */}
          <div className="tami-kb-keys">
            {keys.map((k) => {
              const hiddenByOverlay = Boolean(
                overlay && k.y < (isSecure ? 146 + 3 * 70 : Y_ROWS[3])
              );
              const isDown = pressedKeyId === k.id;
              return (
                <div
                  key={k.id}
                  data-id={k.id}
                  className={`tami-kb-k${k.cls ? ` ${k.cls}` : ''}${k.flat ? ' flat' : ''}${
                    isDown ? ' down' : ''
                  }`}
                  style={{
                    left: px(k.x),
                    top: px(k.y),
                    width: px(k.w),
                    height: px(k.h),
                    visibility: hiddenByOverlay ? 'hidden' : 'visible',
                  }}
                >
                  {k.ch ? (
                    shift ? capKey(k.ch, effectiveLang, isPasswordMode) : k.ch
                  ) : (
                    <span
                      className="tami-kb-k-icon"
                      dangerouslySetInnerHTML={{ __html: k.html || '' }}
                    />
                  )}
                  {k.id === 'space' && !isPasswordMode && (
                    <span
                      className="tami-kb-lang-hint"
                      style={{ opacity: langBadgeVisible ? 1 : 0 }}
                    >
                      {lang.toUpperCase()}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Key Press Pop Bubble (hidden in Secure mode to prevent shoulder surfing) */}
          {popupGeometry && (
            <svg
              className="tami-kb-pop"
              viewBox={`0 0 584 ${Math.max(400, (panelRef.current?.clientHeight || 380) / getUnit())}`}
            >
              <path d={popupGeometry.d} />
              <text x={popupGeometry.textX} y={popupGeometry.textY}>
                {popupGeometry.label}
              </text>
            </svg>
          )}

          {/* Long-Press Alternate Accents Strip */}
          {altState && (
            <div
              className="tami-kb-alts"
              style={{ left: altState.left, top: altState.top }}
            >
              {altState.items.map((item, idx) => (
                <span key={item} className={idx === altState.selected ? 'act' : ''}>
                  {shift ? item.toUpperCase() : item}
                </span>
              ))}
            </div>
          )}

          {/* Overlay 1: Emoji Picker */}
          {overlay === 'emo' && (
            <div
              className="tami-kb-over tami-kb-emo"
              style={{ height: px(isSecure ? 346 : 274), top: px(isSecure ? 0 : 0) }}
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div className="tami-kb-emo-grid">
                {emojiItems.length === 0 ? (
                  <div className="tami-kb-emo-empty">Chưa có emoji gần đây</div>
                ) : (
                  emojiItems.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        handleInsertPlain(m);
                        playKbClick(soundProfile);
                        const nextRecent = [
                          m,
                          ...recentEmojis
                            .split(' ')
                            .filter((x) => x && x !== m),
                        ]
                          .slice(0, 32)
                          .join(' ');
                        setRecentEmojis(nextRecent);
                        kbStore.set('kb.recent', nextRecent);
                      }}
                    >
                      {m}
                    </button>
                  ))
                )}
              </div>
              <div className="tami-kb-cats">
                {KB_EMOJI_CATEGORIES.map((c, idx) => (
                  <button
                    key={c.iconKey}
                    type="button"
                    className={idx === emojiCat ? 'act' : ''}
                    onClick={() => setEmojiCat(idx)}
                    dangerouslySetInnerHTML={{ __html: KB_ICON[c.iconKey] }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Overlay 2: Handwriting Canvas */}
          {overlay === 'hand' && (
            <div
              className="tami-kb-over tami-kb-hand"
              style={{ height: px(isSecure ? 340 : 270) }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div
                className="tami-kb-cands"
                onMouseDown={(e) => e.preventDefault()}
              >
                {handCands.length === 0 ? (
                  <i>{handNote}</i>
                ) : (
                  handCands.map((cand, idx) => (
                    <button
                      key={`${cand}-${idx}`}
                      type="button"
                      onClick={() => {
                        const el = ensureActiveInputFocus();
                        if (el) {
                          const w = getWordBeforeCursor(el);
                          insertPlainTextAtCursor(el, (w ? ' ' : '') + cand, compRef.current);
                        }
                        wipeHandwriting();
                      }}
                    >
                      {cand}
                    </button>
                  ))
                )}
              </div>
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerEnd}
                onPointerCancel={handleCanvasPointerEnd}
              />
              <button type="button" className="tami-kb-wipe" onClick={wipeHandwriting}>
                Xóa nét
              </button>
            </div>
          )}

          {/* Overlay 3: Voice Dictation */}
          {overlay === 'voice' && (
            <div
              className="tami-kb-over tami-kb-voice"
              style={{ height: px(isSecure ? 340 : 270) }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {voiceActive && (
                <div className="tami-kb-wave">
                  {Array.from({ length: 14 }, (_, i) => (
                    <b key={i} style={{ animationDelay: `${-(i * 137) % 900}ms` }} />
                  ))}
                </div>
              )}
              <div className="tami-kb-vtext">{voiceText}</div>
              <button
                type="button"
                className="tami-kb-vstop"
                onClick={stopVoice}
              >
                Đóng thu âm
              </button>
            </div>
          )}

          {/* Long-press Language Picker Menu */}
          {langMenuOpen && !isPasswordMode && (
            <div
              className="tami-kb-menu tami-kb-glass"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {KB_LANGS.map((code) => (
                <button
                  key={code}
                  type="button"
                  className={code === lang ? 'act' : ''}
                  onClick={() => {
                    playKbClick(soundProfile);
                    setLangMenuOpen(false);
                    setLanguage(code);
                  }}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
