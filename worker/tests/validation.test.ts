import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  VERIFICATION_CODE_REGEX,
  sanitizeSearchTerm,
  validAchievementInput,
  validUsername,
} from "../lib/validation.ts";

describe("validUsername", () => {
  it("accepts 3-20 letters, numbers and underscores", () => {
    assert.equal(validUsername("Builderman"), true);
    assert.equal(validUsername("a_b"), true);
  });

  it("rejects short, long and unsafe names", () => {
    assert.equal(validUsername("ab"), false);
    assert.equal(validUsername("a".repeat(21)), false);
    assert.equal(validUsername("bad name"), false);
    assert.equal(validUsername("x;drop"), false);
    assert.equal(validUsername(42), false);
  });
});

describe("sanitizeSearchTerm", () => {
  it("removes PostgREST filter syntax", () => {
    assert.equal(sanitizeSearchTerm("a),b.eq.1,(c"), "abeq1c");
    assert.equal(sanitizeSearchTerm("%*_wild*%"), "_wild");
  });

  it("collapses whitespace and caps length", () => {
    assert.equal(sanitizeSearchTerm("  two   words "), "two words");
    assert.equal(sanitizeSearchTerm("x".repeat(100)).length, 40);
  });
});

describe("verification codes", () => {
  it("only accepts the format the Worker issues", () => {
    assert.equal(VERIFICATION_CODE_REGEX.test("MIZAKI-0123456789AB"), true);
    assert.equal(VERIFICATION_CODE_REGEX.test(""), false);
    assert.equal(VERIFICATION_CODE_REGEX.test("a"), false);
    assert.equal(VERIFICATION_CODE_REGEX.test("MIZAKI-0123456789ab"), false);
  });
});

describe("validAchievementInput", () => {
  const valid = {
    slug: "first-badge",
    name: "First Badge",
    requirement_type: "roblox_badge_count",
    requirement_value: { count: 10 },
    award_mode: "automatic",
  };

  it("accepts a complete automatic badge-count achievement", () => {
    const result = validAchievementInput(valid);
    assert.equal(result.error, undefined);
    assert.equal(result.data?.slug, "first-badge");
    assert.equal(result.data?.is_active, true);
    assert.equal(result.data?.category, "Community");
  });

  it("rejects bad slugs", () => {
    assert.match(validAchievementInput({ ...valid, slug: "Bad Slug" }).error ?? "", /Slug/);
  });

  it("requires a positive whole-number count for badge milestones", () => {
    assert.match(
      validAchievementInput({ ...valid, requirement_value: { count: 0 } }).error ?? "",
      /positive whole-number/
    );
    assert.match(
      validAchievementInput({ ...valid, requirement_value: { count: 1.5 } }).error ?? "",
      /positive whole-number/
    );
  });

  it("keeps manual and automatic award modes consistent", () => {
    assert.match(
      validAchievementInput({ ...valid, requirement_type: "manual", requirement_value: {}, award_mode: "automatic" })
        .error ?? "",
      /Manual requirements/
    );
    assert.match(
      validAchievementInput({ ...valid, award_mode: "manual" }).error ?? "",
      /automatic award mode/
    );
  });

  it("requires requirement_type and award_mode to change together when patching", () => {
    assert.match(
      validAchievementInput({ requirement_type: "roblox_linked" }, true).error ?? "",
      /both fields/
    );
  });

  it("allows partial updates", () => {
    const result = validAchievementInput({ name: "  Renamed  " }, true);
    assert.deepEqual(result.data, { name: "Renamed" });
  });

  it("rejects non-object input", () => {
    assert.ok(validAchievementInput(null).error);
    assert.ok(validAchievementInput([]).error);
  });
});
