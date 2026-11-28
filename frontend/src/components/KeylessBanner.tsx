import { Info } from "lucide-react";
import { useShop } from "../context/ShopContext";

export function KeylessBanner(): JSX.Element | null {
  const { isKeylessBannerVisible, systemStatus } = useShop();
  if (!isKeylessBannerVisible || !systemStatus) return null;

  return (
    <div
      role="status"
      className="flex items-center gap-2.5 rounded-xl border-2 border-ink bg-amber-100 px-3.5 py-2 text-xs font-bold text-ink shadow-tactile-sm dark:border-[#FBBF24] dark:bg-[#451A03] dark:text-[#FBBF24]"
    >
      <Info className="h-4 w-4 shrink-0 text-indigoDeep dark:text-[#FBBF24]" />
      <p className="leading-snug">
        Demo Mode • Cloud AI/Voice key not set — manual ledger, PIN &amp; billing work locally
      </p>
    </div>
  );
}
