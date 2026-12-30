"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  Play,
  Pause,
  X,
  Volume2,
  VolumeX,
  Music4,
  ExternalLink,
  FileText,
  Video,
  Minus,
  Plus,
} from "lucide-react";

// ============================================================
// Player global de mídia
// - Áudio de acompanhamento: toca no mini player fixo e continua
//   enquanto o usuário navega (entre aulas e entre abas).
// - Vídeo (YouTube/Vimeo): mini player flutuante.
// - PDF: overlay em tela cheia (o áudio segue tocando).
// Montado no layout raiz para sobreviver a qualquer navegação.
// ============================================================

type AudioTrack = { url: string; title?: string | null };
type VideoTrack = {
  embedUrl: string;
  title?: string | null;
  provider?: string | null;
  originalUrl: string;
};
type PdfDoc = { url: string; name?: string | null };

type MediaPlayerApi = {
  playAudio: (t: AudioTrack) => void;
  stopAudio: () => void;
  currentAudio: AudioTrack | null;
  playVideo: (t: { url: string; title?: string | null; provider?: string | null }) => void;
  closeVideo: () => void;
  openPdf: (d: PdfDoc) => void;
  closePdf: () => void;
};

const MediaPlayerContext = createContext<MediaPlayerApi | null>(null);

const NOOP_API: MediaPlayerApi = {
  playAudio: () => {},
  stopAudio: () => {},
  currentAudio: null,
  playVideo: () => {},
  closeVideo: () => {},
  openPdf: () => {},
  closePdf: () => {},
};

/** Hook de acesso ao player. Fora do provider, devolve no-ops (não quebra a tela). */
export function useMediaPlayer(): MediaPlayerApi {
  return useContext(MediaPlayerContext) ?? NOOP_API;
}

/** Converte YouTube/Vimeo em URL de embed. Retorna null se não for embutível. */
function toEmbedUrl(raw: string): { embed: string; provider: string } | null {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = u.pathname.slice(1).split("/")[0];
      if (id) return { embed: `https://www.youtube.com/embed/${id}`, provider: "youtube" };
    }
    if (host.endsWith("youtube.com")) {
      const parts = u.pathname.split("/").filter(Boolean);
      const id =
        u.searchParams.get("v") ||
        (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live" ? parts[1] : "");
      if (id) return { embed: `https://www.youtube.com/embed/${id}`, provider: "youtube" };
    }
    if (host.endsWith("vimeo.com")) {
      const id = u.pathname.split("/").filter(Boolean).find((p) => /^\d+$/.test(p));
      if (id) return { embed: `https://player.vimeo.com/video/${id}`, provider: "vimeo" };
    }
  } catch {
    /* URL inválida */
  }
  return null;
}

function fmtTime(s: number): string {
  if (!isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function MediaPlayerProvider({ children }: { children: React.ReactNode }) {
  const [audio, setAudio] = useState<AudioTrack | null>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [video, setVideo] = useState<VideoTrack | null>(null);
  const [pdf, setPdf] = useState<PdfDoc | null>(null);
  // Zoom do PDF (mobile não tem "fit width" confiável → permitimos ampliar/reduzir).
  const [pdfZoom, setPdfZoom] = useState(1);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Arrastar o mini player de vídeo pela tela (pointer events = mouse + toque).
  const [videoOffset, setVideoOffset] = useState({ dx: 0, dy: 0 });
  const videoCardRef = useRef<HTMLDivElement | null>(null);
  const videoDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startDx: number;
    startDy: number;
    natLeft: number;
    natTop: number;
    w: number;
    h: number;
  } | null>(null);

  // Arrastar o mini player de áudio (alça = ícone da esquerda).
  const [audioOffset, setAudioOffset] = useState({ dx: 0, dy: 0 });
  const audioCardRef = useRef<HTMLDivElement | null>(null);
  const audioDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startDx: number;
    startDy: number;
    natLeft: number;
    natTop: number;
    w: number;
    h: number;
  } | null>(null);

  // NÃO tocamos via useEffect: o play() precisa acontecer DENTRO do gesto do
  // clique para o Safari/iOS permitir áudio. O src é aplicado imperativamente
  // em playAudio(); o atributo do JSX só mantém o estado em sincronia.
  const playAudio = useCallback((t: AudioTrack) => {
    const el = audioRef.current;
    setAudio((prev) => (prev?.url === t.url ? prev : t));
    if (!el) return;
    if (el.getAttribute("src") !== t.url) {
      el.setAttribute("src", t.url);
      el.load();
      setAudioOffset({ dx: 0, dy: 0 }); // faixa nova volta à posição inicial
    }
    const p = el.play();
    if (p && typeof p.then === "function") p.then(() => setPlaying(true)).catch(() => setPlaying(false));
  }, []);

  const stopAudio = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    }
    setAudio(null);
    setPlaying(false);
    setCur(0);
    setDur(0);
    setAudioOffset({ dx: 0, dy: 0 });
  }, []);

  const togglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }, []);

  const seek = useCallback((t: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = t;
    setCur(t);
  }, []);

  const toggleMute = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  }, []);

  // Ajusta o volume do áudio (0 a 1). Se estava mudo e o usuário sobe o volume,
  // desmutamos automaticamente.
  const changeVolume = useCallback((v: number) => {
    const clamped = Math.min(1, Math.max(0, v));
    setVolume(clamped);
    const el = audioRef.current;
    if (!el) return;
    el.volume = clamped;
    if (clamped > 0 && el.muted) {
      el.muted = false;
      setMuted(false);
    }
  }, []);

  const playVideo = useCallback(
    (t: { url: string; title?: string | null; provider?: string | null }) => {
      const conv = toEmbedUrl(t.url);
      if (conv) {
        setVideo({
          embedUrl: `${conv.embed}${conv.embed.includes("?") ? "&" : "?"}autoplay=1&rel=0`,
          title: t.title,
          provider: conv.provider,
          originalUrl: t.url,
        });
        setVideoOffset({ dx: 0, dy: 0 });
      } else {
        // Não é embutível (site qualquer): abre em nova aba.
        window.open(t.url, "_blank", "noopener,noreferrer");
      }
    },
    []
  );

  // ===== Arrastar o mini player de vídeo =====
  const startVideoDrag = useCallback((e: React.PointerEvent) => {
    const el = videoCardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    videoDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startDx: videoOffset.dx,
      startDy: videoOffset.dy,
      // Posição "natural" = onde o card ficaria sem nenhum deslocamento.
      natLeft: rect.left - videoOffset.dx,
      natTop: rect.top - videoOffset.dy,
      w: rect.width,
      h: rect.height,
    };
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* ok */ }
    e.preventDefault();
  }, [videoOffset]);

  const moveVideoDrag = useCallback((e: React.PointerEvent) => {
    const d = videoDragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const visualLeft = d.natLeft + d.startDx + (e.clientX - d.startX);
    const visualTop = d.natTop + d.startDy + (e.clientY - d.startY);
    const maxLeft = Math.max(4, window.innerWidth - d.w - 4);
    const maxTop = Math.max(4, window.innerHeight - d.h - 4);
    const cl = Math.min(Math.max(4, visualLeft), maxLeft);
    const ct = Math.min(Math.max(4, visualTop), maxTop);
    setVideoOffset({ dx: cl - d.natLeft, dy: ct - d.natTop });
  }, []);

  const endVideoDrag = useCallback((e: React.PointerEvent) => {
    const d = videoDragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    videoDragRef.current = null;
    try { (e.currentTarget as Element).releasePointerCapture(e.pointerId); } catch { /* ok */ }
  }, []);

  const closeVideo = useCallback(() => {
    setVideo(null);
    setVideoOffset({ dx: 0, dy: 0 });
  }, []);

  // ===== Arrastar o mini player de áudio =====
  const startAudioDrag = useCallback((e: React.PointerEvent) => {
    const el = audioCardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    audioDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startDx: audioOffset.dx,
      startDy: audioOffset.dy,
      natLeft: rect.left - audioOffset.dx,
      natTop: rect.top - audioOffset.dy,
      w: rect.width,
      h: rect.height,
    };
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* ok */ }
    e.preventDefault();
  }, [audioOffset]);

  const moveAudioDrag = useCallback((e: React.PointerEvent) => {
    const d = audioDragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const visualLeft = d.natLeft + d.startDx + (e.clientX - d.startX);
    const visualTop = d.natTop + d.startDy + (e.clientY - d.startY);
    const maxLeft = Math.max(4, window.innerWidth - d.w - 4);
    const maxTop = Math.max(4, window.innerHeight - d.h - 4);
    const cl = Math.min(Math.max(4, visualLeft), maxLeft);
    const ct = Math.min(Math.max(4, visualTop), maxTop);
    setAudioOffset({ dx: cl - d.natLeft, dy: ct - d.natTop });
  }, []);

  const endAudioDrag = useCallback((e: React.PointerEvent) => {
    const d = audioDragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    audioDragRef.current = null;
    try { (e.currentTarget as Element).releasePointerCapture(e.pointerId); } catch { /* ok */ }
  }, []);

  const api = useMemo<MediaPlayerApi>(
    () => ({
      playAudio,
      stopAudio,
      currentAudio: audio,
      playVideo,
      closeVideo,
      openPdf: (d) => {
        // No celular, o <iframe> corta o PDF: o motor do iPhone/iPad renderiza a
        // página num tamanho fixo e ignora o "encaixar na largura" (#view=FitH).
        // Por isso, em telas pequenas abrimos no leitor nativo do sistema (nova aba),
        // que mostra a página inteira. No desktop o overlay em tela cheia funciona bem.
        const isSmallScreen =
          typeof window !== "undefined" &&
          window.matchMedia("(max-width: 1023px)").matches;
        if (isSmallScreen) {
          window.open(d.url, "_blank", "noopener,noreferrer");
          return;
        }
        setPdfZoom(1);
        setPdf(d);
      },
      closePdf: () => setPdf(null),
    }),
    [playAudio, stopAudio, audio, playVideo, closeVideo]
  );

  const dock =
    mounted &&
    createPortal(
      <>
        <audio
          ref={audioRef}
          src={audio?.url || undefined}
          preload="metadata"
          onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
          onDurationChange={(e) => setDur(e.currentTarget.duration || 0)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          className="hidden"
        />

        {/* Overlay do PDF — tela cheia de verdade (sem padding/borda) para caber inteiro no celular.
            O áudio continua tocando (o <audio> vive fora daqui). */}
        {pdf && (
          <div className="fixed inset-0 z-[200] bg-black flex flex-col">
            <div className="flex items-center gap-1.5 px-2 py-2 pt-[calc(0.5rem+env(safe-area-inset-top))] bg-[#0d0d0d] border-b border-white/10 shrink-0">
              <FileText className="w-5 h-5 text-blue-400 shrink-0" />
              <div className="flex-1 min-w-0 truncate text-white text-[13px] font-bold">
                {pdf.name || "Cifra / Tablatura"}
              </div>
              <button
                onClick={() => setPdfZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
                aria-label="Reduzir PDF"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white transition shrink-0"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPdfZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
                aria-label="Ampliar PDF"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white transition shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
              <a
                href={pdf.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-blue-500/15 border border-blue-500/30 text-[11px] font-bold text-blue-300 hover:bg-blue-500/25 transition whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Nova aba
              </a>
              <button
                onClick={() => setPdf(null)}
                aria-label="Fechar PDF"
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white transition shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div
              className="flex-1 overflow-auto bg-zinc-950"
              style={{ WebkitOverflowScrolling: "touch" as any }}
            >
              <iframe
                src={pdf.url + "#view=FitH"}
                title="Pré-visualização do PDF"
                className="bg-white border-0 block"
                style={{
                  width: `${Math.round(pdfZoom * 100)}%`,
                  height: `${Math.round(pdfZoom * 100)}%`,
                  minWidth: "100%",
                  minHeight: "100%",
                }}
              />
            </div>
            <div className="text-[10.5px] text-zinc-500 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] text-center bg-[#0d0d0d] shrink-0">
              Se o PDF não aparecer (comum no iPhone), toque em &quot;Nova aba&quot;. Use − / + para dar zoom.
            </div>
          </div>
        )}

        {/* Dock fixo: vídeo em cima, áudio embaixo. Não bloqueia a navegação. */}
        <div className="fixed bottom-3 left-3 right-3 md:left-auto md:right-4 md:w-[380px] z-[130] flex flex-col gap-2 items-end pointer-events-none">
          {video && (
            <div
              ref={videoCardRef}
              style={{ transform: `translate(${videoOffset.dx}px, ${videoOffset.dy}px)`, willChange: "transform" }}
              className="pointer-events-auto w-[230px] md:w-full rounded-2xl border border-white/10 bg-[#0a0a0a] shadow-2xl overflow-hidden"
            >
              <div
                onPointerDown={startVideoDrag}
                onPointerMove={moveVideoDrag}
                onPointerUp={endVideoDrag}
                onPointerCancel={endVideoDrag}
                style={{ touchAction: "none" }}
                className="flex items-center gap-1.5 px-2 py-2 border-b border-white/5 cursor-grab active:cursor-grabbing select-none bg-[#141414]"
                title="Arraste para mover"
              >
                <Video className="w-3.5 h-3.5 text-[#ef4444] shrink-0" />
                <div className="flex-1 min-w-0 text-[11px] font-bold text-white truncate">
                  {video.title || "Vídeo"}
                </div>
                <a
                  href={video.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Abrir em nova aba"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  onClick={closeVideo}
                  aria-label="Fechar vídeo"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-400 hover:text-white hover:bg-white/10 transition shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="aspect-video w-full bg-black">
                <iframe
                  src={video.embedUrl}
                  className="w-full h-full"
                  title={video.title || "Vídeo"}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            </div>
          )}

          {audio && (
            <div
              ref={audioCardRef}
              style={{ transform: `translate(${audioOffset.dx}px, ${audioOffset.dy}px)`, willChange: "transform" }}
              className="pointer-events-auto w-full rounded-2xl border border-white/10 bg-[#111111]/95 backdrop-blur shadow-2xl p-2.5 flex flex-col gap-2"
            >
              <div className="flex items-center gap-2.5">
                <div
                  onPointerDown={startAudioDrag}
                  onPointerMove={moveAudioDrag}
                  onPointerUp={endAudioDrag}
                  onPointerCancel={endAudioDrag}
                  style={{ touchAction: "none" }}
                  title="Arraste para mover"
                  className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#22c55e]/30 to-[#f97316]/30 flex items-center justify-center shrink-0 cursor-grab active:cursor-grabbing select-none"
                >
                  <Music4 className={playing ? "w-5 h-5 text-[#22c55e] animate-pulse" : "w-5 h-5 text-[#22c55e]"} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-bold text-white truncate">
                    {audio.title || "Áudio de acompanhamento"}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-[10px] tabular-nums text-zinc-400 w-8 text-right shrink-0">
                      {fmtTime(cur)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={dur || 0}
                      step={0.1}
                      value={Math.min(cur, dur || 0)}
                      onChange={(e) => seek(Number(e.target.value))}
                      aria-label="Progresso do áudio"
                      className="flex-1 min-w-0 h-1.5 accent-[#22c55e] cursor-pointer"
                    />
                    <span className="text-[10px] tabular-nums text-zinc-400 w-8 shrink-0">
                      {fmtTime(dur)}
                    </span>
                  </div>
                </div>

                <button
                  onClick={togglePlay}
                  aria-label={playing ? "Pausar" : "Tocar"}
                  className="w-11 h-11 inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white shadow-lg shadow-green-500/10 active:scale-95 transition shrink-0"
                >
                  {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                </button>

                <button
                  onClick={stopAudio}
                  aria-label="Fechar player"
                  className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Volume: barra visível também no celular (antes só existia o botão de mudo) */}
              <div className="flex items-center gap-2">
                <button
                  onClick={toggleMute}
                  aria-label={muted || volume === 0 ? "Ativar som" : "Silenciar"}
                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition shrink-0"
                >
                  {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(e) => changeVolume(Number(e.target.value))}
                  aria-label="Volume do áudio"
                  className="flex-1 min-w-0 h-1.5 accent-[#22c55e] cursor-pointer"
                />
                <span className="text-[10px] tabular-nums text-zinc-400 w-8 text-right shrink-0">
                  {Math.round((muted ? 0 : volume) * 100)}%
                </span>
              </div>
            </div>
          )}
        </div>
      </>,
      document.body
    );

  return (
    <MediaPlayerContext.Provider value={api}>
      {children}
      {dock}
    </MediaPlayerContext.Provider>
  );
}
