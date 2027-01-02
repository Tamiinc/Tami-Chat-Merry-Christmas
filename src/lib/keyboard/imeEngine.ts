/**
 * Pure IME Engines ported directly from ban-phim-tami-chat-v27.0:
 * - Vietnamese Telex (compose / decompose)
 * - Korean Hangul (ko)
 * - Japanese Kana (ja)
 * - 9 language layouts & long-press alternate characters
 */

export type TamiKbLang = 'vi' | 'en' | 'fr' | 'es' | 'de' | 'pt' | 'ru' | 'ko' | 'ja';

export const KB_LANGS: readonly TamiKbLang[] = [
  'vi',
  'en',
  'fr',
  'es',
  'de',
  'pt',
  'ru',
  'ko',
  'ja',
];

export const KB_LANG_NAMES: Record<TamiKbLang, string> = {
  vi: 'Tiếng Việt',
  en: 'English',
  fr: 'Français',
  es: 'Español',
  de: 'Deutsch',
  pt: 'Português',
  ru: 'Русский',
  ko: '한국어',
  ja: '日本語',
};

export const KB_SPEECH_LOCALE: Record<TamiKbLang, string> = {
  vi: 'vi-VN',
  en: 'en-US',
  fr: 'fr-FR',
  es: 'es-ES',
  de: 'de-DE',
  pt: 'pt-BR',
  ru: 'ru-RU',
  ko: 'ko-KR',
  ja: 'ja-JP',
};

export const KB_ROWS: Partial<Record<TamiKbLang, [string, string, string]>> = {
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  fr: ['azertyuiop', 'qsdfghjklm', 'wxcvbn'],
  de: ['qwertzuiop', 'asdfghjkl', 'yxcvbnm'],
  ru: ['йцукенгшщзх', 'фывапролджэ', 'ячсмитьбю'],
  ko: ['ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ', 'ㅋㅌㅊㅍㅠㅜㅡ'],
};

export const KB_ALT: Partial<Record<TamiKbLang, Record<string, string>>> = {
  fr: { a: 'àâæ', c: 'ç', e: 'éèêë', i: 'îï', o: 'ôœ', u: 'ùûü', y: 'ÿ' },
  es: { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'úü', n: 'ñ', '?': '¿', '!': '¡' },
  de: { a: 'ä', o: 'ö', u: 'ü', s: 'ß' },
  pt: { a: 'áâãà', c: 'ç', e: 'éê', i: 'í', o: 'óôõ', u: 'ú' },
  ru: { е: 'ё', ь: 'ъ' },
};

const KOS: Record<string, string> = {
  ㅂ: 'ㅃ',
  ㅈ: 'ㅉ',
  ㄷ: 'ㄸ',
  ㄱ: 'ㄲ',
  ㅅ: 'ㅆ',
  ㅐ: 'ㅒ',
  ㅔ: 'ㅖ',
};

export function capKey(ch: string, lang: TamiKbLang, forceEn: boolean): string {
  return lang === 'ko' && !forceEn ? KOS[ch] || ch : ch.toUpperCase();
}

export function nextKbLang(current: TamiKbLang, delta: number): TamiKbLang {
  const idx = KB_LANGS.indexOf(current);
  const next = (idx + delta + KB_LANGS.length) % KB_LANGS.length;
  return KB_LANGS[next];
}

// ===== VIETNAMESE TELEX ENGINE =====
export const Telex = (() => {
  const T: Record<string, string> = {
    a: 'aáàảãạ',
    ă: 'ăắằẳẵặ',
    â: 'âấầẩẫậ',
    e: 'eéèẻẽẹ',
    ê: 'êếềểễệ',
    i: 'iíìỉĩị',
    o: 'oóòỏõọ',
    ô: 'ôốồổỗộ',
    ơ: 'ơớờởỡợ',
    u: 'uúùủũụ',
    ư: 'ưứừửữự',
    y: 'yýỳỷỹỵ',
  };
  const TONE: Record<string, number> = { s: 1, f: 2, r: 3, x: 4, j: 5 };
  const TKEY = ['', 's', 'f', 'r', 'x', 'j'];
  const BASE: Record<string, string> = {
    â: 'aa',
    ă: 'aw',
    ê: 'ee',
    ô: 'oo',
    ơ: 'ow',
    ư: 'uw',
    đ: 'dd',
  };
  const ONSET = new Set(
    ',b,c,ch,d,đ,g,gh,gi,h,k,kh,l,m,n,ng,ngh,nh,p,ph,qu,r,s,t,th,tr,v,x'.split(',')
  );
  const NUC = new Set(
    'a,ă,â,e,ê,i,y,o,ô,ơ,u,ư,ai,ao,au,ay,âu,ây,eo,êu,ia,iê,yê,iu,oa,oă,oe,oi,ôi,ơi,ua,uâ,uê,ui,uô,uơ,uy,ưa,ưi,ươ,ưu,iêu,yêu,oai,oao,oay,oeo,uây,uôi,uya,uyê,uyu,ươi,ươu,ie,ye,uo,ưo,uye,oo'.split(
      ','
    )
  );
  const OPEN_ONLY = new Set(
    'ai,ao,au,ay,âu,ây,eo,êu,ia,iu,oi,ôi,ơi,ui,ưa,ưi,ưu,iêu,yêu,oai,oao,oay,oeo,uây,uôi,uya,uyu,ươi,ươu'.split(
      ','
    )
  );
  const CODA = new Set(['', 'c', 'ch', 'm', 'n', 'ng', 'nh', 'p', 't']);
  const isV = (c: string) => c in T;

  function parse(s: string) {
    let i = 0;
    while (i < s.length && !isV(s[i])) i++;
    let on = s.slice(0, i);
    if (on === 'q' && s[i] === 'u') {
      on = 'qu';
      i++;
    } else if (on === 'g' && s[i] === 'i' && isV(s[i + 1] || '')) {
      on = 'gi';
      i++;
    }
    let j = i;
    while (j < s.length && isV(s[j])) j++;
    return { on, nu: s.slice(i, j), co: s.slice(j), start: i };
  }

  function valid(s: string, tone: number) {
    const { on, nu, co } = parse(s);
    if (!ONSET.has(on)) return false;
    if (!nu) return !co && !tone;
    if (!NUC.has(nu) || !CODA.has(co)) return false;
    if (co && OPEN_ONLY.has(nu)) return false;
    if ((co === 'ch' || co === 'nh') && !['a', 'ê', 'i', 'oa', 'uê', 'uy', 'y'].includes(nu)) {
      return false;
    }
    if (tone && ['c', 'ch', 'p', 't'].includes(co) && tone !== 1 && tone !== 5) return false;
    return true;
  }

  function toneIndex(s: string) {
    const { nu, co, start } = parse(s);
    if (!nu) return -1;
    for (let k = nu.length - 1; k >= 0; k--) {
      if ('ăâêôơư'.includes(nu[k])) return start + k;
    }
    if (nu.length === 1) return start;
    if (co) return start + nu.length - 1;
    if (nu.length === 3) return start + 1;
    return start;
  }

  function compose(raw: string): string {
    if (raw.toLowerCase() === 'www') return raw;
    const L: Array<{ c: string; up: boolean; w?: boolean }> = [];
    let tone = 0;
    let undoneAt = -1;
    let used = false;
    const low = () => L.map((x) => x.c).join('');
    const push = (c: string, up: boolean) => L.push({ c, up });

    for (let n = 0; n < raw.length; n++) {
      const ch = raw[n];
      const k = ch.toLowerCase();
      const up = ch !== k;
      if (undoneAt >= 0) {
        push(k, up);
        continue;
      }
      const hasV = L.some((x) => isV(x.c));
      if (k in TONE && hasV && valid(low(), 0)) {
        if (tone === TONE[k]) {
          tone = 0;
          push(k, up);
          undoneAt = n;
        } else {
          tone = TONE[k];
          used = true;
        }
        continue;
      }
      if (k === 'z' && tone) {
        tone = 0;
        continue;
      }
      if (k === 'd' && L.length) {
        if (L[0].c === 'd') {
          L[0].c = 'đ';
          used = true;
          continue;
        }
        if (L[0].c === 'đ') {
          L[0].c = 'd';
          push(k, up);
          undoneAt = n;
          continue;
        }
      }
      if (k === 'a' || k === 'e' || k === 'o') {
        const hat = { a: 'â', e: 'ê', o: 'ô' }[k];
        let i = L.length - 1;
        while (i >= 0 && !isV(L[i].c)) i--;
        const end = i;
        let found = -1;
        let undo = -1;
        for (; i >= 0 && isV(L[i].c); i--) {
          if (L[i].c === k) {
            found = i;
            break;
          }
          if (L[i].c === hat) {
            undo = i;
            break;
          }
        }
        const tail = L.slice(end + 1)
          .map((x) => x.c)
          .join('');
        if (CODA.has(tail)) {
          if (found >= 0) {
            const t = L.map((x, j) => (j === found ? hat : x.c)).join('');
            if (valid(t, 0)) {
              L[found].c = hat;
              used = true;
              continue;
            }
          }
          if (undo >= 0 && undo === L.length - 1) {
            L[undo].c = k;
            push(k, up);
            undoneAt = n;
            continue;
          }
        }
      }
      if (k === 'w') {
        const s = low();
        const p = parse(s);
        const a = p.start;
        const nu = p.nu;
        if (!nu) {
          push('ư', up);
          L[L.length - 1].w = true;
          used = true;
          continue;
        }
        const set = (i: number, c: string) => {
          L[a + i].c = c;
        };
        const uo =
          nu.indexOf('uo') >= 0
            ? nu.indexOf('uo')
            : nu.indexOf('ưo') >= 0
              ? nu.indexOf('ưo')
              : nu.indexOf('uơ') >= 0
                ? nu.indexOf('uơ')
                : nu.indexOf('uô');
        if (uo >= 0) {
          set(uo, 'ư');
          set(uo + 1, 'ơ');
          used = true;
          continue;
        }
        let done = false;
        if (nu.startsWith('ua')) {
          set(0, 'ư');
          done = true;
        } else if (nu.startsWith('oa')) {
          set(1, 'ă');
          done = true;
        } else {
          for (let i = 0; i < nu.length && !done; i++) {
            const m = { a: 'ă', â: 'ă', o: 'ơ', ô: 'ơ', u: 'ư' }[nu[i]];
            if (m) {
              set(i, m);
              done = true;
            }
          }
        }
        if (done) {
          used = true;
          continue;
        }
        const h = L.findIndex((x) => 'ăơư'.includes(x.c));
        if (h >= 0 && valid(low(), 0)) {
          if (L[h].w) {
            L[h] = { c: 'w', up: L[h].up };
          } else {
            for (const x of L) {
              x.c = ({ ă: 'a', ơ: 'o', ư: 'u' } as Record<string, string>)[x.c] || x.c;
            }
            push('w', up);
          }
          undoneAt = n;
          continue;
        }
      }
      push(k, up);
    }

    let s = low();
    const p = parse(s);
    if (p.nu === 'ươ' && !p.co && ['h', 'th', 'kh', 'qu'].includes(p.on)) {
      L[p.start].c = 'u';
      s = low();
    }
    if (used || undoneAt >= 0) {
      const hasV = L.some((x) => isV(x.c));
      const bad = hasV && !valid(s, tone);
      if (bad && (undoneAt < 0 || undoneAt < raw.length - 1)) return raw;
    }
    const ti = tone ? toneIndex(s) : -1;
    return L.map((x, i) => {
      let c = x.c;
      if (i === ti) c = T[c][tone];
      return x.up ? c.toUpperCase() : c;
    }).join('');
  }

  function decompose(word: string): string {
    let out = '';
    let tone = '';
    for (const ch of word.normalize('NFC')) {
      let c = ch.toLowerCase();
      const up = c !== ch;
      for (const b in T) {
        const i = T[b].indexOf(c);
        if (i > 0) {
          tone = TKEY[i];
          c = b;
          break;
        }
      }
      let r = BASE[c] || c;
      if (up) r = r[0].toUpperCase() + r.slice(1);
      out += r;
    }
    return out + tone;
  }

  return { compose, decompose };
})();

// ===== KOREAN HANGUL IME =====
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const pairs = (t: string) => Object.fromEntries(t.split(' ').map((x) => [x.slice(0, 2), x[2]]));
const KV = pairs('ㅗㅏㅘ ㅗㅐㅙ ㅗㅣㅚ ㅜㅓㅝ ㅜㅔㅞ ㅜㅣㅟ ㅡㅣㅢ');
const KT = pairs('ㄱㅅㄳ ㄴㅈㄵ ㄴㅎㄶ ㄹㄱㄺ ㄹㅁㄻ ㄹㅂㄼ ㄹㅅㄽ ㄹㅌㄾ ㄹㅍㄿ ㄹㅎㅀ ㅂㅅㅄ');

export function composeKorean(raw: string): string {
  let out = '';
  let L = '';
  let V = '';
  let T = '';
  const flush = () => {
    out +=
      L && V
        ? String.fromCharCode(
            0xac00 + (CHO.indexOf(L) * 21 + JUNG.indexOf(V)) * 28 + JONG.indexOf(T)
          )
        : L + V;
    L = V = T = '';
  };
  for (const c of raw) {
    if (JUNG.includes(c)) {
      if (T) {
        const pr = Object.keys(KT).find((k) => KT[k] === T);
        const nx = pr ? pr[1] : T;
        T = pr ? pr[0] : '';
        flush();
        L = nx;
        V = c;
      } else if (V) {
        if (KV[V + c]) V = KV[V + c];
        else {
          flush();
          V = c;
        }
      } else V = c;
    } else if (L && V && !T && JONG.includes(c)) T = c;
    else if (T && KT[T + c]) T = KT[T + c];
    else {
      if (L || V) flush();
      L = c;
    }
  }
  flush();
  return out;
}

// ===== JAPANESE KANA IME =====
const KANA: Record<string, string> = {};
for (const [c, k] of Object.entries({
  '': 'あいうえお',
  k: 'かきくけこ',
  s: 'さしすせそ',
  t: 'たちつてと',
  n: 'なにぬねの',
  h: 'はひふへほ',
  m: 'まみむめも',
  r: 'らりるれろ',
  g: 'がぎぐげご',
  z: 'ざじずぜぞ',
  d: 'だぢづでど',
  b: 'ばびぶべぼ',
  p: 'ぱぴぷぺぽ',
})) {
  [...'aiueo'].forEach((v, i) => {
    KANA[c + v] = k[i];
  });
  if (c) {
    ['ya', 'yu', 'yo'].forEach((y, i) => {
      KANA[c + y] = k[1] + 'ゃゅょ'[i];
    });
  }
}
Object.assign(KANA, {
  ya: 'や',
  yu: 'ゆ',
  yo: 'よ',
  wa: 'わ',
  wo: 'を',
  shi: 'し',
  chi: 'ち',
  tsu: 'つ',
  fu: 'ふ',
  ji: 'じ',
  sha: 'しゃ',
  shu: 'しゅ',
  sho: 'しょ',
  cha: 'ちゃ',
  chu: 'ちゅ',
  cho: 'ちょ',
  ja: 'じゃ',
  ju: 'じゅ',
  jo: 'じょ',
});

export function composeJapanese(raw: string): string {
  let r = raw.toLowerCase();
  let out = '';
  while (r) {
    let n = 3;
    while (n && !KANA[r.slice(0, n)]) n--;
    if (n) {
      out += KANA[r.slice(0, n)];
      r = r.slice(n);
    } else if (/^nn(?![aiueoy])/.test(r)) {
      out += 'ん';
      r = r.slice(2);
    } else if (/^([bcdfghjkmprstz])\1/.test(r)) {
      out += 'っ';
      r = r.slice(1);
    } else if (/^n[^aiueoy]/.test(r)) {
      out += 'ん';
      r = r.slice(1);
    } else {
      out += r[0];
      r = r.slice(1);
    }
  }
  return out;
}
