import fs from "node:fs";
import path from "node:path";
import { DIRS, FILES } from "./config";
import type { PageCaptures } from "./manifest";
import type { ManifestBlock } from "./types";
import { writeJson } from "./util";

export interface ContactDestination {
  type: "email-link" | "tel-link" | "whatsapp" | "booking" | "form-action" | "social" | "visible-email" | "visible-phone" | "address";
  value: string;
  shownAs?: string;
  pages: string[];
  blockIds: string[];
  flags: string[];
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /\+?\d[\d ()-]{8,}\d/g;
const digits = (s: string) => s.replace(/\D/g, "");

export function scanContacts(pages: PageCaptures[], blocks: ManifestBlock[]) {
  const map = new Map<string, ContactDestination>();
  const add = (type: ContactDestination["type"], value: string, page: string, id?: string, shownAs?: string, flags: string[] = []) => {
    const k = `${type}|${value}|${shownAs ?? ""}`;
    let d = map.get(k);
    if (!d) {
      d = { type, value, shownAs, pages: [], blockIds: [], flags: [] };
      map.set(k, d);
    }
    if (!d.pages.includes(page)) d.pages.push(page);
    if (id && d.blockIds.length < 12 && !d.blockIds.includes(id)) d.blockIds.push(id);
    for (const f of flags) if (!d.flags.includes(f)) d.flags.push(f);
  };
  for (const b of blocks) {
    const slug = b.id.split(".")[0]!;
    if (b.href) {
      const h = b.href;
      if (/^mailto:/i.test(h)) add("email-link", h.replace(/^mailto:/i, ""), slug, b.id, b.text);
      else if (/^tel:/i.test(h)) add("tel-link", h.replace(/^tel:/i, ""), slug, b.id, b.text);
      else if (/^https?:\/\/(wa\.me|api\.whatsapp\.com|web\.whatsapp\.com|chat\.whatsapp\.com)/i.test(h)) add("whatsapp", h, slug, b.id, b.text);
      else if (/calendly|cal\.com|savvycal|tidycal/i.test(h)) add("booking", h, slug, b.id, b.text);
      else if (/instagram|linkedin|facebook|behance|twitter|x\.com|youtube|dribbble/i.test(h)) add("social", h, slug, b.id, b.text || b.ariaLabel);
    }
    if (b.media) continue;
    if (b.role === "meta") continue;
    for (const m of b.text.match(EMAIL) ?? []) add("visible-email", m, slug, b.id);
    for (const m of b.text.match(PHONE) ?? []) add("visible-phone", m, slug, b.id);
    if (/Sector 63|Noida 2013/i.test(b.text)) add("address", b.text, slug, b.id);
  }
  for (const p of pages) {
    for (const cap of [p.desktop, p.phone]) {
      for (const f of cap?.forms ?? []) {
        add("form-action", `${(f.method ?? "GET").toUpperCase()} ${f.actionAbs}`, p.slug, undefined, f.id ? `#${f.id}` : f.classes.slice(0, 60));
      }
    }
  }
  // WhatsApp click-to-chat number lives in a JS variable of the Click to Chat plugin (not in any anchor)
  const homeHtml = path.join(DIRS.snapshot, "home", "page.html");
  if (fs.existsSync(homeHtml)) {
    const html = fs.readFileSync(homeHtml, "utf8");
    const m = /ht_ctc_chat_var\s*=\s*(\{[^;]*?\})\s*;/.exec(html);
    const num = /"number":"(\d+)"/.exec(m?.[1] ?? html)?.[1];
    if (num) add("whatsapp", `https://wa.me/${num}`, "home", undefined, `Click to Chat plugin variable ht_ctc_chat_var.number=${num}`);
  }
  const dests = [...map.values()];
  const flags: string[] = [];
  /** Record a flag globally and on every destination it concerns, so each entry carries its own flags. */
  const flag = (msg: string, ...on: ContactDestination[]) => { flags.push(msg); for (const d of on) if (!d.flags.includes(msg)) d.flags.push(msg); };
  const visibleEmails = new Set(dests.filter((d) => d.type === "visible-email").map((d) => d.value.toLowerCase()));
  const visiblePhones = new Map<string, string[]>();
  for (const d of dests.filter((x) => x.type === "visible-phone")) {
    const k = digits(d.value);
    visiblePhones.set(k, [...(visiblePhones.get(k) ?? []), d.value]);
  }
  if (visibleEmails.size > 1) flag(`conflict: ${visibleEmails.size} distinct visible email addresses: ${[...visibleEmails].join(", ")}`, ...dests.filter((d) => d.type === "visible-email"));
  for (const d of dests.filter((x) => x.type === "email-link")) {
    const e = d.value.toLowerCase();
    if (!visibleEmails.has(e)) flag(`conflict: mailto link ${e} is not any visible email address (${[...visibleEmails].join(", ")})`, d);
    if (/loremips|example\.|lorem/i.test(e)) flag(`suspicious: mailto link ${e} looks like theme placeholder data`, d);
  }
  for (const d of dests.filter((x) => x.type === "tel-link")) {
    const v = digits(d.value);
    if (!visiblePhones.has(v)) flag(`conflict: tel link ${d.value} (shown as "${d.shownAs}") does not match any visible phone (${[...visiblePhones.keys()].join(", ")})`, d);
    if (/^1?8884567890$/.test(v)) flag(`suspicious: tel link ${d.value} looks like theme placeholder data`, d);
  }
  for (const d of dests.filter((x) => x.type === "whatsapp")) {
    const v = digits(d.value);
    if (!visiblePhones.has(v)) flag(`check: WhatsApp number ${v} vs visible phones ${[...visiblePhones.keys()].join(", ")}`, d);
  }
  const phoneVariants = [...visiblePhones.entries()];
  if (phoneVariants.length > 1) flag(`conflict: ${phoneVariants.length} distinct visible phone numbers: ${phoneVariants.map(([k, v]) => `${k} (${v.join(" / ")})`).join("; ")}`, ...dests.filter((d) => d.type === "visible-phone"));
  const out = { destinations: dests, flags };
  writeJson(FILES.contacts, out);
  return out;
}
