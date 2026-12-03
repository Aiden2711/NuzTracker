import type { ReactNode } from 'react';

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let k = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) parts.push(text.slice(lastIdx, match.index));
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={k++} className="font-semibold text-ink">{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={k++} className="italic">{token.slice(1, -1)}</em>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(<code key={k++} className="rounded bg-sunken px-1 py-0.5 font-mono text-xs">{token.slice(1, -1)}</code>);
    } else if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (m) {
        parts.push(
          <a key={k++} href={m[2]} target="_blank" rel="noopener noreferrer" className="underline text-emerald-400 hover:opacity-80">
            {m[1]}
          </a>,
        );
      } else {
        parts.push(token);
      }
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) parts.push(text.slice(lastIdx));
  return parts;
}

export function SafeMarkdown({ markdown }: { markdown: string }) {
  const lines = markdown.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];
  let key = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const ordered = listItems[0].ordered;
    const Tag = ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag key={key++} className={ordered ? 'list-decimal pl-5 space-y-1 text-sm' : 'list-disc pl-5 space-y-1 text-sm'}>
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInline(item.text)}</li>
        ))}
      </Tag>,
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      flushList();
      continue;
    }

    const ulMatch = line.match(/^\s*[-*+]\s+(.+)$/);
    if (ulMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList();
      listItems.push({ ordered: false, text: ulMatch[1] });
      continue;
    }

    const olMatch = line.match(/^\s*\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList();
      listItems.push({ ordered: true, text: olMatch[1] });
      continue;
    }

    flushList();
    if (line.startsWith('### ')) {
      blocks.push(<h4 key={key++} className="text-sm font-semibold text-ink pt-1">{renderInline(line.slice(4))}</h4>);
    } else if (line.startsWith('## ')) {
      blocks.push(<h3 key={key++} className="text-base font-semibold text-ink pt-1">{renderInline(line.slice(3))}</h3>);
    } else if (line.startsWith('# ')) {
      blocks.push(<h2 key={key++} className="text-lg font-bold text-ink pt-1">{renderInline(line.slice(2))}</h2>);
    } else if (line.startsWith('> ')) {
      blocks.push(
        <blockquote key={key++} className="border-l-2 border-emerald-500/60 pl-3 text-sm italic text-ink-muted">
          {renderInline(line.slice(2))}
        </blockquote>,
      );
    } else {
      blocks.push(<p key={key++} className="text-sm leading-relaxed">{renderInline(line)}</p>);
    }
  }
  flushList();

  if (blocks.length === 0) {
    return <p className="text-xs text-ink-muted italic">No house rules written yet.</p>;
  }
  return <div className="space-y-2 text-ink-muted">{blocks}</div>;
}
