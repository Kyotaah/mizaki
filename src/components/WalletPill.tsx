import { Link } from "react-router-dom";
import { formatRozaki, useEconomy } from "../lib/rozaki";
import { RozakiCoin } from "./decorations";

/** The Rozaki balance, as a small capsule that opens the shop. A "+N" floats up when Rozaki arrives. */
export function WalletPill({ className = "" }: { className?: string }) {
  const { status, wallet, gain } = useEconomy();
  if (status !== "ready" || !wallet) return null;

  return (
    <Link
      to="/shop"
      className={`wallet-pill ${className}`.trim()}
      aria-label={`Rozaki balance ${formatRozaki(wallet.balance)}. Open the shop.`}
    >
      <RozakiCoin size={18} />
      <b>{formatRozaki(wallet.balance)}</b>
      {gain && (
        <span key={gain.key} className="wallet-gain" aria-hidden="true">
          +{formatRozaki(gain.amount)}
        </span>
      )}
    </Link>
  );
}
