'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

type Command = 'bold' | 'italic' | 'underline' | 'insertUnorderedList' | 'insertOrderedList' | 'removeFormat' | 'undo' | 'redo';

export function CoverLetterEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const rangeRef = useRef<Range | null>(null);
  const [active, setActive] = useState({ bold: false, italic: false, underline: false });
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editorHtmlToMarkdown(editor.innerHTML) === value) return;
    editor.innerHTML = letterToHtml(value);
  }, [value]);

  useEffect(() => {
    const onSelection = () => {
      const editor = editorRef.current;
      const selection = window.getSelection();
      if (!editor || !selection || !selection.anchorNode || !editor.contains(selection.anchorNode)) return;
      setActive({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
      });
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  function publish() {
    const editor = editorRef.current;
    if (!editor) return;
    onChange(editorHtmlToMarkdown(editor.innerHTML));
  }

  function run(command: Command, argument?: string) {
    editorRef.current?.focus();
    document.execCommand(command, false, argument);
    publish();
  }

  function rememberRange() {
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!selection || !selection.rangeCount || !editor) return;
    if (!editor.contains(selection.anchorNode)) return;
    rangeRef.current = selection.getRangeAt(0).cloneRange();
  }

  function restoreRange() {
    const selection = window.getSelection();
    const range = rangeRef.current;
    const editor = editorRef.current;
    if (!selection || !range || !editor) return;
    editor.focus();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function applyLink() {
    const href = linkUrl.trim();
    if (!/^https?:\/\//i.test(href)) return;
    restoreRange();
    document.execCommand('createLink', false, href);
    publish();
    setLinkOpen(false);
    setLinkUrl('https://');
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-elevated">
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5" role="toolbar" aria-label="Letter formatting">
        <Tool label="Bold" shortcut="Ctrl+B" pressed={active.bold} onPress={() => run('bold')}>
          <span className="font-bold">B</span>
        </Tool>
        <Tool label="Italic" shortcut="Ctrl+I" pressed={active.italic} onPress={() => run('italic')}>
          <span className="italic">I</span>
        </Tool>
        <Tool label="Underline" shortcut="Ctrl+U" pressed={active.underline} onPress={() => run('underline')}>
          <span className="underline">U</span>
        </Tool>
        <span className="mx-1 h-5 w-px bg-border" />
        <Tool label="Bulleted list" onPress={() => run('insertUnorderedList')}>
          <ListIcon ordered={false} />
        </Tool>
        <Tool label="Numbered list" onPress={() => run('insertOrderedList')}>
          <ListIcon ordered />
        </Tool>
        <Tool
          label="Link"
          pressed={linkOpen}
          onPress={() => {
            rememberRange();
            setLinkOpen((open) => !open);
          }}
        >
          <span className="text-xs font-medium">Link</span>
        </Tool>
        <span className="mx-1 h-5 w-px bg-border" />
        <Tool label="Undo" shortcut="Ctrl+Z" onPress={() => run('undo')}>
          <span className="text-xs">Undo</span>
        </Tool>
        <Tool label="Redo" shortcut="Ctrl+Y" onPress={() => run('redo')}>
          <span className="text-xs">Redo</span>
        </Tool>
        <Tool label="Clear formatting" onPress={() => run('removeFormat')}>
          <span className="text-xs">Clear</span>
        </Tool>
      </div>
      {linkOpen && (
        <form
          className="flex gap-2 border-b border-border px-2 py-2"
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
        >
          <input
            aria-label="Link address"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            placeholder="https://"
            className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 text-sm"
          />
          <button type="submit" className="h-8 rounded-lg bg-accent px-3 text-xs font-medium text-accent-foreground">
            Add link
          </button>
        </form>
      )}
      <div
        ref={editorRef}
        role="textbox"
        aria-multiline="true"
        aria-label="Cover letter"
        contentEditable
        suppressContentEditableWarning
        data-placeholder="Write a short letter. Select text, then use Bold, Italic, or Underline."
        className="min-h-44 px-3 py-2.5 text-sm leading-relaxed text-foreground outline-none empty:before:text-subtle empty:before:content-[attr(data-placeholder)] [&_a]:text-accent [&_a]:underline [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
        onInput={publish}
        onKeyDown={(event) => {
          if (!(event.metaKey || event.ctrlKey)) return;
          const key = event.key.toLowerCase();
          if (key === 'b') {
            event.preventDefault();
            run('bold');
          } else if (key === 'i') {
            event.preventDefault();
            run('italic');
          } else if (key === 'u') {
            event.preventDefault();
            run('underline');
          }
        }}
        onPaste={(event) => {
          event.preventDefault();
          const text = event.clipboardData.getData('text/plain');
          document.execCommand('insertText', false, text);
          publish();
        }}
      />
    </div>
  );
}

function Tool({
  label,
  shortcut,
  pressed,
  onPress,
  children,
}: {
  label: string;
  shortcut?: string;
  pressed?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={pressed}
      title={shortcut ? `${label} (${shortcut})` : label}
      onMouseDown={(event) => {
        event.preventDefault();
        onPress();
      }}
      className={`inline-flex h-8 items-center justify-center rounded-lg px-2 text-sm text-foreground ${
        pressed ? 'bg-accent text-accent-foreground' : 'hover:bg-surface'
      }`}
    >
      {children}
    </button>
  );
}

function ListIcon({ ordered }: { ordered: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
      {ordered ? (
        <text x="0" y="6" fontSize="5" fill="currentColor">
          1
        </text>
      ) : (
        <circle cx="2" cy="3" r="1" fill="currentColor" />
      )}
      <path d="M5 3h9M5 8h9M5 13h9" stroke="currentColor" strokeWidth="1.4" />
      {ordered ? null : (
        <>
          <circle cx="2" cy="8" r="1" fill="currentColor" />
          <circle cx="2" cy="13" r="1" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

function escapeHtml(input: string) {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function inlineToHtml(text: string) {
  return escapeHtml(text)
    .replace(/\+\+([^+]+)\+\+/g, '<u>$1</u>')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)"']+)\)/g, '<a href="$2" rel="noreferrer noopener">$1</a>');
}

export function letterToHtml(markdown: string) {
  if (!markdown.trim()) return '';
  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  const close = () => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };
  for (const raw of markdown.split('\n')) {
    const bullet = raw.match(/^\s*[-*]\s+(.*)$/);
    const numbered = raw.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (bullet) {
      if (list !== 'ul') {
        close();
        out.push('<ul>');
        list = 'ul';
      }
      out.push(`<li>${inlineToHtml(bullet[1])}</li>`);
      continue;
    }
    if (numbered) {
      if (list !== 'ol') {
        close();
        out.push('<ol>');
        list = 'ol';
      }
      out.push(`<li>${inlineToHtml(numbered[2])}</li>`);
      continue;
    }
    close();
    if (!raw.trim()) {
      out.push('<div><br></div>');
      continue;
    }
    out.push(`<div>${inlineToHtml(raw)}</div>`);
  }
  close();
  return out.join('');
}

export function editorHtmlToMarkdown(html: string) {
  const document = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html');
  const root = document.getElementById('root');
  if (!root) return '';
  return serializeChildren(root).replace(/\n{3,}/g, '\n\n').trim();
}

function serializeChildren(parent: Node) {
  return Array.from(parent.childNodes)
    .map((node) => serializeNode(node))
    .join('');
}

function serializeNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof HTMLElement)) return '';
  const tag = node.tagName;
  if (tag === 'BR') return '\n';
  const inner = serializeChildren(node);
  if (tag === 'B' || tag === 'STRONG') return inner ? `**${inner}**` : '';
  if (tag === 'I' || tag === 'EM') return inner ? `*${inner}*` : '';
  if (tag === 'U') return inner ? `++${inner}++` : '';
  if (tag === 'A') {
    const href = node.getAttribute('href') || '';
    if (!/^https?:\/\//i.test(href) || !inner.trim()) return inner;
    return `[${inner}](${href})`;
  }
  if (tag === 'UL') {
    return Array.from(node.children)
      .map((item) => `- ${serializeChildren(item).replace(/\s+/g, ' ').trim()}`)
      .join('\n');
  }
  if (tag === 'OL') {
    return Array.from(node.children)
      .map((item, index) => `${index + 1}. ${serializeChildren(item).replace(/\s+/g, ' ').trim()}`)
      .join('\n');
  }
  if (tag === 'LI') return inner;
  if (tag === 'DIV' || tag === 'P') {
    const text = inner.replace(/\n+$/g, '');
    return text ? `${text}\n` : '\n';
  }
  return inner;
}

export function letterPlain(value: string) {
  return value
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/\+\+/g, '')
    .replace(/\*\*\*/g, '')
    .replace(/\*\*/g, '')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\n+/g, ' ')
    .trim();
}
