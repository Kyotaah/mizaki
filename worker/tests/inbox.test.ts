import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  badgeLabel, dayLabel, startsNewDay, sumUnread, tabTitle, threadPreview, threadTime,
  unreadByConversation, unreadSpeech,
} from "../../src/lib/inbox.ts";

// Local noon on a fixed day, so "today" and "yesterday" do not depend on when the test runs.
const NOW = new Date(2026, 11, 8, 12, 0, 0).getTime();
const at = (daysAgo: number, hour = 9, minute = 30) => new Date(2026, 11, 8 - daysAgo, hour, minute).toISOString();

describe("unread badges", () => {
  it("hides zero, shows small counts and caps large ones", () => {
    assert.equal(badgeLabel(0), "");
    assert.equal(badgeLabel(-3), "");
    assert.equal(badgeLabel(Number.NaN), "");
    assert.equal(badgeLabel(7), "7");
    assert.equal(badgeLabel(99), "99");
    assert.equal(badgeLabel(100), "99+");
  });
  it("reads counts out loud with the right plural", () => {
    assert.equal(unreadSpeech(1), "1 unread message");
    assert.equal(unreadSpeech(3), "3 unread messages");
    assert.equal(unreadSpeech(2, "friend request"), "2 friend requests");
  });
  it("puts the count in the tab title only when something is waiting", () => {
    assert.equal(tabTitle("MIZAKI", 0), "MIZAKI");
    assert.equal(tabTitle("MIZAKI", 4), "(4) MIZAKI");
    assert.equal(tabTitle("MIZAKI", 250), "(99+) MIZAKI");
  });
  it("totals database rows and ignores junk", () => {
    assert.equal(sumUnread([{ unread: 2 }, { unread: 0 }, { unread: 5 }]), 7);
    assert.equal(sumUnread([{ unread: Number.NaN }, { unread: -4 }, { unread: 1.9 }]), 1);
    assert.equal(sumUnread([]), 0);
  });
  it("keeps only conversations that have something waiting", () => {
    assert.deepEqual(
      unreadByConversation([
        { conversation_id: "a", unread: 3 },
        { conversation_id: "b", unread: 0 },
        { conversation_id: "c", unread: Number.NaN },
      ]),
      { a: 3 }
    );
  });
});

describe("conversation times", () => {
  it("shows Now and minutes for fresh messages", () => {
    assert.equal(threadTime(new Date(NOW - 20_000).toISOString(), NOW), "Now");
    assert.equal(threadTime(new Date(NOW - 5 * 60_000).toISOString(), NOW), "5m");
  });
  it("shows a clock time earlier today", () => {
    const out = threadTime(at(0, 6, 15), NOW);
    assert.match(out, /\d/);
    assert.doesNotMatch(out, /Yesterday|Now|m$/);
  });
  it("names yesterday, then the weekday, then the date", () => {
    assert.equal(threadTime(at(1), NOW), "Yesterday");
    assert.equal(threadTime(at(3), NOW), new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(at(3))));
    assert.equal(threadTime(at(20), NOW), new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(at(20))));
  });
  it("returns nothing for a missing or broken time", () => {
    assert.equal(threadTime(null, NOW), "");
    assert.equal(threadTime("not a date", NOW), "");
  });
  it("treats yesterday evening as yesterday even when it was under 24 hours ago", () => {
    assert.equal(threadTime(at(1, 23, 50), NOW), "Yesterday");
  });
});

describe("day dividers", () => {
  it("labels today, yesterday, the weekday and older dates", () => {
    assert.equal(dayLabel(at(0), NOW), "Today");
    assert.equal(dayLabel(at(1), NOW), "Yesterday");
    assert.equal(dayLabel(at(4), NOW), new Intl.DateTimeFormat(undefined, { weekday: "long" }).format(new Date(at(4))));
    assert.doesNotMatch(dayLabel(at(30), NOW), /20\d\d/);
  });
  it("adds the year for dates in another year", () => {
    assert.match(dayLabel(new Date(2025, 5, 1, 10).toISOString(), NOW), /2025/);
  });
  it("starts a new day for the first message and when the date changes", () => {
    assert.equal(startsNewDay(null, at(0)), true);
    assert.equal(startsNewDay(at(0, 8), at(0, 20)), false);
    assert.equal(startsNewDay(at(1, 23, 59), at(0, 0, 1)), true);
  });
});

describe("conversation preview", () => {
  const me = "me";
  it("prefixes your own last message and flattens line breaks", () => {
    assert.equal(threadPreview({ author_id: me, content: "see you\n  soon" }, me), "You: see you soon");
    assert.equal(threadPreview({ author_id: "them", content: "hello" }, me), "hello");
  });
  it("invites a first message when there is none", () => {
    assert.equal(threadPreview(null, me), "Start a conversation");
  });
});
