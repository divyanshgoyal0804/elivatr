"use client";

import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  DEFAULT_FONT_SIZE, FONT_FAMILIES, FONT_SIZES, FONT_SIZE_MAX, FONT_SIZE_MIN, HIGHLIGHT_COLORS, LINE_HEIGHTS, TEXT_COLORS, fontCss, isSafeHref, isValidLineHeight,
} from "@/lib/editor/config";
import { PRESETS, activePreset, applyPreset, clearFormatting } from "@/lib/editor/presets";
import {
  IconAlignCenter, IconAlignJustify, IconAlignLeft, IconAlignRight, IconBullets, IconHighlight, IconIndent, IconLineSpacing, IconLink, IconNumbers, IconOutdent, IconPhoto, IconRedo, IconUndo, IconVideo,
} from "./icons";
import { insertFiles } from "./media/media-extension";
import { MenuButton, MenuItem } from "./menu";

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const mod = () => (isMac() ? "⌘" : "Ctrl+");
const shift = () => (isMac() ? "⇧" : "Shift+");

interface Sel { from: number; to: number }
const saveSel = (editor: Editor): Sel => ({ from: editor.state.selection.from, to: editor.state.selection.to });
const restore = (editor: Editor, s: Sel | null) => {
  const c = editor.chain().focus();
  if (s) { const max = editor.state.doc.content.size; c.setTextSelection({ from: Math.min(s.from, max), to: Math.min(s.to, max) }); }
  return c;
};

function Btn({ label, tooltip, pressed, expanded, controls, disabled, onClick, children, className = "" }: { label: string; tooltip?: string; pressed?: boolean; expanded?: boolean; controls?: string; disabled?: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      className={`tb-btn ${className}`}
      data-tb-item=""
      aria-label={label}
      title={tooltip ?? label}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-controls={controls}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const SECONDARY_LABELS = ["Font", "More character styles", "Colour", "Alignment", "Lists and quote", "Insert and layout"];
const secondaryId = (label: string) => `tb-g-${label.toLowerCase().replace(/\W+/g, "-")}`;
const Group = ({ label, children, secondary }: { label: string; children: ReactNode; secondary?: boolean }) => (
  <div role="group" id={secondary ? secondaryId(label) : undefined} aria-label={label} className={`tb-group${secondary ? " tb-secondary" : ""}`}>{children}</div>
);

/** Toolbar button + hidden file chooser: inserts at the caret (splitting the paragraph when mid-sentence). */
function MediaPicker({ editor, kind, label, accept, children }: { editor: Editor; kind: "image" | "video"; label: string; accept: string; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Btn label={label} tooltip={`Insert ${kind === "image" ? "photo" : "video"} at the cursor`} onClick={() => input.current?.click()}>
        {children}
        <span className="tb-medialabel">{label}</span>
      </Btn>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple
        hidden
        data-testid={`insert-${kind}`}
        aria-label={`Choose ${kind === "image" ? "photos" : "videos"} to insert`}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) insertFiles(editor, files);
        }}
      />
    </>
  );
}

function useToolbarState(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const ts = e.getAttributes("textStyle");
      const block = e.isActive("heading") ? e.getAttributes("heading") : e.getAttributes("paragraph");
      const align = (block.textAlign as string | null) ?? "left";
      return {
        canUndo: e.can().undo(),
        canRedo: e.can().redo(),
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        strike: e.isActive("strike"),
        link: e.isActive("link"),
        bullet: e.isActive("bulletList"),
        ordered: e.isActive("orderedList"),
        align,
        preset: activePreset(e),
        fontFamily: (ts.fontFamily as string | null) ?? null,
        fontSize: (ts.fontSize as string | null) ?? null,
        color: (ts.color as string | null) ?? null,
        highlight: (e.getAttributes("highlight").color as string | null) ?? (e.isActive("highlight") ? "#C1F915" : null),
        lineHeight: (block.lineHeight as string | null) ?? null,
        hasIndent: ((block.indent as number | null) ?? 0) > 0 || e.isActive("listItem"),
      };
    },
  });
}

/* ---------- font size combobox ---------- */
function FontSizeBox({ editor, current }: { editor: Editor; current: string | null }) {
  const [text, setText] = useState<string | null>(null);
  const saved = useRef<Sel | null>(null);
  const shown = text ?? String(current ? parseInt(current, 10) : DEFAULT_FONT_SIZE);
  const apply = (raw: string) => {
    const n = Math.round(parseFloat(raw));
    if (!Number.isFinite(n)) { setText(null); return; }
    const px = Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, n));
    restore(editor, saved.current).setFontSizePx(px).run();
    setText(null);
  };
  return (
    <div className="tb-size" role="group" aria-label="Font size">
      <input
        data-tb-item=""
        data-tb-input=""
        className="tb-size__input"
        inputMode="numeric"
        aria-label="Font size in pixels"
        title="Font size (type a size from 8 to 144 and press Enter)"
        value={shown}
        onFocus={(e) => { saved.current = saveSel(editor); setText(String(e.target.value)); e.target.select(); }}
        onChange={(e) => setText(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
        onBlur={() => setText(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); apply(shown); }
          else if (e.key === "Escape") { e.preventDefault(); setText(null); restore(editor, saved.current).run(); }
          else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const n = (parseInt(shown, 10) || DEFAULT_FONT_SIZE) + (e.key === "ArrowUp" ? 1 : -1);
            setText(String(Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, n))));
          }
        }}
      />
      <MenuButton label="Font size list" tooltip="Choose a font size" trigger={null} caret toolbarItem={false} className="tb-size__caret" onOpenChange={(o) => { if (o) saved.current = saveSel(editor); }}>
        {({ close }) => FONT_SIZES.map((s) => (
          <MenuItem key={s} close={close} checked={current === `${s}px`} onSelect={() => restore(editor, saved.current).setFontSizePx(s).run()}>{s}</MenuItem>
        ))}
      </MenuButton>
    </div>
  );
}

/* ---------- colour menus ---------- */
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

function ColorMenu({ editor, kind, current }: { editor: Editor; kind: "text" | "highlight"; current: string | null }) {
  const saved = useRef<Sel | null>(null);
  const [hex, setHex] = useState("");
  const [err, setErr] = useState(false);
  const palette = kind === "text" ? TEXT_COLORS : HIGHLIGHT_COLORS;
  const apply = (value: string | null) => {
    const c = restore(editor, saved.current);
    if (kind === "text") (value ? c.setColor(value) : c.unsetColor().removeEmptyTextStyle()).run();
    else (value ? c.setHighlight({ color: value }) : c.unsetHighlight()).run();
  };
  const label = kind === "text" ? "Text colour" : "Highlight colour";
  return (
    <MenuButton
      label={label}
      tooltip={label}
      panelRole="dialog"
      caret
      pressed={kind === "highlight" ? !!current : undefined}
      onOpenChange={(o) => { if (o) { saved.current = saveSel(editor); setHex(""); setErr(false); } }}
      trigger={
        <span className="tb-color" aria-hidden="true">
          {kind === "text" ? <span className="tb-color__a">A</span> : <IconHighlight />}
          <span className="tb-color__bar" style={{ background: current ?? (kind === "text" ? "var(--ink)" : "transparent") }} />
        </span>
      }
    >
      {({ close }) => (
        <div className="tb-palette">
          <div className="tb-swatches" role="group" aria-label={`${label} swatches`}>
            {palette.map((c) => (
              <button
                key={c.value}
                type="button"
                className="tb-swatch"
                data-menu-item=""
                aria-label={`${c.label} (${c.value})`}
                title={`${c.label} ${c.value}`}
                aria-pressed={current?.toLowerCase() === c.value.toLowerCase()}
                style={{ background: c.value }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { apply(c.value); close(false); }}
              />
            ))}
          </div>
          <button type="button" className="tb-linkbtn" data-menu-item="" onMouseDown={(e) => e.preventDefault()} onClick={() => { apply(null); close(false); }}>
            {kind === "text" ? "Default colour" : "No highlight"}
          </button>
          <form
            className="tb-hexrow"
            onSubmit={(e) => {
              e.preventDefault();
              if (!HEX.test(hex.trim())) { setErr(true); return; }
              const v = hex.trim().startsWith("#") ? hex.trim() : `#${hex.trim()}`;
              apply(v.toUpperCase());
              close(false);
            }}
          >
            <label className="tb-hexlabel">
              <span>Custom hex</span>
              <input value={hex} onChange={(e) => { setHex(e.target.value); setErr(false); }} placeholder="#2D2D2D" spellCheck={false} autoComplete="off" aria-invalid={err} aria-describedby={err ? "hex-err" : undefined} maxLength={7} className="tb-input" />
            </label>
            <button type="submit" className="tb-apply">Apply</button>
            {err ? <p id="hex-err" role="alert" className="tb-err">Use a hex colour like #E31E27.</p> : null}
          </form>
        </div>
      )}
    </MenuButton>
  );
}

/* ---------- link dialog ---------- */
export function normalizeHref(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  let href = v;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && !v.startsWith("/") && !v.startsWith("#")) {
    href = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v) ? `mailto:${v}` : `https://${v}`;
  }
  return isSafeHref(href) ? href : null;
}

function LinkMenu({ editor, active, open, setOpen }: { editor: Editor; active: boolean; open: boolean; setOpen: (o: boolean) => void }) {
  const saved = useRef<Sel | null>(null);
  const [url, setUrl] = useState("");
  const [blank, setBlank] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    saved.current = saveSel(editor);
    const a = editor.getAttributes("link");
    setUrl((a.href as string) ?? "");
    setBlank(a.target === "_blank");
    setErr(null);
  }, [open, editor]);
  const apply = () => {
    const href = normalizeHref(url);
    if (!href) { setErr("Enter a web address (https://…), an email or a phone link."); return; }
    const attrs = { href, target: blank ? "_blank" : null, rel: blank ? "noopener noreferrer" : null };
    const c = restore(editor, saved.current);
    if (editor.state.selection.empty && !editor.isActive("link")) {
      c.insertContent({ type: "text", text: url.trim(), marks: [{ type: "link", attrs }] }).run();
    } else c.extendMarkRange("link").setLink(attrs).run();
    setOpen(false);
  };
  return (
    <MenuButton label="Link" tooltip={`Link (${mod()}K)`} panelRole="dialog" pressed={active} open={open} onOpenChange={setOpen} trigger={<IconLink />} panelClassName="tb-panel--link">
      {() => (
        <form className="tb-linkform" onSubmit={(e) => { e.preventDefault(); apply(); }}>
          <label className="tb-hexlabel">
            <span>Web address</span>
            <input autoFocus value={url} onChange={(e) => { setUrl(e.target.value); setErr(null); }} placeholder="https://example.com" spellCheck={false} autoComplete="off" className="tb-input" aria-invalid={!!err} aria-describedby={err ? "link-err" : undefined} />
          </label>
          <label className="tb-check"><input type="checkbox" checked={blank} onChange={(e) => setBlank(e.target.checked)} /> Open in a new tab</label>
          {err ? <p id="link-err" role="alert" className="tb-err">{err}</p> : null}
          <div className="tb-actions">
            <button type="submit" className="tb-apply">{active ? "Update link" : "Apply link"}</button>
            {active ? (
              <button type="button" className="tb-linkbtn" onClick={() => { restore(editor, saved.current).extendMarkRange("link").unsetLink().run(); setOpen(false); }}>Remove link</button>
            ) : null}
            <button type="button" className="tb-linkbtn" onClick={() => { setOpen(false); restore(editor, saved.current).run(); }}>Cancel</button>
          </div>
        </form>
      )}
    </MenuButton>
  );
}

/* ---------- line spacing ---------- */
function LineSpacingMenu({ editor, current }: { editor: Editor; current: string | null }) {
  const saved = useRef<Sel | null>(null);
  const [custom, setCustom] = useState("");
  const [err, setErr] = useState(false);
  return (
    <MenuButton label="Line spacing" tooltip="Line spacing" caret trigger={<IconLineSpacing />} onOpenChange={(o) => { if (o) { saved.current = saveSel(editor); setCustom(""); setErr(false); } }}>
      {({ close }) => (
        <>
          <MenuItem close={close} checked={!current} onSelect={() => restore(editor, saved.current).unsetLineHeight().run()}>Default</MenuItem>
          {LINE_HEIGHTS.map((h) => (
            <MenuItem key={h} close={close} checked={current === h} onSelect={() => restore(editor, saved.current).setLineHeight(h).run()}>{h}</MenuItem>
          ))}
          <form
            className="tb-hexrow tb-menu-form"
            onSubmit={(e) => {
              e.preventDefault();
              const v = String(parseFloat(custom));
              if (!isValidLineHeight(v)) { setErr(true); return; }
              restore(editor, saved.current).setLineHeight(v).run();
              close(false);
            }}
          >
            <label className="tb-hexlabel">
              <span>Custom (0.8–5)</span>
              <input value={custom} onChange={(e) => { setCustom(e.target.value); setErr(false); }} inputMode="decimal" placeholder="1.75" className="tb-input" aria-invalid={err} />
            </label>
            <button type="submit" className="tb-apply">Apply</button>
            {err ? <p role="alert" className="tb-err">Enter a number from 0.8 to 5.</p> : null}
          </form>
        </>
      )}
    </MenuButton>
  );
}

/* ---------- toolbar ---------- */
export function Toolbar({ editor, linkOpen, setLinkOpen }: { editor: Editor; linkOpen: boolean; setLinkOpen: (o: boolean) => void }) {
  const s = useToolbarState(editor);
  const ref = useRef<HTMLDivElement>(null);
  const lastFocused = useRef<HTMLElement | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const items = useCallback(() => Array.from(ref.current?.querySelectorAll<HTMLElement>("[data-tb-item]:not([disabled])") ?? []).filter((el) => el.getClientRects().length > 0), []);
  // roving tabindex: exactly one item is tabbable
  useLayoutEffect(() => {
    const all = items();
    const keep = lastFocused.current && all.includes(lastFocused.current) ? lastFocused.current : all[0];
    for (const el of all) el.tabIndex = el === keep ? 0 : -1;
  });

  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (!t.hasAttribute("data-tb-item")) return; // events from open panels
    if (t.hasAttribute("data-tb-input") && (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End")) return;
    const all = items();
    const i = all.indexOf(t);
    let n = -1;
    if (e.key === "ArrowRight") n = (i + 1) % all.length;
    else if (e.key === "ArrowLeft") n = (i - 1 + all.length) % all.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = all.length - 1;
    if (n >= 0) { e.preventDefault(); all[n]?.focus(); }
  };
  const onFocus = (e: React.FocusEvent) => {
    const t = e.target as HTMLElement;
    if (!t.hasAttribute("data-tb-item")) return;
    lastFocused.current = t;
    for (const el of items()) el.tabIndex = el === t ? 0 : -1;
  };

  const presetLabel = PRESETS.find((p) => p.id === s.preset)?.label ?? "Body";
  const fontLabel = FONT_FAMILIES.find((f) => f.key === s.fontFamily)?.label ?? "Default font";
  const k = (x: string) => `${mod()}${x}`;

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Formatting"
      aria-orientation="horizontal"
      data-toolbar=""
      className={`editor-toolbar${moreOpen ? " is-more-open" : ""}`}
      onKeyDown={onKeyDown}
      onFocusCapture={onFocus}
    >
      <Group label="History">
        <Btn label="Undo" tooltip={`Undo (${k("Z")})`} disabled={!s.canUndo} onClick={() => editor.chain().focus().undo().run()}><IconUndo /></Btn>
        <Btn label="Redo" tooltip={`Redo (${k(`${shift()}Z`)})`} disabled={!s.canRedo} onClick={() => editor.chain().focus().redo().run()}><IconRedo /></Btn>
      </Group>

      <Group label="Text style">
        <MenuButton label={`Text style: ${presetLabel}`} tooltip="Text style" caret className="tb-btn--wide tb-btn--preset" trigger={<span className="tb-label">{presetLabel}</span>} panelClassName="tb-panel--list">
          {({ close }) => PRESETS.map((p) => (
            <MenuItem key={p.id} close={close} checked={s.preset === p.id} style={p.previewStyle as React.CSSProperties} onSelect={() => applyPreset(editor, p.id)}>{p.label}</MenuItem>
          ))}
        </MenuButton>
      </Group>

      <Group label="Font" secondary>
        <MenuButton label={`Font: ${fontLabel}`} tooltip="Font family" caret className="tb-btn--wide tb-btn--font" trigger={<span className="tb-label" style={{ fontFamily: fontCss(s.fontFamily) }}>{fontLabel}</span>} panelClassName="tb-panel--list">
          {({ close }) => (
            <>
              <MenuItem close={close} checked={!s.fontFamily} onSelect={() => editor.chain().focus().unsetFontFamilyKey().run()}>Default font</MenuItem>
              {FONT_FAMILIES.map((f) => (
                <MenuItem key={f.key} close={close} checked={s.fontFamily === f.key} style={{ fontFamily: f.css, fontSize: "1.05rem" }} onSelect={() => editor.chain().focus().setFontFamilyKey(f.key).run()}>{f.label}</MenuItem>
              ))}
            </>
          )}
        </MenuButton>
        <FontSizeBox editor={editor} current={s.fontSize} />
      </Group>

      <Group label="Character">
        <Btn label="Bold" tooltip={`Bold (${k("B")})`} pressed={s.bold} onClick={() => editor.chain().focus().toggleBold().run()}><b className="tb-glyph">B</b></Btn>
        <Btn label="Italic" tooltip={`Italic (${k("I")})`} pressed={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()}><i className="tb-glyph tb-glyph--serif">I</i></Btn>
      </Group>

      <Group label="More character styles" secondary>
        <Btn label="Underline" tooltip={`Underline (${k("U")})`} pressed={s.underline} onClick={() => editor.chain().focus().toggleUnderline().run()}><u className="tb-glyph">U</u></Btn>
        <Btn label="Strikethrough" tooltip={`Strikethrough (${k(`${shift()}X`)})`} pressed={s.strike} onClick={() => editor.chain().focus().toggleStrike().run()}><s className="tb-glyph">S</s></Btn>
      </Group>

      <Group label="Colour" secondary>
        <ColorMenu editor={editor} kind="text" current={s.color} />
        <ColorMenu editor={editor} kind="highlight" current={s.highlight} />
      </Group>

      <Group label="Alignment" secondary>
        <Btn label="Align left" tooltip={`Align left (${k(`${shift()}L`)})`} pressed={s.align === "left"} onClick={() => editor.chain().focus().setTextAlign("left").run()}><IconAlignLeft /></Btn>
        <Btn label="Align centre" tooltip={`Align centre (${k(`${shift()}E`)})`} pressed={s.align === "center"} onClick={() => editor.chain().focus().setTextAlign("center").run()}><IconAlignCenter /></Btn>
        <Btn label="Align right" tooltip={`Align right (${k(`${shift()}R`)})`} pressed={s.align === "right"} onClick={() => editor.chain().focus().setTextAlign("right").run()}><IconAlignRight /></Btn>
        <Btn label="Justify" tooltip={`Justify (${k(`${shift()}J`)})`} pressed={s.align === "justify"} onClick={() => editor.chain().focus().setTextAlign("justify").run()}><IconAlignJustify /></Btn>
      </Group>

      <Group label="Lists and quote" secondary>
        <Btn label="Bulleted list" tooltip={`Bulleted list (${k(`${shift()}8`)})`} pressed={s.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}><IconBullets /></Btn>
        <Btn label="Numbered list" tooltip={`Numbered list (${k(`${shift()}7`)})`} pressed={s.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()}><IconNumbers /></Btn>
        <Btn label="Quote" tooltip={`Quote (${k(`${shift()}B`)})`} pressed={s.preset === "quote"} onClick={() => applyPreset(editor, "quote")}><span className="tb-glyph tb-glyph--quote" aria-hidden="true">“</span></Btn>
      </Group>

      <Group label="Media">
        <MediaPicker editor={editor} kind="image" label="Photo" accept="image/jpeg,image/png,image/webp,image/avif,image/gif"><IconPhoto /></MediaPicker>
        <MediaPicker editor={editor} kind="video" label="Video" accept="video/mp4,video/webm"><IconVideo /></MediaPicker>
      </Group>

      <div className="tb-group tb-more">
        <Btn label="More tools" tooltip="More formatting tools" expanded={moreOpen} controls={SECONDARY_LABELS.map(secondaryId).join(" ")} onClick={() => setMoreOpen((v) => !v)}>
          <span className="tb-medialabel tb-morelabel" aria-hidden="true">More</span>
        </Btn>
      </div>

      <Group label="Insert and layout" secondary>
        <LinkMenu editor={editor} active={s.link} open={linkOpen} setOpen={setLinkOpen} />
        <Btn label="Increase indent" tooltip="Increase indent (Tab)" onClick={() => editor.chain().focus().indent().run()}><IconIndent /></Btn>
        <Btn label="Decrease indent" tooltip="Decrease indent (Shift+Tab)" disabled={!s.hasIndent} onClick={() => editor.chain().focus().outdent().run()}><IconOutdent /></Btn>
        <LineSpacingMenu editor={editor} current={s.lineHeight} />
        <Btn label="Clear formatting" tooltip="Clear formatting" onClick={() => clearFormatting(editor)}><span className="tb-glyph tb-glyph--clear" aria-hidden="true">T<sub>x</sub></span></Btn>
      </Group>
    </div>
  );
}
