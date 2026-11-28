"use client";

import { useEditorState, type Editor } from "@tiptap/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { Select, type SelectOption } from "./Select";
import { Sheet } from "./ui";
import { buttonClass } from "./styles";

type BlockType = "paragraph" | "h1" | "h2" | "h3";

const BLOCK_OPTIONS: SelectOption<BlockType>[] = [
  { value: "paragraph", label: "Body text" },
  { value: "h1", label: "Title" },
  { value: "h2", label: "Heading" },
  { value: "h3", label: "Subheading" },
];

export function Toolbar({ editor }: { editor: Editor }) {
  // TipTap v3 doesn't re-render on every transaction; subscribe only to what the toolbar shows.
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      align: e.isActive({ textAlign: "center" }) ? "center" : e.isActive({ textAlign: "right" }) ? "right" : "left",
      block: (e.isActive("heading", { level: 1 })
        ? "h1"
        : e.isActive("heading", { level: 2 })
          ? "h2"
          : e.isActive("heading", { level: 3 })
            ? "h3"
            : "paragraph") as BlockType,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();

  function setBlock(type: BlockType) {
    if (type === "paragraph") chain().setParagraph().run();
    else chain().setHeading({ level: Number(type[1]) as 1 | 2 | 3 }).run();
  }

  // window.prompt() is blocked in many embedded browsers, so links use an in-app dialog.
  const [linkOpen, setLinkOpen] = useState(false);
  const [more, setMore] = useState(false);
  const hide = !more; // phones only: secondary controls are hidden until "More" is tapped

  function toggleLink() {
    if (s.link) chain().extendMarkRange("link").unsetLink().run();
    else setLinkOpen(true);
  }

  function applyLink(input: string) {
    setLinkOpen(false);
    const url = input.trim();
    if (!url) return;
    const href = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
    chain().extendMarkRange("link").setLink({ href }).run();
  }

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      // Wraps onto a second row on phones instead of scrolling sideways.
      className="flex flex-wrap items-center gap-0.5 rounded-2xl border border-line bg-surface/95 px-1.5 py-1.5 shadow-[var(--shadow-card)] backdrop-blur"
    >
      {linkOpen && <LinkDialog onSubmit={applyLink} onCancel={() => setLinkOpen(false)} />}
      {/* On phones, `extra` controls hide behind the "More" button so the bar stays one row. */}
      <Btn extra={hide} icon="undo" label="Undo (Ctrl+Z)" onClick={() => chain().undo().run()} disabled={!s.canUndo} />
      <Btn extra={hide} icon="redo" label="Redo (Ctrl+Shift+Z)" onClick={() => chain().redo().run()} disabled={!s.canRedo} />
      <Sep extra={hide} />
      <Select
        label="Text style"
        value={s.block}
        onChange={setBlock}
        keepFocus
        menuWidth={180}
        options={BLOCK_OPTIONS}
        className="h-9 w-[100px] justify-between rounded-xl pl-2.5 pr-2 text-[13px] font-semibold text-ink-2 hover:bg-surface-2 sm:w-[122px] sm:pl-3"
      />
      <Sep />
      <Btn label="Bold (Ctrl+B)" active={s.bold} onClick={() => chain().toggleBold().run()}>
        <span className="text-[15px] font-extrabold">B</span>
      </Btn>
      <Btn label="Italic (Ctrl+I)" active={s.italic} onClick={() => chain().toggleItalic().run()}>
        <span className="font-serif text-[16px] font-semibold italic">I</span>
      </Btn>
      <Btn label="Underline (Ctrl+U)" active={s.underline} onClick={() => chain().toggleUnderline().run()}>
        <span className="text-[15px] font-semibold underline underline-offset-[3px]">U</span>
      </Btn>
      <Btn extra={hide} label="Strikethrough" active={s.strike} onClick={() => chain().toggleStrike().run()}>
        <span className="text-[15px] font-semibold line-through">S</span>
      </Btn>
      <Btn extra={hide} icon="highlight" label="Highlight" active={s.highlight} onClick={() => chain().toggleHighlight().run()} />
      <Btn extra={hide} icon="link" label={s.link ? "Remove link" : "Add link"} active={s.link} onClick={toggleLink} />
      <Sep extra={hide} />
      <Btn extra={hide} icon="alignLeft" label="Align left" active={s.align === "left"} onClick={() => chain().setTextAlign("left").run()} />
      <Btn extra={hide} icon="alignCenter" label="Align center" active={s.align === "center"} onClick={() => chain().setTextAlign("center").run()} />
      <Btn extra={hide} icon="alignRight" label="Align right" active={s.align === "right"} onClick={() => chain().setTextAlign("right").run()} />
      <Sep />
      <Btn icon="bulletList" label="Bulleted list" active={s.bullet} onClick={() => chain().toggleBulletList().run()} />
      <Btn
        icon="orderedList"
        label="Numbered list"
        active={s.ordered}
        onClick={() => chain().toggleOrderedList().run()}
        className={hide ? "max-[359px]:hidden" : ""}
      />
      <Btn extra={hide} icon="quote" label="Quote" active={s.quote} onClick={() => chain().toggleBlockquote().run()} />
      <Sep extra={hide} />
      <Btn extra={hide} icon="clear" label="Clear formatting" onClick={() => chain().unsetAllMarks().clearNodes().run()} />
      <button
        type="button"
        onClick={() => setMore((m) => !m)}
        aria-expanded={more}
        aria-label={more ? "Fewer formatting options" : "More formatting options"}
        title={more ? "Fewer options" : "More options"}
        className={`ml-auto flex h-9 w-8 shrink-0 items-center justify-center rounded-xl sm:hidden ${more ? "bg-brand-50 text-brand" : "text-ink-2"}`}
      >
        <Icon name={more ? "x" : "more"} size={18} strokeWidth={more ? 2 : 3} />
      </button>
    </div>
  );
}

function Btn(props: {
  label: string;
  onClick: () => void;
  icon?: IconName;
  active?: boolean;
  disabled?: boolean;
  extra?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      disabled={props.disabled}
      // Keep the editor's selection when clicking a button.
      onMouseDown={(e) => e.preventDefault()}
      onClick={props.onClick}
      className={`h-9 w-8 shrink-0 items-center justify-center rounded-xl transition-colors disabled:opacity-30 sm:w-9 ${props.extra ? "hidden sm:flex" : "flex"} ${props.className ?? ""} ${
        props.active ? "bg-brand-50 text-brand" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
      }`}
    >
      {props.icon ? <Icon name={props.icon} size={18} /> : props.children}
    </button>
  );
}

const Sep = ({ extra }: { extra?: boolean }) => (
  <span className={`mx-0.5 h-5 w-px shrink-0 bg-line sm:mx-1 ${extra ? "hidden sm:block" : ""}`} aria-hidden />
);

function LinkDialog({ onSubmit, onCancel }: { onSubmit: (url: string) => void; onCancel: () => void }) {
  const [url, setUrl] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit(url);
  }
  return (
    <Sheet title="Add a link" onClose={onCancel} labelledBy="link-title">
      <form onSubmit={submit}>
        <input
          autoFocus
          type="text"
          inputMode="url"
          placeholder="https://example.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className="h-11 w-full rounded-xl border border-line-strong bg-surface px-3.5 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
        />
        <p className="mt-2 text-xs text-muted">Select some text first; the link is added to the selection.</p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} className={buttonClass("secondary")}>
            Cancel
          </button>
          <button type="submit" disabled={!url.trim()} className={buttonClass("primary")}>
            Add link
          </button>
        </div>
      </form>
    </Sheet>
  );
}
