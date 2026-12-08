import { useId, useRef, useState, useEffect, type DragEvent } from "react";
import { FileArchive, FileAudio, FileImage, FileText, FileVideo, Paperclip, X } from "lucide-react";
import { CHAT_ATTACHMENT_MAX_FILE_BYTES, CHAT_ATTACHMENT_MAX_FILES, mergeChatFiles } from "../lib/chat";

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

  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const icon = file.type.startsWith("image/")
    ? <FileImage size={18} />
    : file.type.startsWith("video/")
      ? <FileVideo size={18} />
      : file.type.startsWith("audio/")
        ? <FileAudio size={18} />
        : file.type === "application/zip"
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
  const [dragging, setDragging] = useState(false);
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
        accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/webm,application/pdf,text/plain,text/markdown,application/zip,.docx,.xlsx,.pptx"
        onChange={(event) => {
          addFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }}
      />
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

      {files.length > 0 && (
        <div className="chat-pending-files" aria-label="Attachments ready to send">
          {files.map((file, index) => (
            <PendingFile
              key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
              file={file}
              disabled={disabled}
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
