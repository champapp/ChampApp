import { CC, Icon, Card } from '../../ui';
import { usePlayerSeasonStats } from '../../lib/queries';

function rateColor(r) {
  return r >= 0.85 ? CC.good : r >= 0.7 ? CC.goldDeep : CC.bad;
}

function Stat({ label, present, total, unit, emptyText = 'Sin datos' }) {
  const box = { flex: 1, background: CC.paper, borderRadius: 12, padding: '10px 12px' };
  const lab = <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 10.5, fontWeight: 700, letterSpacing: 0.5, color: CC.muted, textTransform: 'uppercase', marginBottom: 4 }}>{label}</div>;
  // con objetivo conocido: porcentaje; sin objetivo: solo la cantidad hecha
  if (total > 0) {
    const rate = Math.min(present / total, 1);
    return (
      <div style={box}>
        {lab}
        <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 30, lineHeight: 1, color: rateColor(rate) }}>{Math.round(rate * 100)}%</div>
        <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 11.5, color: CC.muted, marginTop: 3 }}>{present} de {total} {unit}</div>
      </div>
    );
  }
  if (present > 0) {
    return (
      <div style={box}>
        {lab}
        <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 30, lineHeight: 1, color: CC.navy }}>{present}</div>
        <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 11.5, color: CC.muted, marginTop: 3 }}>{unit} completados</div>
      </div>
    );
  }
  return (
    <div style={box}>
      {lab}
      <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 13, color: CC.faint, paddingTop: 6 }}>{emptyText}</div>
    </div>
  );
}

// Promedio de asistencia de temporadas anteriores (prácticas y gimnasio). Es un
// dato histórico fijo: los porcentajes en vivo empiezan de cero cada temporada.
export function SeasonHistoryCard({ playerId }) {
  const q = usePlayerSeasonStats(playerId);
  const rows = (q.data ?? []).filter((s) => s.practice_total > 0 || s.gym_total > 0);
  if (!rows.length) return null;

  return (
    <>
      {rows.map((s) => (
        <Card key={s.id} pad={14} style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Icon name="clock" size={16} color={CC.navy} sw={2.2} />
            <span style={{ flex: 1, fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 16, letterSpacing: 0.4, color: CC.ink, textTransform: 'uppercase' }}>Temporada {s.season} · histórico</span>
            {s.cat && <span style={{ fontFamily: 'Barlow, sans-serif', fontSize: 11.5, fontWeight: 700, color: CC.navy, background: 'rgba(14,58,92,0.07)', borderRadius: 999, padding: '3px 10px' }}>{s.cat}{s.sub ? ' · ' + s.sub : ''}</span>}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Stat label="Prácticas" present={s.practice_present} total={s.practice_total} unit="prácticas" />
            <Stat label="Gimnasio" present={s.gym_present} total={s.gym_total} unit="días" emptyText="Sin registros" />
          </div>
          <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 10.5, color: CC.faint, marginTop: 8 }}>Según los registros cargados en la app durante la temporada.</div>
        </Card>
      ))}
    </>
  );
}
