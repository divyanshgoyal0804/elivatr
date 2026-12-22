"use client";

import { useEffect, useId, useRef, useState } from "react";
import { deriveSlug, LIMITS } from "@/lib/posts/derive";
import type { PostSettings, SettingsErrors, TaxonomyDto } from "@/lib/posts/settings-types";
import { uploadMedia } from "@/lib/storage/upload-client";

interface Props {
  settings: PostSettings;
  errors: SettingsErrors;
  onChange: (patch: Partial<PostSettings>) => void;
  title: string;
  derivedExcerpt: string;
  adminName: string;
  status: "draft" | "published" | "trashed";
  isLive: boolean;
}

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="sp-field">
      <label className="sp-label" htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <p className="sp-error" role="alert">{error}</p> : hint ? <p className="sp-hint">{hint}</p> : null}
    </div>
  );
}

function ImagePicker({ label, mediaId, onPick, testId }: { label: string; mediaId: string | null; onPick: (id: string | null) => void; testId: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  async function choose(file: File | undefined) {
    if (!file) return;
    setErr(null);
    setBusy("Uploading…");
    try {
      const m = await uploadMedia(file, { kind: "image", onProgress: (p) => setBusy(`Uploading ${Math.round(p.fraction * 100)}%`) });
      onPick(m.id);
    } catch (e) {
      setErr((e as Error).message || "Upload failed.");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div className="sp-image">
      {mediaId ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/media/${mediaId}/w480/`} alt={`${label} preview`} className="sp-image__thumb" />
      ) : null}
      <div className="sp-image__row">
        <button type="button" className="ed-btn" disabled={!!busy} onClick={() => input.current?.click()}>{busy ?? (mediaId ? "Replace" : "Upload image")}</button>
        {mediaId && !busy ? <button type="button" className="ed-btn" onClick={() => onPick(null)}>Remove</button> : null}
      </div>
      <input ref={input} data-testid={testId} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" hidden onChange={(e) => void choose(e.target.files?.[0])} />
      {err ? <p className="sp-error" role="alert">{err}</p> : null}
    </div>
  );
}

export function SettingsPanel({ settings, errors, onChange, title, derivedExcerpt, adminName, status, isLive }: Props) {
  const id = useId();
  const [tax, setTax] = useState<TaxonomyDto | null>(null);
  const [newCat, setNewCat] = useState<string | null>(null);
  const [catErr, setCatErr] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState("");

  useEffect(() => {
    let live = true;
    void fetch("/api/admin/taxonomy/", { credentials: "same-origin" })
      .then((r) => (r.ok ? (r.json() as Promise<TaxonomyDto>) : null))
      .then((t) => { if (live && t) setTax(t); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);

  async function addCategory() {
    const name = (newCat ?? "").trim();
    if (!name) return;
    setCatErr(null);
    const r = await fetch("/api/admin/taxonomy/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }), credentials: "same-origin" });
    if (!r.ok) { setCatErr("Could not create that category."); return; }
    const c = (await r.json()) as { id: string; slug: string; name: string };
    setTax((t) => (t ? { ...t, categories: t.categories.some((x) => x.id === c.id) ? t.categories : [...t.categories, c].sort((a, b) => a.name.localeCompare(b.name)) } : t));
    onChange({ categoryId: c.id });
    setNewCat(null);
  }

  const addTag = (raw: string) => {
    const names = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    const next = [...settings.tags];
    for (const n of names) if (!next.some((t) => t.toLowerCase() === n.toLowerCase())) next.push(n);
    onChange({ tags: next });
    setTagDraft("");
  };

  const slugPlaceholder = deriveSlug(title) || "created-from-the-title";
  const excerptPlaceholder = derivedExcerpt || "The first words of your article";
  const f = (k: string) => `${id}-${k}`;

  return (
    <div className="sp" data-testid="settings-panel">
      <Field label="Cover image" error={errors.coverMediaId}>
        <ImagePicker label="Cover" mediaId={settings.coverMediaId} onPick={(coverMediaId) => onChange({ coverMediaId })} testId="cover-input" />
        {settings.coverMediaId ? (
          <>
            <label className="sp-label sp-label--sub" htmlFor={f("cover-alt")}>Cover alt text</label>
            <input id={f("cover-alt")} className="sp-input" value={settings.coverAlt} maxLength={LIMITS.alt} onChange={(e) => onChange({ coverAlt: e.target.value })} placeholder="Describe the image for screen readers" />
          </>
        ) : null}
      </Field>

      <Field label="Author" htmlFor={f("author")} hint="Shown as the byline.">
        <input id={f("author")} className="sp-input" list={f("authors")} value={settings.authorName} placeholder={adminName} onChange={(e) => onChange({ authorName: e.target.value })} maxLength={120} />
        <datalist id={f("authors")}>{tax?.authors.map((a) => <option key={a.slug} value={a.name} />)}</datalist>
      </Field>

      <Field label="Category" htmlFor={f("category")} error={errors.categoryId ?? catErr ?? undefined}>
        {newCat === null ? (
          <select id={f("category")} className="sp-input" value={settings.categoryId ?? ""} onChange={(e) => (e.target.value === "__new" ? setNewCat("") : onChange({ categoryId: e.target.value || null }))}>
            <option value="">No category</option>
            {tax?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="__new">New category…</option>
          </select>
        ) : (
          <div className="sp-inline">
            <input id={f("category")} className="sp-input" autoFocus value={newCat} placeholder="Category name" maxLength={80} onChange={(e) => setNewCat(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addCategory(); } if (e.key === "Escape") setNewCat(null); }} />
            <button type="button" className="ed-btn" onClick={() => void addCategory()}>Add</button>
            <button type="button" className="ed-btn" onClick={() => setNewCat(null)}>Cancel</button>
          </div>
        )}
      </Field>

      <Field label="Tags" htmlFor={f("tags")} hint="Press Enter or comma to add.">
        <div className="sp-chips">
          {settings.tags.map((t) => (
            <span key={t} className="mt-chip">{t}<button type="button" aria-label={`Remove tag ${t}`} onClick={() => onChange({ tags: settings.tags.filter((x) => x !== t) })}>×</button></span>
          ))}
        </div>
        <input id={f("tags")} className="sp-input" list={f("taglist")} value={tagDraft} placeholder="Add a tag" maxLength={60} onChange={(e) => (e.target.value.includes(",") ? addTag(e.target.value) : setTagDraft(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(tagDraft); } }} onBlur={() => addTag(tagDraft)} />
        <datalist id={f("taglist")}>{tax?.tags.map((t) => <option key={t.slug} value={t.name} />)}</datalist>
      </Field>

      <Field label="Publish date" htmlFor={f("date")} hint={status === "published" ? "Takes effect when you press Update." : "Leave empty to use the moment you publish."}>
        <div className="sp-inline">
          <input id={f("date")} type="datetime-local" className="sp-input" value={toLocalInput(settings.publishedAt)} onChange={(e) => onChange({ publishedAt: e.target.value ? new Date(e.target.value).toISOString() : null })} />
          {settings.publishedAt ? <button type="button" className="ed-btn" onClick={() => onChange({ publishedAt: null })}>Clear</button> : null}
        </div>
      </Field>

      <Field label="Excerpt" htmlFor={f("excerpt")} error={errors.excerpt} hint={`${settings.excerpt.length}/${LIMITS.excerpt}. Leave empty to use the opening of the article.`}>
        <textarea id={f("excerpt")} className="sp-input" rows={3} value={settings.excerpt} placeholder={excerptPlaceholder} onChange={(e) => onChange({ excerpt: e.target.value })} />
      </Field>

      <Field label="Address (slug)" htmlFor={f("slug")} error={errors.slug} hint={isLive ? "Changing the address of a published post adds a permanent redirect from the old one when you press Update." : "Lowercase letters, numbers and hyphens."}>
        <input id={f("slug")} className="sp-input" value={settings.slug} placeholder={slugPlaceholder} maxLength={LIMITS.slug} spellCheck={false} onChange={(e) => onChange({ slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })} />
      </Field>

      <details className="sp-seo" open>
        <summary>Search & sharing</summary>
        <Field label="SEO title" htmlFor={f("seot")} error={errors.seoTitle} hint={`${settings.seoTitle.length}/${LIMITS.seoTitle}`}>
          <input id={f("seot")} className="sp-input" value={settings.seoTitle} placeholder={title || "Same as the title"} onChange={(e) => onChange({ seoTitle: e.target.value })} />
        </Field>
        <Field label="SEO description" htmlFor={f("seod")} error={errors.seoDescription} hint={`${settings.seoDescription.length}/${LIMITS.seoDescription}`}>
          <textarea id={f("seod")} className="sp-input" rows={3} value={settings.seoDescription} placeholder={settings.excerpt || excerptPlaceholder} onChange={(e) => onChange({ seoDescription: e.target.value })} />
        </Field>
        <Field label="Canonical URL" htmlFor={f("canon")} error={errors.canonical} hint="Only if this article was first published elsewhere. Must start with https://">
          <input id={f("canon")} type="url" className="sp-input" value={settings.canonical} placeholder="https://" onChange={(e) => onChange({ canonical: e.target.value })} />
        </Field>
        <Field label="Social image (OG)" error={errors.ogImageMediaId} hint="Defaults to the cover image.">
          <ImagePicker label="Social image" mediaId={settings.ogImageMediaId} onPick={(ogImageMediaId) => onChange({ ogImageMediaId })} testId="og-input" />
        </Field>
      </details>
    </div>
  );
}
