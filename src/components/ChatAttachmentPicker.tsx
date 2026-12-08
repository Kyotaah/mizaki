import { useId, useRef, useState, useEffect, type DragEvent } from "react";
import { FileArchive, FileAudio, FileImage, FileText, FileVideo, ImagePlus, Mic, Plus, Square, X } from "lucide-react";
import { CHAT_ATTACHMENT_ACCEPT, CHAT_ATTACHMENT_MAX_FILE_BYTES, CHAT_ATTACHMENT_MAX_FILES, chatAttachmentMimeType, mergeChatFiles } from "../lib/chat";

type Props = {
  files: File[];
  onChange: (files: File[]) => void;
  onError: (message: string) => void;
  disabled?: boolean;
};

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function PendingFile({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled: boolean }) {
  const [preview, setPreview] = useState<string | null>(null);
  const image = chatAttachmentMimeType(file).startsWith("image/");

  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, image]);

  const mimeType = chatAttachmentMimeType(file);
  const icon = mimeType.startsWith("image/")
    ? <FileImage size={18} />
    : mimeType.startsWith("video/")
      ? <FileVideo size={18} />
      : mimeType.startsWith("audio/")
        ? <FileAudio size={18} />
        : mimeType === "application/zip"
          ? <FileArchive size={18} />
          : <FileText size={18} />;

  return (
    <div className="chat-pending-file">
      {preview ? <img src={preview} alt="" /> : <span className="chat-pending-file-icon">{icon}</span>}
      <span className="chat-pending-file-copy">
        <strong title={file.name}>{file.name}</strong>
        <small>{formatSize(file.size)}</small>
      </span>
      <button type="button" aria-label={`Remove ${file.name}`} disabled={disabled} onClick={onRemove}>
        <X size={15} />
      </button>
    </div>
  );
}

/** A single + control for adding media or recording a voice message. */
export function ChatAttachmentPicker({ files, onChange, onError, disabled = false }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const inputId = useId();

  function addFiles(incoming: File[]) {
    if (incoming.length === 0) return;
    try {
      onChange(mergeChatFiles(files, incoming));
      onError("");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Those files couldn't be attached.");
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    addFiles(Array.from(event.dataTransfer.files));
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  async function startRecording() {
    if (disabled || recording) return;
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      onError("Voice recording isn't supported in this browser. You can still attach an audio file.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const candidates = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
      const mimeType = candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const actualType = (recorder.mimeType || "audio/webm").split(";")[0];
        const extension = actualType === "audio/mp4" ? "m4a" : actualType === "audio/ogg" ? "ogg" : "webm";
        const blob = new Blob(chunksRef.current, { type: actualType });
        if (blob.size > 0) {
          addFiles([new File([blob], `Voice message.${extension}`, { type: actualType, lastModified: Date.now() })]);
        } else {
          onError("The voice message was empty. Try recording again.");
        }
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        setRecordingSeconds(0);
        if (timerRef.current !== null) window.clearInterval(timerRef.current);
        timerRef.current = null;
      };
      recorder.start(500);
      setRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((seconds) => {
          if (seconds >= 119) {
            window.setTimeout(stopRecording, 0);
            return 120;
          }
          return seconds + 1;
        });
      }, 1000);
      onError("");
    } catch {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      onError("Microphone access was blocked. Allow microphone access or attach an audio file instead.");
    }
  }

  useEffect(() => {
    const closeOnOutsideTap = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideTap);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideTap);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  const timeLabel = `${Math.floor(recordingSeconds / 60)}:${String(recordingSeconds % 60).padStart(2, "0")}`;

  return (
    <div
      ref={rootRef}
      className={`chat-attachment-composer chat-attachment-composer-compact ${dragging ? "is-dragging" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <input
        ref={inputRef}
        id={inputId}
        className="chat-attachment-input"
        type="file"
        multiple
        disabled={disabled}
        accept={CHAT_ATTACHMENT_ACCEPT}
        onChange={(event) => {
          addFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        className={`chat-attach-trigger chat-attach-trigger-plus ${recording ? "is-recording" : ""}`}
        disabled={disabled}
        onClick={() => setMenuOpen((open) => !open)}
        aria-label={recording ? `Voice message recording, ${timeLabel}. Open voice controls` : "Add media or record a voice message"}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
      >
        {recording ? <Square size={15} fill="currentColor" /> : <Plus size={21} strokeWidth={2.5} />}
      </button>
      {recording && <span className="chat-recording-timer"><i />{timeLabel}</span>}

      {menuOpen && (
        <div className="chat-attachment-menu" role="menu" aria-label="Add to message">
          <button type="button" role="menuitem" disabled={disabled || files.length >= CHAT_ATTACHMENT_MAX_FILES}
            onClick={() => { setMenuOpen(false); inputRef.current?.click(); }}>
            <ImagePlus size={18} />
            <span><strong>Add media</strong><small>Photos, videos and files</small></span>
          </button>
          <button type="button" role="menuitem" disabled={disabled || (!recording && files.length >= CHAT_ATTACHMENT_MAX_FILES)}
            className={recording ? "is-recording" : ""}
            onClick={() => {
              setMenuOpen(false);
              if (recording) stopRecording();
              else void startRecording();
            }}>
            {recording ? <Square size={17} fill="currentColor" /> : <Mic size={18} />}
            <span><strong>{recording ? "Stop voice message" : "Send voice message"}</strong><small>{recording ? `Recording · ${timeLabel}` : "Record up to 2 minutes"}</small></span>
          </button>
        </div>
      )}

      {files.length > 0 && !menuOpen && (
        <div className="chat-pending-files" aria-label="Attachments ready to send">
          {files.map((file, index) => (
            <PendingFile
              key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
              file={file}
              disabled={disabled || recording}
              onRemove={() => onChange(files.filter((_, current) => current !== index))}
            />
          ))}
        </div>
      )}
      {dragging && <div className="chat-drop-hint">Drop files to attach</div>}
    </div>
  );
}
