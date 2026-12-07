import { initialsOf } from "../lib/chat";
import { DecoratedAvatar, hasDecoration } from "./decorations";

type Props = {
  name: string;
  src?: string | null;
  size?: number;
  color?: string;
  square?: boolean;
  /** Id of an avatar decoration to wear around the photo. */
  decoration?: string | null;
};

/** Round (or rounded-square) avatar that falls back to the first letter of a name. */
export function Avatar({ name, src, size = 36, color, square = false, decoration }: Props) {
  const style = {
    width: size,
    height: size,
    fontSize: Math.max(11, Math.round(size * 0.42)),
    borderRadius: square ? Math.round(size * 0.3) : "50%",
    ...(color ? { color } : {}),
  };

  const face = src ? (
    <img className="chat-avatar" style={style} src={src} alt="" loading="lazy" decoding="async" />
  ) : (
    <span className="chat-avatar chat-avatar-fallback" style={style} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );

  if (!square && hasDecoration(decoration)) {
    return (
      <DecoratedAvatar decoration={decoration} size={size}>
        {face}
      </DecoratedAvatar>
    );
  }

  return face;
}
