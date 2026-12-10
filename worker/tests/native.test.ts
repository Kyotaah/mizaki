import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  describeNativeState, getNativeBridge, isNativeApp, luminance, parseCssColor, parseNativeInfo, toHex,
} from "../../src/lib/native.ts";

describe("native app bridge", () => {
  it("is absent in a normal browser or server context", () => {
    assert.equal(getNativeBridge(), null);
    assert.equal(isNativeApp(), false);
  });

  it("parses the app's status JSON and ignores bad data", () => {
    const info = parseNativeInfo(JSON.stringify({
      version: "1.0.0", linked: true, monitoring: true, mochyInstalled: true, listenerAccess: false,
      notificationsAllowed: true, connection: "Connected", playback: "Playing", title: "Song", artist: "Band",
      source: "media-browser", publishStatus: "ok",
    }));
    assert.equal(info?.linked, true);
    assert.equal(info?.source, "media-browser");
    assert.equal(info?.title, "Song");
    assert.equal(parseNativeInfo("not json"), null);
    assert.equal(parseNativeInfo(null), null);
    assert.equal(parseNativeInfo(JSON.stringify({ source: "x", linked: "yes" }))?.source, "none");
    assert.equal(parseNativeInfo(JSON.stringify({ linked: "yes" }))?.linked, false);
  });

  it("caps text so a misbehaving shell cannot flood the page", () => {
    const info = parseNativeInfo({ title: "a".repeat(5000), version: "v".repeat(100) });
    assert.equal(info?.title.length, 200);
    assert.equal(info?.version.length, 24);
  });

  it("describes what the phone is doing in plain words", () => {
    const base = parseNativeInfo({})!;
    assert.match(describeNativeState(base), /Not linked/);
    assert.match(describeNativeState({ ...base, linked: true }), /background listening is off/);
    assert.match(describeNativeState({ ...base, linked: true, monitoring: true }), /not found/);
    assert.equal(
      describeNativeState({ ...base, linked: true, monitoring: true, mochyInstalled: true, playback: "Playing", title: "Song", artist: "Band" }),
      "Playing: Song by Band",
    );
  });

  it("reads theme colours and picks readable status bar icons", () => {
    assert.deepEqual(parseCssColor("#0a0a0c"), [10, 10, 12]);
    assert.deepEqual(parseCssColor("rgb(242, 242, 247)"), [242, 242, 247]);
    assert.deepEqual(parseCssColor("rgba(0, 0, 0, 0.5)"), [0, 0, 0]);
    assert.equal(parseCssColor("rgb(300, 0, 0)"), null);
    assert.equal(parseCssColor("tomato"), null);
    assert.equal(toHex([10, 10, 12]), "#0a0a0c");
    assert.ok(luminance([10, 10, 12]) < 0.4);
    assert.ok(luminance([242, 242, 247]) > 0.4);
  });
});
