import { CC, Icon } from '../../ui';
import { useAuth } from './useAuth';
import { useAppSettings } from '../../lib/queries';

// Pantalla para jugadores mientras la app está en mantenimiento (cambio de
// temporada). El admin sigue entrando normal.
export function MaintenanceScreen() {
  const { signOut } = useAuth();
  const { data: settings, refetch, isFetching } = useAppSettings();
  const message = settings?.maintenance_message?.trim()
    || 'Estamos actualizando categorías y estadísticas para la temporada 2027. Volvemos pronto.';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: `linear-gradient(160deg, ${CC.navy} 0%, ${CC.navy900} 100%)`, color: '#fff', textAlign: 'center' }}>
      <div style={{ maxWidth: 340 }}>
        <div style={{ display: 'inline-flex', background: '#fff', borderRadius: 24, padding: 12, marginBottom: 18, boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}>
          <img src="/assets/escudo.png" alt="Club Champagnat" style={{ width: 84, height: 84, objectFit: 'contain' }} />
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: 'rgba(249,178,51,0.16)', border: '1px solid rgba(249,178,51,0.45)', borderRadius: 999, padding: '5px 13px', marginBottom: 14 }}>
          <Icon name="alert" size={14} color={CC.gold} sw={2.4} />
          <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 14, letterSpacing: 1, color: CC.gold, textTransform: 'uppercase' }}>En mantenimiento</span>
        </div>
        <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 30, lineHeight: 1.05, marginBottom: 10 }}>
          Champ<span style={{ color: CC.gold }}>App</span> vuelve en 2027
        </div>
        <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 15, lineHeight: 1.45, color: 'rgba(255,255,255,0.78)', marginBottom: 22 }}>{message}</div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button onClick={() => refetch()} disabled={isFetching} style={{ border: 'none', background: CC.gold, color: CC.navy900, padding: '11px 20px', borderRadius: 12, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 16, opacity: isFetching ? 0.7 : 1 }}>Reintentar</button>
          <button onClick={signOut} style={{ border: '1.5px solid rgba(255,255,255,0.3)', background: 'transparent', color: '#fff', padding: '11px 20px', borderRadius: 12, cursor: 'pointer', fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 16 }}>Cerrar sesión</button>
        </div>
      </div>
    </div>
  );
}
