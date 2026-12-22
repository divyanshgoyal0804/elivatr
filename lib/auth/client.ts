"use client";
import { createAuthClient } from "better-auth/react";

/** The site uses trailingSlash: true, so API calls must carry the trailing slash (a 308 would drop the POST). */
export const authClient = createAuthClient({
  fetchOptions: {
    customFetchImpl: (input, init) => {
      const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url, window.location.origin);
      if (!u.pathname.endsWith("/")) u.pathname += "/";
      return fetch(u, init);
    },
  },
});
