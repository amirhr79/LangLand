import { supabase, supabaseConfigured } from './supabase.js';

let session = null;
let authListener;

export function getAccountSession() { return session; }

export async function initAccountAuth() {
  if (!supabaseConfigured) return null;
  const result = await supabase.auth.getSession();
  if (result.error) throw result.error;
  session = result.data.session;
  if (!authListener) {
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const previousId = session?.user?.id || 'guest';
      session = nextSession;
      const nextId = session?.user?.id || 'guest';
      if (nextId !== previousId) {
        window.location.hash = '#/account';
        window.location.reload();
      }
    });
    authListener = data.subscription;
  }
  return session;
}

export async function sendLoginLink(email) {
  if (!supabaseConfigured) throw new Error('اتصال حساب هنوز برای سایت تنظیم نشده است.');
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}#/account` },
  });
  if (error) throw error;
}

export async function signOutAccount() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
