import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { usernameToEmail, pinToPassword, emailToUsername } from '../../lib/localAuth';
import { rememberDevice, forgetDevice } from '../../lib/deviceAuth';
import { unsubscribePush } from '../../lib/push';
import { AuthContext } from './auth-context';

// Carga el rol (admin/jugador) y, si es jugador, su fila de `players`.
// Si Supabase no responde en 8 s devuelve null para no quedar colgado.
async function loadProfile(session) {
  if (!session) return { role: null, player: null };

  const timeout = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('timeout')), 8000)
  );

  const fetch = async () => {
    // Un solo viaje de red: trae el rol y (si es jugador) su fila de
    // `players` embebida, en vez de dos consultas secuenciales.
    const { data: roleRow } = await supabase
      .from('user_roles')
      .select('role, player_id, players(*)')
      .eq('user_id', session.user.id)
      .maybeSingle();

    if (!roleRow) return { role: null, player: null };

    if (roleRow.role === 'player' && roleRow.player_id) {
      return { role: 'player', player: roleRow.players ?? null };
    }

    return { role: roleRow.role, player: null };
  };

  return Promise.race([fetch(), timeout]);
}

// Guarda en este dispositivo quién inició sesión (sin PIN ni tokens), para
// mostrar la pantalla de candado con su nombre/foto la próxima vez que se
// abra la app.
function rememberFromProfile(session, profile) {
  if (!session || !profile.role) return;
  rememberDevice({
    username: emailToUsername(session.user.email),
    name: profile.player ? profile.player.name : 'Administrador',
    photo_url: profile.player ? profile.player.photo_url : null,
    role: profile.role,
  });
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [role, setRole] = useState(null);
  const [player, setPlayer] = useState(null);
  const [loading, setLoading] = useState(true);
  // Una vez resuelto el perfil (rol + jugador) de la sesión actual, los
  // siguientes eventos de auth (ej. refresh de token) no vuelven a mostrar
  // la pantalla de carga: evita el "parpadeo" mientras se revalida.
  const resolvedRef = useRef(false);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      let profile;
      try {
        profile = await loadProfile(data.session);
      } catch (err) {
        console.error('[auth] no se pudo cargar el perfil', err);
        profile = { role: null, player: null };
      }
      if (!active) return;
      setRole(profile.role);
      setPlayer(profile.player);
      setLoading(false);
      resolvedRef.current = !!profile.role;
      rememberFromProfile(data.session, profile);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (!active) return;
      // Si la sesión cambia (login, logout, ...) antes de que sepamos el
      // rol/jugador, mostramos la pantalla de carga en vez de renderizar la
      // app con datos viejos/incompletos.
      const needsLoading = !!newSession && !resolvedRef.current;
      if (needsLoading) setLoading(true);
      setSession(newSession);
      let profile;
      try {
        profile = await loadProfile(newSession);
      } catch (err) {
        console.error('[auth] no se pudo cargar el perfil', err);
        profile = { role: null, player: null };
      }
      if (!active) return;
      setRole(profile.role);
      setPlayer(profile.player);
      if (needsLoading) setLoading(false);
      resolvedRef.current = !!profile.role;
      rememberFromProfile(newSession, profile);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Login único (admin y jugador): usuario + PIN de 4 dígitos.
  const signIn = useCallback(async (username, pin) => {
    const email = usernameToEmail(username.trim().toLowerCase());
    const password = pinToPassword(pin);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    try {
      // best-effort y con tope de espera: si el service worker no está activo,
      // `serviceWorker.ready` no resuelve nunca y el cierre de sesión quedaba colgado
      await Promise.race([unsubscribePush(), new Promise((resolve) => setTimeout(resolve, 3000))]);
    } catch {
      // el borrado de la suscripción push es best-effort
    }
    forgetDevice();
    await supabase.auth.signOut();
  }, []);

  // Recarga la fila de `players` del usuario actual (ej. tras editar el
  // propio perfil), sin pasar por todo el flujo de auth state change.
  const refreshPlayer = useCallback(async () => {
    const profile = await loadProfile(session);
    setPlayer(profile.player);
  }, [session]);

  const value = { session, role, player, loading, signIn, signOut, refreshPlayer };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
