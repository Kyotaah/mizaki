import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, Download, ExternalLink, FileAudio, FileImage, FileText, FileVideo, X } from "lucide-react";
import type { ChatAttachment } from "../lib/chat";
import { supabase } from "../lib/supabase";

type Props = { attachments?: ChatAttachment[] | null };

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function isImage(attachment: ChatAttachment): boolean {
  return attachment.mimeType.startsWith("image/");
}

function iconFor(attachment: ChatAttachment) {
  if (attachment.mimeType.startsWith("video/")) return <FileVideo size={20} />;
  if (attachment.mimeType.startsWith("audio/")) return <FileAudio size={20} />;
  if (attachment.mimeType === "application/zip") return <Archive size={20} />;
  if (attachment.mimeType.startsWith("image/")) return <FileImage size={20} />;
  return <FileText size={20} />;
}

export function MessageAttachments({ attachments = [] }: Props) {
  const pathsKey = useMemo(() => attachments.map((item) => item.path).join("|"), [attachments]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [selectedImagePath, setSelectedImagePath] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const paths = attachments.map((item) => item.path);
    if (!supabase || paths.length === 0) {
      setUrls({});
      return;
    }

    setUrls({});
    void supabase.storage.from("chat-media").createSignedUrls(paths, 60 * 60)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) return;
        const next: Record<string, string> = {};
        for (const item of data) {
          if (item.path && item.signedUrl) next[item.path] = item.signedUrl;
        }
        setUrls(next);
      })
      .catch(() => {
        if (!cancelled) setUrls({});
      });

    return () => { cancelled = true; };
  }, [pathsKey]);

  if (attachments.length === 0) return null;

  const selectedImage = attachments.find((item) => item.path === selectedImagePath && isImage(item));
  const selectedUrl = selectedImage ? urls[selectedImage.path] : undefined;
  const imageAttachments = attachments.filter((item) => isImage(item));

  return (
    <>
      <div className="chat-message-attachments">
        {imageAttachments.length > 0 && (
          <div className={`chat-message-image-grid count-${Math.min(imageAttachments.length, 4)}`}>
            {imageAttachments.map((attachment) => {
              const url = urls[attachment.path];
              return (
                <button
                  type="button"
                  className="chat-message-image"
                  key={attachment.id}
                  onClick={() => setSelectedImagePath(attachment.path)}
                  disabled={!url}
                  aria-label={`View image ${attachment.name}`}
                >
                  {url ? <img src={url} alt={attachment.name} loading="lazy" decoding="async" /> : <span>Loading image…</span>}
                </button>
              );
            })}
          </div>
        )}

        {attachments.filter((item) => !isImage(item)).map((attachment) => {
          const url = urls[attachment.path];
          if (attachment.mimeType.startsWith("video/")) {
            return (
              <div className="chat-message-video" key={attachment.id}>
                {url ? <video src={url} controls playsInline preload="metadata" /> : <span className="chat-file-loading">Loading video…</span>}
                <div className="chat-file-caption"><strong>{attachment.name}</strong><small>{formatSize(attachment.size)}</small></div>
              </div>
            );
          }

          if (attachment.mimeType.startsWith("audio/")) {
            return (
              <div className="chat-message-audio" key={attachment.id}>
                <span className="chat-file-icon">{iconFor(attachment)}</span>
                <div className="chat-audio-content">
                  <strong>{attachment.name}</strong>
                  {url ? <audio src={url} controls preload="metadata" /> : <small>Preparing audio…</small>}
                </div>
              </div>
            );
          }

          return (
            <a
              className="chat-message-file"
              key={attachment.id}
              href={url ?? undefined}
              target="_blank"
              rel="noreferrer"
              download={attachment.name}
              aria-disabled={!url}
              onClick={(event) => { if (!url) event.preventDefault(); }}
            >
              <span className="chat-file-icon">{iconFor(attachment)}</span>
              <span className="chat-file-copy"><strong>{attachment.name}</strong><small>{formatSize(attachment.size)}</small></span>
              {url ? <Download size={17} /> : <small>Loading…</small>}
            </a>
          );
        })}
      </div>

      {selectedImage && selectedUrl && createPortal(
        <div
          className="chat-media-viewer"
          role="dialog"
          aria-modal="true"
          aria-label={selectedImage.name}
          onClick={() => setSelectedImagePath(null)}
        >
          <button type="button" className="chat-media-viewer-close" onClick={() => setSelectedImagePath(null)} aria-label="Close image viewer">
            <X size={22} />
          </button>
          {imageAttachments.length > 1 && (
            <span className="chat-media-viewer-count">
              {imageAttachments.findIndex((item) => item.path === selectedImage.path) + 1} / {imageAttachments.length}
            </span>
          )}
          <img src={selectedUrl} alt={selectedImage.name} onClick={(event) => event.stopPropagation()} />
          <div className="chat-media-viewer-footer" onClick={(event) => event.stopPropagation()}>
            <span>{selectedImage.name}</span>
            <a href={selectedUrl} download={selectedImage.name} target="_blank" rel="noreferrer" aria-label="Download image">
              <Download size={18} />
            </a>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
