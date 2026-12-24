import { createClient } from '@supabase/supabase-js';

/**
 * Filtro de ruido conhecido do Supabase (SOMENTE estetica).
 *
 * Quando o app registra o listener de auth (page.tsx / api.ts) e existe no
 * navegador um token ANTIGO com "refresh token" morto, o @supabase/auth-js faz
 * `console.error("AuthApiError: Invalid Refresh Token ...")` mesmo ja tratando o
 * erro internamente e apagando a sessao logo em seguida.
 *
 * Isto NAO esconde nenhum erro real: silencia EXATAMENTE e SOMENTE a frase
 * "invalid refresh token" / "refresh token not found". Todo o resto do app
 * (inclusive outros erros do Supabase) continua sendo logado normalmente.
 */
function _installSupabaseRefreshNoiseFilter(): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as { __supabaseRefreshNoiseFilter?: boolean };
  if (w.__supabaseRefreshNoiseFilter) return; // evita patch duplicado (Strict Mode / HMR)
  w.__supabaseRefreshNoiseFilter = true;

  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    for (const a of args) {
      const msg = a instanceof Error ? `${a.name}: ${a.message}` : typeof a === 'string' ? a : '';
      if (!msg) continue;
      const low = msg.toLowerCase();
      if (low.includes('invalid refresh token') || low.includes('refresh token not found')) {
        return; // silencia apenas este aviso especifico
      }
    }
    original(...args);
  };
}

_installSupabaseRefreshNoiseFilter();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
