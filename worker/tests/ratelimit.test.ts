import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { checkRateLimit, resetRateLimits, ruleFor } from "../lib/ratelimit.ts";

describe("checkRateLimit", () => {
  beforeEach(() => resetRateLimits());

  it("allows up to the limit and then blocks with a retry time", () => {
    const now = 1_000_000;
    for (let i = 0; i < 3; i += 1) {
      assert.equal(checkRateLimit("k", 3, 60, now).allowed, true);
    }
    const blocked = checkRateLimit("k", 3, 60, now + 1000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterSeconds, 59);
  });

  it("starts a new window after it expires", () => {
    const now = 5_000_000;
    checkRateLimit("k", 1, 10, now);
    assert.equal(checkRateLimit("k", 1, 10, now + 1).allowed, false);
    assert.equal(checkRateLimit("k", 1, 10, now + 10_001).allowed, true);
  });

  it("tracks clients independently", () => {
    const now = 9_000_000;
    checkRateLimit("a", 1, 60, now);
    assert.equal(checkRateLimit("a", 1, 60, now).allowed, false);
    assert.equal(checkRateLimit("b", 1, 60, now).allowed, true);
  });
});

describe("ruleFor", () => {
  it("applies the strictest rules to verification and badge checks", () => {
    assert.equal(ruleFor("/api/roblox/verification/start").bucket, "verify");
    assert.equal(ruleFor("/api/achievements/check").bucket, "check");
    assert.equal(ruleFor("/api/roblox/user").bucket, "roblox");
    assert.equal(ruleFor("/api/roblox/showcase/refresh").bucket, "showcase");
    assert.equal(ruleFor("/api/admin/members").bucket, "admin");
    assert.equal(ruleFor("/api/anything").bucket, "api");
  });
});
