import { CC, Icon, Card, Toggle } from '../../ui';
import { useAppSettings, useSetMaintenance } from '../../lib/queries';

// Interruptor del modo mantenimiento (admin): con la app en mantenimiento los
// jugadores ven una pantalla de aviso y solo el admin puede entrar.
export function MaintenanceCard({ toast }) {
  const settingsQ = useAppSettings();
  const setMaint = useSetMaintenance();
  if (settingsQ.isLoading || !settingsQ.data) return null;
  const on = !!settingsQ.data.maintenance;

  function toggle(next) {
    setMaint.mutate({ maintenance: next }, {
      onSuccess: () => toast(next ? 'App en mantenimiento: los jugadores no pueden entrar' : 'App abierta para los jugadores'),
      onError: () => toast('No se pudo cambiar el modo mantenimiento'),
    });
  }

  return (
    <Card pad={14} style={{ marginBottom: 16, border: on ? `1.5px solid ${CC.gold}` : undefined, background: on ? 'rgba(249,178,51,0.10)' : undefined }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 38, height: 38, borderRadius: 11, background: on ? CC.gold : 'rgba(14,58,92,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icon name="alert" size={20} color={on ? CC.navy900 : CC.navy} sw={2.2} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 17, color: CC.ink, letterSpacing: 0.3, lineHeight: 1.05 }}>Modo mantenimiento</div>
          <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 12, color: CC.muted, marginTop: 2, lineHeight: 1.3 }}>
            {on ? 'Activo: los jugadores ven un aviso y no pueden entrar.' : 'Apagado: la app está abierta para todos.'}
          </div>
        </div>
        <Toggle checked={on} onChange={toggle} disabled={setMaint.isPending} />
      </div>
    </Card>
  );
}
