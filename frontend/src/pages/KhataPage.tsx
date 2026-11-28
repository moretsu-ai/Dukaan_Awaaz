import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  IndianRupee,
  Phone,
  Plus,
  UserPlus,
  Users,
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
  type HouseholdView,
  type KhataCustomersResponse,
  type LedgerResponse,
  type PnLPeriod,
  type UdhaarRemindersResponse,
} from "../lib/api";

type KhataTab = "udhaar" | "ledger";
type LedgerFilter = "all" | "cash" | "upi" | "credit" | "loss";

interface ContactPickerNavigator {
  contacts?: {
    select: (
      properties: string[],
      options?: { multiple?: boolean }
    ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
}

export function KhataPage(): JSX.Element {
  const { refreshTick, triggerRefresh, previewMode } = useShop();
  const { speak } = useAudioAssist();

  const isCompactFrame = previewMode === "mobile";

  const [tab, setTab] = useState<KhataTab>("udhaar");
  const [ledgerPeriod, setLedgerPeriod] = useState<PnLPeriod | "all">("all");
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>("all");

  const [khata, setKhata] = useState<KhataCustomersResponse | null>(null);
  const [ledger, setLedger] = useState<LedgerResponse | null>(null);
  const [reminders, setReminders] = useState<UdhaarRemindersResponse | null>(null);
  const [expandedHouseholdIds, setExpandedHouseholdIds] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Modals: Udhaar / Repayment / Link Relative / Save Contact
  const [udhaarModal, setUdhaarModal] = useState<{
    mode: "credit_given" | "payment_received";
    customerId?: number;
    customerName: string;
  } | null>(null);
  const [udhaarAmt, setUdhaarAmt] = useState<string>("");
  const [udhaarPayMode, setUdhaarPayMode] = useState<"cash" | "upi">("cash");
  const [udhaarNote, setUdhaarNote] = useState<string>("");

  const [relativeModal, setRelativeModal] = useState<{
    parentId?: number;
    parentName: string;
  } | null>(null);
  const [relName, setRelName] = useState<string>("");
  const [relLabel, setRelLabel] = useState<string>("ladka");
  const [relPhone, setRelPhone] = useState<string>("");

  const [contactModal, setContactModal] = useState<{
    customerId: number;
    customerName: string;
    phone: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const periodParam = ledgerPeriod === "all" ? undefined : ledgerPeriod;
    Promise.all([
      api.listKhataCustomers(),
      api.getLedger(periodParam),
      api.getReminders(),
    ])
      .then(([k, l, r]) => {
        if (active) {
          setKhata(k);
          setLedger(l);
          setReminders(r);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ledgerPeriod, refreshTick]);

  const toggleExpand = (id: number) => {
    setExpandedHouseholdIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSubmitUdhaar = async () => {
    if (!udhaarModal) return;
    const amt = Number(udhaarAmt);
    if (!udhaarModal.customerName.trim() || Number.isNaN(amt) || amt <= 0) {
      setActionMsg("Enter valid customer name and amount.");
      return;
    }
    setSubmitting(true);
    setActionMsg(null);
    try {
      await api.recordUdhaar({
        customer_id: udhaarModal.customerId,
        customer_name: udhaarModal.customerName.trim(),
        amount: amt,
        txn_type: udhaarModal.mode,
        payment_mode: udhaarModal.mode === "payment_received" ? udhaarPayMode : "credit",
        note: udhaarNote.trim() || undefined,
      });
      triggerRefresh(true);
      speak(
        udhaarModal.mode === "payment_received"
          ? `${udhaarModal.customerName} se ${amt} rupaye jama ho gaye.`
          : `${udhaarModal.customerName} ke khate mein ${amt} rupaye udhaar darj ho gaya.`
      );
      setUdhaarModal(null);
      setUdhaarAmt("");
      setUdhaarNote("");
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Udhaar entry failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitRelative = async () => {
    if (!relativeModal || !relName.trim()) {
      setActionMsg("Enter relative name.");
      return;
    }
    setSubmitting(true);
    setActionMsg(null);
    try {
      await api.linkRelative({
        parent_customer_id: relativeModal.parentId,
        parent_name: relativeModal.parentName,
        relative_name: relName.trim(),
        relation_label: relLabel.trim() || "ladka",
        phone: relPhone.trim() || undefined,
      });
      triggerRefresh(true);
      speak(`${relName.trim()} ko ${relativeModal.parentName} ke parivaar se jod diya gaya.`);
      setRelativeModal(null);
      setRelName("");
      setRelPhone("");
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Could not link relative.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkContactClick = async (
    customerId: number,
    customerName: string,
    currentPhone: string | null
  ) => {
    const nav = navigator as unknown as ContactPickerNavigator;
    if (nav.contacts && typeof nav.contacts.select === "function") {
      try {
        const picked = await nav.contacts.select(["name", "tel"], { multiple: false });
        const tel = picked?.[0]?.tel?.[0];
        if (tel) {
          await api.saveContact({
            customer_id: customerId,
            customer_name: customerName,
            phone: tel,
          });
          triggerRefresh(false);
          speak(`${customerName} ka phone number save ho gaya.`);
          return;
        }
      } catch {
        // fallback cleanly to manual modal
      }
    }
    setContactModal({
      customerId,
      customerName,
      phone: currentPhone ?? "",
    });
  };

  const handleSaveContactModal = async () => {
    if (!contactModal || contactModal.phone.trim().length < 5) {
      setActionMsg("Enter a valid phone number.");
      return;
    }
    setSubmitting(true);
    try {
      await api.saveContact({
        customer_id: contactModal.customerId,
        customer_name: contactModal.customerName,
        phone: contactModal.phone.trim(),
      });
      triggerRefresh(false);
      speak(`${contactModal.customerName} ka contact number save ho gaya.`);
      setContactModal(null);
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Could not save phone number.");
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

  const filteredLedgerRows = useMemo(() => {
    if (!ledger) return [];
    const salesRows = ledger.sales
      .filter((s) => {
        if (ledgerFilter === "loss") return false;
        if (ledgerFilter === "all") return true;
        return s.payment_mode === ledgerFilter;
      })
      .map((s) => ({
        key: `sale-${s.id}`,
        kind: "sale" as const,
        created_at: s.created_at,
        title: `${s.product_name} × ${s.quantity} ${s.unit}`,
        subtitle: `Mode: ${s.payment_mode.toUpperCase()} • Profit: +${formatInr(s.profit_amount)}`,
        amount: s.total_amount,
        isLoss: false,
      }));

    const lossRows =
      ledgerFilter === "all" || ledgerFilter === "loss"
        ? ledger.wastage.map((w) => ({
            key: `waste-${w.id}`,
            kind: "loss" as const,
            created_at: w.created_at,
            title: `${w.product_name} × ${w.quantity} ${w.unit} (${w.reason})`,
            subtitle: `Wastage / Spoilage Loss • Cost: ${formatInr(w.unit_cost)}/${w.unit}`,
            amount: -w.loss_amount,
            isLoss: true,
          }))
        : [];

    return [...salesRows, ...lossRows].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [ledger, ledgerFilter]);

  const addUdhaarTap = useTapToSpeak({
    id: "khata-add-udhaar",
    spokenLabel: "Naya Udhaar darj karein",
    onAction: () => {
      setUdhaarModal({ mode: "credit_given", customerName: "" });
      setUdhaarAmt("");
      setUdhaarNote("");
    },
  });

  const udhaarTabTap = useTapToSpeak({
    id: "khata-tab-udhaar",
    spokenLabel: "Customer Udhaar aur Relative Household tab",
    onAction: () => setTab("udhaar"),
  });

  const ledgerTabTap = useTapToSpeak({
    id: "khata-tab-ledger",
    spokenLabel: "Sales aur Loss Ledger tab",
    onAction: () => setTab("ledger"),
  });

  return (
    <div className="flex min-w-0 flex-col gap-4 overflow-x-hidden">
      {/* Header + Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-xl font-extrabold tracking-tight text-ink dark:text-[#F8F6F0]">
            Khata, Relative Udhaar &amp; Ledger
          </h2>
          <p className="text-xs font-semibold text-neutral-600 dark:text-[#A3ACBC]">
            Zero double-counting household balances, repayments, contacts &amp; CSV/Excel exports
          </p>
        </div>

        <div className="inline-flex max-w-full flex-wrap rounded-xl border-2 border-ink bg-white p-1 shadow-tactile-sm dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
          <button
            type="button"
            onClick={udhaarTabTap.onClick}
            aria-label={udhaarTabTap.ariaLabel}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-extrabold ${
              tab === "udhaar"
                ? "border-2 border-ink bg-turmeric text-[#111111] dark:border-[#000000]"
                : "text-neutral-700 dark:text-[#A3ACBC] dark:hover:text-[#F8F6F0]"
            } ${udhaarTabTap.armedClassName}`}
          >
            Customer Udhaar
          </button>
          <button
            type="button"
            onClick={ledgerTabTap.onClick}
            aria-label={ledgerTabTap.ariaLabel}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-extrabold ${
              tab === "ledger"
                ? "border-2 border-ink bg-turmeric text-[#111111] dark:border-[#000000]"
                : "text-neutral-700 dark:text-[#A3ACBC] dark:hover:text-[#F8F6F0]"
            } ${ledgerTabTap.armedClassName}`}
          >
            Sales &amp; Loss Ledger
          </button>
        </div>
      </div>

      {actionMsg && (
        <div className="rounded-xl border-2 border-ink bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-ink dark:border-[#FBBF24] dark:bg-[#451A03] dark:text-[#FBBF24]">
          {actionMsg}
        </div>
      )}

      {loading && !khata ? (
        <TactileCard tone="white" className="p-6 text-center text-sm font-bold">
          Loading Khata &amp; Ledger...
        </TactileCard>
      ) : tab === "udhaar" && khata ? (
        <>
          {/* Summary + Add Udhaar CTA */}
          <TactileCard
            tone="vermilionSoft"
            className="flex flex-wrap items-center justify-between gap-3 p-4"
          >
            <div className="min-w-0 flex-1">
              <p className="break-words text-xs font-extrabold uppercase tracking-wider text-neutral-700 dark:text-[#E2DDD0]">
                Shop Total Receivable (Zero Double-Counting)
              </p>
              <p className="mt-1 text-3xl font-extrabold text-vermilion num-mono dark:text-[#F87171]">
                {formatInr(khata.total_outstanding_udhaar)}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <StatusTag tone="ink">
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {khata.total_households} Households • {khata.total_customers} Members
                  </span>
                </StatusTag>
              </div>
            </div>

            <button
              type="button"
              onClick={addUdhaarTap.onClick}
              aria-label={addUdhaarTap.ariaLabel}
              className={`tactile-btn inline-flex shrink-0 items-center gap-1.5 bg-vermilion px-4 text-xs font-extrabold text-white ${addUdhaarTap.armedClassName}`}
            >
              <Plus className="h-4 w-4" />
              + Add Udhaar
            </button>
          </TactileCard>

          {/* Active Udhaar Reminders */}
          {reminders && reminders.reminders.length > 0 && (
            <TactileCard tone="amberSoft" className="p-4">
              <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-ink dark:text-[#FBBF24]">
                <Bell className="h-4 w-4 shrink-0 text-vermilion dark:text-[#F87171]" />
                Active Udhaar Reminders ({reminders.reminders.length})
              </h3>
              <div className="mt-2.5 flex flex-col gap-2">
                {reminders.reminders.map((rem) => (
                  <div
                    key={rem.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-white px-3 py-2 text-xs font-bold dark:border-[#3E4656] dark:bg-[#1B1F27]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-extrabold text-ink dark:text-[#F8F6F0]">
                        {rem.message}
                      </p>
                      {rem.due_date && (
                        <p className="text-[11px] text-neutral-600 num-mono dark:text-[#A3ACBC]">
                          Due: {rem.due_date}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleResolveReminder(rem.id)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border-2 border-ink bg-forest px-2.5 text-[11px] font-extrabold text-white dark:border-[#E2DDD0]"
                    >
                      <Check className="h-3.5 w-3.5" /> Done
                    </button>
                  </div>
                ))}
              </div>
            </TactileCard>
          )}

          {/* Expandable Household / Relative Cards — Respects both real mobile AND Desktop Mobile Preview */}
          <div
            className={
              isCompactFrame
                ? "grid grid-cols-1 gap-3"
                : "grid grid-cols-1 gap-3 md:grid-cols-2"
            }
          >
            {khata.households.map((hh: HouseholdView) => {
              const pid = hh.primary_customer.customer_id;
              const expanded = Boolean(expandedHouseholdIds[pid]);
              return (
                <TactileCard
                  key={pid}
                  tone="white"
                  className="flex min-w-0 flex-col gap-3 p-4"
                >
                  {/* Customer Header (clean vertical stack, never collides with Household Total) */}
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <h3 className="min-w-0 break-words text-base font-extrabold text-ink dark:text-[#F8F6F0]">
                        {hh.primary_customer.name}
                      </h3>
                      <button
                        type="button"
                        onClick={() => toggleExpand(pid)}
                        aria-label="Toggle household transactions"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-cream text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                      >
                        {expanded ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <p className="flex min-w-0 items-center gap-1.5 break-all text-xs font-semibold text-neutral-600 num-mono dark:text-[#A3ACBC]">
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      <span>{hh.primary_customer.phone ?? "No phone linked"}</span>
                    </p>
                  </div>

                  {/* Dedicated Full-Width HOUSEHOLD TOTAL Tactile Summary Bar */}
                  <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink bg-cream px-3 py-2.5 dark:border-[#3E4656] dark:bg-[#242A35]">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-neutral-700 dark:text-[#A3ACBC]">
                      Household Total
                    </span>
                    <span
                      className={`text-xl font-extrabold num-mono ${
                        hh.household_total_udhaar > 0
                          ? "text-vermilion dark:text-[#F87171]"
                          : "text-forest dark:text-[#4ADE80]"
                      }`}
                    >
                      {formatInr(hh.household_total_udhaar)}
                    </span>
                  </div>

                  {/* Direct vs Relative Breakdown Pills */}
                  <div className="flex min-w-0 flex-wrap gap-1.5 text-xs">
                    <StatusTag tone="cream">
                      Direct: {formatInr(hh.direct_udhaar)}
                    </StatusTag>
                    {hh.relatives.length > 0 && (
                      <StatusTag tone="indigo">
                        Relatives: {formatInr(hh.relatives_udhaar)}
                      </StatusTag>
                    )}
                    {hh.household_total_cash_paid > 0 && (
                      <StatusTag tone="forest">
                        Cash Paid: {formatInr(hh.household_total_cash_paid)}
                      </StatusTag>
                    )}
                  </div>

                  {/* Relatives Inline Preview */}
                  {hh.relatives.length > 0 && (
                    <div className="min-w-0 rounded-lg border-2 border-ink bg-cream p-2.5 dark:border-[#3E4656] dark:bg-[#242A35]">
                      <p className="text-[11px] font-extrabold uppercase text-neutral-700 dark:text-[#A3ACBC]">
                        Relatives Breakdown (Zero Double-Counting)
                      </p>
                      <div className="mt-1.5 flex flex-col gap-1.5">
                        {hh.relatives.map((rel) => (
                          <div
                            key={rel.customer_id}
                            className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 text-xs font-bold dark:text-[#F8F6F0]"
                          >
                            <span className="min-w-0 break-words">
                              {rel.name}{" "}
                              <span className="rounded border border-ink bg-turmeric px-1.5 py-0.5 text-[10px] text-[#111111]">
                                {rel.relation_label ?? "relative"}
                              </span>
                            </span>
                            <span className="shrink-0 num-mono">
                              {rel.total_cash_paid > 0
                                ? `${formatInr(rel.total_cash_paid)} cash • `
                                : ""}
                              <span className="text-vermilion dark:text-[#F87171]">
                                {formatInr(rel.direct_udhaar)} credit
                              </span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Quick Actions Row — Clean Wrap at 360px–430px */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUdhaarModal({
                          mode: "payment_received",
                          customerId: pid,
                          customerName: hh.primary_customer.name,
                        });
                        setUdhaarAmt(String(hh.direct_udhaar > 0 ? hh.direct_udhaar : ""));
                      }}
                      className="inline-flex min-h-[40px] flex-1 basis-[150px] items-center justify-center gap-1 rounded-lg border-2 border-ink bg-forest px-2.5 text-xs font-extrabold text-white dark:border-[#E2DDD0]"
                    >
                      <IndianRupee className="h-3.5 w-3.5 shrink-0" />
                      <span>Record Repayment</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleLinkContactClick(
                          pid,
                          hh.primary_customer.name,
                          hh.primary_customer.phone
                        )
                      }
                      className="inline-flex min-h-[40px] flex-1 basis-[92px] items-center justify-center gap-1 rounded-lg border-2 border-ink bg-cream px-2.5 text-xs font-extrabold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                    >
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      <span>Phone</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setRelativeModal({
                          parentId: pid,
                          parentName: hh.primary_customer.name,
                        })
                      }
                      className="inline-flex min-h-[40px] flex-1 basis-[104px] items-center justify-center gap-1 rounded-lg border-2 border-ink bg-white px-2.5 text-xs font-extrabold text-ink dark:border-[#E2DDD0] dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
                    >
                      <UserPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>+ Relative</span>
                    </button>
                  </div>

                  {/* Expanded Household Transaction History */}
                  {expanded && (
                    <div className="border-t-2 border-ink/20 pt-2.5 dark:border-[#3E4656]">
                      <p className="text-[11px] font-extrabold uppercase text-neutral-600 dark:text-[#A3ACBC]">
                        Recent Household Transactions ({hh.recent_transactions.length})
                      </p>
                      {hh.recent_transactions.length === 0 ? (
                        <p className="mt-1 text-xs font-semibold text-neutral-500 dark:text-[#A3ACBC]">
                          No udhaar transactions yet.
                        </p>
                      ) : (
                        <div className="mt-1.5 flex flex-col gap-1.5">
                          {hh.recent_transactions.slice(0, 6).map((t) => (
                            <div
                              key={t.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink/30 bg-cream px-2.5 py-1.5 text-[11px] font-bold dark:border-[#3E4656] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="break-words">
                                  {t.customer_name}
                                  {t.relation_label ? ` [${t.relation_label}]` : ""}
                                </span>
                                {t.note && (
                                  <p className="break-words text-[10px] text-neutral-600 dark:text-[#A3ACBC]">
                                    {t.note}
                                  </p>
                                )}
                              </div>
                              <span
                                className={`shrink-0 num-mono ${
                                  t.txn_type === "payment_received"
                                    ? "text-forest dark:text-[#4ADE80]"
                                    : "text-vermilion dark:text-[#F87171]"
                                }`}
                              >
                                {t.txn_type === "payment_received" ? "-" : "+"}
                                {formatInr(t.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </TactileCard>
              );
            })}
          </div>
        </>
      ) : (
        /* SALES & LOSS LEDGER TAB */
        <div className="flex min-w-0 flex-col gap-3">
          <TactileCard
            tone="white"
            className="flex flex-wrap items-center justify-between gap-3 p-4"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "day", "week", "month"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setLedgerPeriod(p)}
                  className={`min-h-[38px] rounded-lg border-2 border-ink px-3 text-xs font-extrabold capitalize dark:border-[#E2DDD0] ${
                    ledgerPeriod === p
                      ? "bg-turmeric text-[#111111]"
                      : "bg-cream text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  }`}
                >
                  {p === "day" ? "Today" : p}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={api.getExportCsvUrl(ledgerPeriod === "all" ? undefined : ledgerPeriod)}
                download
                className="tactile-btn inline-flex items-center gap-1.5 bg-white px-3.5 text-xs font-extrabold text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
              >
                <Download className="h-4 w-4" />
                Export CSV
              </a>
              <a
                href={api.getExportExcelUrl(ledgerPeriod === "all" ? undefined : ledgerPeriod)}
                download
                className="tactile-btn inline-flex items-center gap-1.5 bg-turmeric px-3.5 text-xs font-extrabold text-[#111111]"
              >
                <Download className="h-4 w-4" />
                Export Excel
              </a>
            </div>
          </TactileCard>

          {/* Filter Pills: All | Cash | UPI | Credit | Loss */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { key: "all", label: "All Entries" },
                { key: "cash", label: "Cash" },
                { key: "upi", label: "UPI" },
                { key: "credit", label: "Credit" },
                { key: "loss", label: "Spoilage / Loss" },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setLedgerFilter(f.key)}
                className={`min-h-[40px] rounded-xl border-2 border-ink px-3.5 text-xs font-extrabold dark:border-[#E2DDD0] ${
                  ledgerFilter === f.key
                    ? f.key === "loss"
                      ? "bg-vermilion text-white"
                      : "bg-ink text-turmeric dark:bg-turmeric dark:text-[#111111]"
                    : "bg-white text-ink dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <TactileCard tone="white" className="p-4">
            <h3 className="text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
              Ledger Entries ({filteredLedgerRows.length})
            </h3>
            <div className="mt-3 flex flex-col gap-2">
              {filteredLedgerRows.length === 0 ? (
                <p className="py-4 text-center text-xs font-bold text-neutral-500 dark:text-[#A3ACBC]">
                  No ledger entries matching this filter.
                </p>
              ) : (
                filteredLedgerRows.map((row) => (
                  <div
                    key={row.key}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink px-3 py-2.5 text-xs font-bold dark:border-[#3E4656] ${
                      row.isLoss
                        ? "bg-red-50 dark:bg-[#450A0A]"
                        : "bg-cream dark:bg-[#242A35]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-extrabold text-ink dark:text-[#F8F6F0]">
                        {row.title}
                      </p>
                      <p className="break-words text-[11px] text-neutral-600 dark:text-[#A3ACBC]">
                        {row.subtitle}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-sm font-extrabold num-mono ${
                        row.isLoss
                          ? "text-vermilion dark:text-[#F87171]"
                          : "text-ink dark:text-[#F8F6F0]"
                      }`}
                    >
                      {formatInr(row.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </TactileCard>
        </div>
      )}

      {/* MODAL: Add Udhaar / Record Repayment */}
      {udhaarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 dark:bg-black/75">
          <div className="w-full max-w-md rounded-2xl border-2 border-ink bg-cream p-5 shadow-tactile-lg dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-ink dark:text-[#F8F6F0]">
                {udhaarModal.mode === "payment_received"
                  ? "Record Udhaar Repayment"
                  : "Add New Udhaar"}
              </h3>
              <button
                type="button"
                onClick={() => setUdhaarModal(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex flex-col gap-3">
              <input
                type="text"
                value={udhaarModal.customerName}
                onChange={(e) =>
                  setUdhaarModal({ ...udhaarModal, customerName: e.target.value })
                }
                placeholder="Customer name"
                className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
              />
              <input
                type="number"
                min="1"
                value={udhaarAmt}
                onChange={(e) => setUdhaarAmt(e.target.value)}
                placeholder="Amount (₹)"
                className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
              />
              {udhaarModal.mode === "payment_received" && (
                <div className="grid grid-cols-2 gap-2">
                  {(["cash", "upi"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setUdhaarPayMode(mode)}
                      className={`tactile-btn text-xs font-extrabold uppercase ${
                        udhaarPayMode === mode
                          ? "bg-forest text-white"
                          : "bg-white text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              )}
              <input
                type="text"
                value={udhaarNote}
                onChange={(e) => setUdhaarNote(e.target.value)}
                placeholder="Note (optional)"
                className="h-11 rounded-xl border-2 border-ink bg-white px-3 text-xs font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitUdhaar()}
                className="tactile-btn bg-ink text-sm font-extrabold text-turmeric dark:bg-turmeric dark:text-[#111111]"
              >
                {submitting ? "Saving..." : "Save Entry"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Link Family Relative */}
      {relativeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 dark:bg-black/75">
          <div className="w-full max-w-md rounded-2xl border-2 border-ink bg-cream p-5 shadow-tactile-lg dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-ink dark:text-[#F8F6F0]">
                Link Relative to {relativeModal.parentName}
              </h3>
              <button
                type="button"
                onClick={() => setRelativeModal(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex flex-col gap-3">
              <input
                type="text"
                value={relName}
                onChange={(e) => setRelName(e.target.value)}
                placeholder="Relative Name (e.g. Mohan)"
                className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
              />
              <input
                type="text"
                value={relLabel}
                onChange={(e) => setRelLabel(e.target.value)}
                placeholder="Relation (ladka / beta / patni / bhai)"
                className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
              />
              <input
                type="tel"
                value={relPhone}
                onChange={(e) => setRelPhone(e.target.value)}
                placeholder="Phone (optional)"
                className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitRelative()}
                className="tactile-btn bg-indigoDeep text-sm font-extrabold text-white dark:bg-[#2563EB]"
              >
                {submitting ? "Linking..." : "Link Family Member"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Save Phone Contact Fallback */}
      {contactModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 dark:bg-black/75">
          <div className="w-full max-w-sm rounded-2xl border-2 border-ink bg-cream p-5 shadow-tactile-lg dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-ink dark:text-[#F8F6F0]">
                Link Phone for {contactModal.customerName}
              </h3>
              <button
                type="button"
                onClick={() => setContactModal(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex flex-col gap-3">
              <input
                type="tel"
                value={contactModal.phone}
                onChange={(e) =>
                  setContactModal({ ...contactModal, phone: e.target.value })
                }
                placeholder="10-digit mobile number"
                className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
              />
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSaveContactModal()}
                className="tactile-btn bg-forest text-sm font-extrabold text-white"
              >
                {submitting ? "Saving..." : "Save Phone Number"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
