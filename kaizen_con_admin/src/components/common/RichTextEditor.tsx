import { useEffect, useRef, useState } from "react";

/**
 * Lightweight rich-text editor (no external dependency).
 * Shows formatted text while editing and stores simple HTML:
 *   bold  -> <b>...</b>
 *   line  -> <br>
 * Toolbar: Bold, New line, Clear formatting, and an HTML source toggle.
 * Shortcuts: Ctrl/Cmd+B = bold, Enter = new line.
 */
interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: number;
}

/** Normalise browser output to the <b>/<br> format used by the public site. */
const normalise = (html: string): string => {
  let out = html
    .replace(/<strong(\s[^>]*)?>/gi, "<b>")
    .replace(/<\/strong>/gi, "</b>")
    // Chrome may wrap lines in <div>; turn them into <br>.
    .replace(/<div><br\s*\/?><\/div>/gi, "<br>")
    .replace(/<div[^>]*>/gi, "<br>")
    .replace(/<\/div>/gi, "")
    .replace(/<br\s*\/?>/gi, "<br>")
    .replace(/&nbsp;/g, " ");
  if (out.startsWith("<br>")) out = out.slice(4);
  // An editor that only holds an empty line counts as empty.
  if (/^(\s|<br>)*$/i.test(out)) return "";
  return out;
};

const ToolbarButton = ({
  label,
  title,
  active,
  onClick,
  children,
}: {
  label: string;
  title: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <button
    type="button"
    aria-label={label}
    title={title}
    aria-pressed={active}
    // Keep focus (and the text selection) inside the editor.
    onMouseDown={(e) => e.preventDefault()}
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold transition-colors ${
      active
        ? "bg-[#AA2D7B] text-white"
        : "text-gray-700 dark:text-gray-200 hover:bg-[#AA2D7B]/10 hover:text-[#AA2D7B]"
    }`}
  >
    {children}
  </button>
);

export default function RichTextEditor({
  value,
  onChange,
  placeholder = "",
  minHeight = 140,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [showSource, setShowSource] = useState(false);
  const [boldActive, setBoldActive] = useState(false);

  // Push external value into the editor only when it differs (keeps the cursor in place while typing).
  useEffect(() => {
    const el = editorRef.current;
    if (!el || showSource) return;
    if (normalise(el.innerHTML) !== (value || "")) {
      el.innerHTML = value || "";
    }
  }, [value, showSource]);

  const emit = () => {
    const el = editorRef.current;
    if (el) onChange(normalise(el.innerHTML));
  };

  const refreshState = () => {
    try {
      setBoldActive(document.queryCommandState("bold"));
    } catch {
      setBoldActive(false);
    }
  };

  const toggleBold = () => {
    editorRef.current?.focus();
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand("bold");
    emit();
    refreshState();
  };

  const insertLineBreak = () => {
    editorRef.current?.focus();
    // Two <br> at the very end are needed for the caret to move onto the new line.
    const el = editorRef.current;
    const sel = window.getSelection();
    const atEnd =
      !!el && !!sel && sel.rangeCount > 0 && (() => {
        const r = sel.getRangeAt(0).cloneRange();
        r.selectNodeContents(el);
        r.setStart(sel.getRangeAt(0).endContainer, sel.getRangeAt(0).endOffset);
        return r.toString().length === 0 && !el.innerHTML.endsWith("<br>");
      })();
    document.execCommand("insertHTML", false, atEnd ? "<br><br>" : "<br>");
    emit();
  };

  const clearFormatting = () => {
    editorRef.current?.focus();
    document.execCommand("removeFormat");
    emit();
    refreshState();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      insertLineBreak();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      toggleBold();
    }
  };

  // Paste as plain text so Word/web formatting doesn't leak into the stored HTML.
  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    const html = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\r?\n/g, "<br>");
    document.execCommand("insertHTML", false, html);
    emit();
  };

  const isEmpty = !value || normalise(value) === "";

  return (
    <div className="w-full border border-gray-200 dark:border-gray-700 rounded-xl bg-white dark:bg-gray-800 focus-within:border-[#AA2D7B] focus-within:ring-2 focus-within:ring-[#AA2D7B]/20 transition-all shadow-2xs overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 border-b border-gray-100 dark:border-gray-700 bg-gray-50/80 dark:bg-gray-800/60">
        <ToolbarButton label="Bold" title="Bold (Ctrl+B)" active={boldActive} onClick={toggleBold}>
          <span className="font-extrabold text-sm leading-none">B</span>
          <span>Bold</span>
        </ToolbarButton>
        <ToolbarButton label="New line" title="New line (Enter)" onClick={insertLineBreak}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="9 10 4 15 9 20" />
            <path d="M20 4v7a4 4 0 0 1-4 4H4" />
          </svg>
          <span>New line</span>
        </ToolbarButton>
        <ToolbarButton label="Clear formatting" title="Remove bold from selected text" onClick={clearFormatting}>
          <span className="line-through text-sm leading-none">T</span>
          <span>Clear</span>
        </ToolbarButton>
        <div className="ml-auto">
          <ToolbarButton
            label="HTML source"
            title="View or edit the raw HTML"
            active={showSource}
            onClick={() => setShowSource((s) => !s)}
          >
            <span className="font-mono">&lt;/&gt;</span>
            <span>HTML</span>
          </ToolbarButton>
        </div>
      </div>

      {showSource ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ minHeight }}
          className="w-full px-4 py-3 text-xs font-mono bg-transparent text-gray-900 dark:text-gray-100 focus:outline-none resize-y block"
        />
      ) : (
        <div className="relative">
          {isEmpty && placeholder && (
            <div className="pointer-events-none absolute left-4 top-3 text-xs sm:text-sm text-gray-400">
              {placeholder}
            </div>
          )}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Description and agenda notes"
            onInput={emit}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onKeyUp={refreshState}
            onMouseUp={refreshState}
            onFocus={refreshState}
            style={{ minHeight, maxHeight: 360 }}
            className="px-4 py-3 text-xs sm:text-sm leading-relaxed text-gray-900 dark:text-gray-100 focus:outline-none overflow-y-auto [&_b]:font-bold [&_strong]:font-bold"
          />
        </div>
      )}
    </div>
  );
}
