import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  api,
  type ShopAccessibilityUpdate,
  type ShopProfile,
  type ShopSettingsUpdate,
  type SystemStatus,
} from "../lib/api";
import { useAudioAssist } from "./AudioAssistContext";

export type ViewportPreviewMode = "desktop" | "mobile";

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
  triggerRefresh: () => void;
  reloadShopAndStatus: () => Promise<void>;
  updateSettings: (payload: ShopSettingsUpdate) => Promise<ShopProfile>;
  updateAccessibility: (payload: ShopAccessibilityUpdate) => Promise<ShopProfile>;
  isKeylessBannerVisible: boolean;
  previewMode: ViewportPreviewMode;
  setPreviewMode: (mode: ViewportPreviewMode) => void;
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
  // Rule 1: Privacy-First Owner PIN Screen on Launch -> always starts locked!
  const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [previewMode, setPreviewMode] = useState<ViewportPreviewMode>("desktop");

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
  }, []);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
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
      triggerRefresh,
      reloadShopAndStatus,
      updateSettings,
      updateAccessibility,
      isKeylessBannerVisible,
      previewMode,
      setPreviewMode,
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
      triggerRefresh,
      reloadShopAndStatus,
      updateSettings,
      updateAccessibility,
      isKeylessBannerVisible,
      previewMode,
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
