import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';

export type TamiRichTextTone = 'auto' | 'onDark' | 'bubbleOwn';

interface TamiRichTextProps {
  text: string;
  tone?: TamiRichTextTone;
  compact?: boolean;
  className?: string;
}

type Block =
  | { type: 'code'; lang: string; code: string }
  | { type: 'heading'; level: number; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'blockquote'; text: string }
  | { type: 'hr' }
  | { type: 'p'; text: string };

const BADGE_TONES: Record<string, string> = {
  success: 'bg-emerald-500/18 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  warning: 'bg-amber-500/18 text-amber-800 dark:text-amber-300 border-amber-500/35',
  gold: 'bg-amber-400/20 text-amber-800 dark:text-amber-200 border-amber-400/45',
  danger: 'bg-red-500/18 text-red-700 dark:text-red-300 border-red-500/35',
  error: 'bg-red-500/18 text-red-700 dark:text-red-300 border-red-500/35',
  info: 'bg-sky-500/18 text-sky-700 dark:text-sky-300 border-sky-500/35',
};

const BADGE_TONE_ON_OWN = 'bg-white/22 text-white border-white/40';

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code / command block
    const fence = trimmed.match(/^```([\w.+#-]*)\s*$/);
    if (fence) {
      const lang = fence[1] || 'cmd';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule (avoid matching ***text*** bold-italic)
    if (/^(?:---+|___+|\*{3,})\s*$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join('\n') });
      continue;
    }

    // Unordered list (avoid matching **bold** or *italic* lines)
    if (/^(?:[-•]|\*)\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^(?:[-•]|\*)\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^(?:[-•]|\*)\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (coalesce contiguous lines until next block token)
    const pLines: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith('```') ||
        /^#{1,4}\s+/.test(next) ||
        /^>\s?/.test(next) ||
        /^(?:[-•]|\*)\s+/.test(next) ||
        /^\d+[.)]\s+/.test(next) ||
        /^(?:---+|___+|\*{3,})\s*$/.test(next)
      ) {
        break;
      }
      pLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'p', text: pLines.join('\n') });
  }

  return blocks;
}

const INLINE_PATTERN =
  /(`[^`\n]+`|<badge(?:\s+color=["']([a-zA-Z]+)["'])?\s*>([^<]+)<\/badge>|\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|__[^_\n]+__|~~[^~\n]+~~|\*[^*\n]+\*|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<]+)/g;

function renderInline(text: string, tone: TamiRichTextTone): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;
  INLINE_PATTERN.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = INLINE_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<React.Fragment key={key++}>{text.slice(lastIndex, match.index)}</React.Fragment>);
    }

    const tok = match[0];

    if (tok.startsWith('`') && tok.endsWith('`') && tok.length >= 3) {
      const codeCls =
        tone === 'bubbleOwn'
          ? 'bg-black/28 border-white/25 text-white'
          : tone === 'onDark'
            ? 'bg-white/[0.1] border-white/15 text-amber-200'
            : 'bg-slate-900/[0.07] dark:bg-white/[0.1] border-slate-900/10 dark:border-white/12 text-[#B91C1C] dark:text-amber-300';
      parts.push(
        <code
          key={key++}
          className={`px-1.5 py-0.5 rounded-md border font-mono text-[0.88em] font-semibold ${codeCls}`}
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith('<badge')) {
      const colorKey = (match[2] || 'info').toLowerCase();
      const label = (match[3] || '').trim();
      const badgeCls =
        tone === 'bubbleOwn'
          ? BADGE_TONE_ON_OWN
          : BADGE_TONES[colorKey] || BADGE_TONES.info;
      parts.push(
        <span
          key={key++}
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-extrabold tracking-wide uppercase align-middle ${badgeCls}`}
        >
          {label}
        </span>
      );
    } else if (tok.startsWith('***') && tok.endsWith('***') && tok.length >= 7) {
      parts.push(
        <strong key={key++} className="font-extrabold italic">
          {tok.slice(3, -3)}
        </strong>
      );
    } else if (tok.startsWith('**') && tok.endsWith('**') && tok.length >= 5) {
      parts.push(
        <strong key={key++} className="font-extrabold">
          {tok.slice(2, -2)}
        </strong>
      );
    } else if (tok.startsWith('__') && tok.endsWith('__') && tok.length >= 5) {
      parts.push(
        <span key={key++} className="underline underline-offset-2 decoration-[1.5px]">
          {tok.slice(2, -2)}
        </span>
      );
    } else if (tok.startsWith('~~') && tok.endsWith('~~') && tok.length >= 5) {
      parts.push(
        <del key={key++} className="line-through opacity-75">
          {tok.slice(2, -2)}
        </del>
      );
    } else if (tok.startsWith('*') && tok.endsWith('*') && tok.length >= 3) {
      parts.push(
        <em key={key++} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    } else if (tok.startsWith('[')) {
      const linkMatch = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        parts.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={`underline underline-offset-2 font-semibold break-all ${
              tone === 'bubbleOwn'
                ? 'text-white hover:opacity-85'
                : 'text-[#B91C1C] dark:text-[#FBBF24] hover:opacity-85'
            }`}
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        parts.push(<React.Fragment key={key++}>{tok}</React.Fragment>);
      }
    } else if (/^https?:\/\//.test(tok)) {
      parts.push(
        <a
          key={key++}
          href={tok}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`underline underline-offset-2 break-all ${
            tone === 'bubbleOwn'
              ? 'text-white hover:opacity-85'
              : 'text-[#B91C1C] dark:text-[#FBBF24] hover:opacity-85'
          }`}
        >
          {tok}
        </a>
      );
    } else {
      parts.push(<React.Fragment key={key++}>{tok}</React.Fragment>);
    }

    lastIndex = INLINE_PATTERN.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(<React.Fragment key={key++}>{text.slice(lastIndex)}</React.Fragment>);
  }

  return parts;
}

function CommandCodeBlock({
  lang,
  code,
  compact,
  tone,
}: {
  lang: string;
  code: string;
  compact?: boolean;
  tone: TamiRichTextTone;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      data-no-long-press="true"
      className={`rounded-2xl overflow-hidden border text-left ${
        tone === 'bubbleOwn'
          ? 'bg-black/45 border-white/25'
          : 'bg-[#090B12] border-white/12'
      } ${compact ? 'my-1.5' : 'my-2'}`}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-white/[0.06] border-b border-white/10">
        <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-slate-300 truncate">
          {lang || 'cmd'}
        </span>
        <button
          type="button"
          onClick={(e) => void handleCopy(e)}
          className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-200 hover:text-white transition-colors shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-400">Đã chép</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Sao chép</span>
            </>
          )}
        </button>
      </div>
      <pre
        className={`px-3 py-2.5 overflow-x-auto font-mono text-slate-100 leading-relaxed whitespace-pre ${
          compact ? 'text-[12px]' : 'text-[12.5px]'
        }`}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Safe, zero-dangerouslySetInnerHTML rich-text / Markdown renderer for Posts and Chat messages.
 * Supports: headings (#..####), bold (**), bold-italic (***), italic (*), underline (__),
 * strikethrough (~~), inline code (`), fenced command/code blocks (```), quotes (>),
 * bullet/numbered lists, horizontal rules (---), safe <badge color="..."> labels, and links.
 */
export function TamiRichText({
  text,
  tone = 'auto',
  compact = false,
  className = '',
}: TamiRichTextProps) {
  const blocks = useMemo(() => parseBlocks(text || ''), [text]);

  if (blocks.length === 0) return null;

  const headingCls = (level: number) => {
    if (level === 1) return compact ? 'text-[16px] font-extrabold leading-snug' : 'text-[19px] font-extrabold leading-snug';
    if (level === 2) return compact ? 'text-[15px] font-bold leading-snug' : 'text-[17px] font-bold leading-snug';
    return compact ? 'text-[14px] font-bold leading-snug' : 'text-[15.5px] font-bold leading-snug';
  };

  const quoteCls =
    tone === 'bubbleOwn'
      ? 'border-white/55 text-white/90 bg-white/10'
      : tone === 'onDark'
        ? 'border-[#FBBF24]/70 text-slate-200 bg-white/[0.04]'
        : 'border-[#F59E0B] text-[var(--tami-text-secondary)] bg-amber-500/[0.06]';

  const hrCls =
    tone === 'bubbleOwn'
      ? 'border-white/25'
      : 'border-[var(--tami-divider)]';

  return (
    <div
      className={`${compact ? 'space-y-1.5 text-[14px] leading-relaxed' : 'space-y-2 text-[15px] leading-relaxed'} break-words [overflow-wrap:anywhere] ${className}`}
    >
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'code':
            return (
              <CommandCodeBlock
                key={idx}
                lang={block.lang}
                code={block.code}
                compact={compact}
                tone={tone}
              />
            );
          case 'heading':
            return (
              <div key={idx} className={headingCls(block.level)}>
                {renderInline(block.text, tone)}
              </div>
            );
          case 'blockquote':
            return (
              <blockquote
                key={idx}
                className={`pl-3 py-1 pr-2 rounded-r-lg border-l-[3px] italic whitespace-pre-wrap ${quoteCls}`}
              >
                {renderInline(block.text, tone)}
              </blockquote>
            );
          case 'ul':
            return (
              <ul key={idx} className="list-disc pl-5 space-y-0.5">
                {block.items.map((item, i) => (
                  <li key={i}>{renderInline(item, tone)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={idx} className="list-decimal pl-5 space-y-0.5">
                {block.items.map((item, i) => (
                  <li key={i}>{renderInline(item, tone)}</li>
                ))}
              </ol>
            );
          case 'hr':
            return <hr key={idx} className={`my-2 ${hrCls}`} />;
          case 'p':
          default:
            return (
              <p key={idx} className="whitespace-pre-line">
                {renderInline(block.text, tone)}
              </p>
            );
        }
      })}
    </div>
  );
}

interface FormatToken {
  id: string;
  label: string;
  title: string;
  prefix: string;
  suffix: string;
  placeholder: string;
  mono?: boolean;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  underline?: boolean;
}

const FORMAT_TOKENS: readonly FormatToken[] = [
  {
    id: 'h1',
    label: 'H1',
    title: 'Tiêu đề chính (# )',
    prefix: '# ',
    suffix: '',
    placeholder: 'Tiêu đề chính',
    bold: true,
  },
  {
    id: 'h2',
    label: 'H2',
    title: 'Tiêu đề phụ (## )',
    prefix: '## ',
    suffix: '',
    placeholder: 'Tiêu đề phụ',
    bold: true,
  },
  {
    id: 'bold',
    label: 'B',
    title: 'In đậm (**...**)',
    prefix: '**',
    suffix: '**',
    placeholder: 'chữ đậm',
    bold: true,
  },
  {
    id: 'boldItalic',
    label: '***',
    title: 'In đậm & nghiêng (***...***)',
    prefix: '***',
    suffix: '***',
    placeholder: 'đậm nghiêng',
    bold: true,
    italic: true,
    mono: true,
  },
  {
    id: 'italic',
    label: 'I',
    title: 'In nghiêng (*...*)',
    prefix: '*',
    suffix: '*',
    placeholder: 'in nghiêng',
    italic: true,
  },
  {
    id: 'underline',
    label: 'U',
    title: 'Gạch chân (__...__)',
    prefix: '__',
    suffix: '__',
    placeholder: 'gạch chân',
    underline: true,
  },
  {
    id: 'strike',
    label: 'S',
    title: 'Gạch ngang (~~...~~)',
    prefix: '~~',
    suffix: '~~',
    placeholder: 'gạch ngang',
    strike: true,
  },
  {
    id: 'code',
    label: '</>',
    title: 'Code nội tuyến (`...`)',
    prefix: '`',
    suffix: '`',
    placeholder: 'lệnh',
    mono: true,
  },
  {
    id: 'block',
    label: '>_',
    title: 'Khối dòng lệnh (```...```)',
    prefix: '```bash\n',
    suffix: '\n```',
    placeholder: 'echo "Xin chào Tami"',
    mono: true,
  },
  {
    id: 'quote',
    label: '“',
    title: 'Trích dẫn (> )',
    prefix: '> ',
    suffix: '',
    placeholder: 'trích dẫn',
    bold: true,
  },
  {
    id: 'list',
    label: '•',
    title: 'Danh sách (- )',
    prefix: '- ',
    suffix: '',
    placeholder: 'mục',
    bold: true,
  },
  {
    id: 'badge',
    label: 'Nhãn',
    title: 'Huy hiệu (<badge color="success">...</badge>)',
    prefix: '<badge color="success">',
    suffix: '</badge>',
    placeholder: 'MỚI',
  },
];

interface TamiFormatToolbarProps {
  value: string;
  onChange: (next: string) => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  className?: string;
}

/**
 * Compact scrollable Markdown quick-formatting toolbar shared by Post composers and Chat composer.
 */
export function TamiFormatToolbar({
  value,
  onChange,
  textareaRef,
  className = '',
}: TamiFormatToolbarProps) {
  const applyToken = (tok: FormatToken) => {
    const el = textareaRef?.current;
    const start = el ? el.selectionStart ?? value.length : value.length;
    const end = el ? el.selectionEnd ?? value.length : value.length;
    const selected = value.slice(start, end) || tok.placeholder;

    const needsLeadingNewline =
      (tok.id === 'h1' || tok.id === 'h2' || tok.id === 'quote' || tok.id === 'list' || tok.id === 'block') &&
      start > 0 &&
      value[start - 1] !== '\n';

    const insertPrefix = (needsLeadingNewline ? '\n' : '') + tok.prefix;
    const insertion = `${insertPrefix}${selected}${tok.suffix}`;
    const next = value.slice(0, start) + insertion + value.slice(end);
    onChange(next);

    if (el) {
      const selStart = start + insertPrefix.length;
      const selEnd = selStart + selected.length;
      window.requestAnimationFrame(() => {
        el.focus();
        try {
          el.setSelectionRange(selStart, selEnd);
        } catch {
          // Ignore unsupported selection range
        }
      });
    }
  };

  return (
    <div
      className={`flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5 ${className}`}
      role="toolbar"
      aria-label="Thanh định dạng văn bản"
    >
      {FORMAT_TOKENS.map((tok) => (
        <button
          key={tok.id}
          type="button"
          title={tok.title}
          aria-label={tok.title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => applyToken(tok)}
          className={`shrink-0 h-7 min-w-[28px] px-2 rounded-full border border-[var(--tami-glass-border)] bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-[11.5px] text-[var(--tami-text-primary)] active:scale-95 transition-all whitespace-nowrap ${
            tok.bold ? 'font-extrabold' : 'font-semibold'
          } ${tok.italic ? 'italic' : ''} ${tok.strike ? 'line-through' : ''} ${
            tok.underline ? 'underline underline-offset-2' : ''
          } ${tok.mono ? 'font-mono' : ''}`}
        >
          {tok.label}
        </button>
      ))}
    </div>
  );
}
