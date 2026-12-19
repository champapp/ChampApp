import { useState } from 'react';
import {
  CC, Icon, Card, SectionTitle, Segmented, Empty, Ring, Avatar, BarRow, LineChart, fmtPct, monthName, rateColor,
} from '../../ui';
import { CATS, monthsList, overall, categoryAttendance, monthlyTrend, leastAttenders, scoreDivsForMatch, PS_SCORE_DIVS, M17_SCORE_DIVS, SEASON_START } from '../../lib/domain';
import { InjuryDot } from '../../components/player/InjuryDot';
import { FeedBoard } from '../../components/feed/FeedBoard';

function StatPill({ label, value, accent }) {
  return (
    <div style={{ flex: 1, textAlign: 'center' }}>
      <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 30, lineHeight: 1, color: accent || '#fff' }}>{value}</div>
      <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 11.5, fontWeight: 600, letterSpacing: 0.4, textTransform: 'uppercase', color: 'rgba(255,255,255,0.6)', marginTop: 5 }}>{label}</div>
    </div>
  );
}

function Legend({ color, t }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <span style={{ width: 9, height: 9, borderRadius: 3, background: color }} />{t}
    </span>
  );
}

// Tarjeta colapsable con el resumen general de asistencia del club.
function ResumenCard({ ov, month, byCatCount }) {
  const [open, setOpen] = useState(false);
  return (
    <Card pad={0} style={{ overflow: 'hidden' }}>
      <button onClick={() => setOpen((v) => !v)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 11, padding: '13px 14px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left' }}>
        <div style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(14,58,92,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name="stats" size={20} color={CC.navy} sw={2.1} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 18, color: CC.ink, letterSpacing: 0.3, textTransform: 'uppercase', lineHeight: 1 }}>Asistencia general</div>
          <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 12, color: CC.muted, marginTop: 3 }}>{month === 'all' ? 'Temporada' : monthName(month)} · {ov.present} presentes · {ov.absent} ausentes</div>
        </div>
        <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 24, color: rateColor(ov.rate), lineHeight: 1, marginRight: 4 }}>{fmtPct(ov.rate)}</div>
        <Icon name={open ? 'chevUp' : 'chevron'} size={18} color={CC.faint} sw={2.3} />
      </button>
      {open && (
        <div style={{ padding: '0 14px 14px' }}>
          <div style={{ background: `linear-gradient(155deg, ${CC.navy} 0%, ${CC.navy900} 100%)`, borderRadius: 18, padding: 18, color: '#fff', position: 'relative', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', right: -30, top: -30, width: 150, height: 150, borderRadius: '50%', background: 'rgba(249,178,51,0.08)' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, position: 'relative' }}>
              <Ring value={ov.rate} size={100} stroke={11} color={CC.gold}>
                <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 28, lineHeight: 1 }}>{fmtPct(ov.rate)}</div>
                <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 10, letterSpacing: 0.5, color: 'rgba(255,255,255,0.65)', textTransform: 'uppercase' }}>asistencia</div>
              </Ring>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <div style={{ flex: 1, background: 'rgba(30,158,106,0.22)', borderRadius: 10, padding: '7px 0', textAlign: 'center' }}>
                    <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 20, color: '#7DE8B8' }}>{ov.present}</div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', fontWeight: 600 }}>PRESENTES</div>
                  </div>
                  <div style={{ flex: 1, background: 'rgba(224,82,78,0.2)', borderRadius: 10, padding: '7px 0', textAlign: 'center' }}>
                    <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 20, color: '#FF9D9A' }}>{ov.absent}</div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.7)', fontWeight: 600 }}>AUSENTES</div>
                  </div>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.12)' }}>
              <StatPill label="Jugadores" value={ov.players} />
              <div style={{ width: 1, background: 'rgba(255,255,255,0.12)' }} />
              <StatPill label="Prácticas" value={ov.sessions} accent={CC.gold} />
              <div style={{ width: 1, background: 'rgba(255,255,255,0.12)' }} />
              <StatPill label="Categorías" value={byCatCount} />
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

// Panel de estadísticas del admin: resumen general, asistencia por categoría,
// tendencia mensual y ranking de menor asistencia. Las tarjetas son
// reordenables/ocultables vía FeedBoard, igual que el feed del jugador.
export function AdminDashboard({ players, practices, attendance, matches, rsvp, month, setMonth, onOpenPlayer }) {
  const [trendCat, setTrendCat] = useState('all');
  const [rankCat, setRankCat] = useState('M15');

  const ov = overall({ practices, attendance, players, month });
  const byCat = categoryAttendance({ practices, attendance, month, players }).filter((c) => c.total > 0).sort((a, b) => b.rate - a.rate);
  const trend = monthlyTrend({ practices, attendance, cat: trendCat, players });
  const ranking = leastAttenders({ practices, attendance, matches, rsvp, players, cat: rankCat, sub: null, month, limit: 6 });

  // Jugadores activos por categoría
  const playersByCat = CATS.map((c) => ({ id: c.id, count: players.filter((p) => p.cat === c.id).length }));

  // Victorias por categoría (solo partidos con resultado cargado). Las
  // categorías con divisiones propias (PS, M17) se desglosan por división
  // — "PS · Primera", "PS · Intermedia", etc. — en vez de mezclar sus
  // resultados en una sola fila.
  const winsByCat = {};
  function addWinRecord(key, us, them) {
    if (!winsByCat[key]) winsByCat[key] = { wins: 0, played: 0 };
    winsByCat[key].played++;
    if (us > them) winsByCat[key].wins++;
  }
  // solo los partidos de la temporada en curso (los anteriores siguen en la base)
  (matches || []).filter((m) => m.date >= SEASON_START).forEach((m) => {
    const divs = scoreDivsForMatch(m);
    if (divs) {
      divs.forEach((d) => {
        if (m[d.usKey] != null && m[d.themKey] != null) addWinRecord(`${m.cat} · ${d.label}`, m[d.usKey], m[d.themKey]);
      });
    } else if (m.score_us != null && m.score_them != null) {
      addWinRecord(m.cat, m.score_us, m.score_them);
    }
  });
  // orden estable: por categoría (CATS) y, dentro de una categoría con
  // divisiones, en el orden Primera/Intermedia/Pre-Intermedia o M17/M16
  const catOrder = new Map(CATS.map((c, i) => [c.id, i]));
  const divOrder = new Map([...PS_SCORE_DIVS, ...M17_SCORE_DIVS].map((d, i) => [d.label, i]));
  const catsWithMatches = Object.keys(winsByCat).sort((a, b) => {
    const [catA, divA] = a.split(' · ');
    const [catB, divB] = b.split(' · ');
    return (catOrder.get(catA) ?? 99) - (catOrder.get(catB) ?? 99) || (divOrder.get(divA) ?? 0) - (divOrder.get(divB) ?? 0);
  });

  const widgets = [
    { id: 'resumen', label: 'Resumen del club', icon: 'stats', node: <ResumenCard ov={ov} month={month} byCatCount={byCat.length} /> },
    {
      id: 'plantel', label: 'Jugadores por categoría', icon: 'players',
      node: (
        <div>
          <SectionTitle icon="players">Jugadores por categoría</SectionTitle>
          <Card pad={16}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 14 }}>
              {playersByCat.filter((c) => c.count > 0).map((c) => (
                <div key={c.id} style={{ background: `linear-gradient(145deg, ${CC.navy} 0%, ${CC.navy900} 100%)`, borderRadius: 14, padding: '14px 10px', textAlign: 'center' }}>
                  <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 36, lineHeight: 1, color: CC.gold }}>{c.count}</div>
                  <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 13, color: 'rgba(255,255,255,0.75)', letterSpacing: 0.5, textTransform: 'uppercase', marginTop: 5 }}>{c.id}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 12, borderTop: `1px solid ${CC.line}` }}>
              <span style={{ fontFamily: 'Barlow, sans-serif', fontSize: 13, color: CC.muted }}>Total del club</span>
              <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 22, color: CC.navy }}>{players.length} jugadores</span>
            </div>
          </Card>
        </div>
      ),
    },
    {
      id: 'partidos', label: 'Partidos ganados', icon: 'trophy',
      node: (
        <div>
          <SectionTitle icon="trophy">Partidos · victorias por plantel</SectionTitle>
          <Card pad={16}>
            {catsWithMatches.length === 0 ? (
              <Empty t="Sin partidos con resultado cargado" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {catsWithMatches.map((cat) => {
                  const { wins, played } = winsByCat[cat];
                  const rate = played > 0 ? wins / played : 0;
                  return (
                    <div key={cat}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 17, color: CC.ink, letterSpacing: 0.3 }}>{cat}</span>
                          <span style={{ fontFamily: 'Barlow, sans-serif', fontSize: 12, color: CC.muted }}>{wins}V · {played - wins}D de {played} jugados</span>
                        </div>
                        <span style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 20, color: rateColor(rate) }}>{fmtPct(rate)}</span>
                      </div>
                      <div style={{ height: 8, borderRadius: 5, background: 'rgba(14,58,92,0.08)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', borderRadius: 5, background: rateColor(rate), width: `${rate * 100}%`, transition: 'width 0.5s' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      ),
    },
    {
      id: 'categorias', label: 'Asistencia por categoría', icon: 'stats',
      node: (
        <div>
          <SectionTitle icon="stats">Asistencia por categoría</SectionTitle>
          <Card pad={16}>
            {byCat.length === 0 ? <Empty t="Sin datos para este filtro" /> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
                {byCat.map((c) => <BarRow key={c.id} label={c.id} value={c.rate} color={`linear-gradient(90deg, ${CC.navy700}, ${CC.navy})`} />)}
              </div>
            )}
            <div style={{ display: 'flex', gap: 14, marginTop: 14, paddingTop: 12, borderTop: `1px solid ${CC.line}`, fontFamily: 'Barlow, sans-serif', fontSize: 11.5, color: CC.muted }}>
              <Legend color={CC.good} t="≥85% óptimo" />
              <Legend color={CC.gold} t="70–84%" />
              <Legend color={CC.bad} t="<70% atención" />
            </div>
          </Card>
        </div>
      ),
    },
    {
      id: 'tendencia', label: 'Tendencia mensual', icon: 'flame',
      node: (
        <div>
          <SectionTitle icon="flame">Tendencia mensual</SectionTitle>
          <Card pad={16}>
            <div style={{ marginBottom: 6 }}>
              <Segmented small value={trendCat} onChange={setTrendCat} options={[{ id: 'all', label: 'Todas' }, ...CATS.map((c) => ({ id: c.id, label: c.id }))]} />
            </div>
            <LineChart data={trend} />
          </Card>
        </div>
      ),
    },
    {
      id: 'ranking', label: 'Menor asistencia', icon: 'trophy',
      node: (
        <div>
          <SectionTitle icon="trophy">Menor asistencia · por categoría</SectionTitle>
          <Card pad={16}>
            <div style={{ marginBottom: 12 }}>
              <Segmented small value={rankCat} onChange={setRankCat} options={CATS.map((c) => ({ id: c.id, label: c.id }))} />
            </div>
            {ranking.length === 0 && <Empty t="Sin datos para este filtro" />}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {ranking.map((p, i) => (
                <div key={p.id} onClick={() => onOpenPlayer(p.id)} style={{
                  display: 'flex', alignItems: 'center', gap: 11, padding: '9px 4px', cursor: 'pointer',
                  borderBottom: i < ranking.length - 1 ? `1px solid ${CC.line}` : 'none',
                }}>
                  <div style={{
                    width: 26, height: 26, borderRadius: 8, flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: i === 0 ? 'rgba(224,82,78,0.14)' : 'rgba(14,58,92,0.06)',
                    fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 15,
                    color: i === 0 ? CC.bad : CC.muted,
                  }}>{i + 1}</div>
                  <Avatar name={p.name} photo={p.photo_url} size={38} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontFamily: 'Barlow, sans-serif', fontWeight: 600, fontSize: 15, color: CC.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
                      <InjuryDot injury={p.injury} />
                    </div>
                    <div style={{ fontFamily: 'Barlow, sans-serif', fontSize: 12, color: CC.muted }}>{p.att.present}/{p.att.total} prácticas {p.sub ? '· ' + p.sub : ''}</div>
                  </div>
                  <div style={{ fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 700, fontSize: 21, color: rateColor(p.att.rate) }}>{fmtPct(p.att.rate)}</div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <Segmented options={monthsList()} value={month} onChange={setMonth} center />
      </div>
      <FeedBoard storageKey="champ_feed_admin" widgets={widgets} title="Personalizar mi panel" />
    </div>
  );
}
