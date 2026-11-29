import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Eye } from 'lucide-react';
import { isSafeHttpUrl } from '../../shared/validators';

function InlineSpoiler({ text, defaultRevealed = false }: { text: string; defaultRevealed?: boolean }) {
  const [revealed, setRevealed] = useState(defaultRevealed);
  if (revealed) {
    return (
      <span className="rounded bg-slate-200/70 px-1 py-0.5 text-slate-900 dark:bg-slate-800 dark:text-slate-100">
        {text}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setRevealed(true);
      }}
      className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600"
      title="Click to reveal spoiler"
    >
      <Eye className="h-3 w-3" />
      Spoiler
    </button>
  );
}

function renderInlineTokens(
  text: string,
  autoRevealSpoilers: boolean,
): React.ReactNode[] {
  const tokenRegex =
    /(\|\|[^|]+\|\||`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[([^\]]+)\]\(([^)]+)\)|(?:^|\s)@[a-zA-Z0-9_]{3,24}\b)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const full = match[0];
    if (full.startsWith('||') && full.endsWith('||')) {
      nodes.push(
        <InlineSpoiler
          key={key++}
          text={full.slice(2, -2)}
          defaultRevealed={autoRevealSpoilers}
        />,
      );
    } else if (full.startsWith('`') && full.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-800 dark:bg-slate-800 dark:text-sky-300"
        >
          {full.slice(1, -1)}
        </code>,
      );
    } else if (full.startsWith('**') && full.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-slate-900 dark:text-slate-100">
          {full.slice(2, -2)}
        </strong>,
      );
    } else if (full.startsWith('*') && full.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic">
          {full.slice(1, -1)}
        </em>,
      );
    } else if (full.startsWith('[') && match[2] && match[3]) {
      const url = match[3].trim();
      if (isSafeHttpUrl(url)) {
        nodes.push(
          <a
            key={key++}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-600 underline decoration-sky-600/40 underline-offset-2 hover:text-sky-700 dark:text-sky-400"
          >
            {match[2]}
          </a>,
        );
      } else {
        nodes.push(match[2]);
      }
    } else if (full.includes('@')) {
      const leadingSpace = full.startsWith(' ') ? ' ' : '';
      const handle = full.trim().slice(1);
      if (leadingSpace) nodes.push(leadingSpace);
      nodes.push(
        <Link
          key={key++}
          to={`/u/${handle}`}
          className="font-medium text-sky-600 hover:underline dark:text-sky-400"
        >
          @{handle}
        </Link>,
      );
    } else {
      nodes.push(full);
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function CodeSnippetBlock({
  code,
  language = 'text',
  filename,
}: {
  code: string;
  language?: string;
  filename?: string;
}) {
  const [copied, setCopied] = useState(false);
  const lines = code.split('\n');

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950 text-slate-100 dark:border-slate-800">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-300">
        <div className="flex items-center gap-2 font-mono">
          <span>{filename || language}</span>
          {filename && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400">{language}</span>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="overflow-x-auto p-3 font-mono text-xs leading-relaxed">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx}>
                <td className="select-none pr-4 text-right text-slate-500 tabular-nums">{idx + 1}</td>
                <td className="whitespace-pre text-slate-100">{line || ' '}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MarkdownRenderer({
  content,
  autoRevealSpoilers = false,
  className = '',
}: {
  content: string;
  autoRevealSpoilers?: boolean;
  className?: string;
}) {
  if (!content) return null;

  const lines = content.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(<CodeSnippetBlock key={key++} code={codeLines.join('\n')} language={lang} />);
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push(
        <h3 key={key++} className="mt-4 text-base font-semibold text-slate-900 dark:text-slate-100">
          {renderInlineTokens(line.slice(4), autoRevealSpoilers)}
        </h3>,
      );
      i++;
      continue;
    }

    if (line.startsWith('## ')) {
      blocks.push(
        <h2 key={key++} className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100">
          {renderInlineTokens(line.slice(3), autoRevealSpoilers)}
        </h2>,
      );
      i++;
      continue;
    }

    if (line.startsWith('# ')) {
      blocks.push(
        <h1 key={key++} className="mt-4 text-xl font-bold text-slate-900 dark:text-slate-100">
          {renderInlineTokens(line.slice(2), autoRevealSpoilers)}
        </h1>,
      );
      i++;
      continue;
    }

    if (line.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith('> ')) {
        quoteLines.push(lines[i].slice(2));
        i++;
      }
      blocks.push(
        <blockquote
          key={key++}
          className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm italic text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300"
        >
          {renderInlineTokens(quoteLines.join(' '), autoRevealSpoilers)}
        </blockquote>,
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={key++} className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineTokens(item, autoRevealSpoilers)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (line.trim() === '') {
      i++;
      continue;
    }

    const paraLines: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].startsWith('#') &&
      !lines[i].startsWith('>') &&
      !lines[i].trim().startsWith('```') &&
      !/^[-*]\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }

    blocks.push(
      <p key={key++} className="text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
        {renderInlineTokens(paraLines.join(' '), autoRevealSpoilers)}
      </p>,
    );
  }

  return <div className={`space-y-3 ${className}`}>{blocks}</div>;
}
