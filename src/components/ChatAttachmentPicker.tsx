import { useId, useRef, useState, useEffect, type DragEvent } from "react";
import { FileArchive, FileAudio, FileImage, FileText, FileVideo, Mic, Paperclip, Square, X } from "lucide-react";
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

export function ChatAttachmentPicker({ files, onChange, onError, disabled = false }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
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
          addFiles([new File([blob], `Voice note.${extension}`, { type: actualType, lastModified: Date.now() })]);
        } else {
          onError("The voice note was empty. Try recording again.");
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

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  return (
    <div
      className={`chat-attachment-composer ${dragging ? "is-dragging" : ""}`}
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
      <div className="chat-attachment-actions">
        <button
          type="button"
          className="chat-attach-trigger"
          disabled={disabled || files.length >= CHAT_ATTACHMENT_MAX_FILES}
          onClick={() => inputRef.current?.click()}
          aria-label="Attach photos, videos, audio, or files"
        >
          <Paperclip size={17} />
          <span>Add media</span>
          {files.length > 0 && <small>{files.length}/{CHAT_ATTACHMENT_MAX_FILES}</small>}
        </button>
        <button
          type="button"
          className={`chat-attach-trigger chat-record-trigger ${recording ? "is-recording" : ""}`}
          disabled={disabled || (!recording && files.length >= CHAT_ATTACHMENT_MAX_FILES)}
          onClick={() => recording ? stopRecording() : void startRecording()}
          aria-label={recording ? "Stop voice recording" : "Record a voice note"}
        >
          {recording ? <Square size={14} fill="currentColor" /> : <Mic size={16} />}
          <span>{recording ? "Stop voice note" : "Voice note"}</span>
          {recording && <small>{Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, "0")}</small>}
        </button>
      </div>

      {files.length > 0 && (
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
      <span className="chat-attachment-hint">
        Up to {CHAT_ATTACHMENT_MAX_FILES} files · {Math.round(CHAT_ATTACHMENT_MAX_FILE_BYTES / 1024 / 1024)} MB each · 50 MB per message
      </span>
    </div>
  );
}
