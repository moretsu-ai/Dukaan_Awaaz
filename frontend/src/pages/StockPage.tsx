import { useEffect, useState } from "react";
import {
  AlertCircle,
  Camera,
  Check,
  Layers,
  Package,
  Phone,
  Plus,
  ShieldAlert,
  Tag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { StatusTag } from "../components/StatusTag";
import { TactileCard } from "../components/TactileCard";
import { useAudioAssist } from "../context/AudioAssistContext";
import { useShop } from "../context/ShopContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import {
  api,
  formatInr,
  type InventoryIntelligence,
  type SupplierItem,
  type UdhaarRemindersResponse,
} from "../lib/api";

type StockTab = "all" | "expiring" | "reorder";

export function StockPage(): JSX.Element {
  const { refreshTick, triggerRefresh, openScanner, previewMode } = useShop();
  const { speakIfEnabled } = useAudioAssist();

  const isCompactFrame = previewMode === "mobile";

  const [tab, setTab] = useState<StockTab>("all");
  const [inventory, setInventory] = useState<InventoryIntelligence | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [reminders, setReminders] = useState<UdhaarRemindersResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Quick Wastage Modal
  const [wastageModal, setWastageModal] = useState<{
    productId: number;
    productName: string;
    unit: string;
    batchId?: number;
    maxQty: number;
    defaultReason: string;
  } | null>(null);
  const [wasteQty, setWasteQty] = useState<string>("1");
  const [wasteReason, setWasteReason] = useState<string>("spoiled");
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([api.getInventory(), api.listSuppliers(), api.getReminders()])
      .then(([inv, sups, rems]) => {
        if (active) {
          setInventory(inv);
          setSuppliers(sups);
          setReminders(rems);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const handleApplyClearance = async (
    productId: number,
    batchId: number,
    productName: string,
    discountPct: number
  ) => {
    setActionBanner(null);
    try {
      const res = await api.setClearanceOffer(productId, discountPct, batchId);
      triggerRefresh(true);
      setActionBanner(
        `${productName}: ${res.discount_pct}% clearance active (${formatInr(res.discounted_price)}) — ${res.warning_label}`
      );
      speakIfEnabled(
        `${productName} par ${res.discount_pct} percent clearance offer lag gaya hai. ${res.warning_label}.`,
        "assistant"
      );
    } catch (err) {
      setActionBanner(
        err instanceof Error ? err.message : "Clearance offer failed."
      );
    }
  };

  const handleSubmitWastage = async () => {
    if (!wastageModal) return;
    const qty = Number(wasteQty);
    if (Number.isNaN(qty) || qty <= 0) return;
    setSubmitting(true);
    setActionBanner(null);
    try {
      const res = await api.recordWastage({
        product_id: wastageModal.productId,
        batch_id: wastageModal.batchId,
        quantity: qty,
        reason: wasteReason,
      });
      triggerRefresh(true);
      setActionBanner(
        `Logged ${res.total_quantity} ${res.unit} ${res.product_name} loss (${formatInr(-res.total_loss_amount)} deducted from Net Profit).`
      );
      speakIfEnabled(
        `${res.product_name} ka ${res.total_quantity} ${res.unit} nuksaan ${res.total_loss_amount} rupaye darj ho gaya.`,
        "assistant"
      );
      setWastageModal(null);
    } catch (err) {
      setActionBanner(
        err instanceof Error ? err.message : "Could not record wastage."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveReminder = async (id: number) => {
    try {
      await api.resolveReminder(id);
      triggerRefresh(false);
    } catch {
      // non-blocking
    }
  };

  const scanPacketTap = useTapToSpeak({
    id: "stock-scan-packet",
    spokenLabel: "3-Mode AI Vision Scanner kholein — Packet, Supplier Bill ya Parchi scan karein",
    onAction: () => openScanner("packet"),
  });

  const scanBillTap = useTapToSpeak({
    id: "stock-scan-bill",
    spokenLabel: "Supplier Bill photo scan karke bulk restock karein",
    onAction: () => openScanner("supplier"),
  });

  const allTabTap = useTapToSpeak({
    id: "stock-tab-all",
    spokenLabel: "All Stock — Sabhi items aur FIFO batches dekhein",
    onAction: () => setTab("all"),
  });

  const expiringTabTap = useTapToSpeak({
    id: "stock-tab-expiring",
    spokenLabel: "Expiring aur Offers — Jaldi expire hone wale items dekhein",
    onAction: () => setTab("expiring"),
  });

  const reorderTabTap = useTapToSpeak({
    id: "stock-tab-reorder",
    spokenLabel: "Reorder aur Suppliers — Low stock aur supplier contacts dekhein",
    onAction: () => setTab("reorder"),
  });

  const cardGridClass = isCompactFrame
    ? "grid grid-cols-1 gap-3"
    : "grid grid-cols-1 gap-3 md:grid-cols-2";

  const expiringTotalCount =
    (inventory?.expiring_soon_count ?? 0) + (inventory?.expired_blocked_count ?? 0);

  return (
    <div className="flex min-w-0 flex-col gap-4 overflow-x-hidden">
      {/* 1. Top Page Header & Primary Actions (container-safe vertical stack) */}
      <div className="flex min-w-0 flex-col gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-extrabold tracking-tight text-ink dark:text-[#F8F6F0]">
            FIFO Stock, Clearance &amp; Suppliers
          </h2>
          <p className="text-xs font-semibold text-neutral-600 dark:text-[#A3ACBC]">
            Earliest expiry &amp; oldest batch sell first (5 old + 20 new)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={scanPacketTap.onClick}
            aria-label={scanPacketTap.ariaLabel}
            className={`tactile-btn inline-flex min-h-[48px] flex-1 basis-[150px] items-center justify-center gap-1.5 bg-indigoDeep px-3.5 text-xs font-extrabold text-white dark:bg-[#2563EB] ${scanPacketTap.armedClassName}`}
          >
            <Camera className="h-4 w-4 shrink-0 text-turmeric" />
            <span className="truncate">3-Mode Scanner</span>
          </button>

          <button
            type="button"
            onClick={scanBillTap.onClick}
            aria-label={scanBillTap.ariaLabel}
            className={`tactile-btn inline-flex min-h-[48px] flex-1 basis-[150px] items-center justify-center gap-1.5 bg-turmeric px-3.5 text-xs font-extrabold text-[#111111] ${scanBillTap.armedClassName}`}
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span className="truncate">Bulk Restock Bill</span>
          </button>
        </div>
      </div>

      {/* 2. Sub-Tab Bar (wrapping container so count pills never squeeze or overlap) */}
      <div className="flex w-full flex-wrap gap-2 rounded-xl border-2 border-ink bg-white p-1.5 shadow-tactile-sm dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
        <button
          type="button"
          onClick={allTabTap.onClick}
          aria-label={allTabTap.ariaLabel}
          className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-extrabold ${
            tab === "all"
              ? "border-2 border-ink bg-turmeric text-[#111111] dark:border-[#000000]"
              : "border-2 border-transparent text-neutral-700 hover:bg-cream dark:text-[#A3ACBC] dark:hover:bg-[#242A35] dark:hover:text-[#F8F6F0]"
          } ${allTabTap.armedClassName}`}
        >
          <span>All Stock</span>
          {inventory && (
            <span className="rounded bg-ink px-1.5 py-0.5 text-[10px] text-turmeric num-mono">
              {inventory.total_products}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={expiringTabTap.onClick}
          aria-label={expiringTabTap.ariaLabel}
          className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-extrabold ${
            tab === "expiring"
              ? "border-2 border-ink bg-turmeric text-[#111111] dark:border-[#000000]"
              : "border-2 border-transparent text-neutral-700 hover:bg-cream dark:text-[#A3ACBC] dark:hover:bg-[#242A35] dark:hover:text-[#F8F6F0]"
          } ${expiringTabTap.armedClassName}`}
        >
          <span>Expiring &amp; Offers</span>
          <span className="rounded bg-amber px-1.5 py-0.5 text-[10px] text-[#111111] num-mono">
            {expiringTotalCount}
          </span>
        </button>

        <button
          type="button"
          onClick={reorderTabTap.onClick}
          aria-label={reorderTabTap.ariaLabel}
          className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-extrabold ${
            tab === "reorder"
              ? "border-2 border-ink bg-turmeric text-[#111111] dark:border-[#000000]"
              : "border-2 border-transparent text-neutral-700 hover:bg-cream dark:text-[#A3ACBC] dark:hover:bg-[#242A35] dark:hover:text-[#F8F6F0]"
          } ${reorderTabTap.armedClassName}`}
        >
          <span>Reorder &amp; Suppliers</span>
          <span className="rounded bg-vermilion px-1.5 py-0.5 text-[10px] text-white num-mono">
            {inventory?.low_stock_count ?? 0}
          </span>
        </button>
      </div>

      {actionBanner && (
        <div className="break-words rounded-xl border-2 border-ink bg-turmeric/40 px-4 py-2.5 text-xs font-extrabold text-ink dark:border-[#FBBF24] dark:bg-[#451A03] dark:text-[#FBBF24]">
          {actionBanner}
        </div>
      )}

      {loading && !inventory ? (
        <TactileCard tone="white" className="p-6 text-center text-sm font-bold">
          Loading FIFO inventory...
        </TactileCard>
      ) : inventory ? (
        <>
          {/* 3. TAB 1: ALL STOCK — Clean 3-Band Vertical Product & FIFO Batch Cards */}
          {tab === "all" && (
            <div className={cardGridClass}>
              {inventory.products.map((prod) => {
                const activeBatches = prod.batches.filter((b) => b.qty_remaining > 0);
                const isExpiringSoon =
                  prod.days_to_earliest_expiry !== null &&
                  prod.days_to_earliest_expiry >= 0 &&
                  prod.days_to_earliest_expiry <= 30;

                return (
                  <TactileCard
                    key={prod.id}
                    tone="white"
                    className="flex min-w-0 flex-col gap-3 overflow-hidden p-4"
                  >
                    {/* Band 1: Title + Price & Total Qty Badge */}
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="flex min-w-0 items-start gap-1.5 text-base font-extrabold leading-snug text-ink dark:text-[#F8F6F0]">
                          <Package className="mt-0.5 h-4 w-4 shrink-0 text-indigoDeep dark:text-[#60A5FA]" />
                          <span className="min-w-0 break-words">{prod.name}</span>
                        </h3>
                        <p className="mt-0.5 text-xs font-bold text-neutral-600 num-mono dark:text-[#A3ACBC]">
                          Sell: {formatInr(prod.default_selling_price)} / {prod.unit}
                        </p>
                      </div>

                      <div className="shrink-0 rounded-xl border-2 border-ink bg-cream px-2.5 py-1 text-right dark:border-[#3E4656] dark:bg-[#242A35]">
                        <p className="text-[10px] font-extrabold uppercase text-neutral-600 dark:text-[#A3ACBC]">
                          Sellable
                        </p>
                        <p className="text-base font-extrabold text-ink num-mono dark:text-[#F8F6F0]">
                          {prod.sellable_qty} {prod.unit}
                        </p>
                      </div>
                    </div>

                    {/* Band 2: Status & Individual FIFO Batch Pills */}
                    <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5">
                      <StatusTag tone={prod.is_low_stock ? "vermilion" : "forest"}>
                        {prod.is_low_stock ? "LOW STOCK" : "IN STOCK"}
                      </StatusTag>

                      {isExpiringSoon && (
                        <StatusTag tone="amber">
                          EXPIRING IN {prod.days_to_earliest_expiry}D
                        </StatusTag>
                      )}

                      {prod.expired_qty > 0 && (
                        <StatusTag tone="vermilion">
                          {prod.expired_qty} {prod.unit} EXPIRED
                        </StatusTag>
                      )}

                      {prod.clearance_discount_pct > 0 && (
                        <StatusTag tone="indigo">
                          {prod.clearance_discount_pct}% OFF • {prod.clearance_note}
                        </StatusTag>
                      )}

                      <StatusTag tone="cream">
                        <Layers className="h-3 w-3 shrink-0" />
                        <span>{prod.batch_split_preview}</span>
                      </StatusTag>
                    </div>

                    {/* Individual FIFO Batch Chips */}
                    {activeBatches.length > 0 && (
                      <div className="flex w-full min-w-0 flex-wrap gap-1.5 rounded-xl border-2 border-ink/20 bg-cream p-2 dark:border-[#3E4656] dark:bg-[#242A35]">
                        {activeBatches.map((b, idx) => (
                          <span
                            key={b.id}
                            className={`inline-flex max-w-full items-center gap-1 rounded-md border border-ink px-2 py-1 text-[11px] font-bold num-mono dark:border-[#3E4656] ${
                              b.is_blocked_expired
                                ? "bg-red-100 text-vermilion dark:border-[#F87171] dark:bg-[#450A0A] dark:text-[#F87171]"
                                : "bg-white text-ink dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
                            }`}
                          >
                            <span className="truncate">
                              Batch {idx + 1}: {b.qty_remaining} ({b.batch_label}) •{" "}
                              {formatInr(b.cost_price)}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Band 3: Dedicated Full-Width Actions Footer */}
                    <div className="flex w-full flex-wrap items-center gap-2 border-t-2 border-ink/15 pt-2.5 dark:border-[#3E4656]">
                      <button
                        type="button"
                        disabled={prod.total_qty <= 0}
                        onClick={() => {
                          setWastageModal({
                            productId: prod.id,
                            productName: prod.name,
                            unit: prod.unit,
                            maxQty: prod.total_qty,
                            defaultReason: "spoiled",
                          });
                          setWasteQty("1");
                          setWasteReason("spoiled");
                        }}
                        className="inline-flex min-h-[44px] flex-1 basis-[130px] items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-red-50 px-3 text-xs font-extrabold text-vermilion disabled:opacity-50 dark:border-[#F87171] dark:bg-[#450A0A] dark:text-[#F87171]"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Log Spoilage</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openScanner("packet")}
                        className="inline-flex min-h-[44px] flex-1 basis-[110px] items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-cream px-3 text-xs font-extrabold text-ink hover:bg-turmeric dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:hover:bg-turmeric dark:hover:text-[#111111]"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span>Add Batch</span>
                      </button>

                      {isExpiringSoon && (
                        <button
                          type="button"
                          onClick={() => setTab("expiring")}
                          className="inline-flex min-h-[44px] flex-1 basis-[95px] items-center justify-center gap-1 rounded-xl border-2 border-ink bg-turmeric px-3 text-xs font-extrabold text-[#111111] dark:border-[#000000]"
                        >
                          <Tag className="h-3.5 w-3.5 shrink-0" />
                          <span>Offer</span>
                        </button>
                      )}
                    </div>
                  </TactileCard>
                );
              })}
            </div>
          )}

          {/* 4. TAB 2: EXPIRING & OFFERS */}
          {tab === "expiring" && (
            <div className="flex min-w-0 flex-col gap-4">
              <TactileCard tone="amberSoft" className="min-w-0 overflow-hidden p-4">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink dark:text-[#FBBF24]">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber dark:text-[#FBBF24]" />
                  <span>Near-Expiry Batches (≤ 30 Days — Clearance Eligible)</span>
                </h3>
                <div className="mt-3 flex flex-col gap-3">
                  {inventory.expiring_soon_batches.length === 0 ? (
                    <p className="text-xs font-bold text-neutral-600 dark:text-[#A3ACBC]">
                      No batches expiring within 30 days.
                    </p>
                  ) : (
                    inventory.expiring_soon_batches.map((b) => {
                      const effPrice =
                        b.clearance_discount_pct > 0
                          ? Number(
                              (
                                b.selling_price *
                                (1 - b.clearance_discount_pct / 100)
                              ).toFixed(2)
                            )
                          : b.selling_price;
                      const recovery = Number((effPrice * b.qty_remaining).toFixed(2));
                      return (
                        <div
                          key={b.batch_id}
                          className="flex min-w-0 flex-col gap-3 overflow-hidden rounded-xl border-2 border-ink bg-white p-3.5 dark:border-[#E2DDD0] dark:bg-[#1B1F27]"
                        >
                          {/* Dedicated Full-Width "Use before" Warning Banner Row */}
                          <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-amber-100 px-3 py-1.5 dark:border-[#FBBF24] dark:bg-[#451A03]">
                            <span className="text-xs font-extrabold text-ink dark:text-[#FBBF24]">
                              Use before {b.expiry_date}
                            </span>
                            <StatusTag tone="amber">{b.days_to_expiry}d left</StatusTag>
                          </div>

                          {/* Product & Margin Info */}
                          <div className="min-w-0">
                            <p className="break-words text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
                              {b.product_name} ({b.batch_label})
                            </p>
                            <p className="mt-1 break-words text-xs font-bold text-neutral-600 num-mono dark:text-[#A3ACBC]">
                              Qty: {b.qty_remaining} {b.unit} • Cost: {formatInr(b.cost_price)} •
                              Price: {formatInr(effPrice)} • Recovery: {formatInr(recovery)}
                            </p>
                            {b.clearance_discount_pct > 0 && (
                              <div className="mt-1.5">
                                <StatusTag tone="forest">
                                  Active: {b.clearance_discount_pct}% OFF ({b.clearance_note})
                                </StatusTag>
                              </div>
                            )}
                          </div>

                          {/* 3-Column Wrapping Clearance Discount Controls */}
                          <div className="flex flex-col gap-2 border-t-2 border-ink/15 pt-2.5 dark:border-[#3E4656]">
                            <span className="flex items-center gap-1.5 text-xs font-extrabold text-ink dark:text-[#F8F6F0]">
                              <Tag className="h-3.5 w-3.5 shrink-0 text-amber dark:text-[#FBBF24]" />
                              Apply 1-Click Clearance Discount:
                            </span>
                            <div className="grid w-full grid-cols-3 gap-2">
                              {[15, 20, 30].map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() =>
                                    void handleApplyClearance(
                                      b.product_id,
                                      b.batch_id,
                                      b.product_name,
                                      pct
                                    )
                                  }
                                  className={`min-h-[44px] rounded-xl border-2 border-ink px-2 text-xs font-extrabold dark:border-[#000000] ${
                                    b.clearance_discount_pct === pct
                                      ? "bg-forest text-white"
                                      : "bg-turmeric text-[#111111]"
                                  }`}
                                >
                                  {pct}% OFF
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </TactileCard>

              {inventory.expired_blocked_batches.length > 0 && (
                <TactileCard tone="vermilionSoft" className="min-w-0 overflow-hidden p-4">
                  <h3 className="flex items-center gap-2 text-sm font-extrabold text-vermilion dark:text-[#F87171]">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>Expired Stock (Strictly Blocked)</span>
                  </h3>
                  <div className="mt-3 flex flex-col gap-3">
                    {inventory.expired_blocked_batches.map((b) => (
                      <div
                        key={b.batch_id}
                        className="flex min-w-0 flex-col gap-3 overflow-hidden rounded-xl border-2 border-ink bg-white p-3.5 dark:border-[#E2DDD0] dark:bg-[#1B1F27]"
                      >
                        {/* Dedicated Full-Width Red EXPIRED Banner */}
                        <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-vermilion px-3 py-1.5 text-white dark:border-[#F87171]">
                          <span className="text-xs font-extrabold uppercase tracking-wide">
                            EXPIRED — BLOCKED FROM SALE
                          </span>
                          <span className="text-[11px] font-bold num-mono">
                            {b.expiry_date}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <p className="break-words text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
                            {b.product_name} ({b.batch_label})
                          </p>
                          <p className="mt-1 break-words text-xs font-bold text-vermilion num-mono dark:text-[#F87171]">
                            Qty: {b.qty_remaining} {b.unit} • Est. Loss:{" "}
                            {formatInr(-b.estimated_loss)}
                          </p>
                        </div>

                        {/* Wrapping Controls Row */}
                        <div className="flex w-full flex-wrap gap-2 border-t-2 border-ink/15 pt-2.5 dark:border-[#3E4656]">
                          <button
                            type="button"
                            disabled
                            title="Clearance offers are strictly blocked on expired stock"
                            className="min-h-[44px] flex-1 basis-[120px] cursor-not-allowed rounded-xl border-2 border-ink/40 bg-neutral-200 px-3 text-xs font-extrabold text-neutral-500 dark:border-[#3E4656] dark:bg-[#242A35] dark:text-[#6B7280]"
                          >
                            Offer Disabled
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setWastageModal({
                                productId: b.product_id,
                                productName: b.product_name,
                                unit: b.unit,
                                batchId: b.batch_id,
                                maxQty: b.qty_remaining,
                                defaultReason: "expired",
                              });
                              setWasteQty(String(b.qty_remaining));
                              setWasteReason("expired");
                            }}
                            className="tactile-btn inline-flex min-h-[44px] flex-1 basis-[170px] items-center justify-center gap-1.5 bg-vermilion px-3 text-xs font-extrabold text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            <span>Log Rotted / Expired Loss</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </TactileCard>
              )}
            </div>
          )}

          {/* 5. TAB 3: REORDER & SUPPLIERS */}
          {tab === "reorder" && (
            <div className="flex min-w-0 flex-col gap-4">
              {/* Low Stock Reorder Cards */}
              <div className={cardGridClass}>
                {inventory.low_stock_items.map((item) => (
                  <TactileCard
                    key={item.id}
                    tone="vermilionSoft"
                    className="flex min-w-0 flex-col gap-2.5 overflow-hidden p-4"
                  >
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                      <h3 className="min-w-0 break-words text-base font-extrabold text-ink dark:text-[#F8F6F0]">
                        {item.name}
                      </h3>
                      <StatusTag tone="vermilion">Reorder Now</StatusTag>
                    </div>
                    <p className="break-words text-xs font-bold text-neutral-700 num-mono dark:text-[#E2DDD0]">
                      Remaining: {item.sellable_qty} {item.unit} • Threshold:{" "}
                      {item.low_stock_threshold} {item.unit}
                    </p>
                    <div className="border-t-2 border-ink/15 pt-2 dark:border-[#3E4656]">
                      <button
                        type="button"
                        onClick={() => openScanner("supplier")}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-white px-3 text-xs font-extrabold text-ink hover:bg-turmeric dark:border-[#E2DDD0] dark:bg-[#1B1F27] dark:text-[#F8F6F0] dark:hover:bg-turmeric dark:hover:text-[#111111]"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" />
                        <span>Restock via Supplier Bill</span>
                      </button>
                    </div>
                  </TactileCard>
                ))}
              </div>

              {/* Suppliers Directory */}
              <TactileCard tone="white" className="min-w-0 overflow-hidden p-4">
                <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
                  <Truck className="h-4 w-4 shrink-0 text-indigoDeep dark:text-[#60A5FA]" />
                  <span>Suppliers &amp; Wholesale Contacts ({suppliers.length})</span>
                </h3>
                <div className={`mt-3 ${cardGridClass}`}>
                  {suppliers.map((sup) => (
                    <div
                      key={sup.id}
                      className="flex min-w-0 flex-col gap-1.5 overflow-hidden rounded-xl border-2 border-ink bg-cream p-3 text-xs dark:border-[#3E4656] dark:bg-[#242A35]"
                    >
                      <p className="break-words text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
                        {sup.name}
                      </p>
                      {sup.category && (
                        <div>
                          <StatusTag tone="turmeric">{sup.category}</StatusTag>
                        </div>
                      )}
                      {sup.phone && (
                        <p className="flex min-w-0 items-center gap-1.5 break-all font-bold text-neutral-700 num-mono dark:text-[#E2DDD0]">
                          <Phone className="h-3.5 w-3.5 shrink-0" />
                          <span>{sup.phone}</span>
                        </p>
                      )}
                      {sup.notes && (
                        <p className="break-words font-semibold text-neutral-600 dark:text-[#A3ACBC]">
                          {sup.notes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </TactileCard>

              {/* Pending Delivery / Reorder Reminders with Dedicated Footer Action */}
              {reminders && reminders.reminders.length > 0 && (
                <TactileCard tone="white" className="min-w-0 overflow-hidden p-4">
                  <h3 className="text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
                    Pending Reminders ({reminders.reminders.length})
                  </h3>
                  <div className="mt-3 flex flex-col gap-2.5">
                    {reminders.reminders.map((rem) => (
                      <div
                        key={rem.id}
                        className="flex min-w-0 flex-col gap-2.5 overflow-hidden rounded-xl border-2 border-ink bg-cream p-3 text-xs font-bold dark:border-[#3E4656] dark:bg-[#242A35]"
                      >
                        <div className="min-w-0">
                          <p className="break-words text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
                            {rem.message}
                          </p>
                          <p className="mt-0.5 text-[11px] font-bold text-neutral-600 num-mono dark:text-[#A3ACBC]">
                            {rem.reminder_type.toUpperCase()}
                            {rem.due_date ? ` • Due ${rem.due_date}` : ""}
                          </p>
                        </div>
                        <div className="flex w-full border-t-2 border-ink/15 pt-2 dark:border-[#3E4656]">
                          <button
                            type="button"
                            onClick={() => void handleResolveReminder(rem.id)}
                            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-forest px-3 text-xs font-extrabold text-white dark:border-[#E2DDD0]"
                          >
                            <Check className="h-4 w-4 shrink-0" />
                            <span>Check Off Reminder</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </TactileCard>
              )}
            </div>
          )}
        </>
      ) : null}

      {/* MODAL: Log Spoilage / Expired Loss */}
      {wastageModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 dark:bg-black/75">
          <div className="w-full max-w-md rounded-2xl border-2 border-ink bg-cream p-5 shadow-tactile-lg dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="min-w-0 break-words text-base font-extrabold text-ink dark:text-[#F8F6F0]">
                Log Loss: {wastageModal.productName}
              </h3>
              <button
                type="button"
                onClick={() => setWastageModal(null)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                  Quantity ({wastageModal.unit} • max {wastageModal.maxQty})
                </span>
                <input
                  type="number"
                  min="0.5"
                  max={wastageModal.maxQty}
                  step="0.5"
                  value={wasteQty}
                  onChange={(e) => setWasteQty(e.target.value)}
                  className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                  Reason
                </span>
                <select
                  value={wasteReason}
                  onChange={(e) => setWasteReason(e.target.value)}
                  className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                >
                  <option value="spoiled">Spoiled / Rotted</option>
                  <option value="expired">Expired</option>
                  <option value="damaged">Damaged Packet</option>
                </select>
              </label>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitWastage()}
                className="tactile-btn bg-vermilion text-sm font-extrabold text-white"
              >
                {submitting ? "Logging Loss..." : "Confirm Write-Off (Deducts from Net Profit)"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
