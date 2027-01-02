/**
 * Exact SVG icons and Emoji catalog from ban-phim-tami-chat-v27.0.
 */

const svg = (d: string, extra = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;

export const SHIFT_PATH_D =
  'M12 3.8 4.6 11.4c-.4.4-.1 1.1.5 1.1H8V18c0 .8.7 1.500 1.500 1.500h5c.8 0 1.500-.7 1.500-1.500v-5.500h2.900c.6 0 .9-.7.5-1.100z';

export const KB_ICON = {
  smile: svg(
    '<circle cx="12" cy="12" r="9.5"/><path d="M8 14.2c1 1.7 2.4 2.5 4 2.5s3-.8 4-2.5"/><path d="M9 9.3v.2M15 9.3v.2" stroke-width="2.6"/>'
  ),
  lock: svg(
    '<rect x="4.5" y="10.5" width="15" height="10" rx="3.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2"/>'
  ),
  eye: svg(
    '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'
  ),
  text: svg(
    '<path d="M3 18 7.5 6.5 12 18M4.8 14h5.4M20.5 11.5V18"/><circle cx="17.3" cy="14.8" r="3.2"/>'
  ),
  bold: svg(
    '<path d="M7.5 5h5a3.5 3.5 0 0 1 0 7h-5zM7.5 12h6a3.5 3.5 0 0 1 0 7h-6z" stroke-width="2.4"/>'
  ),
  italic: svg('<path d="M10.5 5h7M6.5 19h7M14 5l-4 14"/>'),
  under: svg('<path d="M7 4.5V11a5 5 0 0 0 10 0V4.5M6 20h12"/>'),
  strike: svg(
    '<path d="M16.5 7c-.8-1.5-2.5-2.2-4.5-2.2-2.5 0-4.3 1.3-4.3 3.2 0 4.4 9 2.6 9 7.2 0 2-2 3.5-4.7 3.5-2.2 0-4-.9-4.8-2.5M4 12h16"/>'
  ),
  globe: svg(
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.5 4 3.5 14 0 18M12 3c-3.5 4-3.5 14 0 18"/>'
  ),
  pen: svg('<path d="M15.5 4a2.1 2.1 0 0 1 3 3L9 16.5l-4 1 1-4zM4 21c3-2 5 1 8 0s5-2 8 0"/>'),
  theme: svg('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'),
  close: svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  check: svg('<path d="M5 12.5 9.5 17 19 7.5"/>'),
  sound: svg(
    '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>'
  ),
  soundOff: svg(
    '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9l5 6M21 9l-5 6"/>'
  ),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
  hand: svg(
    '<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V11 4.5a1.5 1.5 0 0 1 3 0V11 6a1.5 1.5 0 0 1 3 0v8c0 4-2.5 7-6 7-2.5 0-4-1-5.5-3.5L3.5 14a1.5 1.5 0 0 1 2.5-1.5L8 15"/>'
  ),
  paw: svg(
    '<circle cx="5.5" cy="11" r="1.8"/><circle cx="9.2" cy="6.5" r="1.8"/><circle cx="14.8" cy="6.5" r="1.8"/><circle cx="18.5" cy="11" r="1.8"/><path d="M12 11.5c-2.5 0-5 3.5-5 5.5 0 3 3.5 1.5 5 1.5s5 1.5 5-1.5c0-2-2.5-5.5-5-5.5z"/>'
  ),
  cup: svg(
    '<path d="M5 8h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 9.5h1a2.5 2.5 0 0 1 0 5h-1M9 3v2M13 3v2"/>'
  ),
  ball: svg(
    '<circle cx="12" cy="12" r="9"/><path d="M6 5.5c3.5 3 3.5 10 0 13M18 5.5c-3.5 3-3.5 10 0 13"/>'
  ),
  heart: svg(
    '<path d="M12 20s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5C20 15.2 12 20 12 20z"/>'
  ),
  del: svg(
    '<path d="M9.2 5h9.3a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H9.2a2 2 0 0 1-1.5-.7l-4.8-5.3a1.5 1.5 0 0 1 0-2l4.8-5.3A2 2 0 0 1 9.2 5zM11.5 9.5l5 5M16.5 9.5l-5 5"/>'
  ),
  ret: svg('<path d="M19.5 6v3.5a3.5 3.5 0 0 1-3.5 3.5H5.5M9 9l-4 4 4 4"/>'),
  down: svg('<path d="M6 9l6 6 6-6"/>'),
  checklist: svg(
    '<circle cx="6" cy="7" r="3"/><circle cx="6" cy="17" r="3"/><path d="m4.8 7 1 1 1.7-2M13 7h8M13 17h8"/>'
  ),
  handCircle: svg(
    '<circle cx="12" cy="12" r="10"/><path d="m8 19 4-12 4 12M10 15h4"/>'
  ),
  shift: (shiftState: number) =>
    svg(
      `<path d="${SHIFT_PATH_D}" ${shiftState ? 'fill="currentColor"' : ''}/>${
        shiftState === 2 ? '<path d="M8 21.5h8"/>' : ''
      }`
    ),
  mic: (light: boolean) =>
    svg(
      `<rect x="8.5" y="2" width="7" height="13" rx="3.5" ${
        light ? '' : 'fill="currentColor"'
      }/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8.5 22h7"/>`
    ),
};

export interface EmojiCategory {
  iconKey: 'clock' | 'smile' | 'hand' | 'paw' | 'cup' | 'ball' | 'heart';
  items: string;
}

export const KB_EMOJI_CATEGORIES: readonly EmojiCategory[] = [
  { iconKey: 'clock', items: '' },
  {
    iconKey: 'smile',
    items:
      '😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🥳 😎 🤓 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠',
  },
  {
    iconKey: 'hand',
    items:
      '👋 🤚 ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 💪 👀 🧠 👶 🧒 👦 👧 🧑 👨 👩 🧓 👴 👵',
  },
  {
    iconKey: 'paw',
    items:
      '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🐤 🦆 🦅 🦉 🐺 🐴 🦄 🐝 🦋 🐌 🐞 🐢 🐍 🐙 🦀 🐠 🐬 🐳 🌵 🎄 🌲 🌴 🌱 🍀 🍁 🌷 🌹 🌺 🌸 🌼 🌻 🌞 🌙 ⭐ 🔥 🌈 ☀️ ☁️ 🌧️ ⚡ ❄️',
  },
  {
    iconKey: 'cup',
    items:
      '🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🥦 🌽 🥕 🍞 🥖 🧀 🥚 🍳 🥞 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🌮 🥗 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🍚 🍙 🍦 🍰 🎂 🍫 🍿 🍩 🍪 ☕ 🍵 🧋 🥤 🍺',
  },
  {
    iconKey: 'ball',
    items:
      '⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 🏸 🥊 🎮 🎲 🎯 🎸 🎹 🎤 🎧 🎬 🎨 🏆 🥇 🎁 🎉 🎊 🎈 🚗 🚕 🚌 🏍️ 🚲 ✈️ 🚀 🚢 🏠 🏫 🏥 🗼 🏖️ ⛰️ 🗺️',
  },
  {
    iconKey: 'heart',
    items:
      '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💕 💞 💓 💗 💖 💘 💝 ✨ 💫 💥 💯 ✅ ❌ ❓ ❗ ⚠️ 🔔 🔒 🔑 📱 💻 ⌚ 📷 💡 📌 📎 ✏️ 📚 💰 ⏰ 📅 🇻🇳 🇺🇸 🇬🇧',
  },
];

export const TAMI_CLOUD_SHIELD_SVG = `<svg viewBox="68 52 268 304" role="img" aria-label="Tami Cloud"><g fill="none" stroke="var(--tami-kb-fg)" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"><path d="M170 73 L104 99 Q89 105 89 121 V216 C89 264 115 301 170 332"/><path d="M170 73 L104 99 Q89 105 89 121 V216 C89 264 115 301 170 332" transform="matrix(-1 0 0 1 404 0)"/></g><rect x="178" y="150" width="48" height="96" rx="24" fill="#2f6fe0"/></svg>`;
