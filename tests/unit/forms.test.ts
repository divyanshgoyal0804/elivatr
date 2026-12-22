import { describe, expect, it, vi } from "vitest";
import { careerSchema, contactSchema, resumeMagicOk, validateResume, RESUME_MAX_BYTES } from "@/lib/forms/schemas";
import { HONEYPOT_FIELD, TOKEN_FIELD, createNonceStore, isHoneypotFilled, makeToken, tokenNonce, verifyToken } from "@/lib/forms/guard";
import { SHARED_BUCKET, rateLimitKey, trustedHops } from "@/lib/forms/ip";
import { createRateLimiter } from "@/lib/forms/ratelimit";
import { handleCareer, handleContact, type FormDeps } from "@/lib/forms/handle";

const SECRET = "s".repeat(32);

describe("schemas", () => {
  const ok = { name: "Asha", phone: "+91 9310 766 684", email: "a@b.co", message: "Hello" };
  it("accepts a minimal valid contact", () => {
    expect(contactSchema.safeParse(ok).success).toBe(true);
  });
  it("requires name, phone, email, message (the live required fields)", () => {
    const r = contactSchema.safeParse({});
    expect(r.success).toBe(false);
    const keys = r.success ? [] : r.error.issues.map((i) => i.path[0]);
    expect(keys).toEqual(expect.arrayContaining(["name", "phone", "email", "message"]));
  });
  it("rejects bad email, junk phone, unknown service", () => {
    expect(contactSchema.safeParse({ ...ok, email: "nope" }).success).toBe(false);
    expect(contactSchema.safeParse({ ...ok, phone: "abc" }).success).toBe(false);
    expect(contactSchema.safeParse({ ...ok, services: ["Hacking"] }).success).toBe(false);
    expect(contactSchema.safeParse({ ...ok, services: ["SEO", "Packaging Design"] }).success).toBe(true);
  });
  it("career requires all four text fields", () => {
    expect(careerSchema.safeParse({ name: "A", email: "a@b.co", phone: "9310766684", jobProfile: "Designer" }).success).toBe(true);
    expect(careerSchema.safeParse({ name: "A", email: "a@b.co", phone: "9310766684" }).success).toBe(false);
  });
});

describe("resume checks", () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
  const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  it("matches magic bytes to extension", () => {
    expect(resumeMagicOk("pdf", pdf)).toBe(true);
    expect(resumeMagicOk("docx", zip)).toBe(true);
    expect(resumeMagicOk("doc", ole)).toBe(true);
    expect(resumeMagicOk("pdf", zip)).toBe(false);
  });
  it("rejects wrong type, spoofed content and >5MB", () => {
    expect(validateResume({ name: "cv.pdf", size: 10 }, pdf)).toBeNull();
    expect(validateResume({ name: "cv.exe", size: 10 }, pdf)).not.toBeNull();
    expect(validateResume({ name: "cv.pdf", size: 10 }, zip)).not.toBeNull();
    expect(validateResume({ name: "cv.pdf", size: RESUME_MAX_BYTES + 1 }, pdf)).not.toBeNull();
  });
});

describe("token / honeypot", () => {
  it("honeypot only trips on non-empty values", () => {
    expect(isHoneypotFilled("")).toBe(false);
    expect(isHoneypotFilled("  ")).toBe(false);
    expect(isHoneypotFilled(null)).toBe(false);
    expect(isHoneypotFilled("x")).toBe(true);
  });
  it("min-time: too fast, ok, expired (2h), tampered", () => {
    const t0 = 1_700_000_000_000;
    // fixed nonce: with a random one, the ".9" tamper below was a no-op whenever the nonce happened to start with 9
    const tok = makeToken(SECRET, "contact", t0, "a".repeat(24));
    expect(verifyToken(SECRET, tok, "contact", t0 + 500)).toBe("too-fast");
    expect(verifyToken(SECRET, tok, "contact", t0 + 10_000)).toBe("ok");
    expect(verifyToken(SECRET, tok, "contact", t0 + 1.9 * 3600_000)).toBe("ok");
    expect(verifyToken(SECRET, tok, "contact", t0 + 2.1 * 3600_000)).toBe("expired");
    expect(verifyToken("o".repeat(32), tok, "contact", t0 + 10_000)).toBe("invalid");
    expect(verifyToken(SECRET, tok.replace(/\.\d/, ".9"), "contact", t0 + 10_000)).toBe("invalid");
    expect(verifyToken(SECRET, undefined, "contact")).toBe("invalid");
  });
  it("tokens are bound to the form kind", () => {
    const t0 = 1_700_000_000_000;
    const tok = makeToken(SECRET, "contact", t0);
    expect(verifyToken(SECRET, tok, "career", t0 + 10_000)).toBe("invalid");
    expect(verifyToken(SECRET, tok.replace(/^contact/, "career"), "career", t0 + 10_000)).toBe("invalid"); // kind is signed
  });
  it("every token carries a fresh random nonce", () => {
    const a = makeToken(SECRET, "contact", 1_700_000_000_000);
    const b = makeToken(SECRET, "contact", 1_700_000_000_000);
    expect(tokenNonce(a)).not.toBe(tokenNonce(b));
    expect(tokenNonce(a)).toMatch(/^[0-9a-f]{24}$/);
  });
  it("a used nonce is rejected until its TTL passes", () => {
    const t0 = 1_700_000_000_000;
    const store = createNonceStore(1000);
    const tok = makeToken(SECRET, "contact", t0);
    expect(verifyToken(SECRET, tok, "contact", t0 + 5000, store)).toBe("ok");
    store.add(tokenNonce(tok)!, t0 + 5000);
    expect(verifyToken(SECRET, tok, "contact", t0 + 5500, store)).toBe("replayed");
    expect(store.has(tokenNonce(tok)!, t0 + 6001)).toBe(false); // TTL elapsed
    expect(store.size()).toBe(0);
  });
});

describe("rate-limit key (ip.ts)", () => {
  const h = { xForwardedFor: "6.6.6.6, 203.0.113.9" };
  it("TRUST_PROXY unset → one shared bucket, spoofed headers ignored", () => {
    expect(rateLimitKey({ trustProxy: undefined, ...h })).toBe(SHARED_BUCKET);
    expect(rateLimitKey({ trustProxy: "", ...h })).toBe(SHARED_BUCKET);
    expect(rateLimitKey({ trustProxy: "0", ...h })).toBe(SHARED_BUCKET);
    expect(rateLimitKey({ trustProxy: "nonsense", ...h })).toBe(SHARED_BUCKET);
  });
  it("TRUST_PROXY=1 uses the rightmost hop, not the client-supplied leftmost", () => {
    expect(rateLimitKey({ trustProxy: "1", ...h })).toBe("203.0.113.9");
    expect(rateLimitKey({ trustProxy: "true", ...h })).toBe("203.0.113.9");
  });
  it("TRUST_PROXY=2 skips one more proxy hop", () => {
    expect(rateLimitKey({ trustProxy: "2", xForwardedFor: "6.6.6.6, 198.51.100.7, 10.0.0.1" })).toBe("198.51.100.7");
  });
  it("never uses x-real-ip (client-settable behind a default proxy); short chain → shared bucket", () => {
    // the function takes no x-real-ip input at all; a short chain falls back to the shared bucket
    expect(rateLimitKey({ trustProxy: "3", xForwardedFor: "1.1.1.1" })).toBe(SHARED_BUCKET);
    expect(rateLimitKey({ trustProxy: "1", xForwardedFor: null })).toBe(SHARED_BUCKET);
    expect(trustedHops("2")).toBe(2);
  });
  it("a spoofed leftmost hop cannot dodge the limiter", () => {
    const l = createRateLimiter({ limit: 2, windowMs: 1000 });
    const hit = (spoof: string) => l.hit(rateLimitKey({ trustProxy: "1", xForwardedFor: `${spoof}, 203.0.113.9` }), 0);
    expect([hit("1.1.1.1"), hit("2.2.2.2"), hit("3.3.3.3")]).toEqual([true, true, false]);
    const shared = (spoof: string) => l.hit(rateLimitKey({ trustProxy: undefined, xForwardedFor: spoof }), 5000);
    expect([shared("a"), shared("b"), shared("c")]).toEqual([true, true, false]);
  });
});

describe("rate limiter", () => {
  it("allows `limit` hits per window then blocks, per key", () => {
    const l = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect([l.hit("a", 0), l.hit("a", 1), l.hit("a", 2)]).toEqual([true, true, false]);
    expect(l.hit("b", 3)).toBe(true);
    expect(l.hit("a", 1001)).toBe(true); // new window
  });
  it("evicts least-recently-used keys past maxKeys", () => {
    const l = createRateLimiter({ limit: 1, windowMs: 1e9, maxKeys: 2 });
    l.hit("a", 0); l.hit("b", 0); l.hit("c", 0);
    expect(l.size()).toBe(2);
    expect(l.hit("a", 1)).toBe(true); // "a" was evicted so it starts fresh
  });
});

function deps(over: Partial<FormDeps> = {}): FormDeps & { sent: ReturnType<typeof vi.fn> } {
  const sent = vi.fn(async () => {});
  const t0 = 1_700_000_000_000;
  return {
    secret: SECRET, to: "sink@example.test", from: "site@example.test", send: sent,
    limiter: createRateLimiter({ limit: 5, windowMs: 60_000 }), ip: "1.2.3.4", kind: "contact", nonces: createNonceStore(), now: t0 + 10_000, sent, ...over,
  };
}
const tokenAt = makeToken(SECRET, "contact", 1_700_000_000_000);
const careerTokenAt = makeToken(SECRET, "career", 1_700_000_000_000);
function contactForm(extra: Record<string, string> = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ name: "Asha", phone: "9310766684", email: "a@b.co", message: "Hi there", [TOKEN_FIELD]: tokenAt, ...extra })) fd.set(k, v);
  fd.append("services", "SEO");
  return fd;
}

describe("handleContact", () => {
  it("sends exactly one mail to the configured recipient with the field values", async () => {
    const d = deps();
    const r = await handleContact(contactForm(), d);
    expect(r.status).toBe("success");
    expect(d.sent).toHaveBeenCalledTimes(1);
    const mail = d.sent.mock.calls[0]![0];
    expect(mail.to).toBe("sink@example.test");
    expect(mail.text).toContain("Asha");
    expect(mail.text).toContain("SEO");
    expect(mail.replyTo).toBe("a@b.co");
  });
  it("honeypot: neutral success, nothing sent", async () => {
    const d = deps();
    const r = await handleContact(contactForm({ [HONEYPOT_FIELD]: "http://spam" }), d);
    expect(r.status).toBe("success");
    expect(d.sent).not.toHaveBeenCalled();
  });
  it("too-fast submit is rejected", async () => {
    const d = deps({ now: 1_700_000_000_000 + 500 });
    const r = await handleContact(contactForm(), d);
    expect(r.status).toBe("error");
    expect(d.sent).not.toHaveBeenCalled();
  });
  it("rate limit blocks the 6th request from an IP", async () => {
    const d = deps();
    const fresh = () => contactForm({ [TOKEN_FIELD]: makeToken(SECRET, "contact", 1_700_000_000_000) }); // tokens are single-use
    for (let i = 0; i < 5; i++) await handleContact(fresh(), d);
    const r = await handleContact(fresh(), d);
    expect(r.status).toBe("error");
    expect(d.sent).toHaveBeenCalledTimes(5);
  });
  it("unset recipient → honest failure, no send", async () => {
    const d = deps({ to: undefined });
    const r = await handleContact(contactForm(), d);
    expect(r.status).toBe("error");
    expect(r.message).toMatch(/not available/i);
    expect(d.sent).not.toHaveBeenCalled();
  });
  it("transport failure → failure state with values kept", async () => {
    const d = deps({ send: async () => { throw new Error("smtp down"); } });
    const r = await handleContact(contactForm(), d);
    expect(r.status).toBe("error");
    expect(r.values?.name).toBe("Asha");
  });
  it("validation errors are per field", async () => {
    const r = await handleContact(contactForm({ email: "bad" }), deps());
    expect(r.fieldErrors).toHaveProperty("email");
  });
});

describe("handleContact token rules", () => {
  it("a successful submission cannot be replayed with the same token", async () => {
    const d = deps();
    expect((await handleContact(contactForm(), d)).status).toBe("success");
    const again = await handleContact(contactForm(), d);
    expect(again.status).toBe("error");
    expect(again.message).toMatch(/expired/i);
    expect(d.sent).toHaveBeenCalledTimes(1);
  });
  it("junk POSTs without a valid token do not consume the rate limit", async () => {
    const d = deps();
    for (let i = 0; i < 20; i++) await handleContact(contactForm({ [TOKEN_FIELD]: "garbage" }), d);
    expect(d.limiter.size()).toBe(0);
    const ok = await handleContact(contactForm(), d);
    expect(ok.status).toBe("success");
  });
  it("concurrent submissions of the same token send only once", async () => {
    let release!: () => void;
    const gateP = new Promise<void>((r) => (release = r));
    const d = deps({ send: vi.fn(async () => gateP) });
    const first = handleContact(contactForm(), d);
    const second = handleContact(contactForm(), d);
    release();
    const [a, b] = await Promise.all([first, second]);
    expect([a.status, b.status].sort()).toEqual(["error", "success"]);
    expect(d.send).toHaveBeenCalledTimes(1);
  });
  it("a failed send releases the nonce so the person can retry with the same token", async () => {
    let fail = true;
    const d = deps({ send: vi.fn(async () => { if (fail) throw new Error("smtp"); }) });
    expect((await handleContact(contactForm(), d)).status).toBe("error");
    fail = false;
    expect((await handleContact(contactForm(), d)).status).toBe("success");
    expect(d.send).toHaveBeenCalledTimes(2);
  });
  it("a validation error does not burn the token; success returns a fresh one", async () => {
    const d = deps();
    const bad = await handleContact(contactForm({ email: "bad" }), d);
    expect(bad.status).toBe("error");
    expect(bad.token).toBe(tokenAt);
    const ok = await handleContact(contactForm(), d);
    expect(ok.status).toBe("success");
    expect(ok.token).toBeTruthy();
    expect(ok.token).not.toBe(tokenAt);
  });
  it("a career token is not accepted by the contact form", async () => {
    const d = deps();
    const r = await handleContact(contactForm({ [TOKEN_FIELD]: careerTokenAt }), d);
    expect(r.status).toBe("error");
    expect(d.sent).not.toHaveBeenCalled();
  });
  it("a token older than 2h is rejected", async () => {
    const d = deps({ now: 1_700_000_000_000 + 3 * 3600_000 });
    expect((await handleContact(contactForm(), d)).status).toBe("error");
    expect(d.sent).not.toHaveBeenCalled();
  });
});

describe("handleCareer", () => {
  const form = (file?: File, extra: Record<string, string> = {}) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ name: "Ravi", email: "r@b.co", phone: "9310766684", jobProfile: "Designer", [TOKEN_FIELD]: careerTokenAt, ...extra })) fd.set(k, v);
    if (file) fd.set("resume", file);
    return fd;
  };
  it("attaches a valid PDF to the mail", async () => {
    const d = deps({ to: "hr@example.test", kind: "career" });
    const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2])], "cv.pdf", { type: "application/pdf" });
    const r = await handleCareer(form(pdf), d);
    expect(r.status).toBe("success");
    const mail = d.sent.mock.calls[0]![0];
    expect(mail.attachments?.[0]?.filename).toBe("cv.pdf");
  });
  it("rejects a spoofed file and sends nothing", async () => {
    const d = deps({ to: "hr@example.test", kind: "career" });
    const r = await handleCareer(form(new File([new Uint8Array([1, 2, 3, 4])], "cv.pdf")), d);
    expect(r.status).toBe("error");
    expect(r.fieldErrors).toHaveProperty("resume");
    expect(d.sent).not.toHaveBeenCalled();
  });
  it("CAREER_TO unset → honest failure (no fallback to the contact recipient)", async () => {
    const d = deps({ to: undefined, kind: "career" });
    const r = await handleCareer(form(), d);
    expect(r.status).toBe("error");
    expect(d.sent).not.toHaveBeenCalled();
  });
});
