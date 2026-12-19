import { useState } from 'react';
import { CC } from './ui';
import { useAuth } from './features/auth/useAuth';
import { Login } from './features/auth/Login';
import { PinLockScreen } from './features/auth/PinLockScreen';
import { AppShell } from './components/layout/AppShell';
import { getRememberedDevice } from './lib/deviceAuth';
import { MaintenanceScreen } from './features/auth/MaintenanceScreen';
import { useAppSettings } from './lib/queries';

function LoadingScreen() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: CC.navy900, color: '#fff' }}>
      <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 22, letterSpacing: 0.5 }}>
        Champ<span style={{ color: CC.gold }}>App</span>…
      </div>
    </div>
  );
}

function App() {
  const { session, role, loading } = useAuth();
  const settingsQ = useAppSettings();
  const [remembered, setRemembered] = useState(getRememberedDevice);
  const [unlocked, setUnlocked] = useState(() => !getRememberedDevice());

  if (loading) return <LoadingScreen />;
  if (remembered && !unlocked) {
    return (
      <PinLockScreen
        remembered={remembered}
        onUnlock={() => setUnlocked(true)}
        onForgetDevice={() => setRemembered(null)}
      />
    );
  }
  // Sin sesión, o sesión existe pero el perfil no se pudo cargar (ej. error
  // de red al arrancar): ir al login en ambos casos, nunca quedar colgado.
  if (!session || !role) return <Login />;
  // En mantenimiento (cambio de temporada) solo entra el admin.
  if (role !== 'admin') {
    if (settingsQ.isLoading) return <LoadingScreen />;
    if (settingsQ.data?.maintenance) return <MaintenanceScreen />;
  }
  return <AppShell />;
}

export default App;
