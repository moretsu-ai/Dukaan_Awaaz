import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  FileSpreadsheet,
  Image as ImageIcon,
  Mic,
  Package,
  Plus,
  Receipt,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { StatusTag } from "./StatusTag";
import { TactileCard } from "./TactileCard";
import { useAudioAssist } from "../context/AudioAssistContext";
import {
  useShop,
  type DraftBillLine,
  type ScannerTab,
} from "../context/ShopContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import {
  api,
  formatInr,
  type BulkRestockItemPayload,
  type VisionParchiItem,
} from "../lib/api";
import { PcmWavRecorder } from "../lib/audioRecorder";

interface SampleAssetMeta {
  url: string;
  filename: string;
  title: string;
  subtitle: string;
}

const SAMPLE_ASSETS: Record<ScannerTab, SampleAssetMeta> = {
  packet: {
    url: "/samples/sample-packet.jpg",
    filename: "sample-packet.jpg",
    title: "Sample Packet Photo",
    subtitle: "MRP, MFG & Expiry scan",
  },
  supplier: {
    url: "/samples/sample-supplier-bill.jpg",
    filename: "sample-supplier-bill.jpg",
    title: "Sample Supplier Bill",
    subtitle: "Wholesale bulk FIFO restock",
  },
  parchi: {
    url: "/samples/sample-parchi.jpg",
    filename: "sample-parchi.jpg",
    title: "Sample Customer Parchi",
    subtitle: "Handwritten slip → instant bill",
  },
};

export function ScannerModal(): JSX.Element | null {
  const {
    systemStatus,
    scannerOpen,
    scannerTab,
    closeScanner,
    triggerRefresh,
    openDraftBillReceipt,
  } = useShop();
  const { language, speak } = useAudioAssist();

  const [activeTab, setActiveTab] = useState<ScannerTab>(scannerTab);
  const [scanning, setScanning] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [keyNotSetMsg, setKeyNotSetMsg] = useState<string | null>(null);
  const [demoPreviewActive, setDemoPreviewActive] = useState<boolean>(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);

  // Tab 1: Packet Scan state
  const [pktName, setPktName] = useState<string>("");
  const [pktUnit, setPktUnit] = useState<string>("pack");
  const [pktMrp, setPktMrp] = useState<string>("");
  const [pktCost, setPktCost] = useState<string>("");
  const [pktQty, setPktQty] = useState<string>("10");
  const [pktExpiry, setPktExpiry] = useState<string>("");
  const [pktDaysToExpiry, setPktDaysToExpiry] = useState<number | null>(null);
  const [voiceCostRecording, setVoiceCostRecording] = useState<boolean>(false);
  const costRecorderRef = useRef<PcmWavRecorder | null>(null);

  // Tab 2: Supplier Bill state
  const [supplierName, setSupplierName] = useState<string>("");
  const [billDate, setBillDate] = useState<string>("");
  const [restockRows, setRestockRows] = useState<BulkRestockItemPayload[]>([]);

  // Tab 3: Customer Parchi state
  const [parchiCustomer, setParchiCustomer] = useState<string>("");
  const [parchiItems, setParchiItems] = useState<VisionParchiItem[]>([]);

  const clearPreviewObjectUrl = () => {
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current);
      previewObjectUrlRef.current = null;
    }
  };

  useEffect(() => {
    setActiveTab(scannerTab);
    setDemoPreviewActive(false);
    setPreviewImageUrl(null);
    clearPreviewObjectUrl();
  }, [scannerTab, scannerOpen]);

  useEffect(() => {
    return () => {
      void costRecorderRef.current?.cancel();
      clearPreviewObjectUrl();
    };
  }, []);

  const switchTab = (next: ScannerTab) => {
    setActiveTab(next);
    setKeyNotSetMsg(null);
    setNotice(null);
    setDemoPreviewActive(false);
    setPreviewImageUrl(null);
    clearPreviewObjectUrl();
  };

  const packetTabTap = useTapToSpeak({
    id: "scanner-tab-packet",
    spokenLabel: "Scan Packet — MRP aur Expiry check karein",
    onAction: () => switchTab("packet"),
  });

  const supplierTabTap = useTapToSpeak({
    id: "scanner-tab-supplier",
    spokenLabel: "Scan Supplier Bill — Bulk restock table banayein",
    onAction: () => switchTab("supplier"),
  });

  const parchiTabTap = useTapToSpeak({
    id: "scanner-tab-parchi",
    spokenLabel: "Scan Customer Parchi — Instant bill banayein",
    onAction: () => switchTab("parchi"),
  });

  const populateKeylessSampleData = (tab: ScannerTab) => {
    const today = new Date();
    const in20d = new Date(today.getTime() + 20 * 86400000).toISOString().slice(0, 10);
    const in150d = new Date(today.getTime() + 150 * 86400000).toISOString().slice(0, 10);

    setDemoPreviewActive(true);
    setKeyNotSetMsg(null);
    setNotice("Sample image loaded — edit any value and save live to SQLite!");

    if (tab === "packet") {
      setPktName("Amul Taaza Milk");
      setPktUnit("pack");
      setPktMrp("68");
      setPktCost("59");
      setPktQty("10");
      setPktExpiry(in20d);
      setPktDaysToExpiry(20);
      speak("Sample packet load ho gaya. MRP 68 rupaye, cost 59 rupaye.");
    } else if (tab === "supplier") {
      setSupplierName("Mahavir Wholesale Distributors");
      setBillDate(today.toISOString().slice(0, 10));
      setRestockRows([
        {
          name: "Parle-G",
          quantity: 20,
          unit: "pack",
          cost_price: 8.5,
          mrp: 10,
          expiry_date: in150d,
        },
        {
          name: "Aashirvaad Atta",
          quantity: 10,
          unit: "pack",
          cost_price: 215,
          mrp: 255,
          expiry_date: in150d,
        },
      ]);
      speak("Sample supplier bill load ho gaya. 20 Parle-G aur 10 Aashirvaad Atta.");
    } else {
      setParchiCustomer("Sunita Devi");
      setParchiItems([
        {
          raw_text: "1. 2 kg Aloo",
          matched: true,
          product_id: null,
          product_name: "Aloo",
          quantity: 2,
          unit: "kg",
          unit_price: 35,
          line_total: 70,
          ambiguous: false,
          note: null,
        },
        {
          raw_text: "2. 1 kg Pyaaz",
          matched: true,
          product_id: null,
          product_name: "Pyaaz",
          quantity: 1,
          unit: "kg",
          unit_price: 45,
          line_total: 45,
          ambiguous: false,
          note: null,
        },
        {
          raw_text: "3. 2 Parle-G",
          matched: true,
          product_id: null,
          product_name: "Parle-G",
          quantity: 2,
          unit: "pack",
          unit_price: 10,
          line_total: 20,
          ambiguous: false,
          note: null,
        },
        {
          raw_text: "4. 1 kg Cheeni",
          matched: true,
          product_id: null,
          product_name: "Sugar (Cheeni)",
          quantity: 1,
          unit: "kg",
          unit_price: 46,
          line_total: 46,
          ambiguous: false,
          note: null,
        },
        {
          raw_text: "5. 1 Amul Milk",
          matched: true,
          product_id: null,
          product_name: "Amul Milk",
          quantity: 1,
          unit: "pack",
          unit_price: 68,
          line_total: 68,
          ambiguous: false,
          note: null,
        },
      ]);
      speak("Sample parchi load ho gayi. Paanchon items stock se match ho gaye hain.");
    }
  };

  const handleImageUpload = async (file: File | undefined, externalPreviewUrl?: string) => {
    if (!file) return;
    if (externalPreviewUrl) {
      clearPreviewObjectUrl();
      setPreviewImageUrl(externalPreviewUrl);
    } else {
      clearPreviewObjectUrl();
      const objUrl = URL.createObjectURL(file);
      previewObjectUrlRef.current = objUrl;
      setPreviewImageUrl(objUrl);
    }

    setScanning(true);
    setNotice(null);
    setKeyNotSetMsg(null);
    setDemoPreviewActive(false);

    try {
      if (activeTab === "packet") {
        const res = await api.scanPacket(file);
        if (res.status === "key_not_set") {
          setKeyNotSetMsg(res.message ?? "GEMINI_API_KEY is not set.");
          return;
        }
        if (res.status !== "ok") {
          setNotice(res.message ?? "Packet scan failed.");
          return;
        }
        setPktName(res.product_name ?? "");
        setPktUnit(res.unit ?? "pack");
        setPktMrp(res.mrp !== null && res.mrp !== undefined ? String(res.mrp) : "");
        setPktExpiry(res.expiry_date ?? "");
        setPktDaysToExpiry(res.days_to_expiry ?? null);
        speak(
          `${res.product_name ?? "Packet"} scan ho gaya. MRP ₹${res.mrp ?? 0}. Ab purchase cost aur quantity batayein.`
        );
      } else if (activeTab === "supplier") {
        const res = await api.scanSupplierBill(file);
        if (res.status === "key_not_set") {
          setKeyNotSetMsg(res.message ?? "GEMINI_API_KEY is not set.");
          return;
        }
        if (res.status !== "ok") {
          setNotice(res.message ?? "Supplier bill scan failed.");
          return;
        }
        setSupplierName(res.supplier_name ?? "");
        setBillDate(res.bill_date ?? "");
        setRestockRows(
          (res.items ?? []).map((it) => ({
            name: it.name,
            quantity: it.quantity,
            unit: it.unit,
            cost_price: it.cost_price,
            mrp: it.mrp,
            expiry_date: it.expiry_date,
          }))
        );
        speak(
          `Supplier bill mein ${res.items?.length ?? 0} items mile. Verify karke bulk restock save karein.`
        );
      } else {
        const res = await api.scanParchi(file);
        if (res.status === "key_not_set") {
          setKeyNotSetMsg(res.message ?? "GEMINI_API_KEY is not set.");
          return;
        }
        if (res.status !== "ok") {
          setNotice(res.message ?? "Parchi scan failed.");
          return;
        }
        setParchiCustomer(res.customer_name ?? "");
        setParchiItems(res.items ?? []);
        speak(
          `Parchi mein ${res.items?.length ?? 0} items mile. Kul anumanit bill ₹${res.draft_grand_total ?? 0} hai.`
        );
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Vision scan failed.");
    } finally {
      setScanning(false);
    }
  };

  const handleUseSampleImage = async () => {
    const sample = SAMPLE_ASSETS[activeTab];
    clearPreviewObjectUrl();
    setPreviewImageUrl(sample.url);

    // If Gemini API key is configured, fetch the real sample JPG as a File and run live Vision OCR
    if (systemStatus?.gemini_configured) {
      setScanning(true);
      setNotice(null);
      setKeyNotSetMsg(null);
      try {
        const resp = await fetch(sample.url);
        if (!resp.ok) {
          throw new Error(`Could not load ${sample.filename}`);
        }
        const blob = await resp.blob();
        const file = new File([blob], sample.filename, {
          type: blob.type || "image/jpeg",
        });
        await handleImageUpload(file, sample.url);
      } catch (err) {
        setScanning(false);
        setNotice(err instanceof Error ? err.message : "Failed to load sample image.");
      }
      return;
    }

    // Zero-key mode: show real sample image + structured demo preview + clear notice pill
    populateKeylessSampleData(activeTab);
  };

  const useSampleTap = useTapToSpeak({
    id: `scanner-use-sample-${activeTab}`,
    spokenLabel: `Use Sample Image — ${SAMPLE_ASSETS[activeTab].title}`,
    onAction: () => void handleUseSampleImage(),
  });

  if (!scannerOpen) return null;

  const currentSample = SAMPLE_ASSETS[activeTab];

  // Inline Wispr Flow mic for Packet Purchase Cost & Qty
  const handleVoiceCostToggle = async () => {
    if (voiceCostRecording) {
      setVoiceCostRecording(false);
      try {
        const blob = await costRecorderRef.current?.stop();
        if (!blob) return;
        const stt = await api.transcribeAudio(blob, language);
        if (stt.status === "key_not_set") {
          setKeyNotSetMsg(stt.message ?? "WISPR_API_KEY is not set.");
          return;
        }
        const text = stt.transcript ?? "";
        const nums = text.match(/\d+(\.\d+)?/g);
        if (nums && nums.length >= 1) {
          setPktCost(nums[0]);
          if (nums.length >= 2) setPktQty(nums[1]);
          setNotice(`Heard: "${text}"`);
        } else {
          setNotice(`Heard: "${text}" — enter numeric cost/qty below.`);
        }
      } catch (err) {
        setNotice(err instanceof Error ? err.message : "Voice capture failed.");
      }
      return;
    }

    try {
      if (!costRecorderRef.current) {
        costRecorderRef.current = new PcmWavRecorder();
      }
      await costRecorderRef.current.start();
      setVoiceCostRecording(true);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Microphone unavailable.");
    }
  };

  const handleSavePacketBatch = async () => {
    const qty = Number(pktQty);
    const cost = Number(pktCost);
    const mrpVal = pktMrp ? Number(pktMrp) : undefined;
    if (!pktName.trim() || Number.isNaN(qty) || qty <= 0 || Number.isNaN(cost) || cost < 0) {
      setNotice("Please enter valid product name, quantity, and purchase cost.");
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await api.addProductBatch({
        product_name: pktName.trim(),
        unit: pktUnit.trim() || "pack",
        quantity: qty,
        cost_price: cost,
        mrp: mrpVal,
        default_selling_price: mrpVal,
        expiry_date: pktExpiry || null,
        batch_label: `Scanned (${new Date().toISOString().slice(0, 10)})`,
      });
      triggerRefresh(true);
      speak(`${pktName.trim()} ka naya FIFO batch stock mein jud gaya hai.`);
      closeScanner();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not save batch.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBulkRestock = async () => {
    const valid = restockRows.filter((r) => r.name.trim() && r.quantity > 0);
    if (valid.length === 0) {
      setNotice("Add at least one valid restock item.");
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await api.bulkRestock({
        supplier_name: supplierName.trim() || undefined,
        bill_date: billDate || undefined,
        items: valid,
      });
      triggerRefresh(true);
      speak(`${valid.length} naye FIFO batches stock mein add ho gaye.`);
      closeScanner();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Bulk restock failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenParchiBill = () => {
    const matchedLines: DraftBillLine[] = parchiItems
      .filter((it) => it.matched && it.quantity > 0)
      .map((it) => ({
        product_id: it.product_id,
        product_name: it.product_name,
        quantity: it.quantity,
        unit: it.unit,
        unit_price: it.unit_price ?? 0,
      }));
    if (matchedLines.length === 0) {
      setNotice("No matched inventory items ready for billing.");
      return;
    }
    closeScanner();
    openDraftBillReceipt({
      source: "parchi",
      customerName: parchiCustomer.trim() || null,
      items: matchedLines,
    });
  };

  const parsedMrp = Number(pktMrp) || 0;
  const parsedCost = Number(pktCost) || 0;
  const parsedQty = Number(pktQty) || 0;
  const profitPerUnit = parsedMrp > 0 && parsedCost > 0 ? parsedMrp - parsedCost : 0;
  const totalEstProfit = profitPerUnit * parsedQty;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-2.5 sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-ink bg-cream shadow-tactile-lg">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-ink bg-indigoDeep px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 shrink-0 text-turmeric" />
            <h2 className="text-sm font-extrabold sm:text-base">3-Mode AI Vision Scanner</h2>
          </div>
          <button
            type="button"
            onClick={closeScanner}
            aria-label="Close scanner modal"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Mode Tabs */}
        <div className="grid grid-cols-3 gap-1.5 border-b-2 border-ink bg-white p-2">
          <button
            type="button"
            onClick={packetTabTap.onClick}
            aria-label={packetTabTap.ariaLabel}
            className={`tactile-btn flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 text-center text-[11px] font-extrabold sm:flex-row sm:gap-1.5 sm:text-xs ${
              activeTab === "packet" ? "bg-turmeric text-ink" : "bg-cream text-ink"
            } ${packetTabTap.armedClassName}`}
          >
            <Package className="h-4 w-4 shrink-0" />
            <span>Packet</span>
          </button>

          <button
            type="button"
            onClick={supplierTabTap.onClick}
            aria-label={supplierTabTap.ariaLabel}
            className={`tactile-btn flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 text-center text-[11px] font-extrabold sm:flex-row sm:gap-1.5 sm:text-xs ${
              activeTab === "supplier" ? "bg-turmeric text-ink" : "bg-cream text-ink"
            } ${supplierTabTap.armedClassName}`}
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0" />
            <span>Supplier Bill</span>
          </button>

          <button
            type="button"
            onClick={parchiTabTap.onClick}
            aria-label={parchiTabTap.ariaLabel}
            className={`tactile-btn flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 text-center text-[11px] font-extrabold sm:flex-row sm:gap-1.5 sm:text-xs ${
              activeTab === "parchi" ? "bg-turmeric text-ink" : "bg-cream text-ink"
            } ${parchiTabTap.armedClassName}`}
          >
            <Receipt className="h-4 w-4 shrink-0" />
            <span>Parchi</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4">
          {/* Upload Dropzone + Real Sample Image Thumbnail Card */}
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            {/* Upload / Live Preview Dropzone */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border-2 border-dashed border-ink bg-white p-3">
              {previewImageUrl ? (
                <div className="relative overflow-hidden rounded-lg border-2 border-ink bg-cream">
                  <img
                    src={previewImageUrl}
                    alt="Selected scan preview"
                    className="mx-auto max-h-40 w-full object-contain"
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-4 text-center">
                  <ImageIcon className="h-7 w-7 text-indigoDeep" />
                  <p className="mt-1 text-xs font-extrabold text-ink">
                    Capture or Upload {currentSample.title}
                  </p>
                </div>
              )}

              <label className="tactile-btn flex w-full cursor-pointer items-center justify-center gap-2 bg-indigoDeep px-3 text-xs font-extrabold text-white">
                <Camera className="h-4 w-4 text-turmeric" />
                {scanning ? "Scanning photo..." : "Take Photo / Upload Image"}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  disabled={scanning}
                  onChange={(e) => void handleImageUpload(e.target.files?.[0])}
                />
              </label>
            </div>

            {/* Real Sample Image Preview + 1-Click Use Sample Image */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border-2 border-ink bg-turmeric/25 p-3 shadow-tactile-sm">
              <div className="flex items-center gap-3">
                <img
                  src={currentSample.url}
                  alt={currentSample.title}
                  className="h-16 w-16 shrink-0 rounded-lg border-2 border-ink bg-white object-cover"
                />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-indigoDeep">
                    Built-in CV Test Sample
                  </p>
                  <p className="truncate text-sm font-extrabold text-ink">
                    {currentSample.title}
                  </p>
                  <p className="text-[11px] font-semibold text-neutral-700">
                    {currentSample.subtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={scanning}
                onClick={useSampleTap.onClick}
                aria-label={useSampleTap.ariaLabel}
                className={`tactile-btn flex w-full items-center justify-center gap-1.5 bg-turmeric px-3 text-xs font-extrabold text-ink ${useSampleTap.armedClassName}`}
              >
                <Sparkles className="h-4 w-4" />
                Use Sample Image
              </button>
            </div>
          </div>

          {demoPreviewActive && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border-2 border-ink bg-amber-100 px-3.5 py-2 text-xs font-extrabold text-ink">
              <StatusTag tone="amber">Demo Preview — add GEMINI_API_KEY for live OCR</StatusTag>
            </div>
          )}

          {keyNotSetMsg && (
            <TactileCard tone="amberSoft" className="mb-4 p-3.5">
              <StatusTag tone="amber">API Key Not Set</StatusTag>
              <p className="mt-1.5 text-xs font-extrabold text-ink">{keyNotSetMsg}</p>
              <p className="mt-1 text-[11px] font-semibold text-neutral-700">
                Tap “Use Sample Image” above or fill fields below to test FIFO restock &amp; printable billing locally.
              </p>
            </TactileCard>
          )}

          {notice && (
            <div className="mb-3 rounded-xl border-2 border-ink bg-white px-3.5 py-2.5 text-xs font-bold text-ink">
              {notice}
            </div>
          )}

          {/* TAB 1: SCAN PACKET */}
          {activeTab === "packet" && (
            <TactileCard tone="white" className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-ink">
                  Packet Details &amp; Live Profit Calculator
                </h3>
                {pktDaysToExpiry !== null && (
                  <StatusTag
                    tone={
                      pktDaysToExpiry < 0
                        ? "vermilion"
                        : pktDaysToExpiry <= 30
                        ? "amber"
                        : "forest"
                    }
                  >
                    {pktDaysToExpiry < 0
                      ? "EXPIRED"
                      : `Expires in ${pktDaysToExpiry} days`}
                  </StatusTag>
                )}
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700">Product Name</span>
                  <input
                    type="text"
                    value={pktName}
                    onChange={(e) => setPktName(e.target.value)}
                    placeholder="e.g. Amul Taaza Milk"
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700">Unit</span>
                  <input
                    type="text"
                    value={pktUnit}
                    onChange={(e) => setPktUnit(e.target.value)}
                    placeholder="pack / kg / pcs"
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700">MRP / Selling Price (₹)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={pktMrp}
                    onChange={(e) => setPktMrp(e.target.value)}
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold num-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700">Expiry Date</span>
                  <input
                    type="date"
                    value={pktExpiry}
                    onChange={(e) => setPktExpiry(e.target.value)}
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold num-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700">Purchase Cost (₹)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={pktCost}
                    onChange={(e) => setPktCost(e.target.value)}
                    placeholder="Wholesale rate"
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold num-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700">Batch Quantity</span>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={pktQty}
                      onChange={(e) => setPktQty(e.target.value)}
                      className="h-12 min-w-0 flex-1 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold num-mono"
                    />
                    <button
                      type="button"
                      onClick={() => void handleVoiceCostToggle()}
                      title="Speak Cost & Quantity"
                      className={`tactile-btn inline-flex h-12 w-12 shrink-0 items-center justify-center ${
                        voiceCostRecording ? "bg-vermilion text-white" : "bg-turmeric text-ink"
                      }`}
                    >
                      {voiceCostRecording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </button>
                  </div>
                </label>
              </div>

              {parsedMrp > 0 && parsedCost > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink bg-green-50 px-3.5 py-2.5 text-xs font-extrabold">
                  <span>
                    Margin per {pktUnit}:{" "}
                    <span className="text-forest num-mono">{formatInr(profitPerUnit)}</span>
                  </span>
                  <span>
                    Est. Batch Profit ({parsedQty} {pktUnit}):{" "}
                    <span className="text-forest num-mono">{formatInr(totalEstProfit)}</span>
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSavePacketBatch()}
                className="tactile-btn mt-4 flex w-full items-center justify-center gap-2 bg-forest text-sm font-extrabold text-white"
              >
                <Check className="h-4 w-4" />
                {saving ? "Saving FIFO Batch..." : "Save New FIFO Stock Batch"}
              </button>
            </TactileCard>
          )}

          {/* TAB 2: SCAN SUPPLIER BILL */}
          {activeTab === "supplier" && (
            <TactileCard tone="white" className="p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700">Supplier Name</span>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="e.g. Mahavir Wholesale"
                    className="h-11 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700">Bill Date</span>
                  <input
                    type="date"
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                    className="h-11 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold num-mono"
                  />
                </label>
              </div>

              <div className="mt-4 flex items-center justify-between">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-700">
                  Editable Bulk Restock Items ({restockRows.length})
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setRestockRows((prev) => [
                      ...prev,
                      {
                        name: "",
                        quantity: 10,
                        unit: "pack",
                        cost_price: 10,
                        mrp: 12,
                        expiry_date: null,
                      },
                    ])
                  }
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border-2 border-ink bg-cream px-2.5 text-xs font-extrabold"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Row
                </button>
              </div>

              <div className="mt-2.5 flex flex-col gap-2">
                {restockRows.length === 0 ? (
                  <p className="rounded-xl border-2 border-dashed border-ink/40 p-4 text-center text-xs font-bold text-neutral-600">
                    Upload a supplier bill photo or tap “Use Sample Image” above.
                  </p>
                ) : (
                  restockRows.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-2 gap-2 rounded-xl border-2 border-ink bg-cream p-2.5 sm:grid-cols-[2fr_1fr_1fr_1fr_1.4fr_auto]"
                    >
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) =>
                          setRestockRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                          )
                        }
                        placeholder="Item"
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold"
                      />
                      <input
                        type="number"
                        value={row.quantity}
                        onChange={(e) =>
                          setRestockRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, quantity: Number(e.target.value) || 0 } : r
                            )
                          )
                        }
                        placeholder="Qty"
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold num-mono"
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={row.cost_price}
                        onChange={(e) =>
                          setRestockRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, cost_price: Number(e.target.value) || 0 } : r
                            )
                          )
                        }
                        placeholder="Cost ₹"
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold num-mono"
                      />
                      <input
                        type="number"
                        step="0.5"
                        value={row.mrp ?? ""}
                        onChange={(e) =>
                          setRestockRows((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, mrp: e.target.value ? Number(e.target.value) : null }
                                : r
                            )
                          )
                        }
                        placeholder="MRP ₹"
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold num-mono"
                      />
                      <input
                        type="date"
                        value={row.expiry_date ?? ""}
                        onChange={(e) =>
                          setRestockRows((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, expiry_date: e.target.value || null } : r
                            )
                          )
                        }
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold num-mono"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setRestockRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove row"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-red-50 text-vermilion"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                disabled={saving || restockRows.length === 0}
                onClick={() => void handleSaveBulkRestock()}
                className="tactile-btn mt-4 flex w-full items-center justify-center gap-2 bg-forest text-sm font-extrabold text-white"
              >
                <Check className="h-4 w-4" />
                {saving ? "Restocking..." : `Bulk Add ${restockRows.length} New FIFO Batches`}
              </button>
            </TactileCard>
          )}

          {/* TAB 3: SCAN CUSTOMER PARCHI */}
          {activeTab === "parchi" && (
            <TactileCard tone="white" className="p-4">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-extrabold text-neutral-700">Customer Name (Optional)</span>
                <input
                  type="text"
                  value={parchiCustomer}
                  onChange={(e) => setParchiCustomer(e.target.value)}
                  placeholder="e.g. Sunita Devi"
                  className="h-11 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold"
                />
              </label>

              <div className="mt-3 flex flex-col gap-2">
                {parchiItems.length === 0 ? (
                  <p className="rounded-xl border-2 border-dashed border-ink/40 p-4 text-center text-xs font-bold text-neutral-600">
                    Upload a handwritten customer parchi photo or tap “Use Sample Image” above.
                  </p>
                ) : (
                  parchiItems.map((it, idx) => (
                    <div
                      key={idx}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink p-3 ${
                        it.ambiguous || !it.matched ? "bg-amber-50" : "bg-cream"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="break-words text-sm font-extrabold text-ink">
                            {it.product_name}
                          </span>
                          {it.matched ? (
                            <StatusTag tone="forest">Matched</StatusTag>
                          ) : (
                            <StatusTag tone="amber">
                              <AlertTriangle className="h-3 w-3" />
                              Needs Review
                            </StatusTag>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] font-semibold text-neutral-600">
                          Slip: “{it.raw_text}” • {it.quantity} {it.unit}
                          {it.unit_price ? ` × ${formatInr(it.unit_price)}` : ""}
                        </p>
                        {it.note && (
                          <p className="mt-0.5 text-[11px] font-bold text-vermilion">{it.note}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-ink num-mono">
                          {formatInr(it.line_total)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setParchiItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove item"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink bg-white text-vermilion"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                disabled={parchiItems.filter((i) => i.matched).length === 0}
                onClick={handleOpenParchiBill}
                className="tactile-btn mt-4 flex w-full items-center justify-center gap-2 bg-turmeric text-sm font-extrabold text-ink"
              >
                <Receipt className="h-4 w-4" />
                Open Instant Bill &amp; Print Modal
              </button>
            </TactileCard>
          )}
        </div>
      </div>
    </div>
  );
}
