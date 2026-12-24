import { supabase } from '@/lib/supabase';

const DEFAULT_PRODUCTION_API_URL = 'https://devolvase.onrender.com';
const LOCALHOST_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i;

function _resolveApiBaseUrl(): string {
  const envValue = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  const candidate = (envValue || DEFAULT_PRODUCTION_API_URL).replace(/\/$/, '');

  // Runtime blindagem: se app NAO estiver rodando em localhost/127.0.0.1 (ex: Vercel, celular, rede LAN),
  // jamais usar localhost como API — cai direto no endereco HTTPS de producao do Render.
  // Isso evita "Load failed" no mobile quando a env nao esta definida corretamente.
  let isBrowserLocalhost = false;
  if (typeof window !== 'undefined') {
    const h = window.location.hostname.toLowerCase();
    isBrowserLocalhost = (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '[::1]');
  }

  if (!isBrowserLocalhost && LOCALHOST_PATTERN.test(candidate)) {
    console.warn(
      '[api] NEXT_PUBLIC_API_URL aponta para localhost mas o app esta rodando fora do PC. Usando fallback seguro:',
      DEFAULT_PRODUCTION_API_URL
    );
    return DEFAULT_PRODUCTION_API_URL;
  }
  return candidate;
}

export const API_BASE_URL: string = _resolveApiBaseUrl();

// Token em cache: evita chamar supabase.auth.getSession() a cada request (que disputa o
// "lock" interno do auth-js e, em dev com React Strict Mode, gera avisos de lock).
let _cachedToken: string | null = null;
let _authListenerReady = false;

function _ensureAuthListener(): void {
  if (_authListenerReady) return;
  _authListenerReady = true;
  try {
    supabase.auth.onAuthStateChange((_event, session) => {
      _cachedToken = session?.access_token ?? null;
    });
  } catch (e) {
    console.warn('[api] onAuthStateChange failed:', e);
  }
}

/**
 * Verifica se o JWT ja expirou (ou esta perto de expirar) lendo o campo `exp`.
 * Sem isso, o app manda um token vencido, recebe 401 na hora e a tela fica vazia
 * ate o usuario fechar e reabrir o app.
 */
function _isTokenExpired(token: string, skewSeconds = 30): boolean {
  try {
    const part = token.split('.')[1];
    if (!part) return false;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    const exp = typeof payload?.exp === 'number' ? payload.exp : null;
    if (!exp) return false;
    return exp * 1000 <= Date.now() + skewSeconds * 1000;
  } catch {
    return false;
  }
}

/**
 * Detecta o erro especifico de refresh token invalido/morto.
 * Importante: NAO casa com erro de rede (ex.: "Failed to fetch"), para nunca
 * deslogar o usuario por causa de uma oscilacao de internet.
 */
function _isInvalidRefreshTokenError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { message?: string; code?: string };
  const blob = `${e.message ?? ''} ${e.code ?? ''}`.toLowerCase();
  return (
    blob.includes('invalid refresh token') ||
    blob.includes('refresh token not found') ||
    blob.includes('refresh_token_not_found') ||
    blob.includes('invalid_grant')
  );
}

let _clearingDeadSession = false;
/**
 * Limpa os tokens locais quando a sessao esta morta (refresh token invalido).
 * Roda no maximo uma vez por vez e usa `scope: 'local'` (sem ida ao servidor).
 */
async function _clearDeadSession(): Promise<void> {
  if (_clearingDeadSession) return;
  _clearingDeadSession = true;
  try {
    _cachedToken = null;
    await supabase.auth.signOut({ scope: 'local' });
    console.warn('[api] Sessao invalida detectada — tokens locais limpos. Faca login novamente.');
  } catch (e) {
    console.warn('[api] Falha ao limpar sessao invalida:', e);
  } finally {
    _clearingDeadSession = false;
  }
}

export async function getApiBearerToken(opts: { forceRefresh?: boolean } = {}): Promise<string | null> {
  _ensureAuthListener();
  // So usa o cache se ele ainda for valido. Token expirado e descartado.
  if (!opts.forceRefresh && _cachedToken && !_isTokenExpired(_cachedToken)) {
    return _cachedToken;
  }
  try {
    if (opts.forceRefresh) {
      try {
        const { data, error } = await supabase.auth.refreshSession();
        if (error) {
          // Refresh token morto -> limpa os tokens locais e para de insistir.
          if (_isInvalidRefreshTokenError(error)) {
            await _clearDeadSession();
            return null;
          }
        } else if (data?.session?.access_token) {
          _cachedToken = data.session.access_token;
          return _cachedToken;
        }
      } catch (e) {
        // Token morto -> limpa. Erro de rede/transiente -> cai no getSession abaixo.
        if (_isInvalidRefreshTokenError(e)) {
          await _clearDeadSession();
          return null;
        }
      }
    }
    const { data, error } = await supabase.auth.getSession();
    if (error && _isInvalidRefreshTokenError(error)) {
      await _clearDeadSession();
      return null;
    }
    _cachedToken = data?.session?.access_token ?? null;
    return _cachedToken;
  } catch (e) {
    if (_isInvalidRefreshTokenError(e)) {
      await _clearDeadSession();
      return null;
    }
    console.warn('[api] getSession failed:', e);
    return null;
  }
}

/**
 * Auto-limpeza de sessao morta para rodar na abertura do app: se a sessao guardada
 * tem refresh token invalido, apaga os tokens locais UMA vez (o erro
 * "Invalid Refresh Token" deixa de reaparecer a cada carregamento).
 * Sessao valida -> nao faz nada. Erro de rede -> nao desloga ninguem.
 */
export async function healDeadSessionIfNeeded(): Promise<void> {
  _ensureAuthListener();
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error && _isInvalidRefreshTokenError(error)) {
      await _clearDeadSession();
      return;
    }
    const token = data?.session?.access_token;
    if (!token || !_isTokenExpired(token)) return; // sessao valida, nada a fazer
    const { error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError && _isInvalidRefreshTokenError(refreshError)) {
      await _clearDeadSession();
    }
  } catch (e) {
    if (_isInvalidRefreshTokenError(e)) await _clearDeadSession();
  }
}

export async function getApiHeaders(opts: { json?: boolean; bearer?: boolean; custom?: Record<string, string> } = {}): Promise<Record<string, string>> {
  const { json = true, bearer = true, custom } = opts;
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (bearer) {
    const token = await getApiBearerToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  if (custom) {
    for (const k of Object.keys(custom)) {
      headers[k] = custom[k];
    }
  }
  return headers;
}

export function formatApiError(opts: { prefix: string; err?: unknown; response?: Response | null; detailFallback?: string; url?: string }): string {
  const { prefix, err, response, detailFallback, url } = opts;
  const parts: string[] = [];
  if (response?.status) parts.push(`HTTP ${response.status}${response.statusText ? ` (${response.statusText})` : ''}`);
  if (detailFallback) parts.push(detailFallback);
  if (err) {
    if (err instanceof Error && err.message && !detailFallback) parts.push(err.message);
  }
  if (url) parts.push(`URL: ${url}`);
  return `${prefix}${parts.length > 0 ? ' — ' + parts.join(' | ') : ''}`;
}

export async function extractDetailText(resp: Response): Promise<string> {
  try {
    const t = await resp.clone().text();
    if (!t) return '';
    try {
      const j = JSON.parse(t);
      if (j?.detail) {
        return typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
      }
      if (j?.error) {
        return typeof j.error === 'string' ? j.error : JSON.stringify(j.error);
      }
      if (j?.message) {
        return typeof j.message === 'string' ? j.message : JSON.stringify(j.message);
      }
      return t.slice(0, 280);
    } catch {
      return t.slice(0, 280);
    }
  } catch {
    return '';
  }
}

export async function apiFetch(
  endpoint: string,
  init: (Omit<RequestInit, 'body'> & { body?: BodyInit | Record<string, unknown> | unknown[] | string | number | boolean | null }) = {},
  opts: { bearer?: boolean; jsonBody?: boolean; prefix?: string; throwOnError?: boolean } = {}
): Promise<Response> {
  const { bearer = true, jsonBody = true, prefix = 'Erro', throwOnError = true } = opts;
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
  const headers = new Headers(init.headers || {});
  let processedBody: BodyInit | null | undefined = init.body as BodyInit | null | undefined;

  let bearerTokenUsed: string | null = null;
  if (bearer) {
    const token = await getApiBearerToken();
    bearerTokenUsed = token;
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  if (jsonBody) {
    const body = init.body;
    const isBinaryLike =
      body instanceof FormData ||
      body instanceof Blob ||
      body instanceof ArrayBuffer ||
      ArrayBuffer.isView(body) ||
      (typeof body === 'object' && body !== null && typeof (body as any).getReader === 'function');

    if (!isBinaryLike) {
      if (body !== null && body !== undefined) {
        if (typeof body === 'object') {
          processedBody = JSON.stringify(body);
        } else if (typeof body === 'number' || typeof body === 'boolean') {
          processedBody = JSON.stringify(body);
        } else {
          processedBody = body as string;
        }
      } else {
        processedBody = body as null | undefined;
      }
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
    }
  }
  const buildInit = (): RequestInit => ({
    credentials: 'include',
    ...init,
    headers,
    body: processedBody,
  });
  // Streams so podem ser lidos 1 vez; FormData/Blob/ArrayBuffer/texto podem ser reenviados.
  const canRetryBody =
    processedBody === undefined ||
    processedBody === null ||
    typeof (processedBody as { getReader?: unknown }).getReader !== 'function';
  try {
    let response = await fetch(url, buildInit());
    // 401 normalmente e token vencido preso no cache: renova a sessao e repete 1 vez,
    // sem o usuario precisar fechar e reabrir o app.
    if (response.status === 401 && bearer && canRetryBody) {
      const fresh = await getApiBearerToken({ forceRefresh: true });
      if (fresh && fresh !== bearerTokenUsed) {
        headers.set('Authorization', `Bearer ${fresh}`);
        response = await fetch(url, buildInit());
      }
    }
    if (throwOnError && !response.ok) {
      const detail = await extractDetailText(response);
      throw new Error(formatApiError({ prefix, response, detailFallback: detail, url }));
    }
    return response;
  } catch (err) {
    // Erros de rede (TypeError: Load failed / Failed to fetch / NetworkError) nao tem status HTTP,
    // entao garantimos que a URL alvo apareca para diagnosticar (localhost vs Render).
    if (err instanceof Error) {
      const enriched = formatApiError({ prefix, err, detailFallback: err.message, url });
      err.message = enriched.replace(`${prefix} — `, '').replace(`${prefix} —`, '');
      if (!err.message) err.message = formatApiError({ prefix, url }).replace(`${prefix} — `, '');
    }
    if (throwOnError) throw err;
    return undefined as unknown as Response;
  }
}

export function apiAlert(prefix: string, err: unknown): string {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Erro de rede ou conexão com o servidor';
  const final = `${prefix} — ${msg}`;
  alert(final);
  return final;
}
