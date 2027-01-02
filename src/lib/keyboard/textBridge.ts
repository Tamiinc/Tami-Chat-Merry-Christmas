/**
 * Cursor-aware DOM & React 19 controlled input synchronization bridge.
 * Uses native prototype value setters and dispatches bubbling `input` & `change`
 * events so React, Vue, and Vanilla JS state update seamlessly.
 */

import type { ActiveEditableElement } from './deviceGuard';
import { composeJapanese, composeKorean, Telex, type TamiKbLang } from './imeEngine';

let internalMutationDepth = 0;

/**
 * True strictly while our custom keyboard is mutating the active input or
 * dispatching synthetic Enter/input events. Capture-level blockers inspect
 * this flag so external hardware keyboards / paste remain 100% blocked.
 */
export function isInternalKeyboardMutation(): boolean {
  return internalMutationDepth > 0;
}

function runInternalMutation(fn: () => void): void {
  internalMutationDepth += 1;
  try {
    fn();
  } finally {
    internalMutationDepth -= 1;
  }
}

export interface CompositionState {
  shown: string | null;
  raw: string;
  lit: boolean;
  imeRaw: string;
  imeOut: string;
}

export function createCompositionState(): CompositionState {
  return { shown: null, raw: '', lit: false, imeRaw: '', imeOut: '' };
}

export function resetCompositionState(comp: CompositionState): void {
  comp.shown = null;
  comp.raw = '';
  comp.lit = false;
  comp.imeRaw = '';
  comp.imeOut = '';
}

function setNativeInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string
): void {
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && descriptor.set) {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
}

function dispatchInputAndChange(el: HTMLElement, data: string | null, inputType: string): void {
  try {
    const inputEvt =
      typeof InputEvent === 'function'
        ? new InputEvent('input', {
            bubbles: true,
            cancelable: false,
            data,
            inputType,
          })
        : new Event('input', { bubbles: true });
    el.dispatchEvent(inputEvt);
  } catch {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function supportsSelectionRange(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  const type = (el.type || 'text').toLowerCase();
  return type === 'text' || type === 'search' || type === 'url' || type === 'tel' || type === 'password';
}

function getSafeSelection(el: HTMLInputElement | HTMLTextAreaElement): { start: number; end: number } {
  const len = el.value.length;
  if (!supportsSelectionRange(el)) {
    return { start: len, end: len };
  }
  try {
    const start = typeof el.selectionStart === 'number' ? el.selectionStart : len;
    const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : len;
    return {
      start: Math.max(0, Math.min(len, start)),
      end: Math.max(0, Math.min(len, end)),
    };
  } catch {
    return { start: len, end: len };
  }
}

function setSafeSelection(el: HTMLInputElement | HTMLTextAreaElement, start: number, end = start): void {
  if (!supportsSelectionRange(el)) return;
  try {
    el.setSelectionRange(start, end);
  } catch {
    // Some mobile input types throw InvalidStateError
  }
}

/**
 * Replaces the [start, end] range on an <input>/<textarea> and notifies React.
 * Also handles maxLength truncation cleanly.
 */
function replaceInputRange(
  el: HTMLInputElement | HTMLTextAreaElement,
  start: number,
  end: number,
  replacement: string,
  inputType: string
): void {
  const maxLen = el.maxLength >= 0 ? el.maxLength : Infinity;
  const before = el.value.slice(0, start);
  const after = el.value.slice(end);
  let insertStr = replacement;

  if (Number.isFinite(maxLen)) {
    const allowed = Math.max(0, maxLen - (before.length + after.length));
    if (insertStr.length > allowed) {
      insertStr = insertStr.slice(0, allowed);
    }
  }

  const nextValue = before + insertStr + after;
  const nextCaret = before.length + insertStr.length;

  runInternalMutation(() => {
    setNativeInputValue(el, nextValue);
    setSafeSelection(el, nextCaret, nextCaret);
    dispatchInputAndChange(el, insertStr || null, inputType);

    // If React re-rendered and stripped characters (e.g. PIN numeric-only filter),
    // keep caret safely clamped inside the new length.
    if (el.value.length !== nextValue.length) {
      const clamped = Math.min(el.value.length, nextCaret);
      setSafeSelection(el, clamped, clamped);
    }
  });
}

function getInputWordBefore(el: HTMLInputElement | HTMLTextAreaElement): {
  start: number;
  end: number;
  word: string;
} {
  const { start, end } = getSafeSelection(el);
  if (start !== end) return { start, end, word: '' };
  const prefix = el.value.slice(0, start);
  const match = prefix.match(/\p{L}+$/u);
  if (!match) return { start, end, word: '' };
  return {
    start: start - match[0].length,
    end: start,
    word: match[0].normalize('NFC'),
  };
}

function ensureContentEditableSelection(el: HTMLElement): Selection | null {
  const sel = window.getSelection();
  if (!sel) return null;
  if (!sel.rangeCount || !el.contains(sel.anchorNode)) {
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  return sel;
}

function getContentEditableWordBefore(el: HTMLElement): {
  node: Node | null;
  end: number;
  word: string;
} {
  const sel = ensureContentEditableSelection(el);
  if (!sel || !sel.isCollapsed) return { node: null, end: 0, word: '' };
  let node: Node | null = sel.anchorNode;
  let offset = sel.anchorOffset;
  if (!node) return { node: null, end: 0, word: '' };
  if (node.nodeType !== Node.TEXT_NODE) {
    node = node.childNodes[offset - 1] || null;
    while (node && node.nodeType !== Node.TEXT_NODE) node = node.lastChild;
    if (!node) return { node: null, end: 0, word: '' };
    offset = (node.textContent || '').length;
  }
  const text = (node.textContent || '').slice(0, offset);
  const match = text.match(/\p{L}+$/u);
  return {
    node,
    end: offset,
    word: match ? match[0].normalize('NFC') : '',
  };
}

function insertIntoContentEditable(el: HTMLElement, text: string): void {
  runInternalMutation(() => {
    ensureContentEditableSelection(el);
    document.execCommand('insertText', false, text);
    dispatchInputAndChange(el, text, 'insertText');
  });
}

function replaceContentEditableTail(el: HTMLElement, removeCount: number, replacement: string): void {
  runInternalMutation(() => {
    const sel = ensureContentEditableSelection(el);
    if (!sel) return;
    const node = sel.anchorNode;
    const offset = sel.anchorOffset;
    if (node && node.nodeType === Node.TEXT_NODE && removeCount > 0) {
      const range = document.createRange();
      range.setStart(node, Math.max(0, offset - removeCount));
      range.setEnd(node, offset);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    if (replacement) {
      document.execCommand('insertText', false, replacement);
    } else {
      document.execCommand('delete');
    }
    dispatchInputAndChange(el, replacement || null, replacement ? 'insertText' : 'deleteContentBackward');
  });
}

/**
 * Inserts a raw string (emoji, dictation, handwriting result, space) at the cursor.
 */
export function insertPlainTextAtCursor(
  el: ActiveEditableElement,
  text: string,
  comp: CompositionState
): void {
  resetCompositionState(comp);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const { start, end } = getSafeSelection(el);
    replaceInputRange(el, start, end, text, 'insertText');
  } else if (el.isContentEditable) {
    insertIntoContentEditable(el, text);
  }
}

/**
 * Types a single key character using the active language IME (Telex VI, Hangul KO, Kana JA, or literal).
 * When `englishOnly` is true (e.g. password inputs), bypasses all IMEs and inserts strictly literal text.
 */
export function typeCharacterAtCursor(
  el: ActiveEditableElement,
  ch: string,
  lang: TamiKbLang,
  englishOnly: boolean,
  comp: CompositionState
): void {
  const effectiveLang: TamiKbLang = englishOnly ? 'en' : lang;
  const isLetter = /^[a-zA-Z]$/.test(ch);

  // Korean Hangul IME
  if (effectiveLang === 'ko' && /[ㄱ-ㅣ]/.test(ch)) {
    comp.shown = null;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const { start, end } = getSafeSelection(el);
      const before = el.value.slice(0, start);
      if (!(comp.imeOut && start === end && before.endsWith(comp.imeOut))) {
        comp.imeRaw = '';
        comp.imeOut = '';
      }
      comp.imeRaw += ch;
      const out = composeKorean(comp.imeRaw);
      const replaceStart = comp.imeOut ? start - comp.imeOut.length : start;
      replaceInputRange(el, replaceStart, end, out, 'insertCompositionText');
      comp.imeOut = out;
    } else if (el.isContentEditable) {
      const sel = ensureContentEditableSelection(el);
      const node = sel?.anchorNode;
      const offset = sel?.anchorOffset || 0;
      const before = (node?.textContent || '').slice(0, offset);
      if (!(comp.imeOut && sel?.isCollapsed && node?.nodeType === Node.TEXT_NODE && before.endsWith(comp.imeOut))) {
        comp.imeRaw = '';
        comp.imeOut = '';
      }
      comp.imeRaw += ch;
      const out = composeKorean(comp.imeRaw);
      replaceContentEditableTail(el, comp.imeOut.length, out);
      comp.imeOut = out;
    }
    return;
  }

  // Japanese Kana IME
  if (effectiveLang === 'ja' && isLetter) {
    comp.shown = null;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      const { start, end } = getSafeSelection(el);
      const before = el.value.slice(0, start);
      if (!(comp.imeOut && start === end && before.endsWith(comp.imeOut))) {
        comp.imeRaw = '';
        comp.imeOut = '';
      }
      comp.imeRaw += ch;
      const out = composeJapanese(comp.imeRaw);
      const replaceStart = comp.imeOut ? start - comp.imeOut.length : start;
      replaceInputRange(el, replaceStart, end, out, 'insertCompositionText');
      comp.imeOut = out;
    } else if (el.isContentEditable) {
      const sel = ensureContentEditableSelection(el);
      const node = sel?.anchorNode;
      const offset = sel?.anchorOffset || 0;
      const before = (node?.textContent || '').slice(0, offset);
      if (!(comp.imeOut && sel?.isCollapsed && node?.nodeType === Node.TEXT_NODE && before.endsWith(comp.imeOut))) {
        comp.imeRaw = '';
        comp.imeOut = '';
      }
      comp.imeRaw += ch;
      const out = composeJapanese(comp.imeRaw);
      replaceContentEditableTail(el, comp.imeOut.length, out);
      comp.imeOut = out;
    }
    return;
  }

  // Literal input (non-Vietnamese or non-ASCII letter)
  if (effectiveLang !== 'vi' || !isLetter) {
    insertPlainTextAtCursor(el, ch, comp);
    return;
  }

  // Vietnamese Telex IME
  comp.imeRaw = '';
  comp.imeOut = '';

  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const w = getInputWordBefore(el);
    if (!w.word) {
      comp.raw = '';
      comp.lit = false;
    } else if (comp.shown !== w.word) {
      const ascii = /^[a-zA-Z]+$/.test(w.word);
      comp.raw = ascii ? w.word : Telex.decompose(w.word);
      comp.lit = ascii && Telex.compose(w.word) !== w.word;
    }
    comp.raw += ch;
    const out = comp.lit ? w.word + ch : Telex.compose(comp.raw);
    let p = 0;
    while (p < w.word.length && p < out.length && w.word[p] === out[p]) p++;

    const { start, end } = getSafeSelection(el);
    const replaceStart = start !== end ? start : w.start + p;
    const replaceEnd = start !== end ? end : w.end;
    replaceInputRange(el, replaceStart, replaceEnd, out.slice(p), 'insertText');
    comp.shown = out;
    return;
  }

  if (el.isContentEditable) {
    const w = getContentEditableWordBefore(el);
    if (!w.word) {
      comp.raw = '';
      comp.lit = false;
    } else if (comp.shown !== w.word) {
      const ascii = /^[a-zA-Z]+$/.test(w.word);
      comp.raw = ascii ? w.word : Telex.decompose(w.word);
      comp.lit = ascii && Telex.compose(w.word) !== w.word;
    }
    comp.raw += ch;
    const out = comp.lit ? w.word + ch : Telex.compose(comp.raw);
    let p = 0;
    while (p < w.word.length && p < out.length && w.word[p] === out[p]) p++;

    const removeCount = Math.max(0, w.word.length - p);
    replaceContentEditableTail(el, removeCount, out.slice(p));
    comp.shown = out;
  }
}

/**
 * Deletes the selected range or the single character immediately before the cursor.
 */
export function backspaceAtCursor(el: ActiveEditableElement, comp: CompositionState): void {
  resetCompositionState(comp);

  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const { start, end } = getSafeSelection(el);
    if (start !== end) {
      replaceInputRange(el, start, end, '', 'deleteContentBackward');
      return;
    }
    if (start <= 0) return;
    // Handle surrogate pairs (emojis) cleanly
    const before = el.value.slice(0, start);
    const chars = Array.from(before);
    const removed = chars.pop() || '';
    const delStart = Math.max(0, start - removed.length);
    replaceInputRange(el, delStart, start, '', 'deleteContentBackward');
    return;
  }

  if (el.isContentEditable) {
    runInternalMutation(() => {
      ensureContentEditableSelection(el);
      document.execCommand('delete');
      dispatchInputAndChange(el, null, 'deleteContentBackward');
    });
  }
}

/**
 * Dispatches an internal Enter key action:
 * - For contenteditable: inserts a line break.
 * - For password inputs / single-line inputs: dispatches internal Enter keydown and submits parent form if present.
 * - For textareas: dispatches internal Enter keydown first (so chat composers send messages);
 *   if not prevented, inserts a newline character.
 */
export function triggerEnterAction(
  el: ActiveEditableElement,
  comp: CompositionState,
  options?: { closeKeyboard?: () => void }
): void {
  resetCompositionState(comp);

  if (el.isContentEditable && !(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) {
    runInternalMutation(() => {
      ensureContentEditableSelection(el);
      document.execCommand('insertLineBreak');
      dispatchInputAndChange(el, '\n', 'insertLineBreak');
    });
    return;
  }

  if (el instanceof HTMLTextAreaElement) {
    let cancelled = false;
    runInternalMutation(() => {
      const enterEvt = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true,
      });
      cancelled = !el.dispatchEvent(enterEvt);
    });
    if (!cancelled) {
      const { start, end } = getSafeSelection(el);
      replaceInputRange(el, start, end, '\n', 'insertLineBreak');
    }
    return;
  }

  if (el instanceof HTMLInputElement) {
    let cancelled = false;
    runInternalMutation(() => {
      const enterEvt = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true,
      });
      cancelled = !el.dispatchEvent(enterEvt);
    });
    if (!cancelled) {
      if (el.form && typeof el.form.requestSubmit === 'function') {
        try {
          el.form.requestSubmit();
        } catch {
          // Ignore invalid form submit
        }
      }
      options?.closeKeyboard?.();
    }
  }
}

/**
 * Returns the word immediately before the cursor (used by handwriting/voice insertion).
 */
export function getWordBeforeCursor(el: ActiveEditableElement): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    return getInputWordBefore(el).word;
  }
  if (el.isContentEditable) {
    return getContentEditableWordBefore(el).word;
  }
  return '';
}

/**
 * Applies a rich-text command when active input is contenteditable,
 * or wraps selection with Markdown formatting in chat textareas.
 */
export function applyFormatOrMarkdown(
  el: ActiveEditableElement,
  format: 'bold' | 'italic' | 'underline' | 'strike' | 'checklist',
  comp: CompositionState
): void {
  resetCompositionState(comp);

  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const { start, end } = getSafeSelection(el);
    const selected = el.value.slice(start, end);
    if (format === 'checklist') {
      replaceInputRange(el, start, end, '☐ ', 'insertText');
      return;
    }
    const wrapMap = {
      bold: ['**', '**'],
      italic: ['*', '*'],
      underline: ['<u>', '</u>'],
      strike: ['~~', '~~'],
    } as const;
    const [pre, post] = wrapMap[format];
    const next = `${pre}${selected}${post}`;
    replaceInputRange(el, start, end, next, 'insertText');
    if (!selected) {
      const mid = start + pre.length;
      setSafeSelection(el, mid, mid);
    }
    return;
  }

  if (el.isContentEditable) {
    runInternalMutation(() => {
      ensureContentEditableSelection(el);
      if (format === 'checklist') {
        document.execCommand('insertText', false, '☐ ');
      } else {
        const cmdMap = {
          bold: 'bold',
          italic: 'italic',
          underline: 'underline',
          strike: 'strikeThrough',
        } as const;
        document.execCommand(cmdMap[format], false);
      }
      dispatchInputAndChange(el, null, 'format');
    });
  }
}
