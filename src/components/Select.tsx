"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  icon?: IconName;
}

interface Props<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** Accessible name (also used as the tooltip). */
  label: string;
  disabled?: boolean;
  /** Keep focus/selection where it is (e.g. the editor) when using the dropdown. */
  keepFocus?: boolean;
  /** Classes for the trigger button. */
  className?: string;
  /** Custom trigger content; defaults to the selected option's label. */
  children?: ReactNode;
  menuWidth?: number;
  align?: "left" | "right";
}

/**
 * Dropdown that matches the app's design (native <select> menus can't be styled).
 * Listbox semantics + full keyboard support; the list is portaled to <body> and positioned
 * next to the trigger, flipping upward when there isn't room below.
 */
export function Select<T extends string>(props: Props<T>) {
  const { value, options, onChange, label, disabled, keepFocus, menuWidth = 200, align = "left" } = props;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const selected = options[selectedIndex];

  const close = useCallback((refocus = false) => {
    setOpen(false);
    if (refocus && !keepFocus) trigger.current?.focus();
  }, [keepFocus]);

  function openList() {
    if (disabled) return;
    setActive(selectedIndex);
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    close(true);
    if (option && option.value !== value) onChange(option.value);
  }

  // Position next to the trigger (fixed coordinates, so no ancestor can clip it).
  useLayoutEffect(() => {
    if (!open || !trigger.current) return;
    const r = trigger.current.getBoundingClientRect();
    const width = Math.max(menuWidth, r.width);
    const estimated = options.length * (options.some((o) => o.description) ? 54 : 38) + 12;
    const up = window.innerHeight - r.bottom < estimated + 12 && r.top > window.innerHeight - r.bottom;
    let left = align === "right" ? r.right - width : r.left;
    left = Math.min(Math.max(8, left), window.innerWidth - width - 8);
    setPos({ top: up ? r.top - 6 : r.bottom + 6, left, width, up });
  }, [open, menuWidth, align, options]);

  // Close on outside press, scroll (the trigger moved) or resize.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!trigger.current?.contains(t) && !list.current?.contains(t)) close();
    };
    const onScroll = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) close();
    };
    const onResize = () => close();
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, close]);

  function onKeyDown(e: KeyboardEvent) {
    if (disabled) return;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    const last = options.length - 1;
    switch (e.key) {
      case "ArrowDown":
        setActive((i) => (i >= last ? 0 : i + 1));
        break;
      case "ArrowUp":
        setActive((i) => (i <= 0 ? last : i - 1));
        break;
      case "Home":
        setActive(0);
        break;
      case "End":
        setActive(last);
        break;
      case "Enter":
      case " ":
        choose(active);
        break;
      case "Escape":
        close(true);
        break;
      case "Tab":
        close();
        return;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation(); // don't let Escape/Enter also close a surrounding dialog
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-label={label}
        title={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-opt-${active}` : undefined}
        disabled={disabled}
        onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
        className={`inline-flex min-w-0 items-center gap-1.5 outline-none transition focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50 ${
          props.className ?? "h-9 rounded-xl px-2.5 text-[13px] font-semibold text-ink-2 hover:bg-surface-2"
        }`}
      >
        {props.children ?? <span className="truncate">{selected?.label}</span>}
        <Icon name="chevronDown" size={14} className={`text-faint transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            data-floating-layer=""
            onMouseDown={(e) => e.preventDefault()} // keep focus on the trigger / editor
            className="fixed z-[80] animate-fade-up rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--shadow-float)]"
            style={{
              left: pos.left,
              width: pos.width,
              ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }),
            }}
          >
            {options.map((o, i) => {
              const isSelected = o.value === value;
              return (
                <div
                  key={o.value}
                  id={`${id}-opt-${i}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(i)}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl px-3 py-2 text-sm ${
                    i === active ? "bg-surface-2" : ""
                  } ${isSelected ? "text-brand" : "text-ink-2"}`}
                >
                  {o.icon && <Icon name={o.icon} size={16} className="mt-0.5" />}
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{o.label}</span>
                    {o.description && <span className="mt-0.5 block text-xs font-normal text-muted">{o.description}</span>}
                  </span>
                  {isSelected && <Icon name="check" size={16} strokeWidth={2.4} className="mt-0.5" />}
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
