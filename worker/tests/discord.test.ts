import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  activeTypers, announcedStatus, applyMention, describeAudit, formatSeconds, highlightParts,
  mentionMatches, mentionQueryAt, pingsUser, serverName, shownStatus, slowmodeWait, splitMentions,
  timeoutLabel, timeoutSecondsLeft, typingLabel,
} from "../../src/lib/discord.ts";

const known = new Set(["bobby", "carol"]);

describe("mentions", () => {
  it("highlights known names and @everyone", () => {
    const parts = splitMentions("hey @Bobby and @everyone!", known);
    assert.deepEqual(parts.map((p) => p.kind), ["text", "mention", "text", "everyone", "text"]);
    assert.equal(parts[1]?.kind === "mention" && parts[1].username, "bobby");
  });

  it("leaves unknown names and email addresses alone", () => {
    assert.deepEqual(splitMentions("hi @stranger", known), [{ kind: "text", text: "hi @stranger" }]);
    assert.deepEqual(splitMentions("mail me at foo@bobby.com", known), [{ kind: "text", text: "mail me at foo@bobby.com" }]);
  });

  it("does not match a prefix of a longer name", () => {
    assert.deepEqual(splitMentions("@bobbyjoe", known), [{ kind: "text", text: "@bobbyjoe" }]);
  });

  it("can switch @everyone off", () => {
    assert.deepEqual(splitMentions("@everyone", known, false), [{ kind: "text", text: "@everyone" }]);
  });

  it("knows when someone is pinged", () => {
    assert.equal(pingsUser("yo @carol", "Carol"), true);
    assert.equal(pingsUser("yo @everyone", "Carol"), true);
    assert.equal(pingsUser("yo @everyone", "Carol", false), false);
    assert.equal(pingsUser("yo carol", "Carol"), false);
    assert.equal(pingsUser("yo", null), false);
  });
});

describe("mention autocomplete", () => {
  it("finds the word being typed", () => {
    assert.deepEqual(mentionQueryAt("hello @bo", 9), { start: 6, query: "bo" });
    assert.deepEqual(mentionQueryAt("@", 1), { start: 0, query: "" });
    assert.equal(mentionQueryAt("hello bo", 8), null);
    assert.equal(mentionQueryAt("a@b", 3), null);
    assert.equal(mentionQueryAt("hello @bob there", 16), null);
  });

  it("inserts the chosen name", () => {
    const next = applyMention("hello @bo", 9, 6, "bobby");
    assert.equal(next.text, "hello @bobby ");
    assert.equal(next.caret, 13);
  });

  it("ranks prefix matches first", () => {
    const list = [
      { username: "abbob", name: "Xander" },
      { username: "bobby", name: "Zed" },
      { username: "kim", name: "Bobo" },
    ];
    assert.deepEqual(mentionMatches(list, "bob").map((p) => p.username), ["bobby", "kim", "abbob"]);
    assert.equal(mentionMatches(list, "", 2).length, 2);
    assert.equal(mentionMatches(list, "zzz").length, 0);
  });
});

describe("names", () => {
  it("prefers nickname, then display name, then username", () => {
    assert.equal(serverName("Caz", "Carol", "carol"), "Caz");
    assert.equal(serverName("  ", "Carol", "carol"), "Carol");
    assert.equal(serverName(null, "", "carol"), "carol");
    assert.equal(serverName(null, null, null), "Member");
  });
});

describe("typing", () => {
  it("drops stale typers and orders by who started first", () => {
    assert.deepEqual(activeTypers({ a: 9000, b: 1000, c: 8000 }, 10000), ["c", "a"]);
  });
  it("words the indicator", () => {
    assert.equal(typingLabel([]), "");
    assert.equal(typingLabel(["Ann"]), "Ann is typing");
    assert.equal(typingLabel(["Ann", "Bo"]), "Ann and Bo are typing");
    assert.equal(typingLabel(["Ann", "Bo", "Cy"]), "Ann, Bo and Cy are typing");
    assert.equal(typingLabel(["a", "b", "c", "d"]), "Several people are typing");
  });
});

describe("status", () => {
  it("never shows invisible or disconnected people as online", () => {
    assert.equal(shownStatus("invisible", true), "offline");
    assert.equal(shownStatus("online", false), "offline");
    assert.equal(shownStatus("dnd", true), "dnd");
    assert.equal(shownStatus(undefined, true), "online");
  });
  it("lets the live state (idle) win while connected", () => {
    assert.equal(shownStatus("online", true, "idle"), "idle");
  });
  it("goes idle after five quiet minutes, but only when online", () => {
    assert.equal(announcedStatus("online", 0, 4 * 60_000), "online");
    assert.equal(announcedStatus("online", 0, 5 * 60_000), "idle");
    assert.equal(announcedStatus("dnd", 0, 60 * 60_000), "dnd");
    assert.equal(announcedStatus("invisible", 0, 0), null);
  });
});

describe("slowmode and timeouts", () => {
  it("formats durations", () => {
    assert.equal(formatSeconds(0), "Off");
    assert.equal(formatSeconds(30), "30s");
    assert.equal(formatSeconds(120), "2m");
    assert.equal(formatSeconds(21600), "6h");
  });
  it("counts the wait", () => {
    assert.equal(slowmodeWait(0, 1000, 2000), 0);
    assert.equal(slowmodeWait(10, null, 2000), 0);
    assert.equal(slowmodeWait(10, 1000, 4000), 7);
    assert.equal(slowmodeWait(10, 1000, 20000), 0);
  });
  it("counts the timeout", () => {
    const now = Date.parse("2026-12-09T10:00:00Z");
    assert.equal(timeoutSecondsLeft(null, now), 0);
    assert.equal(timeoutSecondsLeft("2026-12-09T09:59:00Z", now), 0);
    assert.equal(timeoutSecondsLeft("2026-12-09T10:10:00Z", now), 600);
    assert.equal(timeoutSecondsLeft("nonsense", now), 0);
    assert.equal(timeoutLabel(0), "");
    assert.equal(timeoutLabel(45), "45s left");
    assert.equal(timeoutLabel(600), "10 min left");
    assert.equal(timeoutLabel(7200), "2 h left");
    assert.equal(timeoutLabel(3 * 86400), "3 d left");
  });
});

describe("audit wording", () => {
  const names: Record<string, string> = { a: "Alice", b: "Bob" };
  const nameOf = (id: string | null) => (id ? names[id] ?? "Someone" : "Someone");
  const entry = (over: object) => ({
    id: 1, action: "x", actor_id: "a", target_user: null, target_label: "", detail: "", created_at: "", ...over,
  });

  it("reads like a sentence", () => {
    assert.equal(describeAudit(entry({ action: "timeout_add", target_user: "b", detail: "10 min" }), nameOf), "Alice timed out Bob (10 min)");
    assert.equal(describeAudit(entry({ action: "channel_create", target_label: "#news" }), nameOf), "Alice created #news");
    assert.equal(describeAudit(entry({ action: "member_role", target_user: "b", target_label: "Mod" }), nameOf), "Alice set Bob's role to Mod");
    assert.equal(describeAudit(entry({ action: "nickname_change", target_user: "b" }), nameOf), "Alice changed Bob's nickname");
  });
  it("copes with an unknown action", () => {
    assert.equal(describeAudit(entry({ action: "brand_new_thing" }), nameOf), "Alice did brand new thing");
  });
});

describe("search highlight", () => {
  it("marks every match without regex surprises", () => {
    assert.deepEqual(highlightParts("Pizza and pizza (1+1)", "pizza").map((p) => p.hit), [true, false, true, false]);
    assert.deepEqual(highlightParts("1+1=2", "1+1"), [{ text: "1+1", hit: true }, { text: "=2", hit: false }]);
    assert.deepEqual(highlightParts("hello", ""), [{ text: "hello", hit: false }]);
    assert.deepEqual(highlightParts("hello", "zzz"), [{ text: "hello", hit: false }]);
  });
});
