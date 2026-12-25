// The way back from Google and Apple: node tests/social.mjs
import assert from "node:assert/strict"; import { readReturn } from "../lib/social-return.ts";
assert.equal(readReturn(""), null); assert.equal(readReturn("?mode=login"), null); assert.equal(readReturn("?social=evil&code=1"), null); assert.equal(readReturn("?social=google"), null);
assert.deepEqual(readReturn("?social=google&code=abc"), { provider: "google", code: "abc" });
for (const c of ["identity_already_exists", "email_exists"]) assert.deepEqual(readReturn(`?social=apple&error=server_error&error_code=${c}`), { provider: "apple", existing: true });
assert.ok(readReturn("?social=google&again=1&error=server_error&error_code=identity_already_exists").error, "asks once more, never in circles");
assert.match(readReturn("?social=google#error=access_denied&error_code=access_denied").error, /ما اكتمل/); assert.match(readReturn("?social=google&error=server_error&error_code=unexpected_failure").error, /ما قدرنا/);
console.log("all good");
