import Link from "next/link";
import "./pages.css";

/** No 404 copy exists in the source snapshot, so no copy is invented: an icon and a link home. */
export function NotFoundView() {
  return (
    <main id="main" tabIndex={-1} className="pg pg-404">
      <Link href="/" className="pg-404__home" aria-label="Back to the homepage">
        <svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">
          <path d="M6 22L24 7l18 15M11 19v21h26V19M20 40V28h8v12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      </Link>
    </main>
  );
}
