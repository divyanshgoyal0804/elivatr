import { describe, expect, it } from "vitest";
import { isTestDatabase } from "@/lib/auth/auth";

describe("isTestDatabase (gate for disabling the auth rate limiter in e2e)", () => {
  it("accepts the e2e database and isolated lowercase-alphanumeric variants", () => {
    for (const n of ["elivatr_test", "elivatr_test_w2", "elivatr_test_run7x"]) {
      expect(isTestDatabase(`postgres://elivatr:elivatr@localhost:5433/${n}`)).toBe(true);
    }
  });
  it("never matches a production-looking URL", () => {
    for (const u of [
      "postgres://app:secret@db.internal:5432/elivatr",
      "postgres://app:secret@prod.example.com:5432/elivatr_prod",
      "postgres://app:secret@prod.example.com/elivatr_test_prod-x",
      "postgres://app:secret@prod.example.com/elivatr_test_Prod",
      "postgres://app:secret@prod.example.com/elivatr_test_",
      "postgres://app:secret@prod.example.com/elivatr_test_a_b",
      "postgres://app:secret@prod.example.com/x/elivatr_test",
      "postgres://app:secret@elivatr_test.example.com/elivatr",
      "postgres://app:secret@prod.example.com/elivatr?x=/elivatr_test",
      "not a url",
      "",
      undefined,
    ]) {
      expect(isTestDatabase(u), String(u)).toBe(false);
    }
  });
});
