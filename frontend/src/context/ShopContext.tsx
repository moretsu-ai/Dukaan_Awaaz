import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  api,
  type BillPreview,
  type ShopAccessibilityUpdate,
  type ShopProfile,
  type ShopSettingsUpdate,
  type SystemStatus,
} from "../lib/api";
import { useAudioAssist } from "./AudioAssistContext";

export type ViewportPreviewMode = "desktop" | "mobile";
export type ScannerTab = "packet" | "supplier" | "parchi";

export interface DraftBillLine {
  product_id?: number | null;
  product_name: string;
  quantity: number;
  unit: string;
  unit_price: number;
  clearance_note?: string | null;
}

export interface ReceiptModalState {
  mode: "existing" | "draft";
  source: "voice" | "parchi" | "manual";
  existingBill?: BillPreview;
  customerName?: string | null;
  draftItems?: DraftBillLine[];
}

interface ShopContextValue {
  systemStatus: SystemStatus | null;
  shop: ShopProfile | null;
  loading: boolean;
  backendError: string | null;
  isUnlocked: boolean;
  unlockWithPin: (pin: string) => Promise<boolean>;
  unlockDirectAfterOnboarding: () => void;
  lockShop: () => void;
  refreshTick: number;
  pulseActive: boolean;
  triggerRefresh: (withPulse?: boolean) => void;
  reloadShopAndStatus: () => Promise<void>;
  updateSettings: (payload: ShopSettingsUpdate) => Promise<ShopProfile>;
  updateAccessibility: (payload: ShopAccessibilityUpdate) => Promise<ShopProfile>;
  isKeylessBannerVisible: boolean;
  previewMode: ViewportPreviewMode;
  setPreviewMode: (mode: ViewportPreviewMode) => void;
  // Global 3-Mode Scanner Modal controls
  scannerOpen: boolean;
  scannerTab: ScannerTab;
  openScanner: (tab?: ScannerTab) => void;
  closeScanner: () => void;
  // Global Printable Bill Receipt Modal controls
  receiptModal: ReceiptModalState | null;
  openExistingBillReceipt: (bill: BillPreview) => void;
  openDraftBillReceipt: (opts: {
    source: "parchi" | "manual";
    customerName?: string | null;
    items?: DraftBillLine[];
  }) => void;
  closeReceiptModal: () => void;
}

const ShopContext = createContext<ShopContextValue | null>(null);

export function ShopProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const {
    setBolkarBataoEnabled,
    setLanguage,
    setStepLearnEnabled,
    setVoiceGender,
  } = useAudioAssist();

  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [pulseActive, setPulseActive] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<ViewportPreviewMode>("desktop");

  const [scannerOpen, setScannerOpen] = useState<boolean>(false);
  const [scannerTab, setScannerTab] = useState<ScannerTab>("packet");
  const [receiptModal, setReceiptModal] = useState<ReceiptModalState | null>(null);

  const pulseTimerRef = useRef<number | null>(null);

  const syncAudioPreferences = useCallback(
    (profile: ShopProfile) => {
      setBolkarBataoEnabled(profile.bolkar_batao_enabled);
      setLanguage(profile.language);
      setVoiceGender(profile.voice_gender ?? "female");
      setStepLearnEnabled(profile.step_learn_enabled);
    },
    [setBolkarBataoEnabled, setLanguage, setStepLearnEnabled, setVoiceGender]
  );

  const reloadShopAndStatus = useCallback(async () => {
    setLoading(true);
    setBackendError(null);
    try {
      const [statusData, shopData] = await Promise.all([
        api.getSystemStatus(),
        api.getShop(),
      ]);
      setSystemStatus(statusData);
      setShop(shopData);
      syncAudioPreferences(shopData);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Backend API se sampark nahi ho paya.";
      setBackendError(message);
    } finally {
      setLoading(false);
    }
  }, [syncAudioPreferences]);

  useEffect(() => {
    void reloadShopAndStatus();
  }, [reloadShopAndStatus]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const triggerRefresh = useCallback((withPulse = true) => {
    setRefreshTick((t) => t + 1);
    if (withPulse) {
      setPulseActive(true);
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
      pulseTimerRef.current = window.setTimeout(() => {
        setPulseActive(false);
        pulseTimerRef.current = null;
      }, 1500);
    }
  }, []);

  const unlockWithPin = useCallback(
    async (pin: string): Promise<boolean> => {
      const res = await api.verifyPin(pin, shop?.id);
      if (res.verified) {
        setIsUnlocked(true);
        setRefreshTick((t) => t + 1);
        return true;
      }
      return false;
    },
    [shop?.id]
  );

  const unlockDirectAfterOnboarding = useCallback(() => {
    setIsUnlocked(true);
    setRefreshTick((t) => t + 1);
  }, []);

  const lockShop = useCallback(() => {
    setIsUnlocked(false);
    setScannerOpen(false);
    setReceiptModal(null);
  }, []);

  const updateSettings = useCallback(
    async (payload: ShopSettingsUpdate): Promise<ShopProfile> => {
      const updated = await api.updateShopSettings(payload);
      setShop(updated);
      syncAudioPreferences(updated);
      setRefreshTick((t) => t + 1);
      return updated;
    },
    [syncAudioPreferences]
  );

  const updateAccessibility = useCallback(
    async (payload: ShopAccessibilityUpdate): Promise<ShopProfile> => {
      const updated = await api.updateAccessibility(payload);
      setShop(updated);
      syncAudioPreferences(updated);
      setRefreshTick((t) => t + 1);
      return updated;
    },
    [syncAudioPreferences]
  );

  const openScanner = useCallback((tab: ScannerTab = "packet") => {
    setScannerTab(tab);
    setScannerOpen(true);
  }, []);

  const closeScanner = useCallback(() => {
    setScannerOpen(false);
  }, []);

  const openExistingBillReceipt = useCallback((bill: BillPreview) => {
    setReceiptModal({
      mode: "existing",
      source: (bill.source === "voice" || bill.source === "parchi" ? bill.source : "manual"),
      existingBill: bill,
      customerName: bill.customer_name,
    });
  }, []);

  const openDraftBillReceipt = useCallback(
    (opts: {
      source: "parchi" | "manual";
      customerName?: string | null;
      items?: DraftBillLine[];
    }) => {
      setReceiptModal({
        mode: "draft",
        source: opts.source,
        customerName: opts.customerName ?? null,
        draftItems: opts.items ?? [],
      });
    },
    []
  );

  const closeReceiptModal = useCallback(() => {
    setReceiptModal(null);
  }, []);

  const isKeylessBannerVisible = Boolean(
    systemStatus && (!systemStatus.wispr_configured || !systemStatus.gemini_configured)
  );

  const value = useMemo<ShopContextValue>(
    () => ({
      systemStatus,
      shop,
      loading,
      backendError,
      isUnlocked,
      unlockWithPin,
      unlockDirectAfterOnboarding,
      lockShop,
      refreshTick,
      pulseActive,
      triggerRefresh,
      reloadShopAndStatus,
      updateSettings,
      updateAccessibility,
      isKeylessBannerVisible,
      previewMode,
      setPreviewMode,
      scannerOpen,
      scannerTab,
      openScanner,
      closeScanner,
      receiptModal,
      openExistingBillReceipt,
      openDraftBillReceipt,
      closeReceiptModal,
    }),
    [
      systemStatus,
      shop,
      loading,
      backendError,
      isUnlocked,
      unlockWithPin,
      unlockDirectAfterOnboarding,
      lockShop,
      refreshTick,
      pulseActive,
      triggerRefresh,
      reloadShopAndStatus,
      updateSettings,
      updateAccessibility,
      isKeylessBannerVisible,
      previewMode,
      scannerOpen,
      scannerTab,
      openScanner,
      closeScanner,
      receiptModal,
      openExistingBillReceipt,
      openDraftBillReceipt,
      closeReceiptModal,
    ]
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): ShopContextValue {
  const ctx = useContext(ShopContext);
  if (!ctx) {
    throw new Error("useShop must be used within ShopProvider");
  }
  return ctx;
}
