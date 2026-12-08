import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, ChevronLeft, ChevronRight, Download, FileAudio, FileImage, FileText, FileVideo, Pause, Play, X } from "lucide-react";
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

function isVoiceMessage(attachment: ChatAttachment): boolean {
  return attachment.mimeType.startsWith("audio/")
    && /^voice (?:message|note)\./i.test(attachment.name);
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function VoiceMessagePlayer({ src, name }: { src: string; name: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [playError, setPlayError] = useState("");

  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        setPlayError("");
        await audio.play();
      } catch {
        setPlayError("Couldn't play this voice message.");
        setPlaying(false);
      }
    } else {
      audio.pause();
    }
  }

  const progress = duration > 0 ? Math.min(1, current / duration) : 0;

  return (
    <div className="chat-voice-message">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
        onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setCurrent(0); if (audioRef.current) audioRef.current.currentTime = 0; }}
        onError={() => setPlayError("This voice message is unavailable.")}
      />
      <button
        type="button"
        className="chat-voice-play"
        onClick={() => void togglePlayback()}
        aria-label={playing ? "Pause voice message" : `Play voice message: ${name}`}
      >
        {playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
      </button>
      <div className="chat-voice-track">
        <div
          className="chat-voice-waveform"
          role="slider"
          aria-label="Seek voice message"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(current)}
          aria-valuetext={`${formatAudioTime(current)} of ${formatAudioTime(duration)}`}
          aria-disabled={duration <= 0}
          tabIndex={duration > 0 ? 0 : -1}
          onClick={(event) => {
            const audio = audioRef.current;
            if (!audio || duration <= 0) return;
            const bounds = event.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
            audio.currentTime = ratio * duration;
            setCurrent(audio.currentTime);
          }}
          onKeyDown={(event) => {
            const audio = audioRef.current;
            if (!audio || duration <= 0 || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
            event.preventDefault();
            audio.currentTime = Math.max(0, Math.min(duration, audio.currentTime + (event.key === "ArrowRight" ? 5 : -5)));
            setCurrent(audio.currentTime);
          }}
        >
          {Array.from({ length: 32 }, (_, index) => {
            const height = 20 + ((index * 17 + 11) % 72);
            return <span key={index} className={index / 32 < progress ? "heard" : ""} style={{ height: `${height}%` }} />;
          })}
        </div>
        <div className="chat-voice-meta">
          <span>{formatAudioTime(current)}</span>
          <span>{duration > 0 ? formatAudioTime(duration) : "Voice message"}</span>
        </div>
        {playError && <small className="chat-voice-error">{playError}</small>}
      </div>
    </div>
  );
}


export function MessageAttachments({ attachments = [] }: Props) {
  const items = attachments ?? [];
  const pathsKey = useMemo(() => items.map((item) => item.path).join("|"), [items]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [selectedImagePath, setSelectedImagePath] = useState<string | null>(null);
  const touchStartX = useRef<number | null>(null);
  const imageAttachments = items.filter((item) => isImage(item));
  const selectedIndex = imageAttachments.findIndex((item) => item.path === selectedImagePath);
  const selectedImage = selectedIndex >= 0 ? imageAttachments[selectedIndex] : undefined;
  const selectedUrl = selectedImage ? urls[selectedImage.path] : undefined;

  useEffect(() => {
    let cancelled = false;
    const paths = items.map((item) => item.path);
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

  useEffect(() => {
    if (!selectedImagePath) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedImagePath(null);
      if (event.key === "ArrowLeft" && imageAttachments.length > 1) {
        const next = (selectedIndex - 1 + imageAttachments.length) % imageAttachments.length;
        setSelectedImagePath(imageAttachments[next].path);
      }
      if (event.key === "ArrowRight" && imageAttachments.length > 1) {
        const next = (selectedIndex + 1) % imageAttachments.length;
        setSelectedImagePath(imageAttachments[next].path);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedImagePath, selectedIndex, pathsKey]);

  if (items.length === 0) return null;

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

        {items.filter((item) => !isImage(item)).map((attachment) => {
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
            if (isVoiceMessage(attachment)) {
              return url
                ? <VoiceMessagePlayer key={attachment.id} src={url} name={attachment.name} />
                : <div className="chat-message-audio" key={attachment.id}><small>Preparing voice message…</small></div>;
            }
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
          onTouchStart={(event) => {
            touchStartX.current = event.changedTouches[0]?.clientX ?? null;
          }}
          onTouchEnd={(event) => {
            const startX = touchStartX.current;
            const endX = event.changedTouches[0]?.clientX;
            touchStartX.current = null;
            if (startX === null || endX === undefined || imageAttachments.length < 2) return;
            const delta = endX - startX;
            if (Math.abs(delta) < 45) return;
            const nextIndex = delta < 0
              ? (selectedIndex + 1) % imageAttachments.length
              : (selectedIndex - 1 + imageAttachments.length) % imageAttachments.length;
            setSelectedImagePath(imageAttachments[nextIndex].path);
          }}
        >
          <button type="button" className="chat-media-viewer-close" onClick={() => setSelectedImagePath(null)} aria-label="Close image viewer">
            <X size={22} />
          </button>
          {imageAttachments.length > 1 && (
            <>
              <span className="chat-media-viewer-count">{selectedIndex + 1} / {imageAttachments.length}</span>
              <button
                type="button"
                className="chat-media-viewer-nav previous"
                aria-label="Previous image"
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedImagePath(imageAttachments[(selectedIndex - 1 + imageAttachments.length) % imageAttachments.length].path);
                }}
              >
                <ChevronLeft size={25} />
              </button>
              <button
                type="button"
                className="chat-media-viewer-nav next"
                aria-label="Next image"
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedImagePath(imageAttachments[(selectedIndex + 1) % imageAttachments.length].path);
                }}
              >
                <ChevronRight size={25} />
              </button>
            </>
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
