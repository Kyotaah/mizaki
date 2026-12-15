import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleDevBot, verifyDiscordRequest } from "../routes/devbot.ts";

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, "0")).join("");
}

describe("MIZAKI Discord DevBot", () => {
  it("rejects non-POST methods", async () => {
    const response = await handleDevBot(new Request("https://mizaki.example/api/devbot/interactions"), {});
    assert.equal(response.status, 405);
  });

  it("does not accept interactions until the Discord public key is configured", async () => {
    const response = await handleDevBot(new Request("https://mizaki.example/api/devbot/interactions", { method: "POST", body: "{}" }), {});
    assert.equal(response.status, 503);
  });

  it("verifies Discord Ed25519 signatures and answers the ping", async () => {
    const keys = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    const publicKey = hex(await crypto.subtle.exportKey("raw", keys.publicKey));
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ type: 1 });
    const signature = hex(await crypto.subtle.sign("Ed25519", keys.privateKey, new TextEncoder().encode(timestamp + body)));

    assert.equal(await verifyDiscordRequest(body, signature, timestamp, publicKey), true);

    const response = await handleDevBot(new Request("https://mizaki.example/api/devbot/interactions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-signature-ed25519": signature, "x-signature-timestamp": timestamp },
      body,
    }), { DISCORD_APP_PUBLIC_KEY: publicKey });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { type: 1 });
  });

  it("rejects modified payloads and stale timestamps", async () => {
    const keys = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
    const publicKey = hex(await crypto.subtle.exportKey("raw", keys.publicKey));
    const timestamp = String(Math.floor(Date.now() / 1000));
    const original = JSON.stringify({ type: 1 });
    const signature = hex(await crypto.subtle.sign("Ed25519", keys.privateKey, new TextEncoder().encode(timestamp + original)));

    assert.equal(await verifyDiscordRequest(original + " ", signature, timestamp, publicKey), false);
    assert.equal(await verifyDiscordRequest(original, signature, String(Number(timestamp) - 600), publicKey), false);
  });

  it("rejects malformed signature headers", async () => {
    assert.equal(await verifyDiscordRequest("{}", "not-hex", "1234567890", "bad-key"), false);
  });
});
