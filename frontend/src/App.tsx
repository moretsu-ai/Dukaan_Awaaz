import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { AudioAssistProvider } from "./context/AudioAssistContext";
import { ShopProvider, useShop } from "./context/ShopContext";
import { ThemeProvider } from "./context/ThemeContext";
import { DashboardPage } from "./pages/DashboardPage";
import { KhataPage } from "./pages/KhataPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { PinUnlockPage } from "./pages/PinUnlockPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StockPage } from "./pages/StockPage";
import { TranslatePage } from "./pages/TranslatePage";

function ProtectedAppRoutes(): JSX.Element {
  const { isUnlocked } = useShop();

  return (
    <Routes>
      {/* Rule 1: Default landing route ALWAYS opens on Owner PIN Unlock screen when locked */}
      <Route
        path="/"
        element={isUnlocked ? <Navigate to="/dashboard" replace /> : <PinUnlockPage />}
      />
      <Route path="/onboarding" element={<OnboardingPage />} />

      <Route element={isUnlocked ? <AppShell /> : <Navigate to="/" replace />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/khata" element={<KhataPage />} />
        <Route path="/stock" element={<StockPage />} />
        <Route path="/translate" element={<TranslatePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/scanner" element={<StockPage />} />
      </Route>

      <Route path="*" element={<Navigate to={isUnlocked ? "/dashboard" : "/"} replace />} />
    </Routes>
  );
}

export function App(): JSX.Element {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AudioAssistProvider>
          <ShopProvider>
            <ProtectedAppRoutes />
          </ShopProvider>
        </AudioAssistProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;
