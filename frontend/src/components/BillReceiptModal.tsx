import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, Printer, Trash2, Volume2, X } from "lucide-react";
import { StatusTag } from "./StatusTag";
import { useAudioAssist } from "../context/AudioAssistContext";
import { useShop, type DraftBillLine } from "../context/ShopContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import {
  api,
  formatInr,
  type BillPreview,
  type ProductIntelligence,
} from "../lib/api";

type PaymentMode = "cash" | "upi" | "credit" | "mixed";

export function BillReceiptModal(): JSX.Element | null {
  const {
    shop,
    receiptModal,
    closeReceiptModal,
    triggerRefresh,
  } = useShop();
  const { speakIfEnabled } = useAudioAssist();

  const [products, setProducts] = useState<ProductIntelligence[]>([]);
  const [draftLines, setDraftLines] = useState<DraftBillLine[]>([]);
  const [selectedProdId, setSelectedProdId] = useState<string>("");
  const [addQty, setAddQty] = useState<string>("1");
  const [customerName, setCustomerName] = useState<string>("");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [cashSplit, setCashSplit] = useState<string>("");
  const [creditSplit, setCreditSplit] = useState<string>("");
  const [committedBill, setCommittedBill] = useState<BillPreview | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const announcedBillRef = useRef<string | null>(null);

  useEffect(() => {
    if (!receiptModal) {
      announcedBillRef.current = null;
      return;
    }
    setErrorMsg(null);
    if (receiptModal.mode === "existing" && receiptModal.existingBill) {
      setCommittedBill(receiptModal.existingBill);
      setCustomerName(receiptModal.existingBill.customer_name ?? "");
      const billKey = receiptModal.existingBill.bill_number;
      if (announcedBillRef.current !== billKey) {
        announcedBillRef.current = billKey;
        speakIfEnabled(
          `Kul ${receiptModal.existingBill.grand_total} rupaye ka bill bana. Print karna hai ya nahi?`,
          "scanner"
        );
      }
    } else {
      setCommittedBill(null);
      setDraftLines(receiptModal.draftItems ?? []);
      setCustomerName(receiptModal.customerName ?? "");
      setPaymentMode("cash");
      setCashSplit("");
      setCreditSplit("");
      void api.getInventory().then((inv) => {
        setProducts(inv.products);
        if (inv.products.length > 0) {
          setSelectedProdId(String(inv.products[0].id));
        }
      });
    }
  }, [receiptModal, speakIfEnabled]);

  const draftGrandTotal = useMemo(
    () =>
      draftLines.reduce(
        (sum, line) => sum + Number(line.unit_price) * Number(line.quantity),
        0
      ),
    [draftLines]
  );

  const handleConfirmAndSaveBill = async (): Promise<BillPreview | null> => {
    if (committedBill) return committedBill;
    if (draftLines.length === 0) {
      setErrorMsg("Add at least one item to generate a bill.");
      return null;
    }
    if ((paymentMode === "credit" || (paymentMode === "mixed" && Number(creditSplit) > 0)) && !customerName.trim()) {
      setErrorMsg("Enter customer name for Udhaar (Credit) billing.");
      return null;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const cashVal = paymentMode === "mixed" ? Number(cashSplit) || 0 : undefined;
      const creditVal = paymentMode === "mixed" ? Number(creditSplit) || 0 : undefined;
      const upiVal =
        paymentMode === "mixed"
          ? Math.max(0, Number((draftGrandTotal - (cashVal ?? 0) - (creditVal ?? 0)).toFixed(2)))
          : undefined;

      const created = await api.createBill({
        source: receiptModal?.source ?? "manual",
        customer_name: customerName.trim() || undefined,
        payment_mode: paymentMode,
        cash_amount: cashVal,
        upi_amount: upiVal,
        credit_amount: creditVal,
        items: draftLines.map((l) => ({
          product_id: l.product_id ?? undefined,
          product_name: l.product_name,
          quantity: l.quantity,
          unit_price: l.unit_price > 0 ? l.unit_price : undefined,
        })),
      });

      const preview: BillPreview = {
        bill_id: created.id,
        bill_number: created.bill_number,
        source: created.source,
        customer_id: created.customer_id,
        customer_name: created.customer_name,
        payment_mode: created.payment_mode,
        cash_amount: created.cash_amount,
        upi_amount: created.upi_amount,
        credit_amount: created.credit_amount,
        subtotal: created.subtotal,
        discount_total: created.discount_total,
        grand_total: created.grand_total,
        printed: created.printed,
        items: created.items.map((it) => ({
          product_name: it.product_name,
          quantity: it.quantity,
          unit: it.unit,
          unit_price: it.unit_price,
          discount_amount: it.discount_amount,
          line_total: it.line_total,
          clearance_applied: it.clearance_applied,
          clearance_note: it.clearance_note,
        })),
      };

      setCommittedBill(preview);
      triggerRefresh(true);
      speakIfEnabled(
        `Kul ${preview.grand_total} rupaye ka bill bana. Print karna hai ya nahi?`,
        "scanner"
      );
      return preview;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not record bill.");
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintNow = async () => {
    const bill = committedBill ?? (await handleConfirmAndSaveBill());
    if (!bill) return;
    try {
      await api.markBillPrinted(bill.bill_id);
      setCommittedBill({ ...bill, printed: true });
      triggerRefresh(false);
    } catch {
      // still print even if mark printed fails
    }
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  const printTap = useTapToSpeak({
    id: "receipt-print-now",
    spokenLabel: "Haan, thermal receipt print karein",
    onAction: () => void handlePrintNow(),
  });

  const saveOnlyTap = useTapToSpeak({
    id: "receipt-save-no-print",
    spokenLabel: "Bina print kiye bill save karein",
    onAction: () => {
      void (async () => {
        const res = await handleConfirmAndSaveBill();
        if (res) closeReceiptModal();
      })();
    },
  });

  if (!receiptModal) return null;

  const shopName = shop?.name ?? "Gupta Kirana Store";
  const displayItems = committedBill
    ? committedBill.items
    : draftLines.map((l) => ({
        product_name: l.product_name,
        quantity: l.quantity,
        unit: l.unit,
        unit_price: l.unit_price,
        discount_amount: 0,
        line_total: Number((l.quantity * l.unit_price).toFixed(2)),
        clearance_applied: false,
        clearance_note: l.clearance_note ?? null,
      }));
  const displayTotal = committedBill ? committedBill.grand_total : draftGrandTotal;

  const handleAddProductToDraft = () => {
    const prod = products.find((p) => String(p.id) === selectedProdId);
    const qty = Number(addQty);
    if (!prod || Number.isNaN(qty) || qty <= 0) return;
    setDraftLines((prev) => [
      ...prev,
      {
        product_id: prod.id,
        product_name: prod.name,
        quantity: qty,
        unit: prod.unit,
        unit_price: prod.default_selling_price,
        clearance_note: prod.clearance_note,
      },
    ]);
    setAddQty("1");
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-3 dark:bg-black/80 sm:p-5">
        <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border-2 border-ink bg-cream shadow-tactile-lg dark:border-[#E2DDD0] dark:bg-[#111318]">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b-2 border-ink bg-turmeric px-4 py-3 text-[#111111] dark:border-[#000000]">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider">
                {committedBill ? "Bill Confirmed • Print karein?" : "Instant Bill Builder"}
              </p>
              <h2 className="text-base font-extrabold">
                {committedBill ? committedBill.bill_number : shopName}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  speakIfEnabled(
                    `Kul ${displayTotal} rupaye ka bill bana. Print karna hai ya nahi?`,
                    "manual"
                  )
                }
                aria-label="Speak bill total"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-[#111111] bg-white text-[#111111]"
              >
                <Volume2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={closeReceiptModal}
                aria-label="Close receipt modal"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-[#111111] bg-white text-[#111111]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Receipt Body */}
          <div className="flex-1 overflow-y-auto p-4">
            {/* Draft item adder when creating manual/parchi bill */}
            {!committedBill && (
              <div className="mb-4 rounded-xl border-2 border-ink bg-white p-3 dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
                <p className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                  Add Item from Stock (Persistent Saved Prices)
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <select
                    value={selectedProdId}
                    onChange={(e) => setSelectedProdId(e.target.value)}
                    className="h-11 min-w-[160px] flex-1 rounded-xl border-2 border-ink bg-cream px-2.5 text-xs font-extrabold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatInr(p.default_selling_price)}/{p.unit} • {p.sellable_qty} left)
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={addQty}
                    onChange={(e) => setAddQty(e.target.value)}
                    className="h-11 w-20 rounded-xl border-2 border-ink bg-cream px-2.5 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  />
                  <button
                    type="button"
                    onClick={handleAddProductToDraft}
                    className="tactile-btn inline-flex items-center gap-1 bg-indigoDeep px-3 text-xs font-extrabold text-white dark:bg-[#2563EB]"
                  >
                    <Plus className="h-4 w-4" /> Add
                  </button>
                </div>

                {/* Payment Mode & Customer */}
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Customer name (required for Credit)"
                    className="h-11 rounded-xl border-2 border-ink bg-cream px-3 text-xs font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                  />
                  <div className="grid grid-cols-4 gap-1 rounded-xl border-2 border-ink bg-cream p-1 dark:border-[#E2DDD0] dark:bg-[#242A35]">
                    {(["cash", "upi", "credit", "mixed"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMode(m)}
                        className={`min-h-[34px] rounded-lg text-[11px] font-extrabold uppercase ${
                          paymentMode === m
                            ? "border border-[#111111] bg-turmeric text-[#111111]"
                            : "text-neutral-700 dark:text-[#A3ACBC]"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {paymentMode === "mixed" && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="0"
                      value={cashSplit}
                      onChange={(e) => setCashSplit(e.target.value)}
                      placeholder="Cash ₹"
                      className="h-10 rounded-lg border-2 border-ink bg-cream px-2.5 text-xs font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                    />
                    <input
                      type="number"
                      min="0"
                      value={creditSplit}
                      onChange={(e) => setCreditSplit(e.target.value)}
                      placeholder="Udhaar (Credit) ₹"
                      className="h-10 rounded-lg border-2 border-ink bg-cream px-2.5 text-xs font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Thermal Receipt Preview Card */}
            <div className="rounded-xl border-2 border-ink bg-white p-4 shadow-tactile-sm dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
              <div className="border-b-2 border-dashed border-ink pb-2.5 text-center dark:border-[#3E4656]">
                <p className="text-base font-extrabold uppercase tracking-wide text-ink dark:text-[#F8F6F0]">
                  {shopName}
                </p>
                <p className="text-[11px] font-bold text-neutral-600 num-mono dark:text-[#A3ACBC]">
                  {committedBill?.bill_number ?? "DRAFT RECEIPT"} •{" "}
                  {new Date().toLocaleString("en-IN")}
                </p>
                {customerName && (
                  <p className="mt-0.5 text-xs font-extrabold text-ink dark:text-[#F8F6F0]">
                    Customer: {customerName}
                  </p>
                )}
              </div>

              <div className="mt-3 flex flex-col gap-2">
                {displayItems.length === 0 ? (
                  <p className="py-4 text-center text-xs font-bold text-neutral-500 dark:text-[#A3ACBC]">
                    No items in bill yet.
                  </p>
                ) : (
                  displayItems.map((it, idx) => (
                    <div
                      key={`${it.product_name}-${idx}`}
                      className="flex items-start justify-between gap-2 border-b border-ink/15 pb-2 text-xs dark:border-[#3E4656]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-extrabold text-ink dark:text-[#F8F6F0]">
                          {it.product_name}
                        </p>
                        <p className="text-[11px] font-semibold text-neutral-600 num-mono dark:text-[#A3ACBC]">
                          {it.quantity} {it.unit} × {formatInr(it.unit_price)}
                        </p>
                        {it.clearance_note && (
                          <StatusTag tone="amber" className="mt-1">
                            {it.clearance_note}
                          </StatusTag>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-ink num-mono dark:text-[#F8F6F0]">
                          {formatInr(it.line_total)}
                        </span>
                        {!committedBill && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftLines((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Remove line"
                            className="rounded border border-ink p-1 text-vermilion dark:border-[#F87171] dark:text-[#F87171]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-3 flex items-center justify-between border-t-2 border-dashed border-ink pt-3 dark:border-[#3E4656]">
                <div>
                  <p className="text-xs font-extrabold uppercase text-neutral-600 dark:text-[#A3ACBC]">
                    Grand Total
                  </p>
                  <StatusTag tone="ink" className="mt-1">
                    {(committedBill?.payment_mode ?? paymentMode).toUpperCase()}
                  </StatusTag>
                </div>
                <p className="text-2xl font-extrabold text-ink num-mono dark:text-[#F8F6F0]">
                  {formatInr(displayTotal)}
                </p>
              </div>
            </div>

            {errorMsg && (
              <p className="mt-3 rounded-xl border-2 border-ink bg-red-50 px-3 py-2 text-xs font-bold text-vermilion dark:border-[#F87171] dark:bg-[#450A0A] dark:text-[#F87171]">
                {errorMsg}
              </p>
            )}
          </div>

          {/* Print Prompt Footer */}
          <div className="grid grid-cols-1 gap-2 border-t-2 border-ink bg-white p-3.5 dark:border-[#E2DDD0] dark:bg-[#1B1F27] sm:grid-cols-2">
            <button
              type="button"
              disabled={submitting || displayItems.length === 0}
              onClick={printTap.onClick}
              aria-label={printTap.ariaLabel}
              className={`tactile-btn flex items-center justify-center gap-2 bg-ink text-sm font-extrabold text-turmeric dark:bg-turmeric dark:text-[#111111] ${printTap.armedClassName}`}
            >
              <Printer className="h-4 w-4" />
              {committedBill ? "Haan — Print Receipt" : "Save & Print Receipt"}
            </button>

            <button
              type="button"
              disabled={submitting || (!committedBill && displayItems.length === 0)}
              onClick={committedBill ? closeReceiptModal : saveOnlyTap.onClick}
              aria-label={committedBill ? "Close without printing" : saveOnlyTap.ariaLabel}
              className={`tactile-btn flex items-center justify-center gap-2 bg-cream text-sm font-extrabold text-ink dark:bg-[#242A35] dark:text-[#F8F6F0] ${
                !committedBill ? saveOnlyTap.armedClassName : ""
              }`}
            >
              <Check className="h-4 w-4" />
              {committedBill ? "Nahi — Done" : "Save Without Print"}
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated 58mm/80mm Thermal Print-Only Container */}
      <div className="print-receipt-only">
        <div style={{ textAlign: "center", fontWeight: 700, fontSize: "13px" }}>
          {shopName}
        </div>
        <div style={{ textAlign: "center", fontSize: "10px" }}>
          {committedBill?.bill_number ?? "RECEIPT"} | {new Date().toLocaleString("en-IN")}
        </div>
        {customerName && (
          <div style={{ textAlign: "center", fontSize: "10px" }}>
            Customer: {customerName}
          </div>
        )}
        <div className="print-receipt-divider" />
        {displayItems.map((it, idx) => (
          <div key={idx} style={{ marginBottom: "4px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
              <span>{it.product_name}</span>
              <span>{formatInr(it.line_total)}</span>
            </div>
            <div style={{ fontSize: "10px" }}>
              {it.quantity} {it.unit} x {formatInr(it.unit_price)}
            </div>
            {it.clearance_note && (
              <div style={{ fontSize: "10px", fontWeight: 700 }}>* {it.clearance_note}</div>
            )}
          </div>
        ))}
        <div className="print-receipt-divider" />
        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "13px" }}>
          <span>TOTAL ({(committedBill?.payment_mode ?? paymentMode).toUpperCase()})</span>
          <span>{formatInr(displayTotal)}</span>
        </div>
        <div className="print-receipt-divider" />
        <div style={{ textAlign: "center", fontSize: "10px" }}>
          Dhanyavaad! Powered by DukaanAwaaz
        </div>
      </div>
    </>
  );
}
