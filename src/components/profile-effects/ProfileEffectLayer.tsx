import type { CSSProperties } from "react";
import { layoutParticles, profileEffectInfo } from "./catalog";

/**
 * Plays a profile effect over a whole profile card. It fills its parent, sits
 * above the cover and below the text, and never takes a tap.
 */
export function ProfileEffectLayer({ effect, live = true }: { effect: string | null | undefined; live?: boolean }) {
  const info = profileEffectInfo(effect);
  if (!info) return null;
  const { recipe } = info;

  return (
    <div className={`pfx pfx-fx-${info.id}`} data-live={live ? "true" : "false"} style={{ "--fx-tone": info.tone } as CSSProperties} aria-hidden="true">
      {recipe.type === "particles" &&
        layoutParticles(info.id, recipe).map((p, i) => (
          <i
            key={i}
            className={`pfx-p pfx-${recipe.shape} pfx-m-${recipe.motion}`}
            style={{
              "--x": `${p.x}%`,
              "--y": `${p.top}%`,
              "--s": `${p.size}px`,
              "--t": `${p.seconds}s`,
              "--d": `${p.delay}s`,
              "--c": p.color,
              "--w": `${p.sway}px`,
              "--r": `${p.spin}deg`,
            } as CSSProperties}
          />
        ))}
      {recipe.type === "overlay" && <span className={`pfx-overlay pfx-o-${recipe.overlay}`} />}
      {recipe.type === "storm" && (
        <>
          {layoutParticles("storm-rain", { type: "particles", shape: "streak", motion: "fall", count: 38, colors: ["#a9ccff", "#7fb2ff"], size: [10, 20], seconds: [0.8, 1.4] }).map((p, i) => (
            <i key={i} className="pfx-p pfx-streak pfx-m-fall" style={{ "--x": `${p.x}%`, "--s": `${p.size}px`, "--t": `${p.seconds}s`, "--d": `${p.delay}s`, "--c": p.color, "--w": "0px", "--r": "0deg", "--y": "0%" } as CSSProperties} />
          ))}
          <span className="pfx-overlay pfx-o-flash" />
        </>
      )}
    </div>
  );
}
