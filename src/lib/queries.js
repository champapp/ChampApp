// Hooks de React Query para leer datos de Supabase.
// Las tablas del club son de lectura amplia (RLS: cualquier usuario autenticado
// puede hacer SELECT), así que estos hooks no filtran por rol.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabaseClient';
import { pinToPassword } from './localAuth';
import { sendPush } from './push';

// Convierte la audiencia de un comunicado (message.cats, ver domain.js
// msgAudienceMatch) al formato de audiencia de la Edge Function send-push.
function messageAudienceToPush(cats) {
  const a = cats || { type: 'all' };
  if (a.type === 'player') return { type: 'players', playerIds: [a.playerId] };
  if (a.type === 'cat') return { type: 'cats', cats: [a.cat] };
  if (a.type === 'cats') return { type: 'cats', cats: a.cats || [] };
  return { type: 'all' };
}

// Trae todas las filas de una tabla, paginando de a 1000 (el límite que
// aplica Supabase/PostgREST a un select sin range/limit). Sin esto, una
// tabla que crece más allá de 1000 filas (rsvp, practices, etc.) empieza a
// perder silenciosamente las últimas filas cargadas.
async function selectAll(table, columns = '*') {
  const pageSize = 1000;
  let from = 0;
  const all = [];
  while (true) {
    const { data, error } = await supabase.from(table).select(columns).range(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

export function usePlayers() {
  return useQuery({
    queryKey: ['players'],
    queryFn: async () => {
      const { data, error } = await supabase.from('players').select('*').is('deleted_at', null);
      if (error) throw error;
      return data ?? [];
    },
  });
}

// Jugadores archivados (baja lógica), para la pestaña "Archivados" del admin.
export function usePlayersArchived() {
  return useQuery({
    queryKey: ['players', 'archived'],
    queryFn: async () => {
      const { data, error } = await supabase.from('players').select('*').not('deleted_at', 'is', null);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function usePractices() {
  return useQuery({ queryKey: ['practices'], queryFn: () => selectAll('practices') });
}

export function useAttendance() {
  return useQuery({ queryKey: ['attendance'], queryFn: () => selectAll('attendance') });
}

export function useMatches() {
  return useQuery({ queryKey: ['matches'], queryFn: () => selectAll('matches') });
}

export function useRsvp() {
  return useQuery({ queryKey: ['rsvp'], queryFn: () => selectAll('rsvp') });
}

export function useGymChecks() {
  return useQuery({ queryKey: ['gym_checks'], queryFn: () => selectAll('gym_checks') });
}

export function useGymMarks() {
  return useQuery({ queryKey: ['gym_marks'], queryFn: () => selectAll('gym_marks') });
}

export function useRoutines() {
  return useQuery({ queryKey: ['routines'], queryFn: () => selectAll('routines') });
}

export function useLineups() {
  return useQuery({ queryKey: ['lineups'], queryFn: () => selectAll('lineups') });
}

// Lesión activa de un jugador (closed_at IS NULL), si tiene.
export function usePlayerInjury(playerId) {
  return useQuery({
    queryKey: ['injuries', 'active', playerId],
    enabled: playerId != null,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('injuries')
        .select('*')
        .eq('player_id', playerId)
        .is('closed_at', null)
        .order('created_at', { ascending: false })
        .limit(1);
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
}

// Lesiones activas (closed_at IS NULL) de todos los jugadores, para mostrar
// el InjuryDot en los listados de roster.
export function useActiveInjuries() {
  return useQuery({
    queryKey: ['injuries', 'active'],
    queryFn: async () => {
      const { data, error } = await supabase.from('injuries').select('*').is('closed_at', null);
      if (error) throw error;
      return data ?? [];
    },
  });
}

// Todos los protocolos de recuperación cargados (Sanidad admin + fichas de jugador).
export function useInjuryProtocols() {
  return useQuery({ queryKey: ['injury_protocols'], queryFn: () => selectAll('injury_protocols') });
}

// Todas las lesiones (abiertas y cerradas) de todos los jugadores, para el
// export de "Historial de lesiones".
export function useAllInjuries() {
  return useQuery({ queryKey: ['injuries', 'all'], queryFn: () => selectAll('injuries') });
}

// Crea o actualiza una lesión (admin): sin `id` crea una nueva lesión activa,
// con `id` actualiza diagnóstico/retorno de la existente.
export function useSetInjury() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...rest }) => {
      if (id) {
        const { error } = await supabase.from('injuries').update(rest).eq('id', id);
        if (error) throw error;
        return id;
      }
      const { data, error } = await supabase.from('injuries').insert(rest).select('id').single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['injuries'] }),
  });
}

// Da de alta a un jugador (admin): cierra su lesión activa.
export function useCloseInjury() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('injuries').update({ closed_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['injuries'] }),
  });
}

// Marca como visto el feedback del jugador en una lesión (admin, al abrir
// Tratamiento) — apaga la campana de aviso hasta que llegue un mensaje nuevo.
export function useMarkFeedbackSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (injuryId) => {
      const { error } = await supabase.from('injuries').update({ feedback_seen_at: new Date().toISOString() }).eq('id', injuryId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['injuries'] }),
  });
}

// Agrega un protocolo de recuperación a una lesión (admin).
export function useAddInjuryProtocol() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ injuryId, text }) => {
      const { error } = await supabase.from('injury_protocols').insert({ injury_id: injuryId, text, by: 'Fisioterapia' });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['injury_protocols'] }),
  });
}

// Elimina un protocolo de recuperación (admin).
export function useDeleteInjuryProtocol() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('injury_protocols').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['injury_protocols'] }),
  });
}

// Elimina un registro del historial de lesiones (admin). Sus protocolos se
// borran en cascada (FK injury_protocols.injury_id on delete cascade).
export function useDeleteInjury() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('injuries').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['injuries'] });
      queryClient.invalidateQueries({ queryKey: ['injury_protocols'] });
    },
  });
}

// Feedback de los jugadores sobre cómo se vienen sintiendo en su lesión.
export function useInjuryFeedback() {
  return useQuery({ queryKey: ['injury_feedback'], queryFn: () => selectAll('injury_feedback') });
}

// El jugador deja feedback corto en su propia lesión activa.
export function useAddInjuryFeedback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ injuryId, playerId, text }) => {
      const { error } = await supabase.from('injury_feedback').insert({ injury_id: injuryId, player_id: playerId, text });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['injury_feedback'] }),
  });
}

// Borra un feedback (el propio jugador, o el admin si hace falta moderarlo).
export function useDeleteInjuryFeedback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('injury_feedback').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['injury_feedback'] }),
  });
}

// Turnos de fisioterapia (todos), para la agenda admin/jugador.
export function useFisioBookings() {
  return useQuery({ queryKey: ['fisio_bookings'], queryFn: () => selectAll('fisio_bookings') });
}

// Reserva un turno de fisio, o se anota en lista de espera si `wait` es true.
// `guestName` es para cuando el admin carga el turno a nombre de alguien sin
// cuenta en la app (playerId null); si hay playerId, guestName se ignora.
export function useBookFisio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, guestName, date, time, reason, wait }) => {
      const guest = playerId ? null : (guestName || null);
      const { error } = await supabase
        .from('fisio_bookings')
        .insert({ player_id: playerId ?? null, guest_name: guest, date, time: wait ? null : time, reason, wait: !!wait });
      if (error) throw error;
      // Si reservó un turno real (no lista de espera) y ya estaba anotado en
      // la lista de espera de esa fecha, lo sacamos: ya no está esperando.
      if (!wait) {
        let del = supabase.from('fisio_bookings').delete().eq('date', date).eq('wait', true);
        del = playerId ? del.eq('player_id', playerId) : del.eq('guest_name', guest);
        if (playerId || guest) await del;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fisio_bookings'] }),
  });
}

// Cancela (jugador) o libera (admin) un turno de fisio.
export function useCancelFisio() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('fisio_bookings').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fisio_bookings'] }),
  });
}

// Actualiza columnas de un jugador (alta de perfil / baja lógica por admin).
export function useUpdatePlayer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }) => {
      if (patch.username !== undefined) {
        const { data, error: authErr } = await supabase.functions.invoke('update-player-auth', {
          body: { playerId: id, newUsername: patch.username },
        });
        if (authErr) throw authErr;
        if (data?.error) throw new Error(data.error);
      }
      const { error } = await supabase.from('players').update(patch).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['players'] });
    },
  });
}

export function useCreatePlayer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ nombre, apellido, cat, sub, division, username, pin }) => {
      const { data, error: authErr } = await supabase.functions.invoke('create-player-auth', {
        body: { username, pin },
      });
      if (authErr) throw authErr;
      if (data?.error) throw new Error(data.error);
      const { error } = await supabase.from('players').insert({
        nombre, apellido, cat,
        sub: sub || null,
        division: cat === 'PS' ? (division || null) : null,
        username: username.trim().toLowerCase(),
        auth_user_id: data.userId,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['players'] }),
  });
}

export function useDeletePlayer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, authUserId }) => {
      const { data, error: fnErr } = await supabase.functions.invoke('delete-player-auth', {
        body: { playerId: id, authUserId: authUserId ?? null },
      });
      if (fnErr) {
        // fnErr.message es genérico ("Edge Function returned a non-2xx
        // status code") — el motivo real viene en el cuerpo de la respuesta.
        let detail = fnErr.message;
        try {
          const body = await fnErr.context.json();
          if (body?.error) detail = body.error;
        } catch {
          // sin cuerpo JSON legible: nos quedamos con el mensaje genérico
        }
        throw new Error(detail);
      }
      if (data?.error) throw new Error(data.error);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['players'] });
      queryClient.invalidateQueries({ queryKey: ['players', 'archived'] });
    },
  });
}

// Sube la foto de perfil de un jugador (archivo o cámara) al bucket
// `player-photos` y devuelve su URL pública. Se guarda dentro de una carpeta
// "<player_id>/..." porque las políticas de Storage usan esa carpeta para
// permitir que cada jugador suba/cambie su propia foto.
export function useUploadPlayerPhoto() {
  return useMutation({
    mutationFn: async ({ playerId, file }) => {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const path = `${playerId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from('player-photos').upload(path, file, {
        cacheControl: '3600',
        contentType: file.type || 'image/jpeg',
        upsert: true,
      });
      if (error) throw error;
      const { data } = supabase.storage.from('player-photos').getPublicUrl(path);
      return data.publicUrl;
    },
  });
}

// Sube una foto al álbum de un jugador (bucket `player-photos`, carpeta `gallery/<id>/`).
export function useUploadGalleryPhoto() {
  return useMutation({
    mutationFn: async ({ playerId, file }) => {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const path = `gallery/${playerId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from('player-photos').upload(path, file, {
        cacheControl: '3600',
        contentType: file.type || 'image/jpeg',
        upsert: false,
      });
      if (error) throw error;
      const { data } = supabase.storage.from('player-photos').getPublicUrl(path);
      return data.publicUrl;
    },
  });
}

// Guarda el array de URLs del álbum de fotos de un jugador (admin only).
export function useSavePlayerGallery() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, photos }) => {
      const { error } = await supabase
        .from('players')
        .update({ gallery_photos: photos })
        .eq('id', playerId);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['players'] }),
  });
}

// PIN de acceso actual de un jugador. La política de `player_pins` solo deja
// leerlo al propio jugador o a un admin (los demás reciben null).
export function usePlayerPin(playerId) {
  return useQuery({
    queryKey: ['player_pin', playerId],
    queryFn: async () => {
      const { data, error } = await supabase.from('player_pins').select('pin').eq('player_id', playerId).maybeSingle();
      if (error) throw error;
      return data?.pin ?? null;
    },
    enabled: !!playerId,
  });
}

// Cambia el PIN de acceso del jugador autenticado: actualiza la contraseña
// real en Supabase Auth y la copia legible en `player_pins`.
export function useChangePin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, pin }) => {
      const { error: authError } = await supabase.auth.updateUser({ password: pinToPassword(pin) });
      if (authError) throw authError;
      const { error } = await supabase.from('player_pins').upsert({ player_id: playerId, pin, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    onSuccess: (_data, vars) => queryClient.invalidateQueries({ queryKey: ['player_pin', vars.playerId] }),
  });
}

// Crea o actualiza un partido (admin).
export function useUpsertMatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...rest }) => {
      if (id) {
        const { error } = await supabase.from('matches').update(rest).eq('id', id);
        if (error) throw error;
        return id;
      }
      const { data, error } = await supabase.from('matches').insert(rest).select('id').single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['matches'] });
      const rivalTxt = variables.rival ? ` vs ${variables.rival}` : '';
      sendPush({
        audience: { type: 'cats', cats: [variables.cat] },
        title: variables.id ? 'Partido actualizado' : 'Partido nuevo',
        body: `${variables.cat}${rivalTxt} — ${variables.date}`,
        url: '/?tab=calendar',
      });
    },
  });
}

// Elimina un partido (admin) — su RSVP y alineaciones caen en cascada.
export function useDeleteMatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('matches').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['matches'] });
      queryClient.invalidateQueries({ queryKey: ['rsvp'] });
      queryClient.invalidateQueries({ queryKey: ['lineups'] });
    },
  });
}

// Marca/cambia la respuesta de RSVP de un jugador para un partido.
// `answer` puede ser 'yes' | 'no' | 'doubt' | null.
export function useSetRsvp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ matchId, playerId, answer }) => {
      const { error } = await supabase
        .from('rsvp')
        .upsert({ match_id: matchId, player_id: playerId, answer }, { onConflict: 'match_id,player_id' });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['rsvp'] }),
  });
}

// Crea o actualiza una alineación (admin). `positions` es { [dorsal]: playerId }.
export function useUpsertLineup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name, cat, matchId, positions }) => {
      const row = { name, cat, match_id: matchId, positions };
      if (id) {
        const { error } = await supabase.from('lineups').update(row).eq('id', id);
        if (error) throw error;
        return id;
      }
      const { data, error } = await supabase.from('lineups').insert(row).select('id').single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['lineups'] });
      const playerIds = Object.values(variables.positions || {}).filter(Boolean).map(Number);
      sendPush({
        audience: { type: 'players', playerIds },
        title: 'Alineación publicada',
        body: variables.name ? `Ya está la alineación: ${variables.name}` : 'Ya está la alineación del partido.',
        url: '/?tab=home',
      });
    },
  });
}

export function useDeleteLineup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('lineups').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lineups'] }),
  });
}

// Guarda una práctica (nueva o existente) y la asistencia tomada.
// `records` es { [playerId]: 'P' | 'A' }.
export function useSaveAttendance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ practiceId, isNew, cat, sub, date, records }) => {
      let id = practiceId;
      if (isNew) {
        const { data, error } = await supabase
          .from('practices')
          .insert({ cat, sub: sub ?? null, date })
          .select('id')
          .single();
        if (error) throw error;
        id = data.id;
      }
      const rows = Object.entries(records).map(([playerId, status]) => ({
        practice_id: id, player_id: Number(playerId), status,
      }));
      const { error } = await supabase.from('attendance').upsert(rows, { onConflict: 'practice_id,player_id' });
      if (error) throw error;
      return id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['practices'] });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
  });
}

// Elimina una práctica (y su asistencia en cascada) — solo admins.
export function useDeletePractice() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error: attErr } = await supabase.from('attendance').delete().eq('practice_id', id);
      if (attErr) throw attErr;
      const { error } = await supabase.from('practices').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['practices'] });
      queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
  });
}

// Crea o actualiza una rutina de gimnasio (admin).
export function useUpsertRoutine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...rest }) => {
      if (id) {
        const { error } = await supabase.from('routines').update(rest).eq('id', id);
        if (error) throw error;
        return id;
      }
      const { data, error } = await supabase.from('routines').insert(rest).select('id').single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['routines'] }),
  });
}

// Elimina una rutina (admin). La asistencia de gimnasio ya marcada con esta
// rutina (gym_checks) no se borra, solo queda sin rutina asociada.
export function useDeleteRoutine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('routines').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['routines'] });
      queryClient.invalidateQueries({ queryKey: ['gym_checks'] });
    },
  });
}

// Marca un bloque de rutina como completado hoy (asistencia al gimnasio).
// Máximo 1 check por jugador por día: pisa el del día si ya había uno.
export function useAddGymCheck() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, routineId, block, date }) => {
      const { error } = await supabase
        .from('gym_checks')
        .upsert({ player_id: playerId, routine_id: routineId, block, date }, { onConflict: 'player_id,date' });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gym_checks'] }),
  });
}

// Comunicados del club (mensajes del admin a los jugadores).
export function useMessages() {
  return useQuery({ queryKey: ['messages'], queryFn: () => selectAll('messages') });
}

// Crea o actualiza un comunicado (admin).
export function useUpsertMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...rest }) => {
      if (id) {
        const { error } = await supabase.from('messages').update(rest).eq('id', id);
        if (error) throw error;
        return id;
      }
      const { data, error } = await supabase.from('messages').insert(rest).select('id').single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      sendPush({
        audience: messageAudienceToPush(variables.cats),
        title: variables.title,
        body: variables.body,
        url: '/?tab=home',
      });
    },
  });
}

// Elimina un comunicado (admin).
export function useDeleteMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('messages').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['messages'] }),
  });
}

// ── Champa Shop ──────────────────────────────────────────────────

// Catálogo de productos de la Champa Shop.
export function useShopItems() {
  return useQuery({
    queryKey: ['shop_items'],
    queryFn: async () => {
      const { data, error } = await supabase.from('shop_items').select('*').order('sort', { ascending: true }).order('id', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

// Crea o actualiza un producto (admin).
export function useUpsertShopItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...rest }) => {
      if (id) {
        const { error } = await supabase.from('shop_items').update(rest).eq('id', id);
        if (error) throw error;
        return id;
      }
      const { data, error } = await supabase.from('shop_items').insert(rest).select('id').single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shop_items'] }),
  });
}

// Elimina un producto (admin).
export function useDeleteShopItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('shop_items').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shop_items'] }),
  });
}

// Intercambia el orden de dos productos (subir/bajar en la grilla).
export function useSwapShopSort() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ a, b }) => {
      const { error: e1 } = await supabase.from('shop_items').update({ sort: b.sort }).eq('id', a.id);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from('shop_items').update({ sort: a.sort }).eq('id', b.id);
      if (e2) throw e2;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shop_items'] }),
  });
}

// Registra una venta: descuenta stock del talle, suma al contador vendido,
// y guarda la fila en shop_sales para el historial/exportes.
export function useSellShopItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ item, size, qty = 1 }) => {
      const sizes = (item.sizes || []).map((s) => s.size === size ? { ...s, stock: Math.max(0, (s.stock || 0) - qty) } : s);
      const { error } = await supabase.from('shop_items').update({ sizes, sold: (item.sold || 0) + qty }).eq('id', item.id);
      if (error) throw error;
      const { error: error2 } = await supabase.from('shop_sales').insert({ item_id: item.id, size, qty });
      if (error2) throw error2;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shop_items'] });
      queryClient.invalidateQueries({ queryKey: ['shop_sales'] });
    },
  });
}

// Repone stock de un talle.
export function useRestockShopItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ item, size, qty = 1 }) => {
      const sizes = (item.sizes || []).map((s) => s.size === size ? { ...s, stock: (s.stock || 0) + qty } : s);
      const { error } = await supabase.from('shop_items').update({ sizes }).eq('id', item.id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shop_items'] }),
  });
}

// Sube una foto de producto (archivo o foto de cámara) al bucket
// `shop-photos` y devuelve su URL pública.
export function useUploadShopPhoto() {
  return useMutation({
    mutationFn: async (file) => {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from('shop-photos').upload(path, file, {
        cacheControl: '3600',
        contentType: file.type || 'image/jpeg',
      });
      if (error) throw error;
      const { data } = supabase.storage.from('shop-photos').getPublicUrl(path);
      return data.publicUrl;
    },
  });
}

// Una marca nueva de gimnasio cargada por el propio jugador. Solo inserta: las
// marcas anteriores no se tocan, así el historial muestra el progreso.
export function useAddGymMark() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, exercise, value, unit, date }) => {
      const { error } = await supabase.from('gym_marks').insert({ player_id: playerId, exercise, value, unit, date });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gym_marks'] }),
  });
}

// Guarda las mediciones de gimnasio de un jugador (admin): inserta nuevas,
// actualiza existentes y elimina las quitadas.
export function useSaveGymMarks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ playerId, inserts = [], updates = [], deleteIds = [] }) => {
      if (deleteIds.length) {
        const { error } = await supabase.from('gym_marks').delete().in('id', deleteIds);
        if (error) throw error;
      }
      for (const { id, ...rest } of updates) {
        const { error } = await supabase.from('gym_marks').update(rest).eq('id', id);
        if (error) throw error;
      }
      if (inserts.length) {
        const rows = inserts.map((r) => ({ ...r, player_id: playerId }));
        const { error } = await supabase.from('gym_marks').insert(rows);
        if (error) throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['gym_marks'] }),
  });
}

// Documentación administrativa (ficha médica, Rugby Ready, etc) de un jugador.
export function useAdminDocs(playerId) {
  return useQuery({
    queryKey: ['admin_docs', playerId],
    enabled: playerId != null,
    queryFn: async () => {
      const { data, error } = await supabase.from('admin_docs').select('*').eq('player_id', playerId);
      if (error) throw error;
      return data ?? [];
    },
  });
}

// Documentación administrativa de TODOS los jugadores, para el resumen de
// vencimientos en Inicio (admin). A diferencia de useAdminDocs, no filtra
// por jugador.
export function useAllAdminDocs() {
  return useQuery({
    queryKey: ['admin_docs_all'],
    queryFn: async () => {
      const { data, error } = await supabase.from('admin_docs').select('*');
      if (error) throw error;
      return data ?? [];
    },
  });
}

// Crea o actualiza la fecha de vencimiento de un documento. El jugador puede
// editar los propios (RLS) y el admin los de cualquiera.
export function useUpsertAdminDoc() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ player_id, type, expiry }) => {
      const { error } = await supabase.from('admin_docs')
        .upsert({ player_id, type, expiry: expiry || null }, { onConflict: 'player_id,type' });
      if (error) throw error;
    },
    onSuccess: (_, { player_id }) => queryClient.invalidateQueries({ queryKey: ['admin_docs', player_id] }),
  });
}

// ── Marcadores de partido ─────────────────────────────────────

// Guarda el marcador de un partido (o de una división puntual, ej.
// score_us_intermedia/score_them_intermedia) — acepta cualquier columna de
// marcador vía spread, para soportar partidos con varias divisiones.
export function useSetMatchScore() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...patch }) => {
      const { error } = await supabase.from('matches').update(patch).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['matches'] }),
  });
}

// ── Canchas de rivales ────────────────────────────────────────

export function useVenues() {
  return useQuery({ queryKey: ['venues'], queryFn: () => selectAll('venues') });
}

export function useUpsertVenue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name, maps_url }) => {
      if (id) {
        const { error } = await supabase.from('venues').update({ name, maps_url }).eq('id', id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('venues').insert({ name, maps_url });
        if (error) throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['venues'] }),
  });
}

// ── Mediciones físicas por jugador ────────────────────────────

export function usePlayerMeasurements(playerId) {
  return useQuery({
    queryKey: ['measurements', playerId],
    enabled: playerId != null,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('player_measurements').select('*').eq('player_id', playerId).order('date', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useUpsertMeasurement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, player_id, date, peso, talla }) => {
      const imcVal = (peso && talla) ? (Number(peso) / ((Number(talla) / 100) ** 2)).toFixed(1) : null;
      const row = { player_id, date, peso: peso || null, talla: talla || null, imc: imcVal };
      if (id) {
        const { error } = await supabase.from('player_measurements').update(row).eq('id', id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('player_measurements').insert(row);
        if (error) throw error;
      }
    },
    onSuccess: (_, { player_id }) => queryClient.invalidateQueries({ queryKey: ['measurements', player_id] }),
  });
}

export function useDeleteMeasurement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }) => {
      const { error } = await supabase.from('player_measurements').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_, { player_id }) => queryClient.invalidateQueries({ queryKey: ['measurements', player_id] }),
  });
}

// ── Encuestas rápidas ─────────────────────────────────────────

export function usePolls() {
  return useQuery({ queryKey: ['polls'], queryFn: () => selectAll('polls') });
}

export function useAllPollVotes() {
  return useQuery({ queryKey: ['poll_votes'], queryFn: () => selectAll('poll_votes') });
}

export function useUpsertPoll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, question, options, cats }) => {
      if (id) {
        const { error } = await supabase.from('polls').update({ question, options, cats }).eq('id', id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('polls').insert({ question, options, cats });
        if (error) throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['polls'] }),
  });
}

export function useDeletePoll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('polls').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['polls'] });
      queryClient.invalidateQueries({ queryKey: ['poll_votes'] });
    },
  });
}

export function useVotePoll() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ poll_id, player_id, option_idx }) => {
      const { error } = await supabase.from('poll_votes')
        .upsert({ poll_id, player_id, option_idx }, { onConflict: 'poll_id,player_id' });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['poll_votes'] }),
  });
}

// ── Acuse de lectura de comunicados ──────────────────────────

export function useAllMessageReads() {
  return useQuery({
    queryKey: ['message_reads'],
    queryFn: () => selectAll('message_reads'),
  });
}

export function useMarkMessageRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ messageId, playerId }) => {
      const { error } = await supabase
        .from('message_reads')
        .upsert({ message_id: messageId, player_id: playerId }, { onConflict: 'message_id,player_id', ignoreDuplicates: true });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['message_reads'] }),
  });
}

// ── Adjuntos de comunicados ───────────────────────────────────

export function useUploadMessageFile() {
  return useMutation({
    mutationFn: async (file) => {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
      const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from('message-files').upload(path, file, {
        cacheControl: '3600', contentType: file.type || 'application/octet-stream',
      });
      if (error) throw error;
      const { data } = supabase.storage.from('message-files').getPublicUrl(path);
      return { url: data.publicUrl, name: file.name, type: file.type || 'application/octet-stream' };
    },
  });
}

// ── Tablas de posiciones ──────────────────────────────────────────────

export function useStandingsTables() {
  return useQuery({ queryKey: ['standings_tables'], queryFn: () => selectAll('standings_tables') });
}

// Crea o actualiza una tabla de posiciones (admin). Al guardar, las filas
// vigentes pasan a `prev_rows` (snapshot para calcular las flechas de
// movimiento) y `rows` pasa a ser el nuevo orden.
export function useUpsertStandingsTable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, cat, label, sortOrder, rows }) => {
      if (id) {
        const { data: current, error: curErr } = await supabase.from('standings_tables').select('rows').eq('id', id).single();
        if (curErr) throw curErr;
        const { error } = await supabase.from('standings_tables')
          .update({ cat, label, sort_order: sortOrder, rows, prev_rows: current.rows, updated_at: new Date().toISOString() })
          .eq('id', id);
        if (error) throw error;
        return id;
      }
      const { data, error } = await supabase.from('standings_tables')
        .insert({ cat, label, sort_order: sortOrder, rows })
        .select('id').single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['standings_tables'] }),
  });
}

export function useDeleteStandingsTable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('standings_tables').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['standings_tables'] }),
  });
}

// ── Reservas Champa Shop ─────────────────────────────────────────────

export function useReservations() {
  return useQuery({
    queryKey: ['reservations'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('reservations')
        .select('*, shop_items(name, photos)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useMyReservations(playerId) {
  return useQuery({
    queryKey: ['reservations', 'my', playerId],
    enabled: !!playerId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('reservations')
        .select('*, shop_items(name, photos)')
        .eq('player_id', playerId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

// Reserva y descuenta el stock en una sola transacción del lado del servidor
// (función `reserve_shop_item`) — evita que dos jugadores se lleven la
// última unidad a la vez y no depende de que el cliente pueda escribir
// `shop_items` directo (no puede: esa tabla es de escritura solo-admin).
export function useCreateReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ item, size, quantity, contactName, contactPhone, paymentMethod, notes }) => {
      const { error } = await supabase.rpc('reserve_shop_item', {
        p_item_id: item.id, p_size: size, p_quantity: quantity,
        p_contact_name: contactName, p_contact_phone: contactPhone,
        p_payment_method: paymentMethod, p_notes: notes || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['shop_items'] });
    },
  });
}

export function useUpdateReservationStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }) => {
      const { error } = await supabase.from('reservations').update({ status }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reservations'] }),
  });
}

// El stock ya fue descontado al reservar. Al entregar solo cambia el estado
// y suma al contador de vendidos para estadísticas.
export function useDeliverReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ reservation, items }) => {
      const item = items.find((it) => it.id === reservation.item_id);
      if (item) {
        const { error: soldErr } = await supabase
          .from('shop_items')
          .update({ sold: (item.sold || 0) + reservation.quantity })
          .eq('id', item.id);
        if (soldErr) throw soldErr;
      }
      const { error } = await supabase.from('reservations').update({ status: 'entregado' }).eq('id', reservation.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['shop_items'] });
    },
  });
}

// Cancela una reserva y repone el stock descontado al reservar, en una sola
// transacción del servidor (función `cancel_shop_reservation`). La usa tanto
// el jugador (solo sobre su propia reserva pendiente) como el admin (sobre
// pendientes o pagadas) — la función valida el permiso puertas adentro.
export function useCancelReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ reservationId }) => {
      const { error } = await supabase.rpc('cancel_shop_reservation', { p_reservation_id: reservationId });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['shop_items'] });
    },
  });
}

export function useShopConfig() {
  return useQuery({
    queryKey: ['shop_config'],
    queryFn: async () => {
      const { data, error } = await supabase.from('shop_config').select('*').eq('id', 1).maybeSingle();
      if (error) throw error;
      return data || { payment_info: '', pickup_info: '' };
    },
  });
}

export function useUpsertShopConfig() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ paymentInfo, pickupInfo }) => {
      const { error } = await supabase.from('shop_config').upsert(
        { id: 1, payment_info: paymentInfo, pickup_info: pickupInfo },
        { onConflict: 'id' }
      );
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shop_config'] }),
  });
}

// ── Mantenimiento y temporadas ───────────────────────────────────────

// Estado del modo mantenimiento. Si la tabla no existe o falla la consulta se
// devuelve null (la app sigue abierta): un error de red no debe dejar a todos
// afuera.
export function useAppSettings() {
  return useQuery({
    queryKey: ['app_settings'],
    queryFn: async () => {
      const { data, error } = await supabase.from('app_settings').select('*').eq('id', 1).maybeSingle();
      return error ? null : data;
    },
    staleTime: 15_000,
    refetchOnWindowFocus: true,
  });
}

// Activa o desactiva el modo mantenimiento (admin).
export function useSetMaintenance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ maintenance, message }) => {
      const patch = { maintenance, updated_at: new Date().toISOString() };
      if (message !== undefined) patch.maintenance_message = message;
      const { data, error } = await supabase.from('app_settings').update(patch).eq('id', 1).select();
      if (error) throw error;
      if (!data?.length) throw new Error('No se pudo actualizar el modo mantenimiento');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['app_settings'] }),
  });
}

// Resumen de temporadas anteriores de un jugador (asistencia a prácticas y
// gimnasio), de la más nueva a la más vieja.
export function usePlayerSeasonStats(playerId) {
  return useQuery({
    queryKey: ['player_season_stats', playerId],
    enabled: playerId != null,
    queryFn: async () => {
      const { data, error } = await supabase.from('player_season_stats').select('*').eq('player_id', playerId).order('season', { ascending: false });
      return error ? [] : data;
    },
  });
}
