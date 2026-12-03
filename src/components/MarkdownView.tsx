import { Check, Copy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { copyTextToClipboard } from '../lib/clipboard.ts';

interface MarkdownViewProps {
  content: string;
}

const PROMPT_BLOCK_LABELS: Record<string, string> = {
  prompt: 'Universal Video Prompt',
  kling: 'Kling AI Prompt',
  luma: 'Luma Dream Machine Prompt',
  runway: 'Runway Gen-3 / Gen-4 Prompt',
  pika: 'Pika Labs Prompt',
  srt: 'SRT Subtitles',
};

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const rawCode = String(children ?? '').replace(/\n$/, '');
  const langMatch = /language-([\w-]+)/.exec(className || '');
  const langKey = (langMatch?.[1] || '').toLowerCase();
  const isBlock = Boolean(langMatch) || rawCode.includes('\n');
  const isPromptBlock = langKey in PROMPT_BLOCK_LABELS;

  if (!isBlock) {
    return (
      <code className="rounded bg-slate-900/90 px-1.5 py-0.5 text-[0.85em] text-emerald-300 border border-emerald-950/80">
        {children}
      </code>
    );
  }

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(rawCode);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      className={`my-3 overflow-hidden rounded-xl border ${
        isPromptBlock ? 'border-emerald-800/60 bg-[#050C0B]' : 'border-slate-800/90 bg-[#040808]'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-800/80 px-3 py-1.5 text-xs text-slate-400">
        <span className={isPromptBlock ? 'font-medium text-emerald-300' : 'font-mono'}>
          {PROMPT_BLOCK_LABELS[langKey] || langMatch?.[1] || 'code'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800/80 hover:text-white transition-colors"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre
        className={`p-3.5 text-xs leading-relaxed text-slate-200 ${
          isPromptBlock ? 'whitespace-pre-wrap break-words font-sans text-[13px]' : 'overflow-x-auto'
        }`}
      >
        <code>{rawCode}</code>
      </pre>
    </div>
  );
}

export function MarkdownView({ content }: MarkdownViewProps) {
  return (
    <div className="vishwa-prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code: ({ className, children }) => (
            <CodeBlock className={className}>{children}</CodeBlock>
          ),
          table: ({ children }) => (
            <div className="my-3 w-full overflow-x-auto rounded-xl border border-slate-800/80">
              <table className="w-full">{children}</table>
            </div>
          ),
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-300 underline decoration-emerald-500/40 underline-offset-2 hover:text-emerald-200"
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
