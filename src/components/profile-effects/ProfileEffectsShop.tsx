import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { formatRozaki, useEconomy } from "../../lib/rozaki";
import { buyEffect, equipEffect, EffectsUnavailableError, loadEffectFor, loadEffectPrices, loadOwnedEffects } from "../../lib/profileEffects";
import { haptic } from "../../lib/haptics";
import { Sheet } from "../Sheet";
import { Avatar } from "../Avatar";
import { RozakiCoin } from "../decorations";
import { PROFILE_EFFECTS, profileEffectInfo } from "./catalog";
import { ProfileEffectLayer } from "./ProfileEffectLayer";

/** The "Profile effects" section of the Shop. */
export function ProfileEffectsShop({ userId, demo, name, avatar, say }: { userId: string; demo: boolean; name: string; avatar: string | null; say: (text: string) => void }) {
  const { wallet, refresh } = useEconomy();
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [wearing, setWearing] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "preview">(demo ? "preview" : "loading");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const load = useCallback(async () => {
    if (demo) return;
    try {
      const [priceMap, mine, current] = await Promise.all([loadEffectPrices(), loadOwnedEffects(userId), loadEffectFor(userId)]);
      setPrices(priceMap);
      setOwned(new Set(mine));
      setWearing(current);
      setState("ready");
    } catch (error) {
      setState(error instanceof EffectsUnavailableError ? "unavailable" : "preview");
    }
  }, [demo, userId]);

  useEffect(() => { void load(); }, [load]);

  const priceOf = (id: string) => prices[id] ?? profileEffectInfo(id)?.price ?? 0;
  const balance = wallet?.balance ?? 0;
  const open = profileEffectInfo(openId);

  const act = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    setProblem("");
    try {
      await work();
      haptic(14);
      say(done);
      await Promise.all([load(), refresh()]);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (state === "unavailable") return null;

  return (
    <section aria-labelledby="fx-title">
      <h2 className="group-title" id="fx-title">Profile effects</h2>
      <p className="group-footer fx-intro">An effect plays across your whole profile card, not only your photo. Tap one to preview it.</p>

      <div className="fx-grid">
        {PROFILE_EFFECTS.map((item) => (
          <button key={item.id} type="button" className={`fx-tile ${wearing === item.id ? "wearing" : ""}`} style={{ "--fx-tone": item.tone } as CSSProperties} onClick={() => { setProblem(""); setOpenId(item.id); }}>
            <span className="fx-thumb">
              <ProfileEffectLayer effect={item.id} live={false} />
            </span>
            <span className="fx-name">{item.name}</span>
            <span className="fx-price">
              {owned.has(item.id) ? (wearing === item.id ? "Wearing" : "Owned") : <><RozakiCoin size={13} /> {formatRozaki(priceOf(item.id))}</>}
            </span>
          </button>
        ))}
      </div>

      {open && (
        <Sheet title={open.name} onClose={() => setOpenId(null)}>
          {(() => {
            const price = priceOf(open.id);
            const mine = owned.has(open.id);
            const on = wearing === open.id;
            const short = price - balance;
            return (
              <div className="deco-detail">
                <div className="fx-stage" style={{ "--fx-tone": open.tone } as CSSProperties}>
                  <ProfileEffectLayer effect={open.id} />
                  <div className="fx-stage-body">
                    <Avatar name={name} src={avatar} size={64} />
                    <b>{name}</b>
                    <small>Your profile, with {open.name}</small>
                  </div>
                </div>
                <div className="deco-copy"><p>{open.blurb}</p></div>

                {problem && <div className="banner banner-error" role="alert">{problem}</div>}
                {state === "preview" && <p className="deco-balance">Sign in with your MIZAKI account to buy effects.</p>}

                {state !== "preview" && (mine ? (
                  <button type="button" className={`btn btn-lg ${on ? "btn-tinted" : "btn-primary"}`} disabled={busy}
                    onClick={() => act(() => equipEffect(on ? null : open.id), on ? "Effect off" : "Effect on")}>
                    {on ? "Turn off" : "Use this effect"}
                  </button>
                ) : (
                  <>
                    <button type="button" className="btn btn-primary btn-lg" disabled={busy || short > 0}
                      onClick={() => act(async () => { await buyEffect(open.id); await equipEffect(open.id); }, "Effect bought and on")}>
                      {short > 0 ? <>Need {formatRozaki(short)} more</> : <>Buy for <RozakiCoin size={18} /> {formatRozaki(price)}</>}
                    </button>
                    <p className="deco-balance">You have <RozakiCoin size={14} /> {formatRozaki(balance)}</p>
                  </>
                ))}
              </div>
            );
          })()}
        </Sheet>
      )}
    </section>
  );
}
