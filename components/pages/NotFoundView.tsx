import Image from "next/image";
import Link from "next/link";
import "./pages.css";

/**
 * No 404 copy exists in the source snapshot, so no copy is invented: a composed lime page. Two giant icon links (home, work)
 * and one real Elivatr artwork. Accessible names reuse existing site labels.
 */
export function NotFoundView() {
  return (
    <main id="main" tabIndex={-1} className="pg pg-under pg-404 on-lime">
      <div className="pg-404__routes">
        <Link href="/" className="pg-404__home" aria-label="Back to the homepage">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M6 22L24 7l18 15M11 19v21h26V19M20 40V28h8v12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
          </svg>
        </Link>
        <Link href="/work/" className="pg-404__work" aria-label="Work">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 12h16M13 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.25" />
          </svg>
        </Link>
      </div>
      <div className="pg-404__art" data-plate>
        <Image src="/media/source/2025-08-Saldah-AD-3.webp" alt="" fill priority sizes="(min-width: 900px) 55vw, 100vw" />
      </div>
    </main>
  );
}
