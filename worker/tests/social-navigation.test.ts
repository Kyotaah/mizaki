import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("chat reactions and social navigation", () => {
  it("uses a searchable emoji picker instead of a fixed six-emoji row", () => {
    const server = read("../../src/pages/ServerView.tsx");
    const picker = read("../../src/components/EmojiPicker.tsx");
    assert.match(server, /<EmojiPicker\b/);
    const interactions = read("../../src/components/MessageInteractions.tsx");
    assert.doesNotMatch(server, /msg-reaction-add/);
    assert.match(server, /<MessageInteractions\b/);
    assert.match(interactions, /QUICK_REACTIONS/);
    assert.match(interactions, /onReact\(emoji\)/);
    assert.doesNotMatch(server, /const reactionOptions\s*=\s*\[/);
    assert.match(picker, /type="search"/);
    assert.match(picker, /emoji-picker-categories/);
  });
  it("opens server chat identities in a preview with a full-profile action", () => {
    const server = read("../../src/pages/ServerView.tsx");
    const preview = read("../../src/components/QuickProfilePreview.tsx");
    assert.match(server, /msg-profile-avatar/);
    assert.match(server, /member-profile-link/);
    assert.match(server, /setProfilePreview\(person\)/);
    assert.match(server, /<QuickProfilePreview person=\{profilePreview\}/);
    assert.match(preview, /Public Profile/);
    assert.match(preview, /encodeURIComponent\(person\.username\)/);
  });
  it("allows a signed-in member to start a DM from a public profile", () => {
    const profile = read("../../src/pages/PublicProfile.tsx");
    const app = read("../../src/App.tsx");
    assert.match(profile, /startDirectMessage\(profile\.username\)/);
    assert.match(profile, /className="profile-contact-actions"/);
    assert.match(app, /<PublicProfile session=\{session\}\s*\/>/);
  });
  it("opens DM identities in a preview with a full-profile action", () => {
    const messages = read("../../src/pages/Messages.tsx");
    const preview = read("../../src/components/QuickProfilePreview.tsx");
    assert.match(messages, /className="dm-thread-avatar" onClick=\{\(\) => setProfilePreview\(thread\.person\)\}/);
    assert.match(messages, /className="dm-head-profile" onClick=\{\(\) => setProfilePreview\(active\.person\)\}/);
    assert.match(messages, /<QuickProfilePreview person=\{profilePreview\}/);
    assert.match(preview, /Public Profile/);
    assert.match(preview, /encodeURIComponent\(person\.username\)/);
  });
});
