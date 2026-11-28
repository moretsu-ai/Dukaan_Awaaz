import { useEffect, useState } from "react";
import {
  AlertCircle,
  Camera,
  Check,
  Layers,
  Package,
  Phone,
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
  const { refreshTick, triggerRefresh, openScanner } = useShop();
  const { speak } = useAudioAssist();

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
      speak(
        `${productName} par ${res.discount_pct} percent clearance offer lag gaya hai. ${res.warning_label}.`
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
      speak(
        `${res.product_name} ka ${res.total_quantity} ${res.unit} nuksaan ${res.total_loss_amount} rupaye darj ho gaya.`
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-ink">
            FIFO Stock, Clearance &amp; Suppliers
          </h2>
          <p className="text-xs font-semibold text-neutral-600">
            Earliest expiry &amp; oldest batch sell first (5 old + 20 new)
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={scanPacketTap.onClick}
            aria-label={scanPacketTap.ariaLabel}
            className={`tactile-btn inline-flex items-center gap-1.5 bg-indigoDeep px-3.5 text-xs font-extrabold text-white ${scanPacketTap.armedClassName}`}
          >
            <Camera className="h-4 w-4 text-turmeric" />
            3-Mode Scanner
          </button>

          <button
            type="button"
            onClick={scanBillTap.onClick}
            aria-label={scanBillTap.ariaLabel}
            className={`tactile-btn inline-flex items-center gap-1.5 bg-turmeric px-3.5 text-xs font-extrabold text-ink ${scanBillTap.armedClassName}`}
          >
            Bulk Restock Bill
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="inline-flex w-fit flex-wrap rounded-xl border-2 border-ink bg-white p-1 shadow-tactile-sm">
        {(
          [
            { key: "all", label: "All Stock" },
            {
              key: "expiring",
              label: `Expiring & Offers (${
                (inventory?.expiring_soon_count ?? 0) + (inventory?.expired_blocked_count ?? 0)
              })`,
            },
            {
              key: "reorder",
              label: `Reorder & Suppliers (${inventory?.low_stock_count ?? 0})`,
            },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-extrabold ${
              tab === item.key
                ? "border-2 border-ink bg-turmeric text-ink"
                : "text-neutral-700"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {actionBanner && (
        <div className="rounded-xl border-2 border-ink bg-turmeric/40 px-4 py-2.5 text-xs font-extrabold text-ink">
          {actionBanner}
        </div>
      )}

      {loading && !inventory ? (
        <TactileCard tone="white" className="p-6 text-center text-sm font-bold">
          Loading FIFO inventory...
        </TactileCard>
      ) : inventory ? (
        <>
          {/* TAB 1: ALL STOCK */}
          {tab === "all" && (
            <div className="grid gap-3 md:grid-cols-2">
              {inventory.products.map((prod) => (
                <TactileCard key={prod.id} tone="white" className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-base font-extrabold text-ink">
                        <Package className="h-4 w-4 text-indigoDeep" />
                        {prod.name}
                      </h3>
                      <p className="mt-0.5 text-xs font-bold text-neutral-600 num-mono">
                        Sell: {formatInr(prod.default_selling_price)} / {prod.unit}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xl font-extrabold text-ink num-mono">
                        {prod.sellable_qty} {prod.unit}
                      </p>
                      <StatusTag tone={prod.is_low_stock ? "vermilion" : "forest"}>
                        {prod.is_low_stock ? "Low Stock" : "In Stock"}
                      </StatusTag>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <StatusTag tone="cream">
                      <Layers className="h-3 w-3" />
                      {prod.batch_split_preview}
                    </StatusTag>
                    {prod.clearance_discount_pct > 0 && (
                      <StatusTag tone="amber">
                        {prod.clearance_discount_pct}% OFF • {prod.clearance_note}
                      </StatusTag>
                    )}
                    {prod.expired_qty > 0 && (
                      <StatusTag tone="vermilion">
                        {prod.expired_qty} {prod.unit} EXPIRED BLOCKED
                      </StatusTag>
                    )}
                  </div>

                  <div className="mt-3 flex justify-end">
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
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border-2 border-ink bg-red-50 px-3 text-xs font-extrabold text-vermilion"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Log Spoilage / Loss
                    </button>
                  </div>
                </TactileCard>
              ))}
            </div>
          )}

          {/* TAB 2: EXPIRING & OFFERS */}
          {tab === "expiring" && (
            <div className="flex flex-col gap-4">
              <TactileCard tone="amberSoft" className="p-4">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
                  <AlertCircle className="h-4 w-4 text-amber" />
                  Near-Expiry Batches (≤ 30 Days — Clearance Eligible)
                </h3>
                <div className="mt-3 flex flex-col gap-2.5">
                  {inventory.expiring_soon_batches.length === 0 ? (
                    <p className="text-xs font-bold text-neutral-600">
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
                          className="flex flex-col gap-2.5 rounded-xl border-2 border-ink bg-white p-3.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-extrabold text-ink">
                                {b.product_name} ({b.batch_label})
                              </p>
                              <p className="text-xs font-bold text-neutral-600 num-mono">
                                Qty: {b.qty_remaining} {b.unit} • Cost: {formatInr(b.cost_price)} •
                                Price: {formatInr(effPrice)} • Recovery: {formatInr(recovery)}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <StatusTag tone="amber">{b.days_to_expiry}d left</StatusTag>
                              <StatusTag tone="indigo">
                                Use before {b.expiry_date}
                              </StatusTag>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/15 pt-2.5">
                            <span className="flex items-center gap-1 text-xs font-extrabold text-ink">
                              <Tag className="h-3.5 w-3.5 text-amber" />
                              {b.clearance_discount_pct > 0
                                ? `Active: ${b.clearance_discount_pct}% OFF (${b.clearance_note})`
                                : "Apply 1-Click Clearance Offer:"}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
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
                                  className={`min-h-[38px] rounded-lg border-2 border-ink px-3 text-xs font-extrabold ${
                                    b.clearance_discount_pct === pct
                                      ? "bg-forest text-white"
                                      : "bg-turmeric text-ink"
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
                <TactileCard tone="vermilionSoft" className="p-4">
                  <h3 className="flex items-center gap-2 text-sm font-extrabold text-vermilion">
                    <ShieldAlert className="h-4 w-4" />
                    EXPIRED — BLOCKED FROM SALE &amp; CLEARANCE
                  </h3>
                  <div className="mt-3 flex flex-col gap-2.5">
                    {inventory.expired_blocked_batches.map((b) => (
                      <div
                        key={b.batch_id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-ink bg-white p-3.5"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-extrabold text-ink">
                              {b.product_name} ({b.batch_label})
                            </p>
                            <StatusTag tone="vermilion">
                              EXPIRED — BLOCKED FROM SALE
                            </StatusTag>
                          </div>
                          <p className="mt-1 text-xs font-bold text-vermilion num-mono">
                            Expired: {b.expiry_date} • Qty: {b.qty_remaining} {b.unit} • Est. Loss:{" "}
                            {formatInr(-b.estimated_loss)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled
                            title="Clearance offers are strictly blocked on expired stock"
                            className="min-h-[40px] cursor-not-allowed rounded-lg border-2 border-ink/40 bg-neutral-200 px-3 text-xs font-extrabold text-neutral-500"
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
                            className="tactile-btn inline-flex items-center gap-1.5 bg-vermilion px-3 text-xs font-extrabold text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Log Rotted / Expired Loss
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </TactileCard>
              )}
            </div>
          )}

          {/* TAB 3: REORDER & SUPPLIERS */}
          {tab === "reorder" && (
            <div className="flex flex-col gap-4">
              <div className="grid gap-3 md:grid-cols-2">
                {inventory.low_stock_items.map((item) => (
                  <TactileCard key={item.id} tone="vermilionSoft" className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-extrabold text-ink">{item.name}</h3>
                      <StatusTag tone="vermilion">Reorder Now</StatusTag>
                    </div>
                    <p className="mt-2 text-xs font-bold text-neutral-700 num-mono">
                      Remaining: {item.sellable_qty} {item.unit} (Threshold:{" "}
                      {item.low_stock_threshold} {item.unit})
                    </p>
                  </TactileCard>
                ))}
              </div>

              {/* Suppliers Directory */}
              <TactileCard tone="white" className="p-4">
                <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                  <Truck className="h-4 w-4 text-indigoDeep" />
                  Suppliers &amp; Wholesale Contacts ({suppliers.length})
                </h3>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {suppliers.map((sup) => (
                    <div
                      key={sup.id}
                      className="rounded-xl border-2 border-ink bg-cream p-3 text-xs"
                    >
                      <p className="text-sm font-extrabold text-ink">{sup.name}</p>
                      {sup.category && (
                        <StatusTag tone="turmeric" className="mt-1">
                          {sup.category}
                        </StatusTag>
                      )}
                      {sup.phone && (
                        <p className="mt-1.5 flex items-center gap-1 font-bold text-neutral-700 num-mono">
                          <Phone className="h-3.5 w-3.5" /> {sup.phone}
                        </p>
                      )}
                      {sup.notes && (
                        <p className="mt-1 font-semibold text-neutral-600">{sup.notes}</p>
                      )}
                    </div>
                  ))}
                </div>
              </TactileCard>

              {/* Pending Delivery / Reorder Reminders with 1-Tap Checkoff */}
              {reminders && reminders.reminders.length > 0 && (
                <TactileCard tone="white" className="p-4">
                  <h3 className="text-sm font-extrabold text-ink">
                    Pending Reminders ({reminders.reminders.length})
                  </h3>
                  <div className="mt-2.5 flex flex-col gap-2">
                    {reminders.reminders.map((rem) => (
                      <div
                        key={rem.id}
                        className="flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-cream px-3 py-2 text-xs font-bold"
                      >
                        <div>
                          <p className="font-extrabold text-ink">{rem.message}</p>
                          <p className="text-[11px] text-neutral-600">
                            {rem.reminder_type.toUpperCase()}
                            {rem.due_date ? ` • Due ${rem.due_date}` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleResolveReminder(rem.id)}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border-2 border-ink bg-forest px-3 text-xs font-extrabold text-white"
                        >
                          <Check className="h-3.5 w-3.5" /> Check Off
                        </button>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4">
          <div className="w-full max-w-md rounded-2xl border-2 border-ink bg-cream p-5 shadow-tactile-lg">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-ink">
                Log Loss: {wastageModal.productName}
              </h3>
              <button
                type="button"
                onClick={() => setWastageModal(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-extrabold text-neutral-700">
                  Quantity ({wastageModal.unit} • max {wastageModal.maxQty})
                </span>
                <input
                  type="number"
                  min="0.5"
                  max={wastageModal.maxQty}
                  step="0.5"
                  value={wasteQty}
                  onChange={(e) => setWasteQty(e.target.value)}
                  className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold num-mono"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-extrabold text-neutral-700">Reason</span>
                <select
                  value={wasteReason}
                  onChange={(e) => setWasteReason(e.target.value)}
                  className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold"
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
