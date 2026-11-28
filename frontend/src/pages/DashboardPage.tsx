import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUpRight,
  Camera,
  Clock,
  IndianRupee,
  PackageX,
  Receipt,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { StatusTag } from "../components/StatusTag";
import { TactileCard } from "../components/TactileCard";
import { useShop } from "../context/ShopContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import {
  api,
  formatInr,
  type DashboardResponse,
  type MarketPriceCheckResponse,
  type PnLPeriod,
} from "../lib/api";

const PERIODS: readonly { key: PnLPeriod; label: string }[] = [
  { key: "day", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
];

export function DashboardPage(): JSX.Element {
  const navigate = useNavigate();
  const { refreshTick, pulseActive, openScanner, openDraftBillReceipt } = useShop();
  const [period, setPeriod] = useState<PnLPeriod>("day");
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [checkingMarket, setCheckingMarket] = useState<boolean>(false);
  const [marketResult, setMarketResult] = useState<MarketPriceCheckResponse | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getDashboard(period)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Dashboard load nahi hua.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period, refreshTick]);

  const handleCheckMarketPrices = async () => {
    if (checkingMarket) return;
    setCheckingMarket(true);
    try {
      const res = await api.checkMarketPrices();
      setMarketResult(res);
    } catch (err) {
      setMarketResult({
        status: "error",
        message: err instanceof Error ? err.message : "Market price check failed.",
        checked_count: 0,
        alerts: [],
      });
    } finally {
      setCheckingMarket(false);
    }
  };

  const scanParchiTap = useTapToSpeak({
    id: "dash-scan-parchi",
    spokenLabel: "Scan Parchi ya Naya Bill banayein",
    onAction: () => openScanner("parchi"),
  });

  const quickBillTap = useTapToSpeak({
    id: "dash-quick-bill",
    spokenLabel: "Naya Manual Bill aur Receipt banayein",
    onAction: () => openDraftBillReceipt({ source: "manual", items: [] }),
  });

  const marketTap = useTapToSpeak({
    id: "dash-check-market",
    spokenLabel: "Bazaar ke taaza daam check karein",
    onAction: () => void handleCheckMarketPrices(),
  });

  const openStockTap = useTapToSpeak({
    id: "dash-open-stock",
    spokenLabel: "Stock screen kholein — Low stock aur expiring maal dekhein",
    onAction: () => navigate("/stock"),
  });

  const openKhataTap = useTapToSpeak({
    id: "dash-open-khata",
    spokenLabel: "Khata screen kholein — Udhaar aur household hisaab dekhein",
    onAction: () => navigate("/khata"),
  });

  return (
    <div className="flex flex-col gap-4">
      {/* Header + Day/Week/Month Segmented Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-ink">
            Aaj ka Hisaab
          </h2>
          <p className="text-xs font-semibold text-neutral-600">
            Live Profit &amp; Loss, Galla Cash &amp; Priority Shop Alerts
          </p>
        </div>

        <div className="inline-flex rounded-xl border-2 border-ink bg-white p-1 shadow-tactile-sm">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPeriod(p.key)}
              className={`min-h-[40px] rounded-lg px-3 text-xs font-extrabold transition-colors ${
                period === p.key ? "border-2 border-ink bg-turmeric text-ink" : "text-neutral-700"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary Quick Billing & Market Price Bar */}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={scanParchiTap.onClick}
          aria-label={scanParchiTap.ariaLabel}
          className={`tactile-btn inline-flex flex-1 items-center justify-center gap-2 bg-indigoDeep px-4 text-sm font-extrabold text-white ${scanParchiTap.armedClassName}`}
        >
          <Camera className="h-4 w-4 text-turmeric" />
          📷 Scan Parchi / New Bill
        </button>

        <button
          type="button"
          onClick={quickBillTap.onClick}
          aria-label={quickBillTap.ariaLabel}
          className={`tactile-btn inline-flex items-center justify-center gap-2 bg-white px-4 text-xs font-extrabold text-ink ${quickBillTap.armedClassName}`}
        >
          <Receipt className="h-4 w-4 text-forest" />
          Manual Quick Bill
        </button>

        <button
          type="button"
          disabled={checkingMarket}
          onClick={marketTap.onClick}
          aria-label={marketTap.ariaLabel}
          className={`tactile-btn inline-flex items-center justify-center gap-2 bg-turmeric px-4 text-xs font-extrabold text-ink ${marketTap.armedClassName}`}
        >
          <TrendingUp className="h-4 w-4" />
          {checkingMarket ? "Checking..." : "Check Market Prices"}
        </button>
      </div>

      {/* Market Price Check Result Strip */}
      {marketResult && (
        <TactileCard
          tone={marketResult.status === "ok" ? "white" : "amberSoft"}
          className="p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusTag tone={marketResult.status === "ok" ? "indigo" : "amber"}>
                {marketResult.status === "ok" ? "Market Price Check" : "API Key Not Set"}
              </StatusTag>
              {marketResult.status === "ok" && (
                <span className="text-xs font-bold text-neutral-600">
                  Checked {marketResult.checked_count} items
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMarketResult(null)}
              className="rounded border border-ink bg-cream px-2 py-0.5 text-[11px] font-extrabold"
            >
              Dismiss
            </button>
          </div>
          {marketResult.status === "ok" ? (
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {marketResult.alerts.slice(0, 6).map((a) => (
                <div
                  key={a.product_id}
                  className="flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-cream px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-extrabold text-ink">{a.product_name}</p>
                    <p className="text-[11px] font-semibold text-neutral-600">
                      {a.recommendation}
                    </p>
                  </div>
                  <div className="shrink-0 text-right num-mono">
                    <p className="font-extrabold">
                      {formatInr(a.current_price)} → {formatInr(a.estimated_market_mrp)}
                    </p>
                    <span
                      className={`inline-flex items-center gap-0.5 text-[10px] font-extrabold ${
                        a.direction === "up"
                          ? "text-forest"
                          : a.direction === "down"
                          ? "text-vermilion"
                          : "text-neutral-600"
                      }`}
                    >
                      {a.direction === "up" ? (
                        <TrendingUp className="h-3 w-3" />
                      ) : a.direction === "down" ? (
                        <TrendingDown className="h-3 w-3" />
                      ) : null}
                      {a.direction.toUpperCase()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs font-bold text-ink">{marketResult.message}</p>
          )}
        </TactileCard>
      )}

      {error && (
        <TactileCard tone="vermilionSoft" className="p-4">
          <p className="text-sm font-bold text-vermilion">{error}</p>
        </TactileCard>
      )}

      {loading && !data ? (
        <TactileCard tone="white" className="flex items-center justify-center gap-2 p-8">
          <RefreshCw className="h-5 w-5 animate-spin text-indigoDeep" />
          <span className="text-sm font-bold text-ink">Loading live ledger...</span>
        </TactileCard>
      ) : data ? (
        <>
          {/* Hero Turmeric KPI Card with 1.5s highlight pulse after mutations */}
          <TactileCard
            tone="turmeric"
            className={`p-5 ${pulseActive ? "kpi-pulse-glow" : ""}`}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-ink">
                  <IndianRupee className="h-4 w-4" />
                  Net Profit ({period.toUpperCase()})
                </p>
                <p className="mt-1.5 text-3xl font-extrabold text-ink num-mono sm:text-4xl">
                  {formatInr(data.pnl.net_profit)}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-extrabold num-mono">
                  <span className="rounded border border-ink bg-white/80 px-2 py-0.5">
                    Sales: {formatInr(data.pnl.gross_sales)}
                  </span>
                  <span className="rounded border border-ink bg-white/80 px-2 py-0.5">
                    COGS: {formatInr(data.pnl.cogs)}
                  </span>
                  <span className="rounded border border-ink bg-red-100 px-2 py-0.5 text-vermilion">
                    Spoilage: {formatInr(-data.pnl.wastage_loss)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border-2 border-ink bg-white p-3.5 shadow-tactile-sm">
                <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                  <Wallet className="h-4 w-4 text-forest" />
                  Galla Cash (Drawer)
                </p>
                <p className="mt-1 text-2xl font-extrabold text-forest num-mono">
                  {formatInr(data.pnl.galla_cash)}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-neutral-600 num-mono">
                  Opening: {formatInr(data.pnl.opening_cash)} • Bills: {data.pnl.bills_count}
                </p>
              </div>
            </div>
          </TactileCard>

          {/* Cash / UPI / Udhaar Split KPIs */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <TactileCard
              tone="forestSoft"
              className={`p-4 ${pulseActive ? "kpi-pulse-glow" : ""}`}
            >
              <StatusTag tone="forest">Cash Sales</StatusTag>
              <p className="mt-2 text-2xl font-extrabold text-ink num-mono">
                {formatInr(data.pnl.cash_sales)}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-neutral-600">
                Nagad bikri ({period})
              </p>
            </TactileCard>

            <TactileCard
              tone="white"
              className={`p-4 ${pulseActive ? "kpi-pulse-glow" : ""}`}
            >
              <StatusTag tone="cobalt">UPI Sales</StatusTag>
              <p className="mt-2 text-2xl font-extrabold text-ink num-mono">
                {formatInr(data.pnl.upi_sales)}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-neutral-600">
                Digital QR / PhonePe
              </p>
            </TactileCard>

            <TactileCard
              tone="vermilionSoft"
              className={`p-4 ${pulseActive ? "kpi-pulse-glow" : ""}`}
            >
              <StatusTag tone="vermilion">Total Udhaar Baaki</StatusTag>
              <p className="mt-2 text-2xl font-extrabold text-vermilion num-mono">
                {formatInr(data.pnl.total_outstanding_udhaar)}
              </p>
              <p className="mt-0.5 text-xs font-semibold text-neutral-600">
                {data.alerts.udhaar_due_count} customers due • Credit ({period}):{" "}
                <span className="num-mono">{formatInr(data.pnl.credit_sales)}</span>
              </p>
            </TactileCard>
          </div>

          {/* Priority Action Banners */}
          <div className="grid gap-3 md:grid-cols-2">
            <TactileCard
              tone="amberSoft"
              onClick={openStockTap.onClick}
              armed={openStockTap.isArmed}
              ariaLabel={openStockTap.ariaLabel}
              className="p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-amber" />
                  <h3 className="text-sm font-extrabold text-ink">
                    Expiring &amp; Low Stock Alerts
                  </h3>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-ink" />
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <StatusTag tone="amber">
                  {data.alerts.expiring_soon_count} Expiring ≤30d
                </StatusTag>
                <StatusTag tone="vermilion">
                  {data.alerts.expired_blocked_count} Expired Blocked
                </StatusTag>
                <StatusTag tone="ink">
                  {data.alerts.low_stock_count} Low Stock
                </StatusTag>
              </div>
              {data.alerts.low_stock_items.length > 0 && (
                <p className="mt-2 text-xs font-bold text-neutral-700">
                  Reorder:{" "}
                  {data.alerts.low_stock_items
                    .map((item) => `${item.name} (${item.sellable_qty} ${item.unit})`)
                    .join(", ")}
                </p>
              )}
            </TactileCard>

            <TactileCard
              tone="white"
              onClick={openKhataTap.onClick}
              armed={openKhataTap.isArmed}
              ariaLabel={openKhataTap.ariaLabel}
              className="p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-vermilion" />
                  <h3 className="text-sm font-extrabold text-ink">
                    Udhaar Due Reminders
                  </h3>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-ink" />
              </div>
              <div className="mt-2.5 flex flex-col gap-1.5">
                {data.alerts.due_customers.slice(0, 3).map((cust) => (
                  <div
                    key={cust.customer_id}
                    className="flex items-center justify-between rounded-lg border border-ink bg-cream px-2.5 py-1.5 text-xs font-bold"
                  >
                    <span>
                      {cust.name}
                      {cust.relation_label ? ` (${cust.relation_label})` : ""}
                    </span>
                    <span className="text-vermilion num-mono">
                      {formatInr(cust.outstanding_udhaar)}
                    </span>
                  </div>
                ))}
              </div>
            </TactileCard>
          </div>

          {data.alerts.expired_blocked_batches.length > 0 && (
            <TactileCard tone="vermilionSoft" className="flex items-center justify-between gap-3 p-3.5">
              <div className="flex items-center gap-2.5">
                <PackageX className="h-5 w-5 shrink-0 text-vermilion" />
                <p className="text-xs font-extrabold text-ink">
                  {data.alerts.expired_blocked_batches
                    .map((b) => `${b.product_name} (${b.qty_remaining} ${b.unit}, expired ${b.expiry_date})`)
                    .join(" • ")}{" "}
                  — Blocked from sale &amp; clearance.
                </p>
              </div>
            </TactileCard>
          )}
        </>
      ) : null}
    </div>
  );
}
