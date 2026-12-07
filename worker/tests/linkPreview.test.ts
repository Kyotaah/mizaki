import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handleLinkPreview } from "../routes/linkPreview.ts";

function requestFor(url: string, method = "GET") {
  return new Request(`https://mizaki.example/api/link-preview?url=${encodeURIComponent(url)}`, { method });
}

describe("handleLinkPreview", () => {
  it("extracts safe Open Graph metadata and resolves a relative image", async () => {
    const html = `<!doctype html>
      <html><head>
      <meta property="og:title" content="MIZAKI &amp; Friends">
      <meta name="description" content="A useful preview">
      <meta property="og:image" content="/images/card.jpg">
      </head></html>`;
    const response = await handleLinkPreview(
      requestFor("https://example.com/post"),
      new URL("https://mizaki.example/api/link-preview?url=https%3A%2F%2Fexample.com%2Fpost"),
      async () => new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } })
    );

    assert.equal(response.status, 200);
    const data = await response.json() as { title: string; description: string; image: string; domain: string };
    assert.equal(data.title, "MIZAKI & Friends");
    assert.equal(data.description, "A useful preview");
    assert.equal(data.image, "https://example.com/images/card.jpg");
    assert.equal(data.domain, "example.com");
  });

  it("rejects local and literal IP destinations without making a request", async () => {
    let requested = false;
    const fetcher = async () => {
      requested = true;
      return new Response("<html></html>", { headers: { "Content-Type": "text/html" } });
    };
    const localUrl = "http://127.0.0.1/admin";
    const response = await handleLinkPreview(
      requestFor(localUrl),
      new URL(`https://mizaki.example/api/link-preview?url=${encodeURIComponent(localUrl)}`),
      fetcher
    );

    assert.equal(response.status, 400);
    assert.equal(requested, false);
  });

  it("does not follow redirects", async () => {
    const response = await handleLinkPreview(
      requestFor("https://example.com/redirect"),
      new URL("https://mizaki.example/api/link-preview?url=https%3A%2F%2Fexample.com%2Fredirect"),
      async () => new Response(null, { status: 302, headers: { Location: "http://127.0.0.1/" } })
    );
    assert.equal(response.status, 422);
  });

  it("does not parse non-HTML resources as page previews", async () => {
    const response = await handleLinkPreview(
      requestFor("https://example.com/file.pdf"),
      new URL("https://mizaki.example/api/link-preview?url=https%3A%2F%2Fexample.com%2Ffile.pdf"),
      async () => new Response("%PDF", { headers: { "Content-Type": "application/pdf" } })
    );
    assert.equal(response.status, 415);
  });


  it("drops private-address images from untrusted page metadata", async () => {
    const html = '<meta property="og:image" content="http://127.0.0.1/private.png">';
    const response = await handleLinkPreview(
      requestFor("https://example.com/post"),
      new URL("https://mizaki.example/api/link-preview?url=https%3A%2F%2Fexample.com%2Fpost"),
      async () => new Response(html, { headers: { "Content-Type": "text/html" } })
    );
    assert.equal(response.status, 200);
    const data = await response.json() as { image?: string };
    assert.equal(data.image, undefined);
  });

  it("rejects non-GET methods", async () => {
    const response = await handleLinkPreview(
      requestFor("https://example.com", "POST"),
      new URL("https://mizaki.example/api/link-preview?url=https%3A%2F%2Fexample.com"),
      async () => new Response("<html></html>", { headers: { "Content-Type": "text/html" } })
    );
    assert.equal(response.status, 405);
  });
});
