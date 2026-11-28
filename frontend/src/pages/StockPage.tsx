import { useEffect, useState } from "react";
import { AlertCircle, Layers, Package, ShieldAlert } from "lucide-react";
import { StatusTag } from "../components/StatusTag";
import { TactileCard } from "../components/TactileCard";
import { useShop } from "../context/ShopContext";
import { api, formatInr, type InventoryIntelligence } from "../lib/api";

type StockTab = "all" | "expiring" | "reorder";

export function StockPage(): JSX.Element {
  const { refreshTick } = useShop();
  const [tab, setTab] = useState<StockTab>("all");
  const [inventory, setInventory] = useState<InventoryIntelligence | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getInventory()
      .then((res) => {
        if (active) setInventory(res);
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
            FIFO Stock &amp; Expiry Batches
          </h2>
          <p className="text-xs font-semibold text-neutral-600">
            Earliest expiry &amp; oldest batch sell first (5 old + 20 new)
          </p>
        </div>

        <div className="inline-flex rounded-xl border-2 border-ink bg-white p-1 shadow-tactile-sm">
          {(
            [
              { key: "all", label: "All Stock" },
              { key: "expiring", label: "Expiring & Offers" },
              { key: "reorder", label: "Reorder" },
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
      </div>

      {loading && !inventory ? (
        <TactileCard tone="white" className="p-6 text-center text-sm font-bold">
          Loading FIFO inventory...
        </TactileCard>
      ) : inventory ? (
        <>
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
                    {prod.days_to_earliest_expiry !== null &&
                      prod.days_to_earliest_expiry >= 0 &&
                      prod.days_to_earliest_expiry <= 30 && (
                        <StatusTag tone="amber">
                          Expires in {prod.days_to_earliest_expiry}d
                        </StatusTag>
                      )}
                    {prod.expired_qty > 0 && (
                      <StatusTag tone="vermilion">
                        {prod.expired_qty} {prod.unit} Expired Blocked
                      </StatusTag>
                    )}
                  </div>
                </TactileCard>
              ))}
            </div>
          )}

          {tab === "expiring" && (
            <div className="flex flex-col gap-3">
              <TactileCard tone="amberSoft" className="p-4">
                <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
                  <AlertCircle className="h-4 w-4 text-amber" />
                  Near-Expiry Batches (≤ 30 Days — Clearance Eligible)
                </h3>
                <div className="mt-3 flex flex-col gap-2">
                  {inventory.expiring_soon_batches.map((b) => (
                    <div
                      key={b.batch_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-white px-3 py-2 text-xs font-bold"
                    >
                      <div>
                        <p className="font-extrabold text-ink">
                          {b.product_name} ({b.batch_label})
                        </p>
                        <p className="text-[11px] text-neutral-600 num-mono">
                          Qty: {b.qty_remaining} {b.unit} • Use before {b.expiry_date}
                        </p>
                      </div>
                      <StatusTag tone="amber">{b.days_to_expiry}d left</StatusTag>
                    </div>
                  ))}
                </div>
              </TactileCard>

              {inventory.expired_blocked_batches.length > 0 && (
                <TactileCard tone="vermilionSoft" className="p-4">
                  <h3 className="flex items-center gap-2 text-sm font-extrabold text-vermilion">
                    <ShieldAlert className="h-4 w-4" />
                    Expired Batches (Strictly Blocked from Sale &amp; Clearance)
                  </h3>
                  <div className="mt-3 flex flex-col gap-2">
                    {inventory.expired_blocked_batches.map((b) => (
                      <div
                        key={b.batch_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-white px-3 py-2 text-xs font-bold"
                      >
                        <div>
                          <p className="font-extrabold text-ink">
                            {b.product_name} ({b.batch_label})
                          </p>
                          <p className="text-[11px] text-vermilion num-mono">
                            Expired: {b.expiry_date} • Qty: {b.qty_remaining} {b.unit}
                          </p>
                        </div>
                        <StatusTag tone="vermilion">Blocked</StatusTag>
                      </div>
                    ))}
                  </div>
                </TactileCard>
              )}
            </div>
          )}

          {tab === "reorder" && (
            <div className="grid gap-3 md:grid-cols-2">
              {inventory.low_stock_items.map((item) => (
                <TactileCard key={item.id} tone="vermilionSoft" className="p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-extrabold text-ink">{item.name}</h3>
                    <StatusTag tone="vermilion">Reorder Soon</StatusTag>
                  </div>
                  <p className="mt-2 text-xs font-bold text-neutral-700 num-mono">
                    Remaining: {item.sellable_qty} {item.unit} (Threshold:{" "}
                    {item.low_stock_threshold} {item.unit})
                  </p>
                </TactileCard>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
