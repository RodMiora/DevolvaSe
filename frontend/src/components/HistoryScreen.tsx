"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Loader2, CheckCircle2, Clock, MessageCircle, Play, X, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api';

interface HistoryItem {
  id: string;
  title: string;
  status: string;
  feedback?: string | null;
  video_url?: string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
}

export default function HistoryScreen({ studentId }: { studentId: string }) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<{ title: string; video_url: string | null } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(
        `/students/${encodeURIComponent(studentId)}/history`,
        { method: 'GET' },
        { prefix: 'Erro ao carregar histórico', throwOnError: false },
      );
      if (res && res.ok) {
        const data = await res.json().catch(() => ({}));
        setItems(Array.isArray(data?.data) ? data.data : []);
      } else {
        setItems([]);
      }
    } catch (e) {
      console.warn('[HistoryScreen] fetch falhou:', e);
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="w-full flex flex-col bg-black pb-6">
      {/* Cabeçalho */}
      <div className="px-4 pt-4 pb-3 flex items-center justify-between border-b border-white/5">
        <div>
          <h2 className="text-white font-bold text-lg leading-tight">Histórico</h2>
          <p className="text-zinc-500 text-xs">Seus envios e correções</p>
        </div>
        <button
          type="button"
          onClick={load}
          className="w-11 h-11 rounded-xl border border-white/10 bg-zinc-900 text-zinc-400 active:scale-95 flex items-center justify-center transition-transform"
          title="Atualizar"
        >
          <RefreshCw className={cn('w-5 h-5', loading && 'animate-spin')} />
        </button>
      </div>

      {loading && items.length === 0 && (
        <div className="flex items-center justify-center gap-3 text-zinc-400 py-16 text-sm">
          <Loader2 className="animate-spin" size={20} /> Carregando...
        </div>
      )}

      {!loading && items.length === 0 && (
        <div className="p-10 text-center">
          <Clock className="w-12 h-12 text-zinc-700 mx-auto mb-3" />
          <p className="text-zinc-500 font-bold">Nada por aqui ainda</p>
          <p className="text-zinc-600 text-xs mt-1">Envie um exercício para começar seu histórico.</p>
        </div>
      )}

      <div className="px-4 pt-3 space-y-3">
        {items.map((item) => {
          const st = (item.status || 'submitted').toLowerCase();
          const dt = item.reviewed_at || item.submitted_at;
          let dataStr = '';
          if (dt) {
            const d = new Date(dt);
            if (!Number.isNaN(d.getTime())) {
              dataStr = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            }
          }
          return (
            <div
              key={item.id}
              className={cn(
                'rounded-2xl border p-3.5',
                st === 'approved' && 'border-[#3b82f6]/30 bg-[#3b82f6]/5',
                st === 'rejected' && 'border-[#ef4444]/30 bg-[#ef4444]/5',
                st !== 'approved' && st !== 'rejected' && 'border-[#eab308]/30 bg-[#eab308]/5',
              )}
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 bg-black/30">
                  {st === 'approved' && <CheckCircle2 className="w-5 h-5 text-[#3b82f6]" />}
                  {st === 'rejected' && <X className="w-5 h-5 text-[#ef4444]" />}
                  {st !== 'approved' && st !== 'rejected' && <Clock className="w-5 h-5 text-[#eab308]" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white font-bold text-sm break-words">{item.title}</p>
                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <span className={cn(
                      'text-[0.6875rem] font-black uppercase tracking-wider',
                      st === 'approved' && 'text-[#3b82f6]',
                      st === 'rejected' && 'text-[#ef4444]',
                      st !== 'approved' && st !== 'rejected' && 'text-[#eab308]',
                    )}>
                      {st === 'approved' ? 'Aprovado' : st === 'rejected' ? 'Reprovado' : 'Aguardando'}
                    </span>
                    {dataStr && <span className="text-zinc-500 text-[0.6875rem]">{dataStr}</span>}
                  </div>
                  {item.feedback && (
                    <div className={cn(
                      'mt-2 flex items-start gap-2 text-xs rounded-lg p-2.5 border',
                      st === 'rejected'
                        ? 'text-[#ef4444] border-[#ef4444]/25 bg-[#ef4444]/5'
                        : 'text-[#3b82f6] border-[#3b82f6]/25 bg-[#3b82f6]/5',
                    )}>
                      <MessageCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                      <span className="whitespace-pre-wrap break-words leading-snug">{item.feedback}</span>
                    </div>
                  )}
                  {item.video_url && (
                    <button
                      type="button"
                      onClick={() => setViewing({ title: item.title, video_url: item.video_url || null })}
                      className="mt-2 inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-white/20 text-zinc-200 text-xs font-bold active:scale-95 transition-transform"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Ver envio
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal: vídeo do envio (somente leitura) */}
      {viewing && (
        <div className="fixed inset-0 z-[130] bg-black flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 bg-black/80 border-b border-white/5 flex-shrink-0">
            <h3 className="text-white font-bold truncate">{viewing.title}</h3>
            <button
              type="button"
              onClick={() => setViewing(null)}
              className="w-10 h-10 rounded-full flex items-center justify-center active:scale-95 transition-transform"
            >
              <X className="w-6 h-6 text-white" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center bg-black">
            {viewing.video_url ? (
              <video
                src={viewing.video_url}
                controls
                autoPlay
                playsInline
                className="w-full h-full max-h-[85dvh] object-contain"
              />
            ) : (
              <p className="text-zinc-500 text-sm">Sem vídeo disponível.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
