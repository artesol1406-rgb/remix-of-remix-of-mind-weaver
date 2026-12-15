import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LovableMark } from '@lovable.dev/cloud-auth-js/react';
import { lovable } from '@/integrations/lovable';
import { supabase } from '@/integrations/supabase/client';
import { useLabAuth } from '@/lib/lab-auth';
import { useLang } from '@/lib/i18n';
export function LabAccount() {
  const { user } = useLabAuth(); const { t } = useLang();
  const queryClient = useQueryClient(); const [error,setError] = useState(''); const [busy,setBusy] = useState(false);
  async function login(provider: 'google' | 'lovable') {
    setBusy(true);setError('');
    try { const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin }); if (result.error) throw result.error; }
    catch {setError(t('Sign-in failed. Try again.', 'No se pudo iniciar sesión. Inténtalo de nuevo.'));} finally {setBusy(false);}
  }
  async function logout() {await queryClient.cancelQueries(); queryClient.clear(); await supabase.auth.signOut();}
  return <div className="mb-5 rounded-2xl border border-border p-4 space-y-3">
    <p className="text-xs text-muted">{user ? t('Private laboratory · Lovable Cloud', 'Laboratorio privado · Lovable Cloud') : t('Guest laboratory: changes last while this view remains open. Sign in to save your seed and conversation privately.', 'Laboratorio de invitado: los cambios duran mientras esta vista esté abierta. Inicia sesión para guardar tu semilla y conversación de forma privada.')}</p>
    {user ? <button onClick={logout} className="text-xs text-accent-gold">{t('Sign out', 'Cerrar sesión')}</button> : <div className="flex flex-col sm:flex-row gap-2">
      <button disabled={busy} onClick={()=>login('google')} className="flex items-center justify-center gap-[10px] px-3 h-10 rounded-full bg-[#131314] border border-[#8E918F] text-[#E3E3E3] text-sm font-medium sm:flex-1">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[18px] shrink-0"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>{t('Continue with Google','Continuar con Google')}
      </button>
      <button disabled={busy} onClick={()=>login('lovable')} className="flex items-center justify-center gap-[10px] px-3 h-10 rounded-full border border-border text-sm font-medium sm:flex-1"><LovableMark className="size-[18px]"/>{t('Continue with Lovable','Continuar con Lovable')}</button>
    </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
