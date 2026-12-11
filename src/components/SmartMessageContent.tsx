import { useEffect, useState } from "react";
import { ExternalLink, Globe2, Play } from "lucide-react";
import { splitLinks } from "../lib/chat";
import { splitMentions } from "../lib/discord";

type LinkPreview = {
  title?: string;
  description?: string;
  image?: string;
  domain?: string;
};

function youtubeId(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && /^[\w-]{11}$/.test(id) ? id : null;
    }
    if (["youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
      const id = url.searchParams.get("v") ||
        url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1];
      return id && /^[\w-]{11}$/.test(id) ? id : null;
    }
  } catch {
    return null;
  }
  return null;
}

function mediaKind(rawUrl: string): "image" | "video" | "other" {
  try {
    const path = new URL(rawUrl).pathname.toLowerCase();
    if (/\.(?:png|jpe?g|gif|webp|avif)$/.test(path)) return "image";
    if (/\.(?:mp4|webm|ogv|ogg|m4v|mov)$/.test(path)) return "video";
  } catch {
    // splitLinks only supplies web URLs, but malformed input still falls back safely.
  }
  return "other";
}

function hostLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "External link";
  }
}

function YoutubePreview({ url, id }: { url: string; id: string }) {
  const [playing, setPlaying] = useState(false);
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const host = hostLabel(url);

  return (
    <article className="smart-link-card smart-youtube-card">
      <div className="smart-video-frame">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
            title="YouTube video player"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            loading="lazy"
          />
        ) : (
          <button type="button" className="smart-video-poster" onClick={() => setPlaying(true)}
            aria-label="Play YouTube video">
            {!thumbnailFailed && (
              <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy"
                onError={() => setThumbnailFailed(true)} />
            )}
            <span className="smart-play-button"><Play size={24} fill="currentColor" /></span>
          </button>
        )}
      </div>
      <div className="smart-link-card-footer">
        <span className="smart-link-domain">YouTube · {host}</span>
        <a href={url} target="_blank" rel="noopener noreferrer nofollow">
          Open video <ExternalLink size={13} />
        </a>
      </div>
    </article>
  );
}

function SmartLinkPreview({ url }: { url: string }) {
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const youtube = youtubeId(url);
  const kind = mediaKind(url);
  const host = hostLabel(url);

  useEffect(() => {
    if (youtube || kind !== "other") return;
    const controller = new AbortController();
    let active = true;

    fetch(`/api/link-preview?url=${encodeURIComponent(url)}`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<LinkPreview> : null)
      .then((data) => { if (active && data) setPreview(data); })
      .catch(() => { /* Keep the useful domain-card fallback when a site blocks previews. */ });

    return () => {
      active = false;
      controller.abort();
    };
  }, [url, youtube, kind]);

  if (youtube) return <YoutubePreview url={url} id={youtube} />;

  if (kind === "image" && !imageFailed) {
    return (
      <article className="smart-link-card smart-image-card">
        <a href={url} target="_blank" rel="noopener noreferrer nofollow">
          <img src={url} alt="Shared image" loading="lazy" onError={() => setImageFailed(true)} />
          <span className="smart-link-card-footer">
            <span className="smart-link-domain">{host}</span>
            <ExternalLink size={14} />
          </span>
        </a>
      </article>
    );
  }

  if (kind === "video") {
    return (
      <article className="smart-link-card smart-direct-video">
        <video controls playsInline preload="metadata">
          <source src={url} />
          Your browser cannot play this video format.
        </video>
        <div className="smart-link-card-footer">
          <span className="smart-link-domain">{host} · Video</span>
          <a href={url} target="_blank" rel="noopener noreferrer nofollow">
            Open file <ExternalLink size={13} />
          </a>
        </div>
      </article>
    );
  }

  return (
    <a className="smart-link-card smart-web-card" href={url} target="_blank"
      rel="noopener noreferrer nofollow">
      {preview?.image && !imageFailed ? (
        <img className="smart-web-image" src={preview.image} alt="" loading="lazy"
          onError={() => setImageFailed(true)} />
      ) : (
        <span className="smart-web-icon"><Globe2 size={22} /></span>
      )}
      <span className="smart-web-copy">
        <strong>{preview?.title || preview?.domain || host}</strong>
        <span>{preview?.description || "Open this link to view the page."}</span>
        <small>{preview?.domain || host}</small>
      </span>
      <ExternalLink className="smart-web-open" size={15} />
    </a>
  );
}

export function SmartMessageContent({ content, mentionUsers }: {
  content: string;
  /** Lower-case usernames that can be highlighted as @mentions in this chat. */
  mentionUsers?: ReadonlySet<string>;
}) {
  const parts = splitLinks(content);
  const links = [...new Set(parts.flatMap((part) => part.href ? [part.href] : []))];

  return (
    <div className="smart-message-content">
      <span className="smart-message-text">
        {parts.map((part, index) => part.href ? (
          <a key={index} href={part.href} target="_blank"
            rel="noopener noreferrer nofollow">{part.text}</a>
        ) : mentionUsers ? <MentionedText key={index} text={part.text} known={mentionUsers} /> : <span key={index}>{part.text}</span>)}
      </span>
      {links.length > 0 && (
        <div className="smart-link-previews">
          {links.map((url) => <SmartLinkPreview key={url} url={url} />)}
        </div>
      )}
    </div>
  );
}

function MentionedText({ text, known }: { text: string; known: ReadonlySet<string> }) {
  return (
    <span>
      {splitMentions(text, known).map((piece, index) =>
        piece.kind === "text" ? <span key={index}>{piece.text}</span>
          : <span key={index} className={`mention ${piece.kind === "everyone" ? "is-everyone" : ""}`}>{piece.text}</span>)}
    </span>
  );
}
