import React, { useState, useEffect, useRef, useCallback } from "react";
import { Play, CheckCircle2, Lock, MessageSquare, Send, X, Upload, Clock, Unlock, Dumbbell, CalendarDays, BookA, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { useTabNavigation } from "./TabNavigationContext";
import {
  resolveLessonStatus,
  subscribeStudentLessons,
  subscribeStudentExercises,
  type RealtimeCleanupFn,
  type StudentLessonRow,
  type ExerciseRow,
} from "@/lib/lessonStatus";
import { apiFetch, apiAlert, extractDetailText } from "@/lib/api";

interface Lesson {
  id: string;
  title: string;
  description: string;
  video_url: string | null;
  thumbnail_url: string | null;
  thumbnail: string;
  duration: string;
  status: "locked" | "unlocked" | "pending_review" | "approved";
  exercise_video_url?: string | null;
  exercise_thumbnail_url?: string | null;
  has_exercise?: boolean;
}

/** ====== Módulos/Aulas/Vídeos PRÓPRIOS do curso (Meus Cursos) ======
 * Entidades SEPARADAS da Biblioteca Guiada: course_modules / course_lessons / course_videos.
 * É o que o professor monta em "Meus Cursos" e aparece aqui para o aluno. */
type CourseModuleLite = {
  id: string;
  title: string;
  description?: string | null;
  order?: number | null;
};
type CourseLessonLite = {
  id: string;
  module_id: string;
  title: string;
  description?: string | null;
  order?: number | null;
};
type CourseVideoLite = {
  id: string;
  title: string;
  description?: string | null;
  video_url?: string | null;
  course_lesson_id?: string | null;
  is_legacy?: boolean;
};
type CourseTreeEntry = {
  module: CourseModuleLite;
  lessons: { lesson: CourseLessonLite; videos: CourseVideoLite[] }[];
};

export default function LessonsScreen({
  studentName,
  instrument,
}: {
  studentName: string;
  instrument: string;
}) {
  const { navigateToTab } = useTabNavigation();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoThumbnails, setVideoThumbnails] = useState<Record<string, string>>({});
  const [videoDurations, setVideoDurations] = useState<Record<string, string>>({});
  const [thumbLoaded, setThumbLoaded] = useState<Record<string, boolean>>({});
  const [thumbFailed, setThumbFailed] = useState<Record<string, boolean>>({});
  const thumbVideoRefs = useRef<Record<string, HTMLVideoElement>>({});
  const [viewingStudentVideo, setViewingStudentVideo] = useState(false);

  // Módulos/Aulas/Vídeos PRÓPRIOS do curso (independentes da Biblioteca Guiada)
  const [courseTree, setCourseTree] = useState<CourseTreeEntry[]>([]);
  const [courseOpenModuleId, setCourseOpenModuleId] = useState<string | null>(null);
  const [courseVideoPlaying, setCourseVideoPlaying] = useState<{ title: string; url: string } | null>(null);
  // Liberação por aluno (Meus Cursos): courseVideoId -> liberado?
  const [courseVideoAccess, setCourseVideoAccess] = useState<Record<string, boolean>>({});
  // Status do exercício por aula (Meus Cursos): course_lesson_id -> 'submitted'|'approved'|'rejected'
  const [courseLessonStatus, setCourseLessonStatus] = useState<Record<string, string>>({});

  /** Carrega a estrutura PRÓPRIA do curso (course_modules -> course_lessons -> course_videos)
   *  e a liberação por aluno (student_course_video_access). */
  const loadCourseTree = useCallback(async (courseIds: string[], studentIdArg: string | null) => {
    const ids = (courseIds || []).filter(Boolean);
    if (ids.length === 0) {
      setCourseTree([]);
      setCourseVideoAccess({});
      return;
    }
    try {
      const trees: CourseTreeEntry[] = [];
      const accessAccum: Record<string, boolean> = {};
      for (const cid of ids) {
        const [modsRes, lessonsRes, videosRes, accessRes] = await Promise.all([
          apiFetch(`/course-modules?course_id=${encodeURIComponent(cid)}`, { method: 'GET' }, { bearer: true, jsonBody: false, throwOnError: false }),
          apiFetch(`/course-lessons?course_id=${encodeURIComponent(cid)}`, { method: 'GET' }, { bearer: true, jsonBody: false, throwOnError: false }),
          apiFetch(`/course-videos?course_id=${encodeURIComponent(cid)}&include_legacy=false`, { method: 'GET' }, { bearer: true, jsonBody: false, throwOnError: false }),
          studentIdArg
            ? apiFetch(`/course-videos/access?student_id=${encodeURIComponent(studentIdArg)}&course_id=${encodeURIComponent(cid)}`, { method: 'GET' }, { bearer: true, jsonBody: false, throwOnError: false })
            : Promise.resolve(null),
        ]);
        const modsBody = modsRes && modsRes.ok ? await modsRes.json().catch(() => ({})) : {};
        const lessonsBody = lessonsRes && lessonsRes.ok ? await lessonsRes.json().catch(() => ({})) : {};
        const videosBody = videosRes && videosRes.ok ? await videosRes.json().catch(() => ({})) : {};
        const accessBody = accessRes && (accessRes as Response).ok ? await (accessRes as Response).json().catch(() => ({})) : {};

        const mods: CourseModuleLite[] = Array.isArray(modsBody?.data) ? modsBody.data : [];
        const lsns: CourseLessonLite[] = Array.isArray(lessonsBody?.data) ? lessonsBody.data : [];
        const vids: CourseVideoLite[] = Array.isArray(videosBody?.data) ? videosBody.data : [];
        const accessRows: any[] = Array.isArray(accessBody?.data) ? accessBody.data : [];
        for (const r of accessRows) {
          if (r?.course_video_id) accessAccum[String(r.course_video_id)] = !!r.is_released;
        }

        for (const mod of mods) {
          const lessonsOfMod = lsns
            .filter(l => l.module_id === mod.id)
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          trees.push({
            module: mod,
            lessons: lessonsOfMod.map(lesson => ({
              lesson,
              videos: vids.filter(v => v.course_lesson_id === lesson.id && !v.is_legacy && v.video_url),
            })),
          });
        }
      }

      // Status do exercício do aluno por aula (para as cores dos cards)
      const statusMap: Record<string, string> = {};
      if (studentIdArg) {
        const { data: exRows } = await supabase
          .from('exercises')
          .select('course_lesson_id,status')
          .eq('student_id', studentIdArg)
          .not('course_lesson_id', 'is', null);
        for (const e of (exRows || []) as any[]) {
          if (e?.course_lesson_id) statusMap[String(e.course_lesson_id)] = String(e.status || 'submitted');
        }
      }

      setCourseTree(trees);
      setCourseVideoAccess(accessAccum);
      setCourseLessonStatus(statusMap);
    } catch (e) {
      console.warn('[LessonsScreen] loadCourseTree erro:', e);
      setCourseTree([]);
      setCourseVideoAccess({});
      setCourseLessonStatus({});
    }
  }, []);

  const formatDuration = (seconds: number): string => {
    if (!isFinite(seconds) || seconds <= 0) return "--:--";
    const s = Math.floor(seconds);
    const min = Math.floor(s / 60);
    const sec = s % 60;
    return `${min}:${sec.toString().padStart(2, "0")}`;
  };

  const setDurationForLesson = (lessonId: string, seconds: number) => {
    setVideoDurations(prev => {
      if (prev[lessonId]) return prev;
      return { ...prev, [lessonId]: formatDuration(seconds) };
    });
  };

  const generateThumbnail = (lessonId: string, videoUrl: string) => {
    // Avoid re-generating if already in state
    if (videoThumbnails[lessonId]) return;

    // Timeout de seguranca: se o video demorar demais (>8s) para gerar,
    // abandona e usa o fallback de imagem estatica / gradiente.
    const timeoutId = window.setTimeout(() => {
      setThumbFailed(prev => prev[lessonId] ? prev : { ...prev, [lessonId]: true });
    }, 8000);

    // Create a hidden video element to capture a frame
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.preload = 'metadata';
    video.src = videoUrl;
    video.muted = true;
    video.playsInline = true;
    
    video.addEventListener('loadedmetadata', () => {
      // Extrai duracao real do video dinamicamente via evento onLoadedMetadata
      if (isFinite(video.duration) && video.duration > 0) {
        setDurationForLesson(lessonId, video.duration);
      }
      try {
        // Seek mais cedo no video (0.3s por padrão) — evita fade-in inicial preto
        const seekTime = Math.min(0.3, Math.max(0.1, (video.duration || 5) * 0.02));
        video.currentTime = seekTime;
      } catch (e) {
        // ignore seek errors
      }
    });

    video.addEventListener('seeked', () => {
      window.clearTimeout(timeoutId);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 360;
        const ctx = canvas.getContext('2d');
        if (ctx && canvas.width > 0 && canvas.height > 0) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          // Detecta frame todo preto, mas com threshold BEM BAIXO (luminancia < 3)
          // para NAO rejeitar videos noturnos ou de baixa luz que ainda sao validos
          try {
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const d = imgData.data;
            let total = 0;
            let samples = 0;
            for (let i = 0; i < d.length; i += 320 * 4) {
              const r = d[i], g = d[i+1], b = d[i+2];
              total += 0.299*r + 0.587*g + 0.114*b;
              samples++;
            }
            const avgLum = samples > 0 ? total / samples : 255;
            if (avgLum < 3) {
              // Frame realmente preto puro — marca falha p/ usar fallback
              setThumbFailed(prev => ({ ...prev, [lessonId]: true }));
              return;
            }
          } catch { /* CORS bloquou getImageData — aceita a thumbnail de qualquer forma */ }

          const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          setVideoThumbnails(prev => ({
            ...prev,
            [lessonId]: dataUrl
          }));
          setThumbLoaded(prev => ({ ...prev, [lessonId]: true }));
          setThumbFailed(prev => {
            if (!prev[lessonId]) return prev;
            const copy = { ...prev };
            delete copy[lessonId];
            return copy;
          });
        }
      } catch (e) {
        console.warn('Erro ao gerar miniatura:', e);
        setThumbFailed(prev => ({ ...prev, [lessonId]: true }));
      } finally {
        try { video.pause(); } catch (e) {}
        try { video.src = ''; } catch (e) {}
      }
    });

    video.addEventListener('error', () => {
      window.clearTimeout(timeoutId);
      setThumbFailed(prev => ({ ...prev, [lessonId]: true }));
    });
  };

  const [studentId, setStudentId] = useState<string | null>(null);
  const lastLessonsJsonRef = useRef<string>('');
  const localMutationAtRef = useRef<number>(0);

  // =====================================================================
  // FASE 3 - DIÁRIO DE TREINO (States + Types + Callbacks)
  // =====================================================================
  type PracticeLogRow = {
    id: string;
    student_id: string;
    practice_date: string;
    duration_minutes: number;
    notes: string | null;
    created_at: string;
    updated_at: string;
  };
  const [showPracticeModal, setShowPracticeModal] = useState(false);
  const [practiceMinutes, setPracticeMinutes] = useState<number>(30);
  const [practiceNotes, setPracticeNotes] = useState<string>("");
  const [practiceSaving, setPracticeSaving] = useState(false);
  const [recentPracticeLogs, setRecentPracticeLogs] = useState<PracticeLogRow[]>([]);
  const [practiceLogsLoading, setPracticeLogsLoading] = useState(false);
  const practiceLastFetchKeyRef = useRef<string>("");

  const loadPracticeLogs = useCallback(async (force = false) => {
    if (!studentId) return;
    const key = `${studentId}`;
    if (!force && practiceLastFetchKeyRef.current === key && recentPracticeLogs.length > 0) return;
    practiceLastFetchKeyRef.current = key;
    setPracticeLogsLoading(true);
    try {
      const res = await apiFetch(`/student/practice-logs/${encodeURIComponent(studentId)}?limit=14`, {
        method: 'GET',
      }, { bearer: true, jsonBody: false, prefix: 'Erro ao carregar histórico de treinos', throwOnError: false });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setRecentPracticeLogs(Array.isArray(data?.practice_logs) ? data.practice_logs : []);
      } else {
        setRecentPracticeLogs([]);
      }
    } catch (e) {
      console.warn('[Lessons] loadPracticeLogs erro:', e);
      setRecentPracticeLogs([]);
    } finally {
      setPracticeLogsLoading(false);
    }
  }, [studentId, recentPracticeLogs.length]);

  const handleSavePractice = useCallback(async () => {
    if (!studentId) return;
    if (!practiceMinutes || practiceMinutes <= 0) {
      alert('⚠️ Informe uma duração válida maior que zero.');
      return;
    }
    setPracticeSaving(true);
    try {
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const dd = String(today.getDate()).padStart(2, '0');
      const practiceDate = `${yyyy}-${mm}-${dd}`;

      const res = await apiFetch('/student/practice-logs', {
        method: 'POST',
        body: {
          student_id: studentId,
          duration_minutes: practiceMinutes,
          notes: practiceNotes.trim() || null,
          practice_date: practiceDate,
        },
      }, { bearer: true, jsonBody: true, prefix: 'Erro ao registrar treino', throwOnError: false });

      if (res.ok) {
        alert('✅ Treino registrado com sucesso!');
        setPracticeMinutes(30);
        setPracticeNotes("");
        setShowPracticeModal(false);
        loadPracticeLogs(true);
      } else {
        const detail = await extractDetailText(res).catch(() => '');
        apiAlert('Erro ao registrar treino', detail || 'Tente novamente.');
      }
    } catch (e) {
      apiAlert('Erro ao registrar treino', e);
    } finally {
      setPracticeSaving(false);
    }
  }, [studentId, practiceMinutes, practiceNotes, loadPracticeLogs]);

  const practiceStats = (() => {
    const logs = recentPracticeLogs || [];
    if (!logs.length) return { totalMin: 0, last7Min: 0, streak: 0, todayDone: false };
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    const todayDone = logs.some(l => l.practice_date === todayStr);
    let last7Min = 0;
    const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 6); weekAgo.setHours(0,0,0,0);
    for (const l of logs) {
      const d = new Date(l.practice_date + 'T00:00:00');
      if (d >= weekAgo) { last7Min += l.duration_minutes || 0; }
    }
    let streak = 0;
    const cursor = new Date(); cursor.setHours(0,0,0,0);
    const dateSet = new Set(logs.map(l => l.practice_date));
    for (let i = 0; i < 60; i++) {
      const yyyy = cursor.getFullYear();
      const mm = String(cursor.getMonth()+1).padStart(2,'0');
      const dd = String(cursor.getDate()).padStart(2,'0');
      const key = `${yyyy}-${mm}-${dd}`;
      if (dateSet.has(key)) { streak++; cursor.setDate(cursor.getDate() - 1); }
      else { if (i === 0) { cursor.setDate(cursor.getDate() - 1); continue; } break; }
    }
    return { totalMin: logs.reduce((s,l) => s + (l.duration_minutes||0), 0), last7Min, streak, todayDone };
  })();

  useEffect(() => {
    const fetchLessons = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        setStudentId(user.id);
        // 0. Fetch Student Profile (ALL fields)
        const { data: profileData } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single();
        
        console.log('[DEBUG] Perfil completo do aluno (Lessons):', profileData);
        console.log('[DEBUG] Keys do perfil (Lessons):', profileData ? Object.keys(profileData) : 'null');
        console.log('[DEBUG] Campo instrument raw (Lessons):', profileData?.instrument);
        console.log('[DEBUG] Campo instruments raw (Lessons):', (profileData as any)?.instruments);
        
        let studentInstruments: string[] = [];
        if (profileData?.instrument) {
          studentInstruments = String(profileData.instrument || '')
            .split(',')
            .map(i => i.trim().toLowerCase())
            .filter(i => i.length > 0);
        }
        
        if (studentInstruments.length === 0) {
          studentInstruments = ['guitarra'];
          console.log('[DEBUG] Fallback aplicado: instrumentos vazios, usando Guitarra (Lessons)');
        }
        
        console.log('[DEBUG] Instrumentos do perfil do aluno (Lessons):', studentInstruments);
        
        const { data: instrumentsData } = await supabase
          .from('instruments')
          .select('id, name');
        
        console.log('[DEBUG] Instrumentos disponíveis no banco (Lessons):', instrumentsData);
        
        const studentInstrumentIds = (instrumentsData || [])
          .filter(inst => studentInstruments.includes(String(inst.name || '').toLowerCase()))
          .map(inst => inst.id);
        
        console.log('[DEBUG] IDs de instrumentos correspondentes ao aluno (Lessons):', studentInstrumentIds);

        // Estrutura PRÓPRIA do curso (Meus Cursos) — independente da Biblioteca Guiada.
        // A Biblioteca Guiada NÃO aparece para o aluno; só os vídeos liberados em Meus Cursos.
        loadCourseTree(studentInstrumentIds, user.id);
      } catch (error) {
        console.error('Error fetching lessons:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchLessons();
  }, []);

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;
    const COOLDOWN_MS = 1200;
    const didInitialMountRef = { current: false };

    const refetchLessons = async (fromRemote: boolean = false) => {
      if (cancelled) return;
      if (fromRemote && Date.now() - localMutationAtRef.current < COOLDOWN_MS) {
        return;
      }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      try {
        // NAO setar loading=true apos o primeiro carregamento.
        // Evita o "circulo de atualizando" aparecer sozinho no mobile.
        if (!didInitialMountRef.current) {
          setLoading(true);
        }

        const { data: profileData } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single();

        let studentInstruments: string[] = [];
        if (profileData?.instrument) {
          studentInstruments = String(profileData.instrument || '')
            .split(',')
            .map(i => i.trim().toLowerCase())
            .filter(i => i.length > 0);
        }
        if (studentInstruments.length === 0) studentInstruments = ['guitarra'];

        const { data: instrumentsData } = await supabase
          .from('instruments')
          .select('id, name');

        const studentInstrumentIds = (instrumentsData || [])
          .filter(inst => studentInstruments.includes(String(inst.name || '').toLowerCase()))
          .map(inst => inst.id);

        // Estrutura PRÓPRIA do curso (Meus Cursos) — independente da Biblioteca Guiada
        loadCourseTree(studentInstrumentIds, user.id);
      } catch (e) {
        console.warn('[LessonsScreen] refetch erro:', e);
      } finally {
        if (!cancelled) {
          // Marca o primeiro carregamento como concluido (refetchs futuros nao piscam loading)
          didInitialMountRef.current = true;
          setLoading(false);
        }
      }
    };

    const onLessonChange = () => { refetchLessons(true); };
    const onExerciseChange = () => { refetchLessons(true); };

    let cleanupLessons: RealtimeCleanupFn = () => {};
    let cleanupExercises: RealtimeCleanupFn = () => {};
    try { cleanupLessons = subscribeStudentLessons(studentId, onLessonChange); } catch (e) {
      console.warn('[LessonsScreen] subscribe student_lessons erro:', e);
    }
    try { cleanupExercises = subscribeStudentExercises(studentId, onExerciseChange); } catch (e) {
      console.warn('[LessonsScreen] subscribe exercises erro:', e);
    }

    const fallback = window.setInterval(refetchLessons, 20000);

    return () => {
      cancelled = true;
      window.clearInterval(fallback);
      cleanupLessons();
      cleanupExercises();
    };
  }, [studentId]);

  useEffect(() => { if (studentId) loadPracticeLogs(true); }, [studentId, loadPracticeLogs]);

  // Gera miniaturas (canvas) para os vídeos de Meus Cursos. Limitado para não sobrecarregar o mobile.
  useEffect(() => {
    const MAX = 12;
    let count = 0;
    for (const entry of courseTree) {
      if (count >= MAX) break;
      for (const { videos } of entry.lessons) {
        if (count >= MAX) break;
        for (const v of videos) {
          if (count >= MAX) break;
          if (v.video_url && !videoThumbnails[v.id] && !thumbFailed[v.id]) {
            generateThumbnail(v.id, v.video_url);
            count++;
          }
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseTree]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full bg-black">
        <div className="w-12 h-12 border-4 border-[#00C853] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const getLessonThumbnail = (lesson: Lesson): string => {
    if (videoThumbnails[lesson.id]) {
      return videoThumbnails[lesson.id];
    }
    if (lesson.thumbnail_url) {
      return lesson.thumbnail_url;
    }
    return lesson.thumbnail;
  };

  // Retorna TRUE se a aula TEM uma miniatura ESTATICA (thumbnail_url do banco ou fallback generico Unsplash).
  // Nesse caso, NAO exibimos o fallback colorido — a imagem ja eh mostrada na hora, sem esperar geracao.
  const hasStaticThumbnail = (lesson: Lesson): boolean => {
    if (lesson.thumbnail_url) return true;
    if (videoThumbnails[lesson.id]) return true;
    // lesson.thumbnail geralmente eh um placeholder generico (Unsplash) — sempre existe no objeto.
    // Consideramos como "miniatura estatica valida" se for uma URL http(s) valida.
    if (lesson.thumbnail && /^https?:\/\//i.test(lesson.thumbnail)) return true;
    return false;
  };

  const statusStyles: Record<Lesson['status'], { badge: string; border: string; glow: string; overlay: string; text: string }> = {
    unlocked: {
      badge: "bg-[#3b82f6] text-white",
      border: "border-[#3b82f6]/40 ring-1 ring-[#3b82f6]/20",
      glow: "shadow-[0_0_20px_rgba(59,130,246,0.18)]",
      overlay: "from-[#3b82f6]/20",
      text: "🔓 LIBERADA PARA ESTUDO"
    },
    pending_review: {
      badge: "bg-[#eab308] text-black",
      border: "border-[#eab308]/50 ring-1 ring-[#eab308]/30",
      glow: "shadow-[0_0_25px_rgba(234,179,8,0.28)]",
      overlay: "from-[#eab308]/25",
      text: "🕒 AGUARDANDO AVALIAÇÃO"
    },
    approved: {
      badge: "bg-[#22c55e] text-black",
      border: "border-[#22c55e]/50 ring-1 ring-[#22c55e]/30",
      glow: "shadow-[0_0_25px_rgba(34,197,94,0.28)]",
      overlay: "from-[#22c55e]/25",
      text: "✅ AULA APROVADA"
    },
    locked: {
      badge: "bg-zinc-800 text-zinc-500",
      border: "border-white/10",
      glow: "",
      overlay: "from-black/70",
      text: "🔒 BLOQUEADA"
    }
  };

  return (
    <div
      className="flex flex-col h-full bg-black relative w-full min-h-0"
      style={{ touchAction: 'pan-y' as any, WebkitOverflowScrolling: 'touch' as any }}
    >
      {/* Video Modal */}
      {selectedLesson && (
        <div
          className="fixed inset-0 z-[100] bg-black flex flex-col"
          style={{ touchAction: 'manipulation' as any }}
        >
          <div className="flex items-center justify-between px-4 py-3 bg-black/80">
            <h3 className="text-white font-bold truncate">{selectedLesson.title}</h3>
            <button
              onClick={() => { setSelectedLesson(null); setViewingStudentVideo(false); if (videoRef.current) { try { videoRef.current.pause(); } catch (e) {} } }}
              className="p-3 shrink-0"
              style={{ touchAction: 'manipulation' as any, minWidth: 44, minHeight: 44 }}
            >
              <X className="w-7 h-7 text-white" />
            </button>
          </div>
          {selectedLesson.has_exercise && (
            <div className="flex gap-2 px-4 py-2 bg-black/60 border-b border-white/5">
              <button
                onClick={() => { setViewingStudentVideo(false); if (videoRef.current) { try { videoRef.current.pause(); } catch (e) {} } }}
                className={cn(
                  "px-4 py-1.5 rounded-full text-[0.75rem] font-bold transition-all",
                  !viewingStudentVideo ? "bg-[#22c55e] text-black" : "bg-zinc-800 text-zinc-400 hover:text-white"
                )}
              >
                Aula do Professor
              </button>
              <button
                onClick={() => { setViewingStudentVideo(true); if (videoRef.current) { try { videoRef.current.pause(); } catch (e) {} } }}
                className={cn(
                  "px-4 py-1.5 rounded-full text-[0.75rem] font-bold transition-all flex items-center gap-1",
                  viewingStudentVideo ? "bg-[#f97316] text-black" : "bg-zinc-800 text-zinc-400 hover:text-white"
                )}
              >
                <Upload className="w-3 h-3" />
                Meu Envio
              </button>
            </div>
          )}
          <div className="flex-1 flex items-center justify-center bg-black">
            {viewingStudentVideo ? (
              selectedLesson.exercise_video_url ? (
                <video
                  key={`student-${selectedLesson.id}`}
                  src={selectedLesson.exercise_video_url}
                  controls
                  className="w-full h-full max-h-[70vh] object-contain"
                  playsInline
                />
              ) : (
                <div className="text-zinc-400 text-center p-8">
                  Sem video de envio disponivel para esta aula.
                </div>
              )
            ) : (
              selectedLesson.video_url ? (
                <video
                  ref={videoRef}
                  key={`teacher-${selectedLesson.id}`}
                  src={selectedLesson.video_url}
                  controls
                  className="w-full h-full max-h-[70vh] object-contain"
                  playsInline
                />
              ) : (
                <div className="text-zinc-400 text-center p-8">
                  Sem video disponivel para esta aula.
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* Modal: vídeo de aula do PRÓPRIO curso (course_videos) */}
      {courseVideoPlaying && (
        <div className="fixed inset-0 z-[105] bg-black flex flex-col" style={{ touchAction: 'manipulation' as any }}>
          <div className="flex items-center justify-between px-4 py-3 bg-black/80">
            <h3 className="text-white font-bold truncate">{courseVideoPlaying.title}</h3>
            <button
              onClick={() => setCourseVideoPlaying(null)}
              className="p-3 shrink-0"
              style={{ touchAction: 'manipulation' as any, minWidth: 44, minHeight: 44 }}
            >
              <X className="w-7 h-7 text-white" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center bg-black">
            {courseVideoPlaying.url ? (
              <video
                key={courseVideoPlaying.url}
                src={courseVideoPlaying.url}
                controls
                playsInline
                className="w-full h-full max-h-[70vh] object-contain"
              />
            ) : (
              <div className="text-zinc-400 text-center p-8">Sem vídeo disponível.</div>
            )}
          </div>
        </div>
      )}

      {/* Modal Diário de Treino */}
      {showPracticeModal && (
        <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => !practiceSaving && setShowPracticeModal(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-zinc-900 border border-white/10 rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl animate-in slide-in-from-bottom sm:slide-in-from-bottom-8"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <div className="w-10 h-10 rounded-full bg-[#00C853]/15 flex items-center justify-center">
                  <Dumbbell className="w-5 h-5 text-[#00C853]" />
                </div>
                <div>
                  <h3 className="text-white font-bold text-lg">Registrar Treino</h3>
                  <p className="text-zinc-400 text-xs">Marque aqui o seu treino de hoje</p>
                </div>
              </div>
              <button onClick={() => !practiceSaving && setShowPracticeModal(false)} className="p-2 text-zinc-400 hover:text-white disabled:opacity-40" disabled={practiceSaving}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-zinc-300 text-xs font-bold mb-1.5 block">Duração (minutos)</label>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setPracticeMinutes((m) => Math.max(5, (m || 0) - 5))}
                    disabled={practiceSaving}
                    className="w-11 h-11 rounded-xl bg-zinc-800 text-white font-bold text-lg border border-white/10 hover:bg-zinc-700 disabled:opacity-40 active:scale-95"
                  >
                    -5
                  </button>
                  <input
                    type="number"
                    min={1}
                    value={practiceMinutes}
                    onChange={(e) => { const v = parseInt(e.target.value || '0', 10); setPracticeMinutes(isFinite(v) ? Math.max(0, v) : 0); }}
                    disabled={practiceSaving}
                    className="flex-1 h-11 bg-zinc-800 border border-white/10 rounded-xl text-white text-center font-bold text-xl focus:outline-none focus:ring-2 focus:ring-[#00C853]/40 disabled:opacity-60"
                  />
                  <button
                    onClick={() => setPracticeMinutes((m) => (m || 0) + 5)}
                    disabled={practiceSaving}
                    className="w-11 h-11 rounded-xl bg-zinc-800 text-white font-bold text-lg border border-white/10 hover:bg-zinc-700 disabled:opacity-40 active:scale-95"
                  >
                    +5
                  </button>
                </div>
                <div className="flex gap-2 mt-2 flex-wrap">
                  {[15, 30, 45, 60, 90].map((m) => (
                    <button
                      key={m}
                      onClick={() => setPracticeMinutes(m)}
                      disabled={practiceSaving}
                      className={cn(
                        "px-3 py-1 rounded-full text-xs font-bold border transition-all disabled:opacity-40",
                        practiceMinutes === m
                          ? "bg-[#00C853] text-black border-[#00C853]"
                          : "bg-zinc-800 text-zinc-300 border-white/10 hover:text-white"
                      )}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-zinc-300 text-xs font-bold mb-1.5 block">O que você treinou hoje? (opcional)</label>
                <textarea
                  value={practiceNotes}
                  onChange={(e) => setPracticeNotes(e.target.value)}
                  disabled={practiceSaving}
                  rows={3}
                  placeholder="Ex: treinei a pestana F, escala pentatônica de Lá..."
                  className="w-full resize-none rounded-xl bg-zinc-800 border border-white/10 p-3 text-white text-sm placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#00C853]/40 disabled:opacity-60"
                />
              </div>

              <button
                onClick={handleSavePractice}
                disabled={practiceSaving || !practiceMinutes || practiceMinutes <= 0}
                className="w-full py-3 rounded-xl bg-[#00C853] text-black font-bold text-sm hover:bg-[#00b84a] transition-all active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
              >
                {practiceSaving ? (
                  <>
                    <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                    Registrando...
                  </>
                ) : (
                  <>
                    <Dumbbell className="w-4 h-4" />
                    Registrar treino de hoje
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Content - Cards com miniaturas individuais e bordas coloridas por status */}
      <div
        className="flex-1 overflow-y-auto px-4 pt-4 pb-[calc(8rem+env(safe-area-inset-bottom))] w-full min-h-0"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[1.5rem] font-bold text-white">Vídeos</h2>
          <button
            onClick={() => setShowPracticeModal(true)}
            className={cn(
              "flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-bold border transition-all active:scale-95",
              practiceStats.todayDone
                ? "bg-[#00C853]/15 text-[#00C853] border-[#00C853]/30 hover:bg-[#00C853]/25"
                : "bg-[#00C853] text-black border-[#00C853] hover:bg-[#00b84a] shadow-[0_0_20px_rgba(0,200,83,0.25)]"
            )}
          >
            <Dumbbell className="w-4 h-4" />
            {practiceStats.todayDone ? "Registrado ✅" : "Registrar treino"}
          </button>
        </div>

        {/* Card consistência (Diário de Treino) */}
        <div className="mb-5 rounded-2xl border border-white/10 bg-gradient-to-br from-zinc-900/90 via-zinc-900/60 to-black p-4">
          <div className="flex items-center gap-2 mb-3">
            <CalendarDays className="w-4 h-4 text-[#00C853]" />
            <span className="text-white font-bold text-sm">Consistência de treino</span>
            {practiceLogsLoading && (
              <div className="ml-auto w-3.5 h-3.5 border-2 border-zinc-600 border-t-zinc-300 rounded-full animate-spin" />
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-black/40 border border-white/5 p-3 text-center">
              <div className="text-zinc-400 text-[0.65rem] font-bold uppercase tracking-wider mb-1">Últimos 7 dias</div>
              <div className="text-white font-black text-xl tabular-nums">{practiceStats.last7Min}<span className="text-zinc-500 text-xs font-bold ml-0.5">min</span></div>
            </div>
            <div className="rounded-xl bg-black/40 border border-white/5 p-3 text-center">
              <div className="text-zinc-400 text-[0.65rem] font-bold uppercase tracking-wider mb-1">Sequência</div>
              <div className="text-white font-black text-xl tabular-nums flex items-center justify-center gap-1">
                {practiceStats.streak}<span className="text-zinc-500 text-xs font-bold">dias</span>
                {practiceStats.streak >= 3 && <span>🔥</span>}
              </div>
            </div>
            <div className="rounded-xl bg-black/40 border border-white/5 p-3 text-center">
              <div className="text-zinc-400 text-[0.65rem] font-bold uppercase tracking-wider mb-1">Hoje</div>
              <div className={cn("font-black text-xl", practiceStats.todayDone ? "text-[#00C853]" : "text-zinc-500")}>
                {practiceStats.todayDone ? "✅" : "—"}
              </div>
            </div>
          </div>
          {!practiceLogsLoading && recentPracticeLogs.length > 0 && (
            <div className="mt-3 pt-3 border-t border-white/5">
              <div className="text-zinc-400 text-[0.6875rem] font-bold mb-2 uppercase tracking-wide">Últimos treinos</div>
              <div className="space-y-1.5 max-h-28 overflow-y-auto">
                {recentPracticeLogs.slice(0, 5).map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-zinc-300 tabular-nums">{(() => {
                      const d = new Date(l.practice_date + 'T00:00:00');
                      return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`;
                    })()}</span>
                    <div className="flex-1 truncate text-zinc-500">{l.notes || <span className="italic">Sem observações</span>}</div>
                    <span className="text-white font-bold tabular-nums">{l.duration_minutes} min</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ===== Módulos e Aulas DO SEU CURSO (montados pelo professor em Meus Cursos) ===== */}
        {courseTree.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <BookA className="w-10 h-10 text-zinc-700 mb-3" />
            <span className="font-bold text-zinc-500">Nenhuma aula disponível ainda</span>
            <span className="text-zinc-600 text-xs mt-1 px-8">Seu professor vai liberar aqui os vídeos do seu curso.</span>
          </div>
        ) : (
          <div className="space-y-2 mb-4">
            {courseTree.map(({ module, lessons }) => {
              const isOpen = courseOpenModuleId === module.id;
              const totalVideos = lessons.reduce((s, l) => s + l.videos.length, 0);
              const releasedCount = lessons.reduce(
                (s, l) => s + l.videos.filter((v) => !!courseVideoAccess[v.id]).length,
                0
              );
              const allVideos = lessons.flatMap((l) =>
                l.videos.map((video) => ({ video, lessonId: l.lesson.id, lessonTitle: l.lesson.title }))
              );
              return (
                <div key={module.id} className="rounded-2xl border border-white/10 bg-zinc-900/60 overflow-hidden">
                  <button
                    onClick={() => setCourseOpenModuleId(isOpen ? null : module.id)}
                    className="w-full flex items-center gap-3 p-3 text-left active:bg-white/5"
                    style={{ minHeight: 44 }}
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#00C853]/15 flex items-center justify-center shrink-0">
                      <BookA className="w-4 h-4 text-[#00C853]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-white truncate">{module.title}</p>
                      {module.description ? (
                        <p className="text-[0.6875rem] text-zinc-400 line-clamp-2">{module.description}</p>
                      ) : null}
                      <p className="text-[0.625rem] text-zinc-500 mt-0.5">
                        {lessons.length} aula{lessons.length === 1 ? '' : 's'}
                        {totalVideos > 0 ? ` · ${releasedCount}/${totalVideos} liberado${totalVideos === 1 ? '' : 's'}` : ''}
                      </p>
                    </div>
                    <ChevronDown className={cn("w-4 h-4 text-zinc-500 shrink-0 transition-transform", isOpen && "rotate-180")} />
                  </button>

                  {isOpen && (
                    <div className="border-t border-white/5 p-3 bg-black/30">
                      {allVideos.length === 0 ? (
                        <p className="text-[0.6875rem] text-zinc-500 px-1 py-1">Nenhum vídeo neste módulo ainda.</p>
                      ) : (
                        <div className="-mx-3 px-3 overflow-x-auto pb-1" style={{ WebkitOverflowScrolling: 'touch' }}>
                          <div className="flex gap-3">
                            {allVideos.map(({ video: v, lessonId, lessonTitle }) => {
                              const released = !!courseVideoAccess[v.id];
                              const thumb = videoThumbnails[v.id] || null;
                              const exStatus = courseLessonStatus[lessonId];
                              let state: 'locked' | 'pending_submission' | 'pending_review' | 'approved' | 'rejected';
                              if (!released) state = 'locked';
                              else if (exStatus === 'approved') state = 'approved';
                              else if (exStatus === 'rejected') state = 'rejected';
                              else if (exStatus) state = 'pending_review';
                              else state = 'pending_submission';
                              const statusLabel =
                                state === 'approved' ? '🔵 Exercício aprovado'
                                : state === 'rejected' ? '🔴 Reprovado — reenvie outro exercício'
                                : state === 'pending_review' ? '🟡 Aguardando avaliação do professor'
                                : '🟠 Aguardando envio do exercício';
                              const statusCls =
                                state === 'approved' ? 'text-[#3b82f6]'
                                : state === 'rejected' ? 'text-[#ef4444]'
                                : state === 'pending_review' ? 'text-[#eab308]'
                                : 'text-[#f97316]';
                              return (
                                <button
                                  key={v.id}
                                  onClick={() => { if (released) setCourseVideoPlaying({ title: v.title, url: v.video_url || '' }); }}
                                  disabled={!released}
                                  className={cn(
                                    "shrink-0 w-60 sm:w-72 rounded-xl overflow-hidden border text-left transition-all",
                                    state === 'locked' && "border-white/5 bg-zinc-900/30 cursor-not-allowed",
                                    state === 'pending_submission' && "border-[#f97316]/60 bg-zinc-900/60 hover:border-[#f97316]/80 active:scale-[0.98]",
                                    state === 'pending_review' && "border-[#eab308]/60 bg-zinc-900/60 hover:border-[#eab308]/80 active:scale-[0.98]",
                                    state === 'approved' && "border-[#3b82f6]/60 bg-zinc-900/60 hover:border-[#3b82f6]/80 active:scale-[0.98]",
                                    state === 'rejected' && "border-[#ef4444]/60 bg-zinc-900/60 hover:border-[#ef4444]/80 active:scale-[0.98]"
                                  )}
                                >
                                  <div className="relative w-full aspect-video bg-zinc-800 flex items-center justify-center">
                                    {thumb ? (
                                      <img
                                        src={thumb}
                                        alt={v.title}
                                        className={cn("w-full h-full object-cover", !released && "grayscale opacity-70")}
                                      />
                                    ) : released ? (
                                      <Play className="w-7 h-7 text-[#00C853] fill-[#00C853]" />
                                    ) : (
                                      <Lock className="w-7 h-7 text-zinc-600" />
                                    )}
                                    {released && thumb && (
                                      <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                                        <div className="w-10 h-10 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center">
                                          <Play className="w-5 h-5 text-white fill-white translate-x-[1px]" />
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                  <div className="p-3">
                                    {lessonTitle ? (
                                      <p className="text-[0.625rem] font-bold uppercase tracking-wide text-[#00C853] truncate">{lessonTitle}</p>
                                    ) : null}
                                    <p className={cn("text-[0.8125rem] font-bold truncate mt-0.5", released ? "text-white" : "text-zinc-400")}>{v.title}</p>
                                    {state === 'locked' ? (
                                      <span className="inline-block mt-1 text-[0.625rem] font-bold text-zinc-500">🔒 Bloqueado</span>
                                    ) : (
                                      <>
                                        <span className="inline-block mt-1 text-[0.625rem] font-bold text-[#00C853]">🔓 Liberado</span>
                                        <span className={cn("block text-[0.625rem] font-bold", statusCls)}>{statusLabel}</span>
                                      </>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Action Buttons (Footer) - Tab navigation */}
      <div className="absolute bottom-0 left-0 right-0 px-4 flex gap-3 bg-gradient-to-t from-black via-black/95 to-transparent pt-12 pb-[calc(1.5rem+env(safe-area-inset-bottom))] z-20">
        <button
          onClick={() => navigateToTab?.("chat")}
          className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-full border border-white/10 text-zinc-300 font-bold text-[0.875rem] bg-zinc-900/60 backdrop-blur-sm hover:bg-zinc-800/80 hover:text-white transition-all active:scale-95"
        >
          <MessageSquare className="w-5 h-5" />
          Chat
        </button>
        <button
          onClick={() => navigateToTab?.("enviar")}
          className="flex-1 flex items-center justify-center gap-2 py-3.5 rounded-full border border-white/10 text-zinc-300 font-bold text-[0.875rem] bg-zinc-900/60 backdrop-blur-sm hover:bg-zinc-800/80 hover:text-white transition-all active:scale-95"
        >
          <Send className="w-5 h-5" />
          Enviar
        </button>
      </div>
    </div>
  );
}