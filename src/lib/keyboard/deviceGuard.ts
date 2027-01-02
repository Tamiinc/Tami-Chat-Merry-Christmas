import { useEffect, useState } from 'react';

export type TamiKeyboardContextMode = 'regular' | 'secure-password' | 'secure-private';

export type ActiveEditableElement = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'date',
  'datetime-local',
  'file',
  'hidden',
  'image',
  'month',
  'radio',
  'range',
  'reset',
  'submit',
  'time',
  'week',
]);

/**
 * Strictly detects phones and iPads / touch tablets (including iPadOS Safari
 * reporting Macintosh with maxTouchPoints > 1).
 * Desktop PCs and laptops return false and keep native physical keyboard input.
 */
export function isPhoneOrIpadDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const touchPoints = navigator.maxTouchPoints || 0;

  // Classic iPhone / iPod / iPad / Android / mobile tablet UAs
  const isMobileUa = /iPhone|iPod|iPad|Android|webOS|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet|Silk|Kindle/i.test(
    ua
  );
  if (isMobileUa) return true;

  // iPadOS 13+ Safari reports desktop Macintosh UA with multi-touch support
  const isIpadOs =
    (/Macintosh|MacIntel/i.test(ua) || /MacIntel/i.test(platform)) && touchPoints > 1;
  if (isIpadOs) return true;

  // Coarse primary pointer without fine desktop mouse (covers Android desktop mode / tablets)
  if (typeof window.matchMedia === 'function') {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const noHover = window.matchMedia('(hover: none)').matches;
    if (coarse && noHover && touchPoints > 0) {
      return true;
    }
  }

  return false;
}

export function useIsPhoneOrIpad(): boolean {
  const [eligible, setEligible] = useState<boolean>(() => isPhoneOrIpadDevice());

  useEffect(() => {
    const update = () => setEligible(isPhoneOrIpadDevice());
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return eligible;
}

/**
 * Determines whether a DOM node is an editable text field that should use
 * Tami's custom virtual keyboard on phones/iPads.
 */
export function isEligibleEditableElement(el: EventTarget | null): el is ActiveEditableElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('[data-tami-keyboard-root="true"]')) return false;
  if (el.dataset.tamiKb === 'off' || el.closest('[data-tami-kb="off"]')) return false;

  if (el instanceof HTMLInputElement) {
    if (el.disabled) return false;
    if (el.readOnly && el.dataset.tamiKbReadonly !== 'true') return false;
    const type = (el.type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }

  if (el instanceof HTMLTextAreaElement) {
    if (el.disabled) return false;
    if (el.readOnly && el.dataset.tamiKbReadonly !== 'true') return false;
    return true;
  }

  if (el.isContentEditable) {
    return true;
  }

  return false;
}

/**
 * Resolves the keyboard security & language context for an active editable element:
 * - 'secure-password': Any password input (login, register, PIN lock, E2EE backup, API keys)
 *   or element marked data-tami-kb="secure-password". Forces English-only mode.
 * - 'secure-private': Private/secret/E2EE conversations marked data-tami-kb="secure-private".
 *   Shows Secured by Tami Cloud UI while preserving Vietnamese Telex & multi-language typing.
 * - 'regular': All other text inputs/textareas/contenteditable elements.
 */
export function resolveKeyboardContext(el: ActiveEditableElement): TamiKeyboardContextMode {
  const explicitAttr =
    el.dataset.tamiKb || el.closest<HTMLElement>('[data-tami-kb]')?.dataset.tamiKb;

  if (explicitAttr === 'secure-password') return 'secure-password';
  if (explicitAttr === 'secure-private') return 'secure-private';

  if (el instanceof HTMLInputElement) {
    const type = (el.type || '').toLowerCase();
    if (type === 'password') return 'secure-password';

    const autoComplete = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (autoComplete.includes('password') || autoComplete === 'one-time-code') {
      return 'secure-password';
    }
  }

  return 'regular';
}

export function isSecureContextMode(mode: TamiKeyboardContextMode): boolean {
  return mode === 'secure-password' || mode === 'secure-private';
}
