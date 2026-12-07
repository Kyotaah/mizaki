import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const files = [
  new URL("../../src/components/ServerSettings.tsx", import.meta.url),
  new URL("../../src/pages/ServerView.tsx", import.meta.url),
];

describe("MIZAKI interaction surfaces", () => {
  it("does not use browser-native confirmation or prompt dialogs in server/chat flows", () => {
    const source = files.map((url) => readFileSync(url, "utf8")).join("\n");
    assert.doesNotMatch(source, /window\.(?:confirm|prompt|alert)\s*\(/);
  });

  it("does not use the browser-native select popup for server role assignment", () => {
    const source = readFileSync(files[1], "utf8");
    assert.doesNotMatch(source, /<select\b/);
    assert.match(source, /<MenuSelect\b/);
  });
});
