"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { IconCheck, IconChevron } from "./icons";

export interface MenuApi {
  close: (focusTrigger?: boolean) => void;
}

interface MenuButtonProps {
  /** Accessible name of the trigger (always set). */
  label: string;
  /** Tooltip (title); defaults to label. */
  tooltip?: string;
  trigger: ReactNode;
  children: (api: MenuApi) => ReactNode;
  panelLabel?: string;
  panelRole?: "menu" | "dialog";
  pressed?: boolean;
  caret?: boolean;
  className?: string;
  panelClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Mark as a toolbar roving-tabindex item (default true). */
  toolbarItem?: boolean;
}

const ITEM = "[data-menu-item]:not([disabled])";

/**
 * Toolbar popover button. The trigger never steals focus from the editor on mouse use (mousedown preventDefault),
 * the panel is position:fixed so a horizontally scrolling toolbar can't clip it, arrow keys move between items,
 * Escape returns focus to the trigger.
 */
export function MenuButton({ label, tooltip, trigger, children, panelLabel, panelRole = "menu", pressed, caret, className = "", panelClassName = "", open: openProp, onOpenChange, toolbarItem = true }: MenuButtonProps) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = useCallback((v: boolean) => { setOpenState(v); onOpenChange?.(v); }, [onOpenChange]);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const viaKeyboard = useRef(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const id = useId();

  const close = useCallback((focusTrigger = false) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }, [setOpen]);

  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const t = triggerRef.current!.getBoundingClientRect();
    const w = panelRef.current?.offsetWidth ?? 240;
    const left = Math.max(8, Math.min(t.left, window.innerWidth - w - 8));
    setPos({ top: t.bottom + 6, left });
  }, [open]);

  useEffect(() => {
    if (!open || !pos) return;
    if (viaKeyboard.current) {
      viaKeyboard.current = false;
      const items = panelRef.current?.querySelectorAll<HTMLElement>(ITEM);
      (panelRef.current?.querySelector<HTMLElement>(`${ITEM}[aria-checked="true"]`) ?? items?.[0])?.focus();
    }
  }, [open, pos]);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      close(false);
    };
    const away = () => close(false);
    // Escape closes the panel even when focus stayed in the editor (mouse use never moves focus)
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const inside = panelRef.current?.contains(document.activeElement);
      close(!!inside);
    };
    document.addEventListener("keydown", esc, true);
    document.addEventListener("mousedown", down);
    document.addEventListener("touchstart", down);
    window.addEventListener("resize", away);
    const scroller = triggerRef.current?.closest("[data-toolbar]");
    scroller?.addEventListener("scroll", away, { passive: true });
    return () => {
      document.removeEventListener("keydown", esc, true);
      document.removeEventListener("mousedown", down);
      document.removeEventListener("touchstart", down);
      window.removeEventListener("resize", away);
      scroller?.removeEventListener("scroll", away);
    };
  }, [open, close]);

  const onPanelKey = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (e.key === "Tab") { close(false); return; }
    const isText = target instanceof HTMLInputElement && target.type !== "checkbox";
    const next = e.key === "ArrowDown" || (!isText && e.key === "ArrowRight");
    const prev = e.key === "ArrowUp" || (!isText && e.key === "ArrowLeft");
    if (!next && !prev && e.key !== "Home" && e.key !== "End") return;
    if (isText && (e.key === "Home" || e.key === "End")) return;
    const items = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(`${ITEM}, input, button:not([disabled])`) ?? []);
    const i = items.indexOf(target);
    if (!items.length) return;
    e.preventDefault();
    const n = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : next ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[n]?.focus();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`tb-btn tb-btn--menu ${className}`}
        data-tb-item={toolbarItem ? "" : undefined}
        aria-label={label}
        title={tooltip ?? label}
        aria-haspopup={panelRole}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-pressed={pressed === undefined ? undefined : pressed}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || (e.key === "ArrowUp" && !open)) {
            e.preventDefault();
            viaKeyboard.current = true;
            if (open) { panelRef.current?.querySelector<HTMLElement>(ITEM)?.focus(); } else setOpen(true);
          } else if ((e.key === "Enter" || e.key === " ") && !open) viaKeyboard.current = true;
        }}
      >
        {trigger}
        {caret ? <IconChevron /> : null}
      </button>
      {open ? (
        <div
          ref={panelRef}
          id={id}
          role={panelRole}
          aria-label={panelLabel ?? label}
          className={`tb-panel ${panelClassName}`}
          style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: "hidden" }}
          onKeyDown={onPanelKey}
        >
          {children({ close })}
        </div>
      ) : null}
    </>
  );
}

export function MenuItem({ children, checked, onSelect, close, style, ariaLabel, title }: { children: ReactNode; checked?: boolean; onSelect: () => void; close?: MenuApi["close"]; style?: React.CSSProperties; ariaLabel?: string; title?: string }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={!!checked}
      aria-label={ariaLabel}
      title={title}
      data-menu-item=""
      className="tb-item"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => { onSelect(); close?.(false); }}
    >
      <span className="tb-item__check">{checked ? <IconCheck /> : null}</span>
      <span className="tb-item__label" style={style}>{children}</span>
    </button>
  );
}
