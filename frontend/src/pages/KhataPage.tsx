import { useEffect, useState } from "react";
import { Download, Phone, Users } from "lucide-react";
import { StatusTag } from "../components/StatusTag";
import { TactileCard } from "../components/TactileCard";
import { useShop } from "../context/ShopContext";
import {
  api,
  formatInr,
  type KhataCustomersResponse,
  type LedgerResponse,
} from "../lib/api";

export function KhataPage(): JSX.Element {
  const { refreshTick } = useShop();
  const [khata, setKhata] = useState<KhataCustomersResponse | null>(null);
  const [ledger, setLedger] = useState<LedgerResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([api.listKhataCustomers(), api.getLedger()])
      .then(([k, l]) => {
        if (active) {
          setKhata(k);
          setLedger(l);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-ink">
            Khata &amp; Relative Udhaar
          </h2>
          <p className="text-xs font-semibold text-neutral-600">
            Zero double-counting household totals + Sales &amp; Wastage Ledger
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a
            href={api.getExportCsvUrl()}
            className="tactile-btn inline-flex items-center gap-1.5 bg-white px-3.5 text-xs font-extrabold text-ink"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </a>
          <a
            href={api.getExportExcelUrl()}
            className="tactile-btn inline-flex items-center gap-1.5 bg-turmeric px-3.5 text-xs font-extrabold text-ink"
          >
            <Download className="h-4 w-4" />
            Export Excel
          </a>
        </div>
      </div>

      {loading && !khata ? (
        <TactileCard tone="white" className="p-6 text-center text-sm font-bold">
          Loading customer khata...
        </TactileCard>
      ) : khata ? (
        <>
          <TactileCard tone="vermilionSoft" className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                Shop Total Receivable (Zero Double-Counting)
              </p>
              <p className="mt-1 text-3xl font-extrabold text-vermilion num-mono">
                {formatInr(khata.total_outstanding_udhaar)}
              </p>
            </div>
            <StatusTag tone="ink">
              <Users className="h-3.5 w-3.5" />
              {khata.total_households} Households • {khata.total_customers} Members
            </StatusTag>
          </TactileCard>

          <div className="grid gap-3 md:grid-cols-2">
            {khata.households.map((hh) => (
              <TactileCard key={hh.primary_customer.customer_id} tone="white" className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-ink">
                      {hh.primary_customer.name}
                    </h3>
                    {hh.primary_customer.phone && (
                      <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-neutral-600 num-mono">
                        <Phone className="h-3.5 w-3.5" />
                        {hh.primary_customer.phone}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-bold uppercase text-neutral-600">
                      Household Udhaar
                    </p>
                    <p
                      className={`text-xl font-extrabold num-mono ${
                        hh.household_total_udhaar > 0 ? "text-vermilion" : "text-forest"
                      }`}
                    >
                      {formatInr(hh.household_total_udhaar)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  <StatusTag tone="cream">
                    Direct: {formatInr(hh.direct_udhaar)}
                  </StatusTag>
                  {hh.relatives.length > 0 && (
                    <StatusTag tone="indigo">
                      Relatives: {formatInr(hh.relatives_udhaar)}
                    </StatusTag>
                  )}
                </div>

                {hh.relatives.length > 0 && (
                  <div className="mt-3 rounded-lg border-2 border-ink bg-cream p-2.5">
                    <p className="text-[11px] font-extrabold uppercase text-neutral-700">
                      Linked Family Members
                    </p>
                    <div className="mt-1.5 flex flex-col gap-1.5">
                      {hh.relatives.map((rel) => (
                        <div
                          key={rel.customer_id}
                          className="flex items-center justify-between text-xs font-bold"
                        >
                          <span>
                            {rel.name}{" "}
                            <span className="rounded border border-ink bg-turmeric px-1.5 py-0.5 text-[10px]">
                              {rel.relation_label ?? "relative"}
                            </span>
                          </span>
                          <span className="num-mono">
                            {formatInr(rel.direct_udhaar)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </TactileCard>
            ))}
          </div>

          {ledger && (
            <TactileCard tone="white" className="p-4">
              <h3 className="text-sm font-extrabold text-ink">
                Recent Sales Ledger ({ledger.sales.length})
              </h3>
              <div className="mt-3 flex flex-col gap-2">
                {ledger.sales.slice(0, 8).map((sale) => (
                  <div
                    key={sale.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-cream px-3 py-2 text-xs font-bold"
                  >
                    <div>
                      <p className="font-extrabold text-ink">
                        {sale.product_name} × {sale.quantity} {sale.unit}
                      </p>
                      <p className="text-[11px] text-neutral-600">
                        Mode: {sale.payment_mode.toUpperCase()} • Profit:{" "}
                        <span className="text-forest num-mono">
                          +{formatInr(sale.profit_amount)}
                        </span>
                      </p>
                    </div>
                    <span className="text-sm font-extrabold text-ink num-mono">
                      {formatInr(sale.total_amount)}
                    </span>
                  </div>
                ))}
              </div>
            </TactileCard>
          )}
        </>
      ) : null}
    </div>
  );
}
