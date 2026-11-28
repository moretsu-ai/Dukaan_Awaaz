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
  Volume2,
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
    title: "Britannia Marie Gold 200g",
    subtitle: "PKD 15/06/2026 • EXP 16/12/2026 • MRP ₹40",
  },
  supplier: {
    url: "/samples/sample-supplier-bill.jpg",
    filename: "sample-supplier-bill.jpg",
    title: "Shree Balaji Wholesale Bill",
    subtitle: "4 items • Bulk FIFO restock • ₹2,300",
  },
  parchi: {
    url: "/samples/sample-parchi.jpg",
    filename: "sample-parchi.jpg",
    title: "Customer Handwritten Parchi",
    subtitle: "5 matched items • Instant Bill ₹234",
  },
};

function computeDaysToExpiry(isoDate: string): number {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return 0;
  const expUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.round((expUtc - todayUtc) / 86400000);
}

export function ScannerModal(): JSX.Element | null {
  const {
    systemStatus,
    scannerOpen,
    scannerTab,
    closeScanner,
    triggerRefresh,
    openDraftBillReceipt,
  } = useShop();
  const { language, speakIfEnabled } = useAudioAssist();

  const [activeTab, setActiveTab] = useState<ScannerTab>(scannerTab);
  const [scanning, setScanning] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [keyNotSetMsg, setKeyNotSetMsg] = useState<string | null>(null);
  const [demoPreviewActive, setDemoPreviewActive] = useState<boolean>(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const previewObjectUrlRef = useRef<string | null>(null);

  // Tab 1: Packet Scan state
  const [pktName, setPktName] = useState<string>("");
  const [pktUnit, setPktUnit] = useState<string>("packs");
  const [pktBatchLabel, setPktBatchLabel] = useState<string>("");
  const [pktMrp, setPktMrp] = useState<string>("");
  const [pktCost, setPktCost] = useState<string>("");
  const [pktQty, setPktQty] = useState<string>("10");
  const [pktMfg, setPktMfg] = useState<string>("");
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

  const resetAllTabPreviewState = () => {
    clearPreviewObjectUrl();
    setPreviewUrl(null);
    setSelectedFile(null);
    setDemoPreviewActive(false);
    setKeyNotSetMsg(null);
    setNotice(null);

    // Clear Tab 1
    setPktName("");
    setPktUnit("packs");
    setPktBatchLabel("");
    setPktMrp("");
    setPktCost("");
    setPktQty("10");
    setPktMfg("");
    setPktExpiry("");
    setPktDaysToExpiry(null);

    // Clear Tab 2
    setSupplierName("");
    setBillDate("");
    setRestockRows([]);

    // Clear Tab 3
    setParchiCustomer("");
    setParchiItems([]);
  };

  useEffect(() => {
    setActiveTab(scannerTab);
    resetAllTabPreviewState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scannerTab, scannerOpen]);

  useEffect(() => {
    return () => {
      void costRecorderRef.current?.cancel();
      clearPreviewObjectUrl();
    };
  }, []);

  const switchTab = (next: ScannerTab) => {
    if (next === activeTab) return;
    setActiveTab(next);
    resetAllTabPreviewState();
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
    setDemoPreviewActive(true);
    setKeyNotSetMsg(null);
    setNotice("Photo-matched sample data loaded — edit any field or save live to SQLite.");

    if (tab === "packet") {
      const exp = "2026-12-16";
      const daysLeft = computeDaysToExpiry(exp);
      setPktName("Britannia Marie Gold 200g");
      setPktUnit("packs");
      setPktBatchLabel("MG2026");
      setPktMrp("40");
      setPktCost("31");
      setPktQty("10");
      setPktMfg("2026-06-15");
      setPktExpiry(exp);
      setPktDaysToExpiry(daysLeft);
      speakIfEnabled(
        `Britannia Marie Gold, MRP 40 rupaye, expiry 16 December 2026.`,
        "scanner"
      );
    } else if (tab === "supplier") {
      setSupplierName("Shree Balaji Wholesale Traders");
      setBillDate("2026-11-28");
      setRestockRows([
        {
          name: "Parle-G Biscuit 100g",
          quantity: 20,
          unit: "packs",
          cost_price: 7.5,
          mrp: 10,
          expiry_date: null,
        },
        {
          name: "Aashirvaad Atta 1kg",
          quantity: 15,
          unit: "kg",
          cost_price: 38,
          mrp: 45,
          expiry_date: null,
        },
        {
          name: "Amul Taaza Milk 1L",
          quantity: 10,
          unit: "packs",
          cost_price: 58,
          mrp: 68,
          expiry_date: null,
        },
        {
          name: "Cheeni (Sugar)",
          quantity: 25,
          unit: "kg",
          cost_price: 40,
          mrp: 46,
          expiry_date: null,
        },
      ]);
      speakIfEnabled(
        "Shree Balaji Wholesale Traders, 4 items, kul 2300 rupaye.",
        "scanner"
      );
    } else {
      setParchiCustomer("");
      setParchiItems([
        {
          raw_text: "1. 2 kg Aloo",
          matched: true,
          product_id: null,
          product_name: "Aloo",
          quantity: 2,
          unit: "kg",
          unit_price: 30,
          line_total: 60,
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
          unit_price: 40,
          line_total: 40,
          ambiguous: false,
          note: null,
        },
        {
          raw_text: "3. 2 Parle-G",
          matched: true,
          product_id: null,
          product_name: "Parle-G Biscuit 100g",
          quantity: 2,
          unit: "packs",
          unit_price: 10,
          line_total: 20,
          ambiguous: false,
          note: null,
        },
        {
          raw_text: "4. 1 kg Cheeni",
          matched: true,
          product_id: null,
          product_name: "Cheeni (Sugar)",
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
          product_name: "Amul Taaza Milk 1L",
          quantity: 1,
          unit: "packs",
          unit_price: 68,
          line_total: 68,
          ambiguous: false,
          note: null,
        },
      ]);
      speakIfEnabled(
        "Customer parchi: 5 items match hue, kul bill 234 rupaye.",
        "scanner"
      );
    }
  };

  const handleImageUpload = async (
    file: File | undefined,
    opts?: { externalPreviewUrl?: string; fallbackToSampleOnKeyNotSet?: boolean }
  ) => {
    if (!file) return;
    setSelectedFile(file);

    if (opts?.externalPreviewUrl) {
      clearPreviewObjectUrl();
      setPreviewUrl(opts.externalPreviewUrl);
    } else {
      clearPreviewObjectUrl();
      const objUrl = URL.createObjectURL(file);
      previewObjectUrlRef.current = objUrl;
      setPreviewUrl(objUrl);
    }

    setScanning(true);
    setNotice(null);
    setKeyNotSetMsg(null);
    setDemoPreviewActive(false);

    try {
      if (activeTab === "packet") {
        const res = await api.scanPacket(file);
        if (res.status === "key_not_set") {
          if (opts?.fallbackToSampleOnKeyNotSet) {
            populateKeylessSampleData("packet");
          } else {
            setKeyNotSetMsg(res.message ?? "GEMINI_API_KEY is not set.");
          }
          return;
        }
        if (res.status !== "ok") {
          setNotice(res.message ?? "Packet scan failed.");
          return;
        }
        setPktName(res.product_name ?? "");
        setPktUnit(res.unit ?? "packs");
        setPktMrp(res.mrp !== null && res.mrp !== undefined ? String(res.mrp) : "");
        setPktMfg(res.mfg_date ?? "");
        setPktExpiry(res.expiry_date ?? "");
        setPktDaysToExpiry(res.days_to_expiry ?? null);
        speakIfEnabled(
          `${res.product_name ?? "Packet"}, MRP ${res.mrp ?? 0} rupaye${
            res.expiry_date ? `, expiry ${res.expiry_date}` : ""
          }.`,
          "scanner"
        );
      } else if (activeTab === "supplier") {
        const res = await api.scanSupplierBill(file);
        if (res.status === "key_not_set") {
          if (opts?.fallbackToSampleOnKeyNotSet) {
            populateKeylessSampleData("supplier");
          } else {
            setKeyNotSetMsg(res.message ?? "GEMINI_API_KEY is not set.");
          }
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
        speakIfEnabled(
          `${res.supplier_name ?? "Supplier bill"}, ${res.items?.length ?? 0} items, kul ${
            res.subtotal_estimate ?? 0
          } rupaye.`,
          "scanner"
        );
      } else {
        const res = await api.scanParchi(file);
        if (res.status === "key_not_set") {
          if (opts?.fallbackToSampleOnKeyNotSet) {
            populateKeylessSampleData("parchi");
          } else {
            setKeyNotSetMsg(res.message ?? "GEMINI_API_KEY is not set.");
          }
          return;
        }
        if (res.status !== "ok") {
          setNotice(res.message ?? "Parchi scan failed.");
          return;
        }
        setParchiCustomer(res.customer_name ?? "");
        setParchiItems(res.items ?? []);
        speakIfEnabled(
          `Customer parchi: ${res.items?.length ?? 0} items, kul bill ${
            res.draft_grand_total ?? 0
          } rupaye.`,
          "scanner"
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
    setPreviewUrl(sample.url);

    // If Gemini API key is configured, fetch the real sample JPG as a File and POST to live Vision endpoint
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
        await handleImageUpload(file, {
          externalPreviewUrl: sample.url,
          fallbackToSampleOnKeyNotSet: true,
        });
      } catch (err) {
        setScanning(false);
        setNotice(err instanceof Error ? err.message : "Failed to load sample image.");
      }
      return;
    }

    // Zero-key mode: load real sample image preview + exact photo-matched demo data
    setSelectedFile(null);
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
        unit: pktUnit.trim() || "packs",
        quantity: qty,
        cost_price: cost,
        mrp: mrpVal,
        default_selling_price: mrpVal,
        expiry_date: pktExpiry || null,
        batch_label:
          pktBatchLabel.trim() || `Scanned (${new Date().toISOString().slice(0, 10)})`,
      });
      triggerRefresh(true);
      speakIfEnabled(`${pktName.trim()} ka naya FIFO batch stock mein jud gaya hai.`, "scanner");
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
      speakIfEnabled(`${valid.length} naye FIFO batches stock mein add ho gaye.`, "scanner");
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

  const supplierBillSubtotal = restockRows.reduce(
    (sum, r) => sum + Number(r.quantity || 0) * Number(r.cost_price || 0),
    0
  );
  const parchiGrandTotal = parchiItems.reduce(
    (sum, it) => sum + Number(it.line_total || 0),
    0
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-2.5 dark:bg-black/80 sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-ink bg-cream shadow-tactile-lg dark:border-[#E2DDD0] dark:bg-[#111318]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-ink bg-indigoDeep px-4 py-3 text-white dark:border-[#E2DDD0] dark:bg-[#172554]">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 shrink-0 text-turmeric" />
            <h2 className="text-sm font-extrabold sm:text-base">3-Mode AI Vision Scanner</h2>
          </div>
          <button
            type="button"
            onClick={closeScanner}
            aria-label="Close scanner modal"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Mode Tabs */}
        <div className="grid grid-cols-3 gap-1.5 border-b-2 border-ink bg-white p-2 dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
          <button
            type="button"
            onClick={packetTabTap.onClick}
            aria-label={packetTabTap.ariaLabel}
            className={`tactile-btn flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 text-center text-[11px] font-extrabold sm:flex-row sm:gap-1.5 sm:text-xs ${
              activeTab === "packet"
                ? "bg-turmeric text-[#111111]"
                : "bg-cream text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
            } ${packetTabTap.armedClassName}`}
          >
            <Package className="h-4 w-4 shrink-0" />
            <span>Scan Packet</span>
          </button>

          <button
            type="button"
            onClick={supplierTabTap.onClick}
            aria-label={supplierTabTap.ariaLabel}
            className={`tactile-btn flex flex-col items-center justify-center gap-0.5 px-1.5 py-1.5 text-center text-[11px] font-extrabold sm:flex-row sm:gap-1.5 sm:text-xs ${
              activeTab === "supplier"
                ? "bg-turmeric text-[#111111]"
                : "bg-cream text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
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
              activeTab === "parchi"
                ? "bg-turmeric text-[#111111]"
                : "bg-cream text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
            } ${parchiTabTap.armedClassName}`}
          >
            <Receipt className="h-4 w-4 shrink-0" />
            <span>Customer Parchi</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4">
          {/* Upload Dropzone + Real Sample Image Thumbnail Card */}
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            {/* Upload / Live Preview Dropzone */}
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border-2 border-dashed border-ink bg-white p-3 dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
              {previewUrl ? (
                <div className="relative overflow-hidden rounded-lg border-2 border-ink bg-cream dark:border-[#3E4656] dark:bg-[#242A35]">
                  <img
                    src={previewUrl}
                    alt="Selected scan preview"
                    className="mx-auto max-h-40 w-full object-contain"
                  />
                  {selectedFile && (
                    <span className="absolute bottom-1.5 right-1.5 rounded border border-ink bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-[#111111]">
                      {selectedFile.name}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-4 text-center">
                  <ImageIcon className="h-7 w-7 text-indigoDeep dark:text-[#60A5FA]" />
                  <p className="mt-1 text-xs font-extrabold text-ink dark:text-[#F8F6F0]">
                    Capture or Upload Photo
                  </p>
                </div>
              )}

              <label className="tactile-btn flex w-full cursor-pointer items-center justify-center gap-2 bg-indigoDeep px-3 text-xs font-extrabold text-white dark:bg-[#2563EB]">
                <Camera className="h-4 w-4 text-turmeric" />
                {scanning ? "Scanning photo..." : "Take Photo / Upload Image"}
                <input
                  key={activeTab}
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
            <div className="flex flex-col justify-between gap-2.5 rounded-xl border-2 border-ink bg-turmeric/25 p-3 shadow-tactile-sm dark:border-[#E2DDD0] dark:bg-[#242A35]">
              <div className="flex items-center gap-3">
                <img
                  src={currentSample.url}
                  alt={currentSample.title}
                  className="h-16 w-16 shrink-0 rounded-lg border-2 border-ink bg-white object-cover dark:border-[#E2DDD0]"
                />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold uppercase tracking-wide text-indigoDeep dark:text-turmeric">
                    Built-in CV Test Sample
                  </p>
                  <p className="truncate text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
                    {currentSample.title}
                  </p>
                  <p className="text-[11px] font-semibold text-neutral-700 dark:text-[#A3ACBC]">
                    {currentSample.subtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={scanning}
                onClick={useSampleTap.onClick}
                aria-label={useSampleTap.ariaLabel}
                className={`tactile-btn flex w-full items-center justify-center gap-1.5 bg-turmeric px-3 text-xs font-extrabold text-[#111111] ${useSampleTap.armedClassName}`}
              >
                <Sparkles className="h-4 w-4" />
                Use Sample Image
              </button>
            </div>
          </div>

          {demoPreviewActive && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border-2 border-ink bg-amber-100 px-3.5 py-2 text-xs font-extrabold text-ink dark:border-[#FBBF24] dark:bg-[#451A03] dark:text-[#FBBF24]">
              <StatusTag tone="amber">Demo Preview — add GEMINI_API_KEY for live OCR</StatusTag>
            </div>
          )}

          {keyNotSetMsg && (
            <TactileCard tone="amberSoft" className="mb-4 p-3.5">
              <StatusTag tone="amber">API Key Not Set</StatusTag>
              <p className="mt-1.5 text-xs font-extrabold text-ink dark:text-[#F8F6F0]">
                {keyNotSetMsg}
              </p>
              <p className="mt-1 text-[11px] font-semibold text-neutral-700 dark:text-[#FBBF24]">
                Tap “Use Sample Image” above or fill fields below to test FIFO restock &amp; printable billing locally.
              </p>
            </TactileCard>
          )}

          {notice && (
            <div className="mb-3 rounded-xl border-2 border-ink bg-white px-3.5 py-2.5 text-xs font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#1B1F27] dark:text-[#F8F6F0]">
              {notice}
            </div>
          )}

          {/* TAB 1: SCAN PACKET */}
          {activeTab === "packet" && (
            <TactileCard tone="white" className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
                  Packet Details &amp; Live Profit Calculator
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {pktName.trim() && (
                    <button
                      type="button"
                      onClick={() =>
                        speakIfEnabled(
                          `${pktName.trim()}, MRP ${pktMrp || 0} rupaye${
                            pktExpiry ? `, expiry ${pktExpiry}` : ""
                          }.`,
                          "manual"
                        )
                      }
                      aria-label="Hear packet scan summary"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border-2 border-ink bg-cream px-2.5 text-xs font-extrabold text-ink hover:bg-turmeric dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:hover:bg-turmeric dark:hover:text-[#111111]"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Hear
                    </button>
                  )}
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
                        : `Expires in ${pktDaysToExpiry} days (Near Expiry)`}
                    </StatusTag>
                  )}
                </div>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Product Name
                  </span>
                  <input
                    type="text"
                    value={pktName}
                    onChange={(e) => setPktName(e.target.value)}
                    placeholder="e.g. Britannia Marie Gold 200g"
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Batch Label / Unit
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={pktBatchLabel}
                      onChange={(e) => setPktBatchLabel(e.target.value)}
                      placeholder="MG2026"
                      className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                    />
                    <input
                      type="text"
                      value={pktUnit}
                      onChange={(e) => setPktUnit(e.target.value)}
                      placeholder="packs"
                      className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    MRP / Selling Price (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={pktMrp}
                    onChange={(e) => setPktMrp(e.target.value)}
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    MFG Date (PKD)
                  </span>
                  <input
                    type="date"
                    value={pktMfg}
                    onChange={(e) => setPktMfg(e.target.value)}
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Expiry Date (EXP)
                  </span>
                  <input
                    type="date"
                    value={pktExpiry}
                    onChange={(e) => {
                      setPktExpiry(e.target.value);
                      setPktDaysToExpiry(
                        e.target.value ? computeDaysToExpiry(e.target.value) : null
                      );
                    }}
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Purchase Cost (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={pktCost}
                    onChange={(e) => setPktCost(e.target.value)}
                    placeholder="Wholesale rate"
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                  />
                </label>

                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Batch Quantity
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={pktQty}
                      onChange={(e) => setPktQty(e.target.value)}
                      className="h-12 min-w-0 flex-1 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleVoiceCostToggle()}
                      title="Speak Cost & Quantity"
                      className={`tactile-btn inline-flex h-12 w-12 shrink-0 items-center justify-center ${
                        voiceCostRecording ? "bg-vermilion text-white" : "bg-turmeric text-[#111111]"
                      }`}
                    >
                      {voiceCostRecording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    </button>
                  </div>
                </label>
              </div>

              {parsedMrp > 0 && parsedCost > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink bg-green-50 px-3.5 py-2.5 text-xs font-extrabold text-ink dark:border-[#4ADE80] dark:bg-[#052E16] dark:text-[#F8F6F0]">
                  <span>
                    Margin per {pktUnit}:{" "}
                    <span className="text-forest num-mono dark:text-[#4ADE80]">
                      {formatInr(profitPerUnit)}
                    </span>
                  </span>
                  <span>
                    Est. Batch Profit ({parsedQty} {pktUnit}):{" "}
                    <span className="text-forest num-mono dark:text-[#4ADE80]">
                      {formatInr(totalEstProfit)}
                    </span>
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
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Supplier Name
                  </span>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="e.g. Shree Balaji Wholesale Traders"
                    className="h-11 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Bill Date
                  </span>
                  <input
                    type="date"
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                    className="h-11 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  />
                </label>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-700 dark:text-[#A3ACBC]">
                  Editable Bulk Restock Items ({restockRows.length}) • Total:{" "}
                  <span className="text-ink num-mono dark:text-[#F8F6F0]">
                    {formatInr(supplierBillSubtotal)}
                  </span>
                </h3>
                <div className="flex items-center gap-1.5">
                  {restockRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        speakIfEnabled(
                          `${supplierName.trim() || "Supplier bill"}, ${
                            restockRows.length
                          } items, kul ${supplierBillSubtotal} rupaye.`,
                          "manual"
                        )
                      }
                      aria-label="Hear supplier bill summary"
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border-2 border-ink bg-cream px-2.5 text-xs font-extrabold text-ink hover:bg-turmeric dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:hover:bg-turmeric dark:hover:text-[#111111]"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Hear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setRestockRows((prev) => [
                        ...prev,
                        {
                          name: "",
                          quantity: 10,
                          unit: "packs",
                          cost_price: 10,
                          mrp: 12,
                          expiry_date: null,
                        },
                      ])
                    }
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border-2 border-ink bg-cream px-2.5 text-xs font-extrabold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Row
                  </button>
                </div>
              </div>

              <div className="mt-2.5 flex flex-col gap-2">
                {restockRows.length === 0 ? (
                  <p className="rounded-xl border-2 border-dashed border-ink/40 p-4 text-center text-xs font-bold text-neutral-600 dark:border-[#3E4656] dark:text-[#A3ACBC]">
                    Upload a supplier bill photo or tap “Use Sample Image” above.
                  </p>
                ) : (
                  restockRows.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-2 gap-2 rounded-xl border-2 border-ink bg-cream p-2.5 dark:border-[#3E4656] dark:bg-[#242A35] sm:grid-cols-[2fr_1fr_1fr_1fr_1.4fr_auto]"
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
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold text-ink dark:border-[#3E4656] dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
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
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold text-ink num-mono dark:border-[#3E4656] dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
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
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold text-ink num-mono dark:border-[#3E4656] dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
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
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold text-ink num-mono dark:border-[#3E4656] dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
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
                        className="h-10 rounded-lg border border-ink bg-white px-2 text-xs font-bold text-ink num-mono dark:border-[#3E4656] dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setRestockRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove row"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-red-50 text-vermilion dark:border-[#F87171] dark:bg-[#450A0A] dark:text-[#F87171]"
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
                {saving
                  ? "Restocking..."
                  : `Bulk Add ${restockRows.length} FIFO Batches (${formatInr(supplierBillSubtotal)})`}
              </button>
            </TactileCard>
          )}

          {/* TAB 3: SCAN CUSTOMER PARCHI */}
          {activeTab === "parchi" && (
            <TactileCard tone="white" className="p-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <label className="flex min-w-[180px] flex-1 flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Customer Name (Optional)
                  </span>
                  <input
                    type="text"
                    value={parchiCustomer}
                    onChange={(e) => setParchiCustomer(e.target.value)}
                    placeholder="e.g. Sunita Devi"
                    className="h-11 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                  />
                </label>

                {parchiItems.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        speakIfEnabled(
                          `Customer parchi: ${parchiItems.length} items, kul bill ${parchiGrandTotal} rupaye.`,
                          "manual"
                        )
                      }
                      aria-label="Hear parchi summary"
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border-2 border-ink bg-cream px-3 text-xs font-extrabold text-ink hover:bg-turmeric dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:hover:bg-turmeric dark:hover:text-[#111111]"
                    >
                      <Volume2 className="h-4 w-4" />
                      Hear
                    </button>
                    <div className="rounded-xl border-2 border-ink bg-turmeric px-3.5 py-2 text-right dark:border-[#000000]">
                      <p className="text-[10px] font-extrabold uppercase text-[#111111]">
                        Draft Total
                      </p>
                      <p className="text-lg font-extrabold text-[#111111] num-mono">
                        {formatInr(parchiGrandTotal)}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-3 flex flex-col gap-2">
                {parchiItems.length === 0 ? (
                  <p className="rounded-xl border-2 border-dashed border-ink/40 p-4 text-center text-xs font-bold text-neutral-600 dark:border-[#3E4656] dark:text-[#A3ACBC]">
                    Upload a handwritten customer parchi photo or tap “Use Sample Image” above.
                  </p>
                ) : (
                  parchiItems.map((it, idx) => (
                    <div
                      key={idx}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink p-3 dark:border-[#3E4656] ${
                        it.ambiguous || !it.matched
                          ? "bg-amber-50 dark:bg-[#451A03]"
                          : "bg-cream dark:bg-[#242A35]"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="break-words text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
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
                        <p className="mt-0.5 text-[11px] font-semibold text-neutral-600 dark:text-[#A3ACBC]">
                          Slip: “{it.raw_text}” • {it.quantity} {it.unit}
                          {it.unit_price ? ` × ${formatInr(it.unit_price)}` : ""}
                        </p>
                        {it.note && (
                          <p className="mt-0.5 text-[11px] font-bold text-vermilion dark:text-[#F87171]">
                            {it.note}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-ink num-mono dark:text-[#F8F6F0]">
                          {formatInr(it.line_total)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setParchiItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label="Remove item"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink bg-white text-vermilion dark:border-[#F87171] dark:bg-[#450A0A] dark:text-[#F87171]"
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
                className="tactile-btn mt-4 flex w-full items-center justify-center gap-2 bg-turmeric text-sm font-extrabold text-[#111111]"
              >
                <Receipt className="h-4 w-4" />
                Open Instant Bill &amp; Print Modal ({formatInr(parchiGrandTotal)})
              </button>
            </TactileCard>
          )}
        </div>
      </div>
    </div>
  );
}
