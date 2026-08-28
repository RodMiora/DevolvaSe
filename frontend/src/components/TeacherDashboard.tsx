"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { 
  Users, 
  BookOpen, 
  Settings, 
  LayoutGrid, 
  Search, 
  Filter, 
  Plus, 
  LogOut, 
  MoreVertical,
  MessageCircle,
  Video,
  Mic,
  Smile,
  Paperclip,
  Send,
  Play,
  CheckCircle2,
  Lock,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  X,
  Loader2,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  Menu,
  Clock,
  NotebookPen,
  FileText,
  Save,
  Dumbbell,
  CalendarDays,
  BookA,
  Layers3,
  Music4,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { API_BASE_URL, apiFetch, apiAlert, getApiBearerToken } from "@/lib/api";
import NotificationBell from "./NotificationBell";
import BibliotecaAulas from "./BibliotecaAulas";
import BibliotecaMusical from "./BibliotecaMusical";
import StudentMusicProfile from "./StudentMusicProfile";
import {
  loadTeacherNav,
  saveTeacherNav,
  clearTeacherNav,
  type TeacherNavState,
  loadTeacherModals,
  saveTeacherModals,
  clearTeacherModals,
  type TeacherModalState,
} from "@/lib/persistNav";
import {
  resolveLessonStatus,
  subscribeStudentLessons,
  subscribeStudentExercises,
  type RealtimeCleanupFn,
  type StudentLessonRow,
  type ExerciseRow,
} from "@/lib/lessonStatus";

interface Student {
  id: string;
  full_name: string;
  avatar_url?: string;
  instruments: string[];
  phone?: string | null;
  unread_count: number;
  progress: number; // 0 to 100
}

interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  type: 'text' | 'audio' | 'video' | 'image' | 'emoji';
  created_at: string;
  file_name?: string;
  thumbnail_url?: string;
  exercise_id?: string;
}

interface Module {
  id: string;
  title: string;
  description?: string;
  instrument_id?: string;
  order?: number;
  lessons: Lesson[];
}

interface Lesson {
  id: string;
  title: string;
  is_locked: boolean;
  is_completed?: boolean;
  status?: 'locked' | 'unlocked' | 'pending_review' | 'approved';
  video_url?: string;
  description?: string;
  exercise_video_url?: string | null;
  exercise_thumbnail_url?: string | null;
  exercise_id?: string | null;
  has_exercise?: boolean;
}

interface Course {
  id: string;
  name: string;
  icon_url?: string;
  created_at: string;
}

interface CourseVideo {
  id: string;
  title: string;
  thumbnail: string;
  module: string;
  views: number;
  exercises_count: number;
}

export default function TeacherDashboard() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'biblioteca' | 'biblioteca_musical' | 'cursos' | 'alunos' | 'config'>('dashboard');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [viewMode, setViewMode] = useState<'chat' | 'perfil_musical' | 'lessons'>('chat');
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseVideos, setCourseVideos] = useState<CourseVideo[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [modules, setModules] = useState<Module[]>([]);
  const [allModules, setAllModules] = useState<Module[]>([]);
  const [chatInput, setChatInput] = useState<string>("");
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [audioChunks, setAudioChunks] = useState<Blob[]>([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState<boolean>(false);
  const [openModules, setOpenModules] = useState<string[]>([]);
  const messagesChannelRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const localMutationAtRef = useRef<number>(0);
  const pendingLessonKeysRef = useRef<Set<string>>(new Set());
  const lastModulesJsonRef = useRef<string>('');
  const [loading, setLoading] = useState(false);
  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showAddCourseModal, setShowAddCourseModal] = useState(false);
  const [showEditCourseModal, setShowEditCourseModal] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobileDetailsView, setIsMobileDetailsView] = useState(false);
  const [selectedLessonForModal, setSelectedLessonForModal] = useState<Lesson | null>(null);
  const [showEditLessonModal, setShowEditLessonModal] = useState(false);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [editLessonTitle, setEditLessonTitle] = useState("");
  const [editLessonDescription, setEditLessonDescription] = useState("");
  const [deletingLesson, setDeletingLesson] = useState(false);
  const [openDropdownLessonId, setOpenDropdownLessonId] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [showStudentExerciseModal, setShowStudentExerciseModal] = useState(false);
  const [selectedLessonForExercise, setSelectedLessonForExercise] = useState<Lesson | null>(null);
  const [studentExerciseFeedback, setStudentExerciseFeedback] = useState("");
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [approvingLesson, setApprovingLesson] = useState(false);
  const exerciseTeacherVideoRef = useRef<HTMLVideoElement>(null);
  const [openMessageMenuId, setOpenMessageMenuId] = useState<string | null>(null);
  const messageMenuRef = useRef<HTMLDivElement>(null);
  const [clearingChat, setClearingChat] = useState(false);
  const [activeStudentsCount, setActiveStudentsCount] = useState(0);
  const [pendingExercisesCount, setPendingExercisesCount] = useState(0);
  const [lastStudentMessages, setLastStudentMessages] = useState<Array<{ student_id: string; student_name: string; avatar_url: string | null; last_time: string; message_preview: string }>>([]);

  // Fecha menu de mensagem ao clicar fora
  useEffect(() => {
    const handleClick = (evt: MouseEvent) => {
      if (messageMenuRef.current && !messageMenuRef.current.contains(evt.target as Node)) {
        setOpenMessageMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Fecha o dropdown ao clicar fora
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setOpenDropdownLessonId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Handlers for mobile navigation
  const handleSelectStudent = (student: any) => {
    setSelectedStudent(student);
    setIsMobileDetailsView(true);
  };

  const handleSelectCourse = (course: any) => {
    setSelectedCourse(course);
    setIsMobileDetailsView(true);
    fetchCourseVideos(course.id);
  };

  const handleBackToList = () => {
    setSelectedStudent(null);
    setSelectedCourse(null);
    setIsMobileDetailsView(false);
  };
  
  // Add Student Form State
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [selectedInstruments, setSelectedInstruments] = useState<string[]>([]);
  const [phone, setPhone] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Edit Student State
  const [showEditStudentModal, setShowEditStudentModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any>(null);
  const [editStudentName, setEditStudentName] = useState("");
  const [editSelectedInstruments, setEditSelectedInstruments] = useState<string[]>([]);
  const [editStudentPhone, setEditStudentPhone] = useState("");
  
  // Upload Video Form State
  const [videoTitle, setVideoTitle] = useState("");
  const [videoDescription, setVideoDescription] = useState("");
  const [selectedModule, setSelectedModule] = useState("");
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [courseModules, setCourseModules] = useState<Module[]>([]);

  // Add/Edit Course Form State
  const [courseName, setCourseName] = useState("");
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);

  // Add/Edit Module Form State
  const [showAddModuleModal, setShowAddModuleModal] = useState(false);
  const [selectedCourseForModule, setSelectedCourseForModule] = useState<string | null>(null);
  const [moduleTitle, setModuleTitle] = useState("");
  const [moduleDescription, setModuleDescription] = useState("");

  // Configurações states (professor/global) — CARREGADOS PRIMEIRO pq callbacks do Prontuário usam teacherProfile
  const [teacherProfile, setTeacherProfile] = useState<any>(null);
  const [teacherName, setTeacherName] = useState("");
  const [teacherInstruments, setTeacherInstruments] = useState("");
  const [teacherAvatar, setTeacherAvatar] = useState("");
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [theme, setTheme] = useState("dark");
  const [themeLoaded, setThemeLoaded] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  // Load theme from localStorage on mount
  useEffect(() => {
    const savedTheme = localStorage.getItem("app_theme") || "dark";
    setTheme(savedTheme);
    setThemeLoaded(true);
  }, []);

  // Apply theme on mount and when theme changes
  useEffect(() => {
    if (!themeLoaded) return;
    localStorage.setItem("app_theme", theme);

    // Set CSS variables that are actually used in globals.css
    if (theme === "light") {
      document.documentElement.style.setProperty('--background', '#ffffff');
      document.documentElement.style.setProperty('--foreground', '#000000');
      document.documentElement.style.setProperty('--surface', '#f0f0f0');
      document.documentElement.style.setProperty('--text-secondary', '#666666');
    } else if (theme === "neon") {
      document.documentElement.style.setProperty('--background', '#0a0a0a');
      document.documentElement.style.setProperty('--foreground', '#ffffff');
      document.documentElement.style.setProperty('--surface', '#1a1a2e');
      document.documentElement.style.setProperty('--text-secondary', '#8888ff');
    } else {
      // Dark default
      document.documentElement.style.setProperty('--background', '#0A0A0A');
      document.documentElement.style.setProperty('--foreground', '#ffffff');
      document.documentElement.style.setProperty('--surface', '#1A1A1A');
      document.documentElement.style.setProperty('--text-secondary', '#888888');
    }
  }, [theme, themeLoaded]);

  // Student Lessons View State (colocado DEPOIS de teacherProfile pois usa em array deps
  const [selectedStudentInstrument, setSelectedStudentInstrument] = useState<string | null>(null);
  const [studentLessonsSubTab, setStudentLessonsSubTab] = useState<'modules' | 'prontuario' | 'treinos'>('modules');

  // ============================================================
  // FASE 2 - Prontuário / Acompanhamento por Instrumento
  // ============================================================
  type EnrollmentRow = {
    id: string;
    student_id: string;
    instrument_id: string;
    current_module_id: string | null;
    last_completed_lesson_id: string | null;
    position_note: string | null;
    created_at: string;
    updated_at: string | null;
  };
  type InstructorNoteRow = {
    id: string;
    student_id: string;
    instrument_id: string;
    instructor_id: string;
    title: string | null;
    body: string;
    created_at: string;
    updated_at: string | null;
    profiles?: { full_name: string; username: string } | null;
  };

  const [prontuarioEnrollment, setProntuarioEnrollment] = useState<EnrollmentRow | null>(null);
  const [prontuarioNotes, setProntuarioNotes] = useState<InstructorNoteRow[]>([]);
  const [prontuarioLoading, setProntuarioLoading] = useState(false);
  const [prontuarioSaving, setProntuarioSaving] = useState(false);
  const [prontuarioCurrentModuleId, setProntuarioCurrentModuleId] = useState<string>('');
  const [prontuarioLastLessonId, setProntuarioLastLessonId] = useState<string>('');
  const [prontuarioPositionNote, setProntuarioPositionNote] = useState<string>('');
  const [novaNotaTitulo, setNovaNotaTitulo] = useState<string>('');
  const [novaNotaCorpo, setNovaNotaCorpo] = useState<string>('');
  const [novaNotaSalvando, setNovaNotaSalvando] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteTitulo, setEditingNoteTitulo] = useState<string>('');
  const [editingNoteCorpo, setEditingNoteCorpo] = useState<string>('');
  const [editingNoteSalvando, setEditingNoteSalvando] = useState(false);
  const [deletedNoteId, setDeletedNoteId] = useState<string | null>(null);
  const prontuarioLastFetchKeyRef = useRef<string>('');

  const fetchProntuarioData = useCallback(async (student: any, instrumentName: string | null) => {
    if (!student || !instrumentName) {
      setProntuarioEnrollment(null);
      setProntuarioNotes([]);
      prontuarioLastFetchKeyRef.current = '';
      return;
    }
    const course = courses.find(c => c.name.toLowerCase() === instrumentName.toLowerCase());
    if (!course) return;
    const cacheKey = `${student.id}:${course.id}`;
    prontuarioLastFetchKeyRef.current = cacheKey;
    setProntuarioLoading(true);
    try {
      const [enrollRes, notesRes] = await Promise.all([
        apiFetch(`/admin/enrollments/${student.id}/${course.id}`, { method: 'GET' }),
        apiFetch(`/admin/notes/${student.id}/${course.id}`, { method: 'GET' })
      ]);
      if (prontuarioLastFetchKeyRef.current !== cacheKey) return; // stale
      const enrollJson = await enrollRes.json().catch(() => ({}));
      const notesJson = await notesRes.json().catch(() => ({ notes: [] }));
      if (enrollJson?.enrollment) {
        setProntuarioEnrollment(enrollJson.enrollment);
        setProntuarioCurrentModuleId(enrollJson.enrollment.current_module_id || '');
        setProntuarioLastLessonId(enrollJson.enrollment.last_completed_lesson_id || '');
        setProntuarioPositionNote(enrollJson.enrollment.position_note || '');
      } else {
        setProntuarioEnrollment(null);
        setProntuarioCurrentModuleId('');
        setProntuarioLastLessonId('');
        setProntuarioPositionNote('');
      }
      setProntuarioNotes(Array.isArray(notesJson?.notes) ? notesJson.notes : []);
    } catch (e: any) {
      console.warn('[prontuario] fetch falhou (tabela nova pode ainda nao existir no ambiente):', e?.message || e);
    } finally {
      if (prontuarioLastFetchKeyRef.current === cacheKey) setProntuarioLoading(false);
    }
  }, [courses]);

  // Dispara o fetch do prontuário: quando muda aluno OU instrumento OU muda para aba Prontuário
  useEffect(() => {
    if (!selectedStudent) return;
    const instrument = selectedStudentInstrument || selectedStudent.instruments?.[0] || null;
    if (studentLessonsSubTab === 'prontuario' || prontuarioEnrollment || prontuarioNotes.length) {
      void fetchProntuarioData(selectedStudent, instrument);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent?.id, selectedStudentInstrument, studentLessonsSubTab]);

  // Quando selectedStudent muda e tem instruments > 0, reset selectedStudentInstrument (já existia)
  // e também reseta prontuário cache
  useEffect(() => {
    if (!selectedStudent) {
      setProntuarioEnrollment(null);
      setProntuarioNotes([]);
      prontuarioLastFetchKeyRef.current = '';
      return;
    }
    setStudentLessonsSubTab('modules');
    const instruments = selectedStudent.instruments;
    if (instruments && instruments.length > 0) {
      // Primeiro instrumento default
      setSelectedStudentInstrument(prev => {
        if (prev && instruments.includes(prev)) return prev;
        return instruments[0];
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent?.id]);

  // ============================================================
  // FASE 3 - DIÁRIO DE TREINO (Histórico do Professor)
  // ============================================================
  type TeacherPracticeLogRow = {
    id: string;
    student_id: string;
    practice_date: string;
    duration_minutes: number;
    notes: string | null;
    created_at: string;
    updated_at: string;
  };
  const [practiceLogs, setPracticeLogs] = useState<TeacherPracticeLogRow[]>([]);
  const [practiceLogsLoading, setPracticeLogsLoading] = useState(false);
  const practiceLogsLastFetchRef = useRef<string>('');

  const fetchPracticeLogs = useCallback(async (student: any, force = false) => {
    if (!student) { setPracticeLogs([]); practiceLogsLastFetchRef.current = ''; return; }
    const cacheKey = `${student.id}`;
    if (!force && practiceLogsLastFetchRef.current === cacheKey && practiceLogs.length > 0) return;
    practiceLogsLastFetchRef.current = cacheKey;
    setPracticeLogsLoading(true);
    try {
      const res = await apiFetch(`/admin/practice-logs/${encodeURIComponent(student.id)}?limit=90`, { method: 'GET' }, { prefix: 'Erro ao carregar treinos', throwOnError: false });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setPracticeLogs(Array.isArray(data?.practice_logs) ? data.practice_logs : []);
      } else {
        setPracticeLogs([]);
      }
    } catch (e) {
      console.warn('[practice] fetch falhou:', e);
      setPracticeLogs([]);
    } finally {
      if (practiceLogsLastFetchRef.current === cacheKey) setPracticeLogsLoading(false);
    }
  }, [practiceLogs.length]);

  useEffect(() => {
    if (!selectedStudent) return;
    if (studentLessonsSubTab === 'treinos' || practiceLogs.length > 0) {
      void fetchPracticeLogs(selectedStudent, studentLessonsSubTab === 'treinos');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent?.id, studentLessonsSubTab]);

  useEffect(() => {
    if (!selectedStudent) { setPracticeLogs([]); practiceLogsLastFetchRef.current = ''; return; }
  }, [selectedStudent?.id]);

  const practiceStatsTeacher = (() => {
    const logs = practiceLogs || [];
    if (!logs.length) return { totalMin: 0, last7Min: 0, last30Min: 0, streak: 0, daysTrained: 0, todayDone: false };
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    const todayDone = logs.some(l => l.practice_date === todayStr);
    let last7Min = 0, last30Min = 0;
    const days7Ago = new Date(); days7Ago.setDate(days7Ago.getDate() - 6); days7Ago.setHours(0,0,0,0);
    const days30Ago = new Date(); days30Ago.setDate(days30Ago.getDate() - 29); days30Ago.setHours(0,0,0,0);
    const uniqueDays = new Set<string>();
    for (const l of logs) {
      const d = new Date(l.practice_date + 'T00:00:00');
      if (d >= days7Ago) last7Min += l.duration_minutes || 0;
      if (d >= days30Ago) { last30Min += l.duration_minutes || 0; uniqueDays.add(l.practice_date); }
    }
    let streak = 0;
    const cursor = new Date(); cursor.setHours(0,0,0,0);
    const dateSet = new Set(logs.map(l => l.practice_date));
    for (let i = 0; i < 120; i++) {
      const yyyy = cursor.getFullYear();
      const mm = String(cursor.getMonth()+1).padStart(2,'0');
      const dd = String(cursor.getDate()).padStart(2,'0');
      const key = `${yyyy}-${mm}-${dd}`;
      if (dateSet.has(key)) { streak++; cursor.setDate(cursor.getDate() - 1); }
      else { if (i === 0) { cursor.setDate(cursor.getDate() - 1); continue; } break; }
    }
    return { totalMin: logs.reduce((s,l) => s + (l.duration_minutes||0), 0), last7Min, last30Min, streak, daysTrained: uniqueDays.size, todayDone };
  })();

  const salvarProntuario = useCallback(async () => {
    if (!selectedStudent) return;
    const instrumentName = selectedStudentInstrument || selectedStudent.instruments?.[0] || null;
    const course = courses.find(c => c.name.toLowerCase() === instrumentName?.toLowerCase());
    if (!course) return;
    setProntuarioSaving(true);
    try {
      const resp = await apiFetch('/admin/enrollments', {
        method: 'POST',
        body: {
          student_id: selectedStudent.id,
          instrument_id: course.id,
          current_module_id: prontuarioCurrentModuleId.trim() || null,
          last_completed_lesson_id: prontuarioLastLessonId.trim() || null,
          position_note: prontuarioPositionNote.trim() || null
        }
      });
      const data = await resp.json();
      if (data?.enrollment) {
        setProntuarioEnrollment(data.enrollment);
      }
      alert('✅ Prontuário salvo com sucesso!');
    } catch (e: any) {
      const msg = typeof e?.detail === 'object' ? (e.detail?.message || String(e.detail)) : (e?.message || 'Erro ao salvar');
      apiAlert('Erro ao salvar prontuário', msg);
    } finally {
      setProntuarioSaving(false);
    }
  }, [selectedStudent, selectedStudentInstrument, courses, prontuarioCurrentModuleId, prontuarioLastLessonId, prontuarioPositionNote]);

  const adicionarAnotacao = useCallback(async () => {
    if (!selectedStudent || !novaNotaCorpo.trim()) {
      alert('⚠️ Preencha a anotação antes de salvar.');
      return;
    }
    const instrumentName = selectedStudentInstrument || selectedStudent.instruments?.[0] || null;
    const course = courses.find(c => c.name.toLowerCase() === instrumentName?.toLowerCase());
    if (!course) return;
    setNovaNotaSalvando(true);
    try {
      const resp = await apiFetch('/admin/notes', {
        method: 'POST',
        body: {
          student_id: selectedStudent.id,
          instrument_id: course.id,
          instructor_id: teacherProfile?.id || teacherProfile?.profile_id || selectedStudent.id,
          title: novaNotaTitulo.trim() || null,
          body: novaNotaCorpo.trim()
        }
      });
      const data = await resp.json();
      if (data?.note) {
        const note = data.note as InstructorNoteRow;
        if (teacherProfile) {
          (note as any).profiles = {
            full_name: teacherProfile?.full_name || teacherProfile?.name || 'Professor',
            username: teacherProfile?.username || 'admin'
          };
        }
        setProntuarioNotes(prev => [note, ...prev]);
      }
      setNovaNotaTitulo('');
      setNovaNotaCorpo('');
      alert('✅ Anotação adicionada!');
    } catch (e: any) {
      const msg = typeof e?.detail === 'object' ? (e.detail?.message || String(e.detail)) : (e?.message || 'Erro ao adicionar anotação');
      apiAlert('Erro ao adicionar anotação', msg);
    } finally {
      setNovaNotaSalvando(false);
    }
  }, [selectedStudent, selectedStudentInstrument, courses, novaNotaTitulo, novaNotaCorpo, teacherProfile]);

  const editarAnotacao = useCallback(async (noteId: string) => {
    if (!editingNoteCorpo.trim()) { alert('⚠️ Preencha a anotação antes de salvar.'); return; }
    setEditingNoteSalvando(true);
    try {
      const resp = await apiFetch(`/admin/notes/${noteId}`, {
        method: 'PATCH',
        body: {
          title: editingNoteTitulo.length ? (editingNoteTitulo.trim() || null) : undefined,
          body: editingNoteCorpo.trim()
        }
      });
      const data = await resp.json();
      if (data?.note) {
        setProntuarioNotes(prev => prev.map(n => n.id === noteId ? { ...n, ...(data.note as Partial<InstructorNoteRow>) } : n));
      }
      setEditingNoteId(null);
      alert('✅ Anotação atualizada!');
    } catch (e: any) {
      const msg = typeof e?.detail === 'object' ? (e.detail?.message || String(e.detail)) : (e?.message || 'Erro');
      apiAlert('Erro ao editar anotação', msg);
    } finally {
      setEditingNoteSalvando(false);
    }
  }, [editingNoteTitulo, editingNoteCorpo]);

  const excluirAnotacao = useCallback(async (noteId: string) => {
    setDeletedNoteId(noteId);
    try {
      await apiFetch(`/admin/notes/${noteId}`, { method: 'DELETE' });
      setProntuarioNotes(prev => prev.filter(n => n.id !== noteId));
      alert('✅ Anotação excluída!');
    } catch (e: any) {
      const msg = typeof e?.detail === 'object' ? (e.detail?.message || String(e.detail)) : (e?.message || 'Erro');
      apiAlert('Erro ao excluir anotação', msg);
    } finally {
      setDeletedNoteId(null);
    }
  }, []);

  // ============================================================
  // FIM FASE 2 - Prontuário
  // ============================================================

  // ============================================================
  // PERSISTÊNCIA DE NAVEGAÇÃO (contra perda ao minimizar app)
  // - Carrega do sessionStorage logo após carregar professsor/alunos/cursos.
  // - Salva sempre que qualquer navegação muda.
  // - Limpa no logout.
  // ============================================================
  const navUserId = (teacherProfile?.id || teacherId) as (string | null | undefined);
  const navRestoredRef = useRef<boolean>(false);

  // Restaurar navegação APENAS quando listas e ids estiverem prontos.
  useEffect(() => {
    if (navRestoredRef.current) return;
    if (!navUserId) return;
    if (students.length === 0 && activeTab === 'alunos') return; // espera carregar alunos
    if (courses.length === 0 && activeTab === 'cursos') return;  // espera carregar cursos
    try {
      const saved = loadTeacherNav(navUserId);
      if (saved && typeof saved === 'object' && Object.keys(saved).length > 0) {
        if (saved.activeTab) setActiveTab(saved.activeTab);
        if (saved.viewMode) setViewMode(saved.viewMode);
        if (saved.studentLessonsSubTab) setStudentLessonsSubTab(saved.studentLessonsSubTab);
        if (typeof saved.isMobileDetailsView === 'boolean') setIsMobileDetailsView(saved.isMobileDetailsView);
        // selectedStudent / selectedCourse / selectedInstrument — só aplica se os
        // objetos existirem nas listas carregadas.
        if (saved.selectedStudentId && students.length > 0) {
          const s = students.find(x => x.id === saved.selectedStudentId) || null;
          if (s) {
            setSelectedStudent(s);
            if (saved.selectedStudentInstrument && (s.instruments || []).includes(saved.selectedStudentInstrument)) {
              setSelectedStudentInstrument(saved.selectedStudentInstrument);
            }
          }
        }
        if (saved.selectedCourseId && courses.length > 0) {
          const c = courses.find(x => x.id === saved.selectedCourseId) || null;
          if (c) setSelectedCourse(c);
        }
      }
    } catch (e) {
      console.warn("[persist] erro ao restaurar nav:", e);
    } finally {
      navRestoredRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navUserId, students.length, courses.length, activeTab]);

  // Salvar navegação sempre que qualquer coisa relevante mudar.
  useEffect(() => {
    if (!navRestoredRef.current || !navUserId) return;
    const next: TeacherNavState = {
      activeTab,
      viewMode,
      selectedStudentId: selectedStudent?.id || null,
      selectedCourseId: selectedCourse?.id || null,
      selectedStudentInstrument: selectedStudentInstrument || null,
      studentLessonsSubTab,
      isMobileDetailsView,
    };
    saveTeacherNav(navUserId, next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    navUserId,
    activeTab, viewMode,
    selectedStudent?.id, selectedCourse?.id,
    selectedStudentInstrument, studentLessonsSubTab, isMobileDetailsView
  ]);

  // ============================================================
  // PERSISTÊNCIA DE MODAIS E FORMULÁRIOS (contra remount)
  // - Carrega do sessionStorage após navegação e listas prontas.
  // - Salva sempre que qualquer estado modal/form muda.
  // - Limpa no logout (junto com nav).
  // ============================================================
  const modalRestoredRef = useRef<boolean>(false);

  useEffect(() => {
    if (modalRestoredRef.current) return;
    if (!navRestoredRef.current) return;
    if (!navUserId) return;
    if (students.length === 0) return;
    if (courses.length === 0) return;
    try {
      const saved = loadTeacherModals(navUserId);
      if (saved && typeof saved === 'object' && Object.keys(saved).length > 0) {
        if (saved.showAddModal) setShowAddModal(saved.showAddModal);
        if (saved.showEditStudentModal) setShowEditStudentModal(saved.showEditStudentModal);
        if (saved.showAddCourseModal) setShowAddCourseModal(saved.showAddCourseModal);
        if (saved.showEditCourseModal) setShowEditCourseModal(saved.showEditCourseModal);
        if (saved.showUploadModal) setShowUploadModal(saved.showUploadModal);
        if (saved.showAddModuleModal) setShowAddModuleModal(saved.showAddModuleModal);
        if (saved.showEditLessonModal) setShowEditLessonModal(saved.showEditLessonModal);
        if (saved.showStudentExerciseModal) setShowStudentExerciseModal(saved.showStudentExerciseModal);
        if (typeof saved.showChangePassword === 'boolean') setShowChangePassword(saved.showChangePassword);

        if (saved.editingStudentId && students.length > 0) {
          const s = students.find(x => x.id === saved.editingStudentId) || null;
          if (s) setEditingStudent(s);
        }
        if (saved.editingCourseId && courses.length > 0) {
          const c = courses.find(x => x.id === saved.editingCourseId) || null;
          if (c) setEditingCourse(c);
        }
        if (saved.editingLessonId) {
          const l = [...modules.flatMap(m => m.lessons || [])].find((x: any) => x.id === saved.editingLessonId) || null;
          if (l) setEditingLesson(l as any);
        }
        if (saved.selectedLessonForExerciseId) {
          const l = [...modules.flatMap(m => m.lessons || [])].find((x: any) => x.id === saved.selectedLessonForExerciseId) || null;
          if (l) setSelectedLessonForExercise(l as any);
        }
        if (saved.selectedCourseForModule) setSelectedCourseForModule(saved.selectedCourseForModule);

        if (typeof saved.fullName === 'string') setFullName(saved.fullName);
        if (typeof saved.username === 'string') setUsername(saved.username);
        if (typeof saved.password === 'string') setPassword(saved.password);
        if (Array.isArray(saved.selectedInstruments)) setSelectedInstruments(saved.selectedInstruments);
        if (typeof saved.phone === 'string') setPhone(saved.phone);
        if (typeof saved.showPassword === 'boolean') setShowPassword(saved.showPassword);

        if (typeof saved.editStudentName === 'string') setEditStudentName(saved.editStudentName);
        if (Array.isArray(saved.editSelectedInstruments)) setEditSelectedInstruments(saved.editSelectedInstruments);
        if (typeof saved.editStudentPhone === 'string') setEditStudentPhone(saved.editStudentPhone);

        if (typeof saved.courseName === 'string') setCourseName(saved.courseName);

        if (typeof saved.videoTitle === 'string') setVideoTitle(saved.videoTitle);
        if (typeof saved.videoDescription === 'string') setVideoDescription(saved.videoDescription);
        if (typeof saved.selectedModule === 'string') setSelectedModule(saved.selectedModule);
        if (typeof saved.uploadProgress === 'number') setUploadProgress(saved.uploadProgress);

        if (typeof saved.moduleTitle === 'string') setModuleTitle(saved.moduleTitle);
        if (typeof saved.moduleDescription === 'string') setModuleDescription(saved.moduleDescription);

        if (typeof saved.editLessonTitle === 'string') setEditLessonTitle(saved.editLessonTitle);
        if (typeof saved.editLessonDescription === 'string') setEditLessonDescription(saved.editLessonDescription);

        if (typeof saved.studentExerciseFeedback === 'string') setStudentExerciseFeedback(saved.studentExerciseFeedback);

        if (typeof saved.teacherName === 'string') setTeacherName(saved.teacherName);
        if (typeof saved.teacherInstruments === 'string') setTeacherInstruments(saved.teacherInstruments);
        if (typeof saved.currentPassword === 'string') setCurrentPassword(saved.currentPassword);
        if (typeof saved.newPassword === 'string') setNewPassword(saved.newPassword);
        if (typeof saved.confirmPassword === 'string') setConfirmPassword(saved.confirmPassword);
      }
    } catch (e) {
      console.warn("[persist] erro ao restaurar modais/formulários:", e);
    } finally {
      modalRestoredRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navUserId, navRestoredRef.current, students.length, courses.length, modules.length]);

  useEffect(() => {
    if (!modalRestoredRef.current || !navUserId) return;
    const next: TeacherModalState = {
      showAddModal,
      showEditStudentModal,
      showAddCourseModal,
      showEditCourseModal,
      showUploadModal,
      showAddModuleModal,
      showEditLessonModal,
      showStudentExerciseModal,
      showChangePassword,

      editingStudentId: editingStudent?.id || null,
      editingCourseId: editingCourse?.id || null,
      editingLessonId: editingLesson?.id || null,
      selectedLessonForExerciseId: selectedLessonForExercise?.id || null,
      selectedCourseForModule: typeof selectedCourseForModule !== 'undefined' ? selectedCourseForModule : null,

      fullName,
      username,
      password,
      selectedInstruments,
      phone,
      showPassword,

      editStudentName,
      editSelectedInstruments,
      editStudentPhone,

      courseName,

      videoTitle,
      videoDescription,
      selectedModule,
      uploadProgress,

      moduleTitle,
      moduleDescription,

      editLessonTitle,
      editLessonDescription,

      studentExerciseFeedback,

      teacherName,
      teacherInstruments,
      currentPassword,
      newPassword,
      confirmPassword,
    };
    saveTeacherModals(navUserId, next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    navUserId, modalRestoredRef.current,
    showAddModal, showEditStudentModal, showAddCourseModal, showEditCourseModal,
    showUploadModal, showAddModuleModal, showEditLessonModal, showStudentExerciseModal, showChangePassword,
    editingStudent?.id, editingCourse?.id, editingLesson?.id, selectedLessonForExercise?.id, selectedCourseForModule,
    fullName, username, password, selectedInstruments, phone, showPassword,
    editStudentName, editSelectedInstruments, editStudentPhone,
    courseName,
    videoTitle, videoDescription, selectedModule, uploadProgress,
    moduleTitle, moduleDescription,
    editLessonTitle, editLessonDescription,
    studentExerciseFeedback,
    teacherName, teacherInstruments, currentPassword, newPassword, confirmPassword,
  ]);

  useEffect(() => {
    fetchStudents();
    fetchCourses();
    fetchAllModules();
    fetchDashboardStats();
    
    // Get teacher's ID from auth and fetch profile
    const getTeacherIdAndProfile = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setTeacherId(user.id);
        // Fetch teacher profile
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single();
        
        if (profile) {
                          setTeacherProfile(profile);
                          setTeacherName(profile.full_name || "");
                          setTeacherInstruments(profile.instrument || "");
                          setTeacherAvatar(profile.avatar_url || "");
                        }
      }
    };
    getTeacherIdAndProfile();
    
    // Clean up on unmount
    return () => {
      if (messagesChannelRef.current) {
        supabase.removeChannel(messagesChannelRef.current);
      }
    };
  }, []);

  const fetchDashboardStats = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const tid = user?.id;

      // 1) Alunos ativos = qtd de alunos com pelo menos 1 aula UNLOCKED ou com exercicio enviado
      let activeCount = 0;
      try {
        const { data: accessRows, error: aErr } = await supabase
          .from('student_lessons')
          .select('student_id, is_locked');
        if (!aErr && accessRows) {
          const activeIds = new Set(
            accessRows.filter((r: any) => r.is_locked === false || r.is_completed === true || r.status === 'pending_review' || r.status === 'approved' || r.status === 'unlocked')
              .map((r: any) => r.student_id)
          );
          // Alunos que tem pelo menos 1 exercicio tambem contam como ativos
          const { data: exRows } = await supabase.from('exercises').select('student_id');
          (exRows || []).forEach((e: any) => activeIds.add(e.student_id));
          activeCount = activeIds.size;
        }
      } catch (e) { console.warn('Erro ativos:', e); }
      setActiveStudentsCount(activeCount);

      // 2) Treinos pendentes = exercises ainda sem aprovacao OU student_lessons.status = pending_review
      let pendingCount = 0;
      try {
        const { data: exRows, error: exErr } = await supabase
          .from('exercises')
          .select('id, student_id, created_at, status, video_url, thumbnail_url, lesson_id');
        if (!exErr && exRows) {
          // Considera pendente: sem status 'approved' explicitamente (ou null/undefined/pending)
          pendingCount = exRows.filter((e: any) => {
            const s = String(e.status || '').toLowerCase();
            return s !== 'approved' && s !== 'rejected';
          }).length;
        }
      } catch (e) { console.warn('Erro exercicios pendentes:', e); }
      setPendingExercisesCount(pendingCount);

      // 3) Ultimas mensagens (3 alunos com ultima msg recente enviada/recebida)
      try {
        if (!tid) return;
        const { data: allMsgs, error: mErr } = await supabase
          .from('chat_messages')
          .select('sender_id, receiver_id, content, created_at, type')
          .or(`sender_id.eq.${tid},receiver_id.eq.${tid}`)
          .order('created_at', { ascending: false })
          .limit(200);

        if (!mErr && allMsgs && allMsgs.length > 0) {
          type ChatMsg = { sender_id?: string; receiver_id?: string; content?: any; created_at?: any; type?: string };
          const byStudent = new Map<string, ChatMsg>();
          for (const rawMsg of allMsgs) {
            const msg = rawMsg as ChatMsg;
            const otherId: string = String(msg.sender_id === tid ? (msg.receiver_id ?? '') : (msg.sender_id ?? ''));
            if (!otherId) continue;
            if (otherId === tid) continue;
            if (!byStudent.has(otherId)) {
              byStudent.set(otherId, msg);
            }
          }
          const lastArr = Array.from(byStudent.entries())
            .sort((a, b) => new Date(b[1].created_at).getTime() - new Date(a[1].created_at).getTime())
            .slice(0, 3);

          const ids = lastArr.map(([sid]) => sid);
          type ProfileRow = { id?: string; full_name?: string; avatar_url?: string | null };
          let profiles: ProfileRow[] = [];
          if (ids.length > 0) {
            const { data: pRows } = await supabase
              .from('profiles')
              .select('id, full_name, avatar_url')
              .in('id', ids);
            profiles = (pRows || []) as ProfileRow[];
          }

          const result = lastArr.map(([sid, msg]) => {
            const p = profiles.find((x) => String(x.id) === sid);
            let preview = String(msg.content || '');
            if (msg.type && msg.type !== 'text') preview = '📎 Arquivo de mídia';
            if (preview.length > 52) preview = preview.slice(0, 52) + '...';
            const dt = new Date(msg.created_at);
            const agora = new Date();
            let timeStr = dt.toLocaleDateString('pt-BR');
            const diffMs = Math.abs(agora.getTime() - dt.getTime());
            const diffMin = Math.floor(diffMs / 60000);
            if (diffMin < 1) timeStr = 'Agora';
            else if (diffMin < 60) timeStr = `${diffMin} min atrás`;
            else if (diffMin < 60 * 24) timeStr = `${Math.floor(diffMin / 60)} h atrás`;
            else if (diffMin < 60 * 24 * 2) timeStr = 'Ontem';
            return {
              student_id: sid,
              student_name: p?.full_name || 'Aluno',
              avatar_url: p?.avatar_url || null,
              last_time: timeStr,
              message_preview: preview
            };
          });
          setLastStudentMessages(result);
        }
      } catch (e) {
        console.warn('Erro ultimas msgs:', e);
      }
    } catch (error) {
      console.error('fetchDashboardStats geral:', error);
    }
  };

  const fetchAllModules = async () => {
    try {
      const { data, error } = await supabase
        .from('modules')
        .select('*')
        .order('order', { ascending: true });
      
      if (error) throw error;
      
      setAllModules((data || []).map((m: any) => ({ 
        id: m.id, 
        title: m.title, 
        description: m.description, 
        instrument_id: m.instrument_id, 
        order: m.order, 
        lessons: [] 
      })));
    } catch (error: any) {
      if (error.name === 'AbortError' || error.message?.includes('Lock broken')) {
        return;
      }
      console.error('Error fetching all modules:', error);
    }
  };

  const fetchCourses = async () => {
    try {
      const { data, error } = await supabase
        .from('instruments')
        .select('*')
        .order('created_at', { ascending: true });
      
      if (error) throw error;
      
      console.log('fetchCourses data:', data);
      setCourses(data || []);
    } catch (error: any) {
      if (error.name === 'AbortError' || error.message?.includes('Lock broken')) {
        return;
      }
      console.error('Error fetching courses:', error);
    }
  };

  const fetchCourseVideos = async (courseId: string) => {
    // Use real data from courseModules
    const videos: CourseVideo[] = [];
    courseModules.forEach(module => {
      (module.lessons || []).forEach(lesson => {
        videos.push({
          id: lesson.id,
          title: lesson.title,
          module: module.title,
          thumbnail: 'https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=400', // Placeholder thumbnail
          views: 0,
          exercises_count: 0
        });
      });
    });
    setCourseVideos(videos);
  };

  useEffect(() => {
    console.log('useEffect selectedCourse changed:', selectedCourse);
    if (selectedCourse) {
      fetchCourseVideos(selectedCourse.id);
      fetchCourseModules(selectedCourse.id);
    }
  }, [selectedCourse]);

  const fetchCourseModules = async (courseId: string) => {
    try {
      const { data, error } = await supabase
        .from('modules')
        .select('*, lessons(*)')
        .eq('instrument_id', courseId)
        .order('order', { ascending: true });
      
      if (error) throw error;
      
      console.log('fetchCourseModules data:', data);
      
      setCourseModules((data || []).map((m: any) => ({ 
        id: m.id, 
        title: m.title, 
        description: m.description, 
        instrument_id: m.instrument_id, 
        order: m.order, 
        lessons: m.lessons || [] 
      })));
    } catch (error) {
      console.error('Error fetching modules:', error);
    }
  };

  useEffect(() => {
    console.log("selectedStudent changed:", selectedStudent, "teacherId:", teacherId);
    if (selectedStudent && teacherId) {
      const studentUserId = selectedStudent.id;
      console.log("Calling fetchMessages for student:", studentUserId);
      fetchMessages(studentUserId);
      
      // Set default instrument if not set
      if (!selectedStudentInstrument || !selectedStudent.instruments.includes(selectedStudentInstrument)) {
        setSelectedStudentInstrument(selectedStudent.instruments[0]);
      }
      
      // Find the course corresponding to the student's selected instrument
      const courseToSelect = courses.find(
        (course) => (course?.name || '').toLowerCase() === (selectedStudentInstrument || '').toLowerCase()
      );
      if (courseToSelect) {
        setSelectedCourse(courseToSelect);
      }
      
      // Clean up previous channel if it exists
      if (messagesChannelRef.current) {
        supabase.removeChannel(messagesChannelRef.current);
      }
      
      // Subscribe to real-time messages
      const channel = supabase
        .channel(`chat:${studentUserId}`)
        .on('postgres_changes', { 
          event: 'INSERT', 
          schema: 'public', 
          table: 'chat_messages'
        }, payload => {
          const newMsg = payload.new as Message;
          // Only add message if it's part of the conversation between teacher and student
          if (
            (newMsg.sender_id === teacherId && newMsg.receiver_id === studentUserId) ||
            (newMsg.sender_id === studentUserId && newMsg.receiver_id === teacherId)
          ) {
            setMessages(prev => [...prev, newMsg]);
          }
        })
        .subscribe();

      messagesChannelRef.current = channel;

      return () => {
        if (messagesChannelRef.current) {
          supabase.removeChannel(messagesChannelRef.current);
          messagesChannelRef.current = null;
        }
      };
    }
  }, [selectedStudent, courses, teacherId, selectedStudentInstrument]);

  // Fetch lessons when selectedStudentInstrument changes + Realtime sync
  useEffect(() => {
    let cancelled = false;
    if (selectedStudent && selectedStudentInstrument && teacherId) {
      lastModulesJsonRef.current = '';
      fetchStudentLessons(selectedStudent.id, selectedStudentInstrument, { fromRemoteEvent: false });
      const courseToSelect = courses.find(
        (course) => (course?.name || '').toLowerCase() === (selectedStudentInstrument || '').toLowerCase()
      );
      if (courseToSelect) {
        setSelectedCourse(courseToSelect);
      }
    }

    let cleanupLessons: RealtimeCleanupFn = () => {};
    let cleanupExercises: RealtimeCleanupFn = () => {};
    let fallbackInterval: number | null = null;

    if (selectedStudent?.id) {
      const extractLessonId = (payload: any): string | undefined => {
        try {
          const newRec = (payload && (payload.new || payload.record)) || null;
          const oldRec = (payload && (payload.old || payload.previous)) || null;
          return (newRec && String(newRec.lesson_id || '')) || (oldRec && String(oldRec.lesson_id || '')) || undefined;
        } catch {
          return undefined;
        }
      };

      const refresh = (payload?: any, source: 'realtime' | 'interval' = 'interval') => {
        if (cancelled || !selectedStudent?.id) return;
        fetchStudentLessons(
          selectedStudent.id,
          selectedStudentInstrument ?? undefined,
          source === 'realtime'
            ? { fromRemoteEvent: true, payloadLessonId: extractLessonId(payload) }
            : { fromRemoteEvent: false }
        );
      };

      try {
        cleanupLessons = subscribeStudentLessons(
          selectedStudent.id,
          (payload) => refresh(payload, 'realtime')
        );
      } catch (e) {
        console.warn('[TeacherDashboard] subscribe student_lessons erro:', e);
      }
      try {
        cleanupExercises = subscribeStudentExercises(
          selectedStudent.id,
          (payload) => refresh(payload, 'realtime')
        );
      } catch (e) {
        console.warn('[TeacherDashboard] subscribe exercises erro:', e);
      }
      fallbackInterval = window.setInterval(() => refresh(undefined, 'interval'), 30000);
    }

    return () => {
      cancelled = true;
      if (fallbackInterval != null) window.clearInterval(fallbackInterval);
      cleanupLessons();
      cleanupExercises();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudentInstrument, selectedStudent, teacherId, courses]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    console.log("Auto-scrolling to bottom, scrollRef:", scrollRef.current);
    if (scrollRef.current) {
      scrollRef.current.scrollTo(0, scrollRef.current.scrollHeight);
    }
  }, [messages]);

  // Helper: Extrai URLs de video do conteudo de texto
  const extractVideoUrlsFromText = (text: string): string[] => {
    if (!text) return [];
    const urlRegex = /https?:\/\/[^\s<>"'`]+/g;
    const matches = text.match(urlRegex) || [];
    return matches.filter(url => {
      const lower = url.toLowerCase();
      // Extensoes de video + provedores conhecidos
      if (/\.(mp4|webm|mov|avi|mkv|m4v|ogg|ogv)(\?|$)/i.test(url)) return true;
      if (lower.includes('r2.dev')) return true;
      if (lower.includes('cloudflare')) return true;
      return false;
    });
  };

  // Helper: Renderiza texto preservando quebras de linha e removendo a URL duplicada (ja sera exibida como player)
  const renderTextContentWithVideo = (content: string) => {
    const videoUrls = extractVideoUrlsFromText(content);
    if (videoUrls.length === 0) {
      return <p className="text-sm leading-relaxed whitespace-pre-wrap">{content}</p>;
    }
    // Remove as URLs de video do texto para nao duplicar
    let displayText = content;
    videoUrls.forEach(url => {
      displayText = displayText.replace(url, '');
    });
    // Limpa espacos extras e quebras repetidas
    displayText = displayText.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    
    return (
      <div className="flex flex-col gap-2 min-w-[14rem]">
        {displayText && (
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{displayText}</p>
        )}
        {videoUrls.map((url, idx) => (
          <video
            key={`${url}-${idx}`}
            src={url}
            controls
            preload="metadata"
            className="w-[320px] max-w-full h-auto max-h-56 rounded-lg bg-black/30 mt-1.5 border border-white/5 object-contain"
            playsInline
          />
        ))}
      </div>
    );
  };

  const fetchStudents = async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'student');
    
    if (data) {
      // Mocking unread and progress for now, will integrate later
      const studentsWithData = data.map(s => ({
        ...s,
        instruments: s.instruments || ((s.instrument || '') ? [s.instrument] : ['Guitarra']),
        unread_count: Math.floor(Math.random() * 5),
        progress: Math.floor(Math.random() * 100)
      }));
      setStudents(studentsWithData);
    }
  };

  const fetchMessages = async (studentUserId: string) => { 
    if (!teacherId || !studentUserId) return; 
 
    const studentAuthId = studentUserId; 
 
    // Busca todas as mensagens trocadas estritamente entre este professor e este aluno 
    const { data, error } = await supabase 
      .from('chat_messages') 
      .select('*') 
      .or(`and(sender_id.eq.${teacherId},receiver_id.eq.${studentAuthId}),and(sender_id.eq.${studentAuthId},receiver_id.eq.${teacherId})`) 
      .order('created_at', { ascending: true }); 
 
    if (error) { 
      console.error('Erro ao buscar mensagens do professor:', error); 
    } else if (data) { 
      setMessages(data); 
    } 
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim() || !selectedStudent) return;
    
    // Primeiro, vamos pegar o ID do usuário autenticado (professor)
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Validate that sender_id and receiver_id are valid
    if (!user.id || !selectedStudent.id) {
      alert("IDs de usuário inválidos!");
      return;
    }

    try {
      // Create a temporary local message for optimistic update
      const tempId = `temp_${Date.now()}`;
      const tempMessage = {
        id: tempId,
        sender_id: user.id,
        receiver_id: selectedStudent.id,
        content: chatInput.trim(),
        type: 'text' as const,
        created_at: new Date().toISOString()
      } as any;

      // Optimistic update: add to local state immediately
      setMessages(prev => [...prev, tempMessage]);
      
      // Clear input right away
      const inputValue = chatInput;
      setChatInput("");

      const messageData = {
        sender_id: user.id,
        receiver_id: selectedStudent.id,
        content: inputValue.trim(),
        type: 'text' as const
      };

      const { error } = await supabase
        .from('chat_messages')
        .insert(messageData);

      if (error) {
        // Rollback optimistic update on error
        setMessages(prev => prev.filter(m => m.id !== tempId));
        throw error;
      }
    } catch (err) {
      console.error("Erro ao enviar mensagem:", err);
      alert("Erro ao enviar mensagem: " + (err as Error).message);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      await apiFetch('/admin/delete-message', {
        method: 'DELETE',
        body: JSON.stringify({ message_id: messageId })
      }, { prefix: 'Não foi possível excluir a mensagem', jsonBody: true, bearer: true });
      setMessages(prev => prev.filter(m => m.id !== messageId));
    } catch (err) {
      console.error('Erro ao excluir mensagem:', err);
      apiAlert('Não foi possível excluir a mensagem', err);
    } finally {
      setOpenMessageMenuId(null);
    }
  };

  const handleClearChat = async () => {
    if (!teacherId || !selectedStudent) return;
    if (!window.confirm('Deseja apagar TODO o histórico de chat com este aluno? Esta ação é irreversível.')) return;
    setClearingChat(true);
    try {
      await apiFetch('/admin/clear-chat', {
        method: 'DELETE',
        body: JSON.stringify({ teacher_id: teacherId, student_id: selectedStudent.id })
      }, { prefix: 'Não foi possível limpar o chat', jsonBody: true, bearer: true });
      setMessages([]);
    } catch (err) {
      console.error('Erro ao limpar chat:', err);
      apiAlert('Não foi possível limpar o chat', err);
    } finally {
      setClearingChat(false);
    }
  };

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !selectedStudent) return;

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const formData = new FormData();
    formData.append('sender_id', user.id);
    formData.append('receiver_id', selectedStudent.id);
    formData.append('file', file);

    try {
      const response = await apiFetch('/upload-chat-file', {
        method: 'POST',
        body: formData
      }, { prefix: 'Não foi possível enviar o arquivo no chat', jsonBody: false, bearer: true });

      const result = await response.json();
      
      let messageType: 'audio' | 'video' | 'text' = 'text';
      if (file.type.startsWith('video/')) {
        messageType = 'video';
      } else if (file.type.startsWith('audio/')) {
        messageType = 'audio';
      }

      await supabase.from('chat_messages').insert({
        sender_id: user.id,
        receiver_id: selectedStudent.id,
        content: result.file_url,
        type: messageType,
        file_name: result.file_name,
        media_url: result.file_url
      });
    } catch (err) {
      console.error('Erro ao enviar arquivo:', err);
      apiAlert('Não foi possível enviar o arquivo no chat', err);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const pickMimeType = (): string | undefined => {
        const candidates = [
          'audio/mp4',
          'audio/mp4;codecs=mp4a.40.2',
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/ogg;codecs=opus',
        ];
        if (typeof (window as any).MediaRecorder === 'undefined') return undefined;
        for (const t of candidates) {
          try {
            if (MediaRecorder.isTypeSupported(t)) return t;
          } catch { /* noop */ }
        }
        return undefined;
      };

      const mimeType = pickMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const negotiatedType: string = mimeType || (recorder as any).mimeType || 'audio/webm';

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunks.push(e.data);
        }
      };

      recorder.onstop = async () => {
        const audioBlob = new Blob(chunks, { type: negotiatedType });
        await sendAudioMessage(audioBlob, negotiatedType);
      };

      setMediaRecorder(recorder);
      setAudioChunks(chunks);
      recorder.start();
      setIsRecording(true);
    } catch (err: any) {
      console.error('Erro ao iniciar gravação:', err);
      const name = err?.name || '';
      const msg = err?.message || String(err || '');
      if (name === 'NotAllowedError' || /permission|denied|permitir|acesso|microfone/i.test(msg)) {
        alert('Permissão de microfone negada. Por favor, habilite o microfone nas configurações do navegador para gravar áudios.');
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError' || /device|microfone|notfound/i.test(msg)) {
        alert('Microfone não encontrado no dispositivo. Verifique se ele está conectado e permitido.');
      } else if (name === 'NotReadableError' || /locked|busy|em uso/i.test(msg)) {
        alert('Microfone está em uso por outro app. Feche outros apps que estejam usando o microfone e tente novamente.');
      } else {
        alert(`Não foi possível iniciar a gravação: ${msg || name || 'erro desconhecido'}`);
      }
    }
  };

  const stopRecording = () => {
    if (mediaRecorder && isRecording) {
      mediaRecorder.stop();
      setIsRecording(false);
      try {
        mediaRecorder.stream.getTracks().forEach(track => track.stop());
      } catch { /* noop */ }
    }
  };

  const sendAudioMessage = async (audioBlob: Blob, negotiatedType?: string) => {
    if (!selectedStudent) return;

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const safeExt = ((negotiatedType || audioBlob.type || '').toLowerCase().includes('mp4') || (negotiatedType || '').toLowerCase().includes('aac')) ? 'm4a'
      : (((negotiatedType || audioBlob.type || '').toLowerCase().includes('ogg')) ? 'ogg' : 'webm');
    const fileName = `audio_gravado.${safeExt}`;
    const formData = new FormData();
    formData.append('sender_id', user.id);
    formData.append('receiver_id', selectedStudent.id);
    formData.append('audio', audioBlob, fileName);

    try {
      const response = await apiFetch('/upload-audio', {
        method: 'POST',
        body: formData
      }, { prefix: 'Não foi possível enviar o áudio', jsonBody: false, bearer: true });

      const result = await response.json();

      await supabase.from('chat_messages').insert({
        sender_id: user.id,
        receiver_id: selectedStudent.id,
        content: result.audio_url,
        type: 'audio',
        file_name: 'Áudio gravado',
        media_url: result.audio_url
      });
    } catch (err) {
      console.error('Erro ao enviar áudio:', err);
      apiAlert('Não foi possível enviar o áudio', err);
    }
  };

  const LOCAL_COOLDOWN_MS = 1300;

  const markLocalMutation = (studentId: string, lessonId?: string) => {
    localMutationAtRef.current = Date.now();
    if (lessonId) {
      pendingLessonKeysRef.current.add(`${studentId}:${lessonId}`);
    }
  };

  const shouldSkipRemoteRefresh = (studentId: string, payloadLessonId?: string): boolean => {
    const now = Date.now();
    if (now - localMutationAtRef.current < LOCAL_COOLDOWN_MS) {
      if (payloadLessonId && pendingLessonKeysRef.current.has(`${studentId}:${payloadLessonId}`)) {
        return true;
      }
      if (!payloadLessonId) return true;
    }
    return false;
  };

  const clearPendingLocalMarks = () => {
    const now = Date.now();
    if (now - localMutationAtRef.current >= LOCAL_COOLDOWN_MS) {
      pendingLessonKeysRef.current.clear();
    }
  };

  const fetchStudentLessons = async (studentId: string, studentInstrumentName?: string, opts?: { skipIfFresh?: boolean; fromRemoteEvent?: boolean; payloadLessonId?: string }) => {
    if (opts?.fromRemoteEvent) {
      clearPendingLocalMarks();
      if (shouldSkipRemoteRefresh(studentId, opts?.payloadLessonId)) {
        console.log('[TeacherDashboard] Skipping realtime refresh due to local mutation cooldown.');
        return;
      }
    }
    // Encontra o curso (instrumento) correspondente ao instrumento do aluno
    const studentCourse = courses.find(c => c.name.toLowerCase() === studentInstrumentName?.toLowerCase());
    
    // Busca apenas os módulos do instrumento do aluno
    let modulesQuery = supabase.from('modules').select('*, lessons(*)');
    if (studentCourse) {
      modulesQuery = modulesQuery.eq('instrument_id', studentCourse.id);
    }
    
    const { data: modulesData } = await modulesQuery;
    
    const { data: accessData } = await supabase
      .from('student_lessons')
      .select('*')
      .eq('student_id', studentId);

    const { data: exercisesData } = await supabase
      .from('exercises')
      .select('*')
      .eq('student_id', studentId);

    if (modulesData) {
      const formattedModules = modulesData.map(mod => ({
        id: mod.id,
        title: mod.title,
        description: mod.description,
        instrument_id: mod.instrument_id,
        order: mod.order,
        lessons: (mod.lessons || []).map((lesson: any) => {
          const access = (accessData || []).find(a => a.lesson_id === lesson.id) as StudentLessonRow | undefined;
          const exercise = (exercisesData || []).find(e => e.lesson_id === lesson.id) as ExerciseRow | undefined;

          let status = resolveLessonStatus({ access, exercise });

          // Blindagem extra: se o banco tem is_locked boolean explícito e coluna status nula/ausente,
          // força compatibilidade: is_locked=True → locked (mesmo que por algum bug o resolver volte outra coisa).
          if (access && (access.status === undefined || access.status === null || String(access.status).trim() === '')) {
            if (access.is_completed === true) status = 'approved';
            else if (typeof access.is_locked === 'boolean') status = access.is_locked ? 'locked' : 'unlocked';
          }

          return {
            id: lesson.id,
            title: lesson.title,
            is_locked: status === 'locked',
            is_completed: status === 'approved',
            status,
            video_url: lesson.video_url,
            description: lesson.description,
            exercise_video_url: exercise?.video_url ?? null,
            exercise_thumbnail_url: exercise?.thumbnail_url ?? null,
            exercise_id: exercise?.id ?? null,
            has_exercise: !!exercise
          };
        })
      }));
      try {
        const json = JSON.stringify(formattedModules);
        if (lastModulesJsonRef.current && lastModulesJsonRef.current === json) {
          // Skip set state to avoid render loops / switch flicker
          return;
        }
        lastModulesJsonRef.current = json;
      } catch (e) {}
      setModules(formattedModules);
      if (formattedModules.length > 0) setOpenModules(prev => (prev.length === 0 ? [formattedModules[0].id] : prev));
    }
  };

  const toggleLessonLock = async (lessonId: string, currentLocked: boolean) => {
    if (!selectedStudent) return;
    markLocalMutation(selectedStudent.id, lessonId);
    try {
      const response = await apiFetch('/admin/toggle-lesson-lock', {
        method: 'POST',
        body: JSON.stringify({
          student_id: selectedStudent.id,
          lesson_id: lessonId,
          unlocked: currentLocked
        })
      }, { prefix: 'Não foi possível liberar/bloquear a aula', jsonBody: true, bearer: true });
      if (response.ok) {
        const newStatus = currentLocked ? 'unlocked' : 'locked';
        setModules(prev => prev.map(mod => ({
          ...mod,
          lessons: (mod.lessons || []).map(l => l.id === lessonId ? { ...l, is_locked: !currentLocked, is_completed: false, status: newStatus } : l)
        })));
      } else {
        localMutationAtRef.current = 0;
        pendingLessonKeysRef.current.delete(`${selectedStudent.id}:${lessonId}`);
      }
    } catch (error) {
      localMutationAtRef.current = 0;
      pendingLessonKeysRef.current.delete(`${selectedStudent.id}:${lessonId}`);
      console.error('Erro ao alterar estado da aula:', error);
      apiAlert('Não foi possível liberar/bloquear a aula', error);
    }
  };

  const approveLesson = async (lesson: Lesson) => {
    if (!selectedStudent) return;
    markLocalMutation(selectedStudent.id, lesson.id);
    setApprovingLesson(true);
    try {
      const response = await apiFetch('/admin/approve-lesson', {
        method: 'POST',
        body: JSON.stringify({
          student_id: selectedStudent.id,
          lesson_id: lesson.id
        })
      }, { prefix: 'Não foi possível aprovar a aula', jsonBody: true, bearer: true });

      if (response.ok) {
        setModules(prev => prev.map(mod => ({
          ...mod,
          lessons: (mod.lessons || []).map(l => l.id === lesson.id ? { ...l, is_locked: false, is_completed: true, status: 'approved' } : l)
        })));
        if (selectedLessonForExercise?.id === lesson.id) {
          setSelectedLessonForExercise(prev => prev ? { ...prev, is_locked: false, is_completed: true, status: 'approved' } : null);
        }
      } else {
        localMutationAtRef.current = 0;
        pendingLessonKeysRef.current.delete(`${selectedStudent.id}:${lesson.id}`);
      }
    } catch (err) {
      localMutationAtRef.current = 0;
      pendingLessonKeysRef.current.delete(`${selectedStudent.id}:${lesson.id}`);
      console.error('Erro ao aprovar aula:', err);
      apiAlert('Não foi possível aprovar a aula', err);
    } finally {
      setApprovingLesson(false);
    }
  };

  const sendLessonFeedback = async (lesson: Lesson) => {
    if (!selectedStudent || !teacherId) return;
    const text = studentExerciseFeedback.trim();
    if (!text) {
      alert('Digite um comentario para o feedback');
      return;
    }
    const parentModule = modules.find(mod => (mod.lessons || []).some(l => l.id === lesson.id));
    
    setSendingFeedback(true);
    try {
      const response = await apiFetch('/admin/send-lesson-feedback', {
        method: 'POST',
        body: JSON.stringify({
          teacher_id: teacherId,
          student_id: selectedStudent.id,
          lesson_id: lesson.id,
          lesson_title: lesson.title,
          module_title: parentModule?.title || null,
          exercise_video_url: lesson.exercise_video_url,
          feedback_text: text
        })
      }, { prefix: 'Não foi possível enviar o feedback', jsonBody: true, bearer: true });

      if (response.ok) {
        setStudentExerciseFeedback("");
        setShowStudentExerciseModal(false);
        if (exerciseTeacherVideoRef.current) { try { exerciseTeacherVideoRef.current.pause(); } catch (e) {} }
        setSelectedLessonForExercise(null);
        setViewMode('chat');
        await fetchMessages(selectedStudent.id);
        setTimeout(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
          }
        }, 150);
      }
    } catch (err) {
      console.error('Erro ao enviar feedback:', err);
      apiAlert('Não foi possível enviar o feedback', err);
    } finally {
      setSendingFeedback(false);
    }
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (!confirm('Tem certeza que deseja excluir este aluno? Esta ação não pode ser desfeita.')) {
      return;
    }

    try {
      await apiFetch(`/admin/students/${studentId}`, {
        method: 'DELETE',
      }, { prefix: 'Não foi possível excluir o aluno', bearer: true });

      fetchStudents();
      if (selectedStudent?.id === studentId) {
        setSelectedStudent(null);
      }
    } catch (err) {
      console.error('Erro ao excluir aluno:', err);
      apiAlert('Não foi possível excluir o aluno', err);
    }
  };

  const handleEditStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;

    try {
      await apiFetch(`/admin/students/${editingStudent.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          full_name: editStudentName,
          instruments: editSelectedInstruments,
          phone: editStudentPhone || null,
        }),
      }, { prefix: 'Não foi possível editar o aluno', jsonBody: true, bearer: true });

      setShowEditStudentModal(false);
      setEditingStudent(null);
      setEditStudentName("");
      setEditSelectedInstruments([]);
      setEditStudentPhone("");
      fetchStudents();
    } catch (err) {
      console.error('Erro ao editar aluno:', err);
      apiAlert('Não foi possível editar o aluno', err);
    }
  };

  const handleLogout = async () => {
    try { clearTeacherNav(navUserId || teacherId); } catch {}
    try { clearTeacherModals(navUserId || teacherId); } catch {}
    await supabase.auth.signOut();
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await apiFetch('/admin/create-student', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fullName,
          username: username.trim().toLowerCase(),
          password: password,
          instruments: selectedInstruments,
          phone: phone || null
        })
      }, { prefix: 'Não foi possível cadastrar o aluno', jsonBody: true, bearer: true, throwOnError: false });

      if (response.ok) {
        setShowAddModal(false);
        setFullName("");
        setUsername("");
        setPassword("");
        setPhone("");
        setSelectedInstruments([]);
        fetchStudents();
      } else if (response.status === 409) {
        try {
          const data = await response.json();
          alert(data?.detail || 'Este e-mail já está cadastrado.');
        } catch {
          alert('Este e-mail ou usuário já está cadastrado.');
        }
      } else {
        try {
          const data = await response.json();
          alert(data?.detail || `Erro ao criar aluno (HTTP ${response.status}).`);
        } catch {
          alert(`Erro ao criar aluno (HTTP ${response.status}).`);
        }
      }
    } catch (err) {
      console.error(err);
      apiAlert('Não foi possível cadastrar o aluno', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    console.log('Iniciando criacao do instrumento...', courseName);
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('instruments')
        .insert([{ name: courseName }])
        .select();
      
      if (error) throw error;
      
      console.log('Curso criado com sucesso:', data);
      setShowAddCourseModal(false);
      setCourseName("");
      fetchCourses();
    } catch (err: any) {
      console.error('Erro ao criar curso:', err);
      alert('Erro ao criar curso: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEditCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCourse) return;
    console.log('Iniciando edição do curso...', courseName);
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('instruments')
        .update({ name: courseName })
        .eq('id', editingCourse.id)
        .select();
      
      if (error) throw error;
      
      console.log('Curso editado com sucesso:', data);
      setShowEditCourseModal(false);
      setCourseName("");
      setEditingCourse(null);
      fetchCourses();
    } catch (err: any) {
      console.error('Erro ao editar curso:', err);
      alert('Erro ao editar curso: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    if (!confirm('Tem certeza que deseja apagar este curso?')) return;
    console.log('Iniciando exclusão do curso...', courseId);
    try {
      const { error } = await supabase
        .from('instruments')
        .delete()
        .eq('id', courseId);
      
      if (error) throw error;
      
      console.log('Curso excluído com sucesso');
      fetchCourses();
      if (selectedCourse?.id === courseId) {
        setSelectedCourse(null);
      }
    } catch (err: any) {
      console.error('Erro ao excluir curso:', err);
      alert('Erro ao excluir curso: ' + err.message);
    }
  };

  const handleAddModule = async (e: React.FormEvent) => {
  e.preventDefault();
  
  // Tenta pegar o ID do curso selecionado no estado global, do seletor do modal ou de uma variável de suporte
  const targetCourseId = 
    selectedCourse?.id || 
    (typeof selectedCourseForModule !== 'undefined' ? selectedCourseForModule : null) || 
    (window as any).selectedCourseForModuleId;

  console.log('handleAddModule called!', { selectedCourse, selectedCourseForModule, targetCourseId, moduleTitle, moduleDescription });

  if (!targetCourseId) {
    console.error('Nenhum curso selecionado!');
    alert('Por favor, selecione um curso na lista lateral ou no campo de seleção antes de adicionar um módulo!');
    return;
  }

  console.log('Iniciando criação do módulo...', targetCourseId, moduleTitle);
  setLoading(true);
  try {
    // 1. Busca a maior ordem atual para este instrumento
    const { data: existingModules, error: fetchError } = await supabase
      .from('modules')
      .select('order')
      .eq('instrument_id', targetCourseId)
      .order('order', { ascending: false })
      .limit(1);
      
    if (fetchError) throw fetchError;
    
    const nextOrder = existingModules && existingModules.length > 0 ? (existingModules[0].order || 0) + 1 : 1;
    
    // 2. Insere o novo módulo no Supabase
    const { data, error } = await supabase
      .from('modules')
      .insert([{ 
        instrument_id: targetCourseId, 
        title: moduleTitle, 
        description: moduleDescription,
        order: nextOrder
      }])
      .select();
      
    if (error) throw error;
    
    console.log('Módulo criado com sucesso:', data);
    alert('Módulo criado com sucesso!');
    
    setShowAddModuleModal(false);
    setModuleTitle("");
    setModuleDescription("");
    if (typeof setSelectedCourseForModule === 'function') {
      setSelectedCourseForModule(null);
    }
    
    // Atualiza a lista de módulos do curso correspondente e todos os módulos
    fetchCourseModules(targetCourseId);
    fetchAllModules();
  } catch (err: any) {
    console.error('Erro ao criar módulo:', err);
    alert('Erro ao criar módulo: ' + err.message);
  } finally {
    setLoading(false);
  }
};

  const handleDeleteLesson = async (lesson: Lesson) => {
    if (!window.confirm(`Tem certeza que deseja excluir a aula "${lesson.title}"?`)) {
      return;
    }

    setDeletingLesson(true);
    try {
      await apiFetch(`/lessons/${lesson.id}`, {
        method: 'DELETE'
      }, { prefix: 'Não foi possível excluir a aula', bearer: true });

      console.log('Aula excluída com sucesso');
      if (selectedCourse) {
        await fetchCourseModules(selectedCourse.id);
        fetchCourseVideos(selectedCourse.id);
      }
    } catch (err) {
      console.error('Erro ao excluir aula:', err);
      apiAlert('Não foi possível excluir a aula', err);
    } finally {
      setDeletingLesson(false);
    }
  };

  const handleOpenEditLesson = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setEditLessonTitle(lesson.title);
    setEditLessonDescription(lesson.description || "");
    setShowEditLessonModal(true);
  };

  const handleEditLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLesson) return;

    setDeletingLesson(true);
    try {
      await apiFetch(`/lessons/${editingLesson.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: editLessonTitle,
          description: editLessonDescription
        })
      }, { prefix: 'Não foi possível atualizar a aula', jsonBody: true, bearer: true });

      console.log('Aula atualizada com sucesso');
      setShowEditLessonModal(false);
      setEditingLesson(null);
      setEditLessonTitle("");
      setEditLessonDescription("");
      if (selectedCourse) {
        await fetchCourseModules(selectedCourse.id);
        fetchCourseVideos(selectedCourse.id);
      }
    } catch (err) {
      console.error('Erro ao atualizar aula:', err);
      apiAlert('Não foi possível atualizar a aula', err);
    } finally {
      setDeletingLesson(false);
    }
  };

  const handleUploadVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModule || !selectedVideoFile) return;

    console.log('Iniciando upload do vídeo...', videoTitle);
    console.log('selectedModule:', selectedModule);
    setUploading(true);
    setUploadProgress(0);

    const uploadUrl = `${API_BASE_URL}/upload-lesson-video`;
    const formData = new FormData();
    formData.append('module_id', selectedModule);
    formData.append('title', videoTitle);
    formData.append('description', videoDescription);
    formData.append('video', selectedVideoFile);

    const token = await getApiBearerToken();

    console.log('Iniciando XHR para o backend...', uploadUrl);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);
    xhr.withCredentials = true;
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    
    let phase2Interval: any = null;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const percentCompleted = Math.round((event.loaded / event.total) * 85);
        setUploadProgress(percentCompleted);
        console.log(`Progresso do upload (Fase 1): ${percentCompleted}%`);
      }
    };

    xhr.upload.onloadend = () => {
      console.log('Upload para o servidor concluído. Iniciando Fase 2...');
      let currentProgress = 85;
      phase2Interval = setInterval(() => {
        if (currentProgress < 99) {
          currentProgress += 1;
          setUploadProgress(currentProgress);
          console.log(`Processando no servidor (Fase 2): ${currentProgress}%`);
        }
      }, 300);
    };

    const extractXhrDetail = (respText: string) => {
      if (!respText) return '';
      try {
        const j = JSON.parse(respText);
        if (j?.detail) return typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail);
        if (j?.error) return typeof j.error === 'string' ? j.error : JSON.stringify(j.error);
        if (j?.message) return typeof j.message === 'string' ? j.message : JSON.stringify(j.message);
        return respText.slice(0, 260);
      } catch {
        return respText.slice(0, 260);
      }
    };

    xhr.onload = async () => {
      if (phase2Interval) clearInterval(phase2Interval);
      
      if (xhr.status >= 200 && xhr.status < 300) {
        setUploadProgress(100);
        console.log('Fase 3: 100% - concluído!');
        
        setTimeout(async () => {
          const data = JSON.parse(xhr.responseText);
          console.log('Vídeo enviado com sucesso:', data);
          setShowUploadModal(false);
          setVideoTitle("");
          setVideoDescription("");
          setSelectedModule("");
          setSelectedVideoFile(null);
          setUploadProgress(0);
          if (selectedCourse) {
            await fetchCourseModules(selectedCourse.id);
            fetchCourseVideos(selectedCourse.id);
          }
          setUploading(false);
        }, 500);
      } else {
        const detail = extractXhrDetail(xhr.responseText);
        const msg = `Não foi possível enviar o vídeo — HTTP ${xhr.status}${xhr.statusText ? ` (${xhr.statusText})` : ''}${detail ? ' | ' + detail : ''}`;
        console.error('Erro na resposta do servidor:', xhr.status, xhr.responseText);
        alert(msg);
        setUploading(false);
        setUploadProgress(0);
      }
    };

    xhr.onerror = () => {
      if (phase2Interval) clearInterval(phase2Interval);
      console.error('Erro na requisição XHR');
      const detail = extractXhrDetail(xhr.responseText);
      alert(`Não foi possível enviar o vídeo — falha de rede/CORS${detail ? ' | ' + detail : ''}`);
      setUploading(false);
      setUploadProgress(0);
    };

    xhr.send(formData);
  };

  return (
    <div className="flex h-screen bg-[#0A0A0A] text-white overflow-hidden font-sans">
      {/* Overlay para menu mobile */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}
      
      {/* COLUNA 1 - Menu Lateral */}
      <aside className={cn(
        "fixed md:relative z-50 w-64 h-full border-r border-white/5 flex flex-col bg-[#0d0d0d] transition-transform duration-300",
        isMobileMenuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
      )}>
        <div className="p-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-end gap-[2px] h-6">
              {[0.4, 0.7, 1, 0.6, 0.8].map((h, i) => (
                <div key={i} className="w-1 bg-gradient-to-t from-[#22c55e] via-[#f97316] to-[#ef4444] rounded-full" style={{ height: `${h * 100}%` }} />
              ))}
            </div>
            <span className="text-xl font-bold tracking-tight">DevolvaSe</span>
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="md:hidden p-2 text-zinc-500 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-4 space-y-2 mt-4">
          {[
            { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
            { id: 'biblioteca', label: 'Biblioteca', icon: Layers3 },
            { id: 'biblioteca_musical', label: 'Biblioteca Musical', icon: Music4 },
            { id: 'cursos', label: 'Meus Cursos', icon: BookOpen },
            { id: 'alunos', label: 'Alunos', icon: Users },
            { id: 'config', label: 'Configurações', icon: Settings },
          ].map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setActiveTab(item.id as any);
                setIsMobileMenuOpen(false);
                setIsMobileDetailsView(false);
                setSelectedStudent(null);
                setSelectedCourse(null);
              }}
              className={cn(
                "w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 group",
                activeTab === item.id 
                  ? "bg-gradient-to-r from-[#22c55e]/10 to-[#f97316]/10 text-white border border-white/5 shadow-[0_0_15px_rgba(34,197,94,0.05)]" 
                  : "text-zinc-500 hover:text-white hover:bg-white/5"
              )}
            >
              <item.icon className={cn("w-5 h-5", activeTab === item.id ? "text-[#22c55e]" : "group-hover:text-white")} />
              <span className="font-bold text-[0.9375rem]">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-white/5 space-y-4">
          <div className="flex items-center gap-3 px-2">
            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#22c55e] to-[#f97316] p-[2px]">
              <div className="w-full h-full rounded-full bg-zinc-900 flex items-center justify-center overflow-hidden">
                <img 
                  src={teacherAvatar || teacherProfile?.avatar_url || "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100"} 
                  alt="Avatar" 
                  className="w-full h-full object-cover" 
                />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold truncate">{teacherName || teacherProfile?.full_name || "Professor"}</p>
              <p className="text-[0.625rem] text-zinc-500 uppercase tracking-widest font-bold">{teacherInstruments || teacherProfile?.instrument || ""}</p>
            </div>
            <NotificationBell userId={teacherProfile?.id || teacherProfile?.profile_id} variant="teacher" pollingIntervalMs={18000} />
          </div>
          <button 
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-zinc-900/50 text-zinc-400 hover:text-white border border-white/5 transition-colors font-bold text-sm"
          >
            <LogOut className="w-4 h-4" />
            Sair da conta
          </button>
        </div>
      </aside>

      {/* COLUNA 2 - Seletor Central */}
      <section className={cn(
        "w-full md:w-80 border-r border-white/5 flex flex-col bg-[#0d0d0d]/50",
        activeTab === 'biblioteca' || activeTab === 'biblioteca_musical'
          ? "hidden"
          : (isMobileDetailsView || activeTab === 'dashboard' || activeTab === 'config') ? "hidden md:flex" : "flex"
      )}>
        <div className="p-6 space-y-4">
          {/* Botão hambúrguer para mobile */}
          <div className="flex items-center gap-4 md:hidden">
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2 bg-zinc-800 rounded-full text-white hover:bg-zinc-700 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3">
              <div className="flex items-end gap-[2px] h-6">
                {[0.4, 0.7, 1, 0.6, 0.8].map((h, i) => (
                  <div key={i} className="w-1 bg-gradient-to-t from-[#22c55e] via-[#f97316] to-[#ef4444] rounded-full" style={{ height: `${h * 100}%` }} />
                ))}
              </div>
              <span className="text-xl font-bold tracking-tight">DevolvaSe</span>
            </div>
          </div>
          
          {/* Conteúdo da COLUNA 2 baseado no activeTab */}
          {activeTab === 'dashboard' ? (
            <div className="flex flex-col gap-1">
              <h3 className="text-xl font-bold">Bem-vindo!</h3>
              <p className="text-zinc-500 text-xs">Veja o resumo do seu ensino na área ao lado.</p>
            </div>
          ) : activeTab === 'config' ? (
            <div className="flex flex-col gap-1">
              <h3 className="text-xl font-bold">Configurações</h3>
              <p className="text-zinc-500 text-xs">Ajuste o seu perfil e preferências.</p>
            </div>
          ) : activeTab === 'cursos' ? (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold">Meus Cursos</h3>
                <button
                  onClick={() => setShowAddCourseModal(true)}
                  className="p-2 bg-[#22c55e] rounded-full text-black hover:bg-[#16a34a] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <p className="text-zinc-500 text-xs">Gerencie seu conteúdo por Instrumento.</p>
            </div>
          ) : (
            <button 
              onClick={() => setShowAddModal(true)}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white font-bold text-sm shadow-lg shadow-green-500/10 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              Adicionar Novo Aluno
            </button>
          )}

          {/* Search (apenas para cursos e alunos) */}
          {(activeTab === 'cursos' || activeTab === 'alunos') && (
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input 
                type="text"
                placeholder={activeTab === 'cursos' ? "Buscar curso..." : "Buscar aluno..."}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-zinc-900/50 border border-white/5 rounded-xl py-3 pl-11 pr-4 text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
              />
            </div>
          )}
        </div>

        {/* List (apenas para cursos e alunos) */}
        {(activeTab === 'cursos' || activeTab === 'alunos') && (
          <div className="flex-1 overflow-y-auto px-4 space-y-2 pb-6">
          {activeTab === 'cursos' ? (
            courses.filter(c => c.name.toLowerCase().includes(searchQuery.toLowerCase())).map((course) => (
              <div
                key={course.id}
                className={cn(
                  "w-full p-4 rounded-2xl border transition-all duration-200 flex items-center justify-between group relative",
                  selectedCourse?.id === course.id 
                    ? "bg-zinc-900 border-[#22c55e]/30 shadow-[0_0_20px_rgba(34,197,94,0.05)]" 
                    : "bg-transparent border-transparent hover:bg-white/5"
                )}
              >
                <button
                  onClick={() => handleSelectCourse(course)}
                  className="flex items-center gap-4 flex-1 text-left"
                >
                  <div className="w-12 h-12 rounded-xl bg-zinc-800 flex items-center justify-center">
                    <BookOpen className="w-6 h-6 text-zinc-500" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm truncate">{course.name}</h4>
                    <p className="text-[0.6875rem] text-zinc-500 font-medium">{allModules.filter(m => m.instrument_id === course.id).length} Módulos • {course.name}</p>
                  </div>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingCourse(course);
                      setCourseName(course.name);
                      setShowEditCourseModal(true);
                    }}
                    className="p-2 text-zinc-500 hover:text-[#22c55e] transition-colors"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteCourse(course.id);
                    }}
                    className="p-2 text-zinc-500 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          ) : (
            students.filter(s => s.full_name.toLowerCase().includes(searchQuery.toLowerCase())).map((student) => (
              <div
                key={student.id}
                className={cn(
                  "w-full p-4 rounded-2xl border transition-all duration-200 flex items-center gap-4 group cursor-pointer",
                  selectedStudent?.id === student.id 
                    ? "bg-zinc-900 border-[#22c55e]/30 shadow-[0_0_20px_rgba(34,197,94,0.05)]" 
                    : "bg-transparent border-transparent hover:bg-white/5"
                )}
              >
                <button 
                  className="flex-1 flex items-center gap-4"
                  onClick={() => handleSelectStudent(student)}
                >
                  <div className="relative">
                    <div className="w-12 h-12 rounded-full overflow-hidden bg-zinc-800">
                      <img src={student.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${student.full_name}`} alt={student.full_name} className="w-full h-full object-cover" />
                    </div>
                    {student.unread_count > 0 && (
                      <div className="absolute -top-1 -right-1 w-5 h-5 bg-[#ef4444] rounded-full border-2 border-[#0d0d0d] flex items-center justify-center text-[0.625rem] font-bold">
                        {student.unread_count}
                      </div>
                    )}
                  </div>
                  
                  <div className="flex-1 text-left min-w-0">
                    <h4 className="font-bold text-sm truncate">{student.full_name}</h4>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {student.instruments.map((inst, idx) => (
                        <span key={idx} className="text-[0.625rem] text-zinc-400 bg-zinc-800/50 px-2 py-0.5 rounded-full">
                          {inst}
                        </span>
                      ))}
                    </div>
                    
                    {/* Mini VU Meter */}
                    <div className="flex gap-[1px] items-end h-2 mt-2">
                      {[...Array(12)].map((_, i) => {
                        const active = (i / 11) * 100 <= student.progress;
                        return (
                          <div 
                            key={i} 
                            className={cn(
                              "flex-1 rounded-full",
                              active 
                                ? i < 4 ? "bg-[#22c55e]" : i < 8 ? "bg-[#f97316]" : "bg-[#ef4444]"
                                : "bg-zinc-800"
                            )}
                            style={{ height: `${20 + (i * 7)}%` }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </button>
                
                <div className="flex items-center gap-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingStudent(student);
                      setEditStudentName(student.full_name);
                      setEditSelectedInstruments(student.instruments);
                      setEditStudentPhone(student.phone || "");
                      setShowEditStudentModal(true);
                    }}
                    className="p-2 text-zinc-500 hover:text-[#22c55e] transition-colors"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`Tem certeza que deseja excluir o aluno "${student.full_name}"?`)) {
                        handleDeleteStudent(student.id);
                      }
                    }}
                    className="p-2 text-zinc-500 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
          </div>
        )}
      </section>

      {/* COLUNA 3 - Área de Ação */}
      <main className={cn(
        "flex-1 flex flex-col bg-black relative",
        (activeTab === 'dashboard' || activeTab === 'config' || activeTab === 'biblioteca' || activeTab === 'biblioteca_musical') ? "flex" : 
        (isMobileDetailsView ? "flex" : "hidden md:flex")
      )}>
        {activeTab === 'dashboard' ? (
          <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6">
            {/* Header da Dashboard com hambúrguer no mobile */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4 md:hidden w-full">
                <button
                  onClick={() => setIsMobileMenuOpen(true)}
                  className="p-2 bg-zinc-800 rounded-full text-white hover:bg-zinc-700 transition-colors"
                >
                  <Menu className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1">
                <h2 className="text-2xl font-bold">Dashboard</h2>
                <p className="text-sm text-zinc-500 mt-1">Resumo geral do seu ensino</p>
              </div>
              <div className="flex gap-2">
                <button 
                  onClick={() => setShowAddModal(true)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-white font-bold text-sm hover:bg-zinc-700 transition-colors flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Adicionar Aluno
                </button>
                <button 
                  onClick={() => setShowAddCourseModal(true)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white font-bold text-sm shadow-lg shadow-green-500/10 active:scale-[0.98] transition-all flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Adicionar Curso
                </button>
              </div>
            </div>

            {/* Cards de Métricas */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-[#22c55e]/10 flex items-center justify-center">
                    <Users className="w-5 h-5 text-[#22c55e]" />
                  </div>
                </div>
                <p className="text-2xl font-bold">{students.length}</p>
                <p className="text-xs text-zinc-500 mt-1">Total de Alunos</p>
              </div>
              <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-[#f97316]/10 flex items-center justify-center">
                    <Users className="w-5 h-5 text-[#f97316]" />
                  </div>
                </div>
                <p className="text-2xl font-bold">{activeStudentsCount}</p>
                <p className="text-xs text-zinc-500 mt-1">Alunos Ativos</p>
              </div>
              <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-[#3b82f6]/10 flex items-center justify-center">
                    <BookOpen className="w-5 h-5 text-[#3b82f6]" />
                  </div>
                </div>
                <p className="text-2xl font-bold">{courses.length}</p>
                <p className="text-xs text-zinc-500 mt-1">Cursos</p>
              </div>
              <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="w-10 h-10 rounded-xl bg-[#ef4444]/10 flex items-center justify-center">
                    <Clock className="w-5 h-5 text-[#ef4444]" />
                  </div>
                </div>
                <p className="text-2xl font-bold">{pendingExercisesCount}</p>
                <p className="text-xs text-zinc-500 mt-1">Treinos Pendentes</p>
              </div>
            </div>

            {/* Últimas Atividades */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
                <h3 className="font-bold mb-4">Últimas Mensagens</h3>
                <div className="space-y-3">
                  {lastStudentMessages.length > 0 ? (
                    lastStudentMessages.map((row) => {
                      const student = students.find((s) => s.id === row.student_id);
                      return (
                        <div
                          key={row.student_id}
                          className="flex items-center gap-3 p-3 rounded-xl hover:bg-white/5 transition-colors cursor-pointer"
                          onClick={() => {
                            setActiveTab('alunos');
                            if (student) {
                              setSelectedStudent(student);
                            } else {
                              // Carrega aluno pelo ID via busca ou fallback: navega para lista
                              const foundFull = students.find((s: any) => s.id === row.student_id);
                              if (foundFull) setSelectedStudent(foundFull);
                            }
                          }}
                        >
                          <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-800 flex-shrink-0">
                            <img
                              src={row.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${row.student_name}`}
                              alt={row.student_name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-bold truncate">{row.student_name}</p>
                              <span className="text-[0.6875rem] text-zinc-500 whitespace-nowrap">{row.last_time}</span>
                            </div>
                            <p className="text-xs text-zinc-500 truncate">{row.message_preview}</p>
                          </div>
                        </div>
                      );
                    })
                  ) : students.length > 0 ? (
                    students.slice(0, 3).map((student) => (
                      <div
                        key={student.id}
                        className="flex items-center gap-3 p-3 rounded-xl hover:bg-white/5 transition-colors cursor-pointer"
                        onClick={() => { setActiveTab('alunos'); setSelectedStudent(student); }}
                      >
                        <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-800">
                          <img
                            src={student.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${student.full_name}`}
                            alt={student.full_name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold truncate">{student.full_name}</p>
                          <p className="text-xs text-zinc-500">Aguardando primeira mensagem</p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-8 flex flex-col items-center justify-center text-center">
                      <MessageCircle className="w-8 h-8 text-zinc-700 mb-2" />
                      <p className="text-sm text-zinc-500">Nenhuma mensagem ainda</p>
                    </div>
                  )}
                </div>
              </div>
              <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
                <h3 className="font-bold mb-4">Cursos Recentes</h3>
                <div className="space-y-3">
                  {courses.length > 0 ? (
                    [...courses]
                      .sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
                      .slice(0, 3)
                      .map((course: any) => (
                        <div
                          key={course.id}
                          className="flex items-center gap-3 p-3 rounded-xl hover:bg-white/5 transition-colors cursor-pointer"
                          onClick={() => { setActiveTab('cursos'); setSelectedCourse(course); }}
                        >
                          <div className="w-10 h-10 rounded-lg bg-zinc-800 flex items-center justify-center">
                            <BookOpen className="w-5 h-5 text-zinc-400" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-bold truncate">{course.name}</p>
                            <p className="text-xs text-zinc-500">
                              {course.created_at
                                ? `Criado em ${new Date(course.created_at).toLocaleDateString('pt-BR')}`
                                : 'Curso ativo'}
                            </p>
                          </div>
                        </div>
                      ))
                  ) : (
                    <div className="p-8 flex flex-col items-center justify-center text-center">
                      <BookOpen className="w-8 h-8 text-zinc-700 mb-2" />
                      <p className="text-sm text-zinc-500">Nenhum curso cadastrado</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : activeTab === 'config' ? (
          <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6">
            {/* Header das Configurações com hambúrguer no mobile */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-4 md:hidden w-full">
                <button
                  onClick={() => setIsMobileMenuOpen(true)}
                  className="p-2 bg-zinc-800 rounded-full text-white hover:bg-zinc-700 transition-colors"
                >
                  <Menu className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1">
                <h2 className="text-2xl font-bold">Configurações</h2>
                <p className="text-sm text-zinc-500 mt-1">Ajuste o seu perfil e preferências</p>
              </div>
            </div>

            {/* Seção Perfil */}
            <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
              <h3 className="font-bold mb-4">Perfil do Professor</h3>
              <div className="space-y-4">
                {/* Avatar */}
                <div className="flex items-center gap-4">
                  <div className="relative">
                    <div className="w-20 h-20 rounded-full overflow-hidden bg-zinc-800">
                      <img 
                        src={teacherAvatar || "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100"} 
                        alt="Avatar" 
                        className="w-full h-full object-cover" 
                      />
                    </div>
                    <label className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[#22c55e] flex items-center justify-center cursor-pointer hover:bg-[#16a34a] transition-colors">
                      <Plus className="w-4 h-4 text-black" />
                      <input 
                        type="file" 
                        className="hidden" 
                        accept="image/*" 
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onloadend = () => setTeacherAvatar(reader.result as string);
                            reader.readAsDataURL(file);
                          }
                        }} 
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="text-xs text-zinc-500 mb-1 block">Nome</label>
                  <input 
                    type="text" 
                    className="w-full px-4 py-3 rounded-xl bg-zinc-800 border border-white/5 text-sm focus:outline-none focus:border-[#22c55e]/50"
                    placeholder="Seu nome"
                    value={teacherName}
                    onChange={(e) => setTeacherName(e.target.value)}
                  />
                </div>

                <div>
                  <label className="text-xs text-zinc-500 mb-1 block">Instrumentos que Ensina</label>
                  <input 
                    type="text" 
                    className="w-full px-4 py-3 rounded-xl bg-zinc-800 border border-white/5 text-sm focus:outline-none focus:border-[#22c55e]/50"
                    placeholder="Ex: Guitarra, Piano"
                    value={teacherInstruments}
                    onChange={(e) => setTeacherInstruments(e.target.value)}
                  />
                </div>

                <button 
                  disabled={savingProfile}
                  onClick={async () => {
                    if (!teacherId) return;
                    setSavingProfile(true);
                    
                    try {
                      console.log('Attempting to update profile with:', {
                        teacherId,
                        full_name: teacherName,
                        instrument: teacherInstruments,
                        avatar_url: teacherAvatar
                      });
                      
                      // Update profile in Supabase
                      const { data, error } = await supabase
                        .from('profiles')
                        .update({
                          full_name: teacherName,
                          instrument: teacherInstruments,
                          avatar_url: teacherAvatar
                        })
                        .eq('id', teacherId)
                        .select();
                      
                      console.log('Supabase update response:', { data, error });
                      
                      if (error) throw error;
                      
                      // Update local profile state
                      setTeacherProfile((prev: any) => ({
                        ...prev,
                        full_name: teacherName,
                        instrument: teacherInstruments,
                        avatar_url: teacherAvatar
                      }));
                      
                      alert("Perfil atualizado com sucesso!");
                    } catch (err) {
                      console.error('Erro ao salvar perfil:', err);
                      alert(`Erro ao salvar perfil: ${(err as Error)?.message || JSON.stringify(err)}`);
                    } finally {
                      setSavingProfile(false);
                    }
                  }}
                  className="w-full px-4 py-3 rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-sm font-bold hover:opacity-90 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {savingProfile ? "Salvando..." : "Salvar Alterações"}
                </button>
              </div>
            </div>

            {/* Seção Preferências - Tema */}
            <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
              <h3 className="font-bold mb-4">Tema do App</h3>
              <div className="grid grid-cols-3 gap-4">
                <button 
                  onClick={() => setTheme("dark")}
                  className={cn(
                    "p-4 rounded-xl border transition-all",
                    theme === "dark" 
                      ? "bg-zinc-800 border-[#22c55e]/50" 
                      : "bg-zinc-800/50 border-transparent hover:border-white/10"
                  )}
                >
                  <div className="w-full h-20 bg-black rounded-lg mb-2 border border-zinc-800" />
                  <p className="text-xs font-bold">Escuro</p>
                </button>

                <button 
                  onClick={() => setTheme("light")}
                  className={cn(
                    "p-4 rounded-xl border transition-all",
                    theme === "light" 
                      ? "bg-zinc-800 border-[#22c55e]/50" 
                      : "bg-zinc-800/50 border-transparent hover:border-white/10"
                  )}
                >
                  <div className="w-full h-20 bg-white rounded-lg mb-2 border border-zinc-200" />
                  <p className="text-xs font-bold">Claro</p>
                </button>

                <button 
                  onClick={() => setTheme("neon")}
                  className={cn(
                    "p-4 rounded-xl border transition-all",
                    theme === "neon" 
                      ? "bg-zinc-800 border-[#22c55e]/50" 
                      : "bg-zinc-800/50 border-transparent hover:border-white/10"
                  )}
                >
                  <div className="w-full h-20 rounded-lg mb-2 bg-gradient-to-br from-purple-900 to-pink-900" />
                  <p className="text-xs font-bold">Neon</p>
                </button>
              </div>
            </div>

            {/* Seção Conta */}
            <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
              <h3 className="font-bold mb-4">Conta</h3>
              <div className="space-y-3">
                <button 
                  onClick={() => setShowChangePassword(!showChangePassword)}
                  className="w-full px-4 py-3 rounded-xl bg-zinc-800 text-sm font-bold hover:bg-zinc-700 transition-colors text-left flex items-center justify-between"
                >
                  Alterar Senha
                  {showChangePassword ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showChangePassword && (
                  <div className="space-y-3 pt-3 border-t border-white/5">
                    <div>
                      <label className="text-xs text-zinc-500 mb-1 block">Senha Atual</label>
                      <input 
                        type="password" 
                        className="w-full px-4 py-3 rounded-xl bg-zinc-800 border border-white/5 text-sm focus:outline-none focus:border-[#22c55e]/50"
                        placeholder="Digite sua senha atual"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-zinc-500 mb-1 block">Nova Senha</label>
                      <input 
                        type="password" 
                        className="w-full px-4 py-3 rounded-xl bg-zinc-800 border border-white/5 text-sm focus:outline-none focus:border-[#22c55e]/50"
                        placeholder="Digite sua nova senha"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-zinc-500 mb-1 block">Confirmar Nova Senha</label>
                      <input 
                        type="password" 
                        className="w-full px-4 py-3 rounded-xl bg-zinc-800 border border-white/5 text-sm focus:outline-none focus:border-[#22c55e]/50"
                        placeholder="Confirme sua nova senha"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </div>
                    <button 
                      disabled={changingPassword}
                      onClick={async () => {
                        if (newPassword !== confirmPassword) {
                          alert("As senhas não conferem!");
                          return;
                        }
                        if (!newPassword) {
                          alert("Digite uma nova senha!");
                          return;
                        }
                        
                        setChangingPassword(true);
                        
                        try {
                          // Update password in Supabase Auth
                          const { error } = await supabase.auth.updateUser({
                            password: newPassword
                          });
                          
                          if (error) throw error;
                          
                          alert("Senha alterada com sucesso!");
                          setCurrentPassword("");
                          setNewPassword("");
                          setConfirmPassword("");
                          setShowChangePassword(false);
                        } catch (err) {
                          console.error('Erro ao alterar senha:', err);
                          alert("Erro ao alterar senha! Verifique a senha atual e tente novamente.");
                        } finally {
                          setChangingPassword(false);
                        }
                      }}
                      className="w-full px-4 py-3 rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-sm font-bold hover:opacity-90 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {changingPassword ? "Alterando..." : "Salvar Nova Senha"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : activeTab === 'cursos' ? (
          selectedCourse ? (
            <>
              <header className="h-auto min-h-20 border-b border-white/5 flex flex-col md:flex-row items-start md:items-center justify-between px-4 md:px-8 py-4 bg-[#0d0d0d]/30 backdrop-blur-md gap-4">
                <div className="flex items-center gap-4">
                  <button
                    onClick={handleBackToList}
                    className="md:hidden p-2 bg-zinc-800 rounded-full text-white hover:bg-zinc-700 transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <h2 className="text-xl font-bold">Gerenciar Curso: <span className="text-zinc-500">{selectedCourse.name}</span></h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      setSelectedCourseForModule(selectedCourse?.id || null);
                      setShowAddModuleModal(true);
                    }}
                    className="px-4 md:px-6 py-2 md:py-3 rounded-xl bg-zinc-800 text-white font-bold text-sm hover:bg-zinc-700 transition-colors flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar Módulo
                  </button>
                  <button 
                    onClick={() => setShowUploadModal(true)}
                    className="px-4 md:px-6 py-2 md:py-3 rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white font-bold text-sm shadow-lg shadow-green-500/10 active:scale-[0.98] transition-all flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4 md:w-5 md:h-5" />
                    Upload de Novo Vídeo
                  </button>
                </div>
              </header>
              
              <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-6">
                {courseModules.length === 0 ? (
                  <div className="flex flex-col items-center justify-center text-zinc-600 py-12">
                    <div className="w-20 h-20 rounded-full bg-zinc-900 flex items-center justify-center mb-6">
                      <BookOpen className="w-10 h-10" />
                    </div>
                    <h3 className="text-xl font-bold text-white mb-2">Nenhum módulo encontrado</h3>
                    <p className="text-sm max-w-xs text-center">Crie um módulo primeiro para poder adicionar aulas.</p>
                  </div>
                ) : (
                  courseModules.map((module) => (
                    <div key={module.id} className="bg-zinc-900/40 rounded-3xl border border-white/5 overflow-hidden">
                      <div className="p-5 border-b border-white/5">
                        <h3 className="font-bold text-lg">{module.title}</h3>
                        {module.description && (
                          <p className="text-sm text-zinc-500 mt-1">{module.description}</p>
                        )}
                      </div>
                      
                      {(module.lessons || []).length === 0 ? (
                        <div className="p-8 text-center text-zinc-600">
                          <div className="w-16 h-16 rounded-full bg-zinc-800 flex items-center justify-center mx-auto mb-4">
                            <Video className="w-8 h-8 text-zinc-600" />
                          </div>
                          <h4 className="font-bold text-white mb-2">Nenhuma aula neste módulo</h4>
                          <p className="text-sm mb-4">Adicione o primeiro vídeo para começar</p>
                          <button 
                            onClick={() => { 
                              setSelectedModule(module.id); 
                              setShowUploadModal(true); 
                            }}
                            className="px-4 py-2 bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white font-bold text-sm rounded-xl"
                          >
                            Adicionar Aula
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
                          {(module.lessons || []).map((lesson) => (
                            <div key={lesson.id} className="bg-black/40 rounded-2xl border border-white/5 overflow-hidden group hover:border-[#22c55e]/30 transition-all">
                              <div 
                                className="relative aspect-video bg-zinc-800 cursor-pointer"
                                onClick={() => lesson.video_url && setSelectedLessonForModal(lesson)}
                              >
                                {lesson.video_url ? (
                                  <video 
                                    src={lesson.video_url} 
                                    controls
                                    preload="metadata"
                                    className="w-full h-full object-cover"
                                    onClick={(e) => e.stopPropagation()} // Prevent double-click to open modal
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Video className="w-12 h-12 text-zinc-600" />
                                  </div>
                                )}
                                {!lesson.video_url && (
                                  <div className="absolute inset-0 flex items-center justify-center">
                                    <button 
                                      onClick={() => setSelectedLessonForModal(lesson)}
                                      className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center hover:bg-white/30 transition-all"
                                    >
                                      <Play className="w-6 h-6 text-white fill-white" />
                                    </button>
                                  </div>
                                )}
                              </div>
                              <div className="p-4 space-y-3">
                                <div className="flex justify-between items-start gap-2">
                                  <h4 className="font-bold text-sm leading-tight">{lesson.title}</h4>
                                  <div className="relative" ref={openDropdownLessonId === lesson.id ? dropdownRef : null}>
                                    <button 
                                      className="text-zinc-600 hover:text-white transition-colors"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenDropdownLessonId(openDropdownLessonId === lesson.id ? null : lesson.id);
                                      }}
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>
                                    
                                    {/* Dropdown Menu */}
                                    {openDropdownLessonId === lesson.id && (
                                      <div className="absolute right-0 top-full mt-2 w-40 bg-zinc-800 border border-white/5 rounded-xl shadow-xl z-50 animate-in fade-in zoom-in-95 duration-100">
                                        <button
                                          className="w-full px-4 py-3 text-left text-sm text-zinc-300 hover:bg-zinc-700 hover:text-white transition-colors flex items-center gap-2 rounded-t-xl"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenDropdownLessonId(null);
                                            handleOpenEditLesson(lesson);
                                          }}
                                        >
                                          ✏️ Editar
                                        </button>
                                        <button
                                          className="w-full px-4 py-3 text-left text-sm text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors flex items-center gap-2 rounded-b-xl"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenDropdownLessonId(null);
                                            handleDeleteLesson(lesson);
                                          }}
                                        >
                                          🗑️ Excluir
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {lesson.description && (
                                  <p className="text-xs text-zinc-500">{lesson.description}</p>
                                )}
                                <div className="flex gap-2 pt-1">
                                  <button 
                                    onClick={() => handleOpenEditLesson(lesson)}
                                    className="flex-1 py-2 rounded-xl bg-zinc-800 text-zinc-400 text-[0.6875rem] font-bold hover:text-white transition-colors border border-white/5"
                                  >
                                    Editar
                                  </button>
                                  <button 
                                    onClick={() => handleDeleteLesson(lesson)}
                                    disabled={deletingLesson}
                                    className="flex-1 py-2 rounded-xl bg-red-500/10 text-red-500 text-[0.6875rem] font-bold hover:bg-red-500/20 transition-colors border border-red-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
                                  >
                                    Excluir
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-zinc-600">
              <div className="w-20 h-20 rounded-full bg-zinc-900 flex items-center justify-center mb-6">
                <BookOpen className="w-10 h-10" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Selecione um curso</h3>
              <p className="text-sm max-w-xs text-center">Escolha um curso na lista ao lado para gerenciar as aulas e conteúdos.</p>
            </div>
          )
        ) : activeTab === 'biblioteca' ? (
          <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
            {/* Header hamburguer FORA do scroll (sticky com zIndex alto) */}
            <div className="px-4 py-3 border-b border-white/5 bg-[#0d0d0d]/60 backdrop-blur-md sticky top-0 z-30 md:hidden flex-shrink-0">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setIsMobileMenuOpen(true)}
                  className="p-2.5 bg-zinc-800 rounded-full text-white hover:bg-zinc-700 transition-colors shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center"
                  aria-label="Abrir menu"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-2">
                  <div className="flex items-end gap-[2px] h-5">
                    {[0.4, 0.7, 1, 0.6, 0.8].map((h, i) => (
                      <div key={i} className="w-[3px] bg-gradient-to-t from-[#22c55e] via-[#f97316] to-[#ef4444] rounded-full" style={{ height: `${h * 100}%` }} />
                    ))}
                  </div>
                  <span className="text-lg font-bold tracking-tight text-white">Biblioteca</span>
                </div>
              </div>
            </div>
            {/* Area scrollavel real. Aqui DENTRO vai a biblioteca com seu proprio scroll interno. */}
            <div
              className="flex-1 min-h-0 w-full overflow-y-auto pb-6"
              style={{ WebkitOverflowScrolling: 'touch' as any }}
            >
              <BibliotecaAulas />
            </div>
          </div>
        ) : activeTab === 'biblioteca_musical' ? (
          <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
            {/* Header hamburguer FORA do scroll (sticky com zIndex alto) */}
            <div className="px-4 py-3 border-b border-white/5 bg-[#0d0d0d]/60 backdrop-blur-md sticky top-0 z-30 md:hidden flex-shrink-0">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setIsMobileMenuOpen(true)}
                  className="p-2.5 bg-zinc-800 rounded-full text-white hover:bg-zinc-700 transition-colors shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center"
                  aria-label="Abrir menu"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-2">
                  <Music4 className="w-5 h-5 text-[#a855f7]" />
                  <span className="text-lg font-bold tracking-tight bg-gradient-to-r from-[#f97316] to-[#ef4444] bg-clip-text text-transparent">Biblioteca Musical</span>
                </div>
              </div>
            </div>
            {/* Area scrollavel real. Aqui DENTRO vai a biblioteca musical com seu proprio scroll interno. */}
            <div
              className="flex-1 min-h-0 w-full overflow-y-auto pb-6"
              style={{ WebkitOverflowScrolling: 'touch' as any }}
            >
              <BibliotecaMusical teacherId={teacherId || teacherProfile?.id || null} />
            </div>
          </div>
        ) : selectedStudent ? (
          <>
            {/* Header Global */}
            <header className="h-auto min-h-20 border-b border-white/5 flex flex-col md:flex-row items-start md:items-center justify-between px-4 md:px-8 py-4 bg-[#0d0d0d]/30 backdrop-blur-md gap-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between w-full gap-4">
                <div className="flex items-center gap-4">
                  <button
                    onClick={handleBackToList}
                    className="md:hidden p-2 bg-zinc-800 rounded-full text-white hover:bg-zinc-700 transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <h2 className="text-xl font-bold">Alunos <span className="text-zinc-500">({selectedStudent.instruments.join(', ')})</span></h2>
                  <div className="flex flex-wrap gap-3">
                    <div className="px-3 py-1.5 rounded-full bg-[#22c55e]/10 border border-[#22c55e]/20 flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-[#22c55e]" />
                      <span className="text-[0.6875rem] font-bold text-[#22c55e]">Alunos Ativos: {activeStudentsCount}</span>
                    </div>
                    <div className="px-3 py-1.5 rounded-full bg-[#f97316]/10 border border-[#f97316]/20 flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-[#f97316]" />
                      <span className="text-[0.6875rem] font-bold text-[#f97316]">Treinos Pendentes: {pendingExercisesCount}</span>
                    </div>
                  </div>
                </div>

              <div className="flex items-center gap-2 md:gap-3">
                <NotificationBell userId={teacherProfile?.id || teacherProfile?.profile_id} variant="teacher" pollingIntervalMs={18000} />
                <div className="flex items-center bg-zinc-900 rounded-xl p-1 border border-white/5">
                  <button 
                    onClick={() => setViewMode('chat')}
                    className={cn(
                      "px-3 md:px-4 py-2 rounded-lg text-xs font-bold transition-all",
                      viewMode === 'chat' ? "bg-zinc-800 text-white shadow-lg" : "text-zinc-500 hover:text-white"
                    )}
                  >
                    Chat
                  </button>
                  <button 
                    onClick={() => setViewMode('perfil_musical')}
                    className={cn(
                      "px-3 md:px-4 py-2 rounded-lg text-xs font-bold transition-all",
                      viewMode === 'perfil_musical' ? "bg-zinc-800 text-white shadow-lg" : "text-zinc-500 hover:text-white"
                    )}
                  >
                    Perfil Musical
                  </button>
                  <button 
                    onClick={() => setViewMode('lessons')}
                    className={cn(
                      "px-3 md:px-4 py-2 rounded-lg text-xs font-bold transition-all",
                      viewMode === 'lessons' ? "bg-zinc-800 text-white shadow-lg" : "text-zinc-500 hover:text-white"
                    )}
                  >
                    Gerenciar Aulas
                  </button>
                </div>
              </div>
              </div>
            </header>

            <div className="flex-1 flex overflow-hidden">
              {/* Chat View */}
              {viewMode === 'chat' && (
                <div className="flex-1 flex flex-col relative bg-[#050505]">
                  <div className="p-4 border-b border-white/5 flex items-center justify-between gap-3 bg-[#0d0d0d]/20">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full overflow-hidden bg-zinc-800 flex-shrink-0">
                        <img src={selectedStudent.avatar_url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${selectedStudent.full_name}`} alt={selectedStudent.full_name} className="w-full h-full object-cover" />
                      </div>
                      <span className="font-bold text-sm truncate">{selectedStudent.full_name}</span>
                    </div>
                    <button
                      onClick={handleClearChat}
                      disabled={clearingChat}
                      className="px-3 py-1.5 rounded-full border border-red-500/30 text-red-500 text-[0.6875rem] font-bold active:scale-95 transition-transform hover:bg-red-500/10 disabled:opacity-50 flex items-center gap-1 flex-shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {clearingChat ? 'Limpando...' : 'Limpar Chat'}
                    </button>
                  </div>
                  
                  <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4 md:space-y-6" style={{ WebkitOverflowScrolling: "touch" }}>
                    {messages.map((msg) => {
                      console.log('Renderizando mensagem:', msg);
                      const isMe = msg.sender_id === teacherId;
                      const mediaUrl = (msg as any).media_url || msg.content;
                      const menuOpen = openMessageMenuId === msg.id;
                      return (
                        <div key={msg.id} className={cn("flex flex-col group relative", isMe ? "items-end" : "items-start")}>
                          {/* Menu dropdown da mensagem */}
                          {menuOpen && (
                            <div
                              ref={messageMenuRef}
                              className={cn(
                                "absolute z-30 top-0 bg-zinc-800 border border-white/10 rounded-xl shadow-2xl overflow-hidden w-40",
                                isMe ? "right-0 -translate-y-full -mt-2" : "left-0 -translate-y-full -mt-2"
                              )}
                            >
                              <button
                                onClick={() => handleDeleteMessage(msg.id)}
                                className="w-full px-4 py-2.5 text-left text-[0.75rem] font-bold text-red-500 hover:bg-red-500/10 flex items-center gap-2"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Excluir mensagem
                              </button>
                            </div>
                          )}
                          <div className={cn(
                            "max-w-[85%] md:max-w-[70%] px-4 py-3 rounded-2xl relative",
                            isMe 
                              ? "bg-zinc-700 text-white rounded-tr-none" 
                              : "bg-zinc-800 border border-zinc-700 text-white rounded-tl-none"
                          )}>
                            {/* Botão 3 pontos visível no hover (professor pode excluir QUALQUER mensagem) */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMessageMenuId(menuOpen ? null : msg.id);
                              }}
                              className={cn(
                                "absolute top-2 p-1 rounded-md transition-all opacity-0 group-hover:opacity-100 hover:bg-white/10",
                                isMe ? "-left-8" : "-right-8"
                              )}
                              title="Opções"
                            >
                              <MoreVertical className="w-3.5 h-3.5 text-zinc-500" />
                            </button>
                            {msg.type === 'video' && (
                              <div className="flex flex-col gap-2 min-w-[14rem] mb-2">
                                <video 
                                  src={mediaUrl} 
                                  controls 
                                  className="w-full rounded-xl bg-black/20"
                                  poster={msg.thumbnail_url || undefined}
                                />
                                {msg.file_name && (
                                  <span className="text-[0.75rem] font-bold opacity-90 truncate">{msg.file_name}</span>
                                )}
                              </div>
                            )}
                            {msg.type === 'audio' && (
                              <div className="flex flex-col gap-2 min-w-[14rem] mb-2">
                                <audio 
                                  src={mediaUrl} 
                                  controls 
                                  className="w-full"
                                />
                                {msg.file_name && (
                                  <span className="text-[0.75rem] font-bold opacity-90 truncate">{msg.file_name}</span>
                                )}
                              </div>
                            )}
                            {msg.type === 'text' && renderTextContentWithVideo(msg.content)}
                            <span className="text-[0.625rem] opacity-50 mt-1 block text-right">
                              {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Input Bar */}
                  <div className="p-4 md:p-6 bg-gradient-to-t from-black to-transparent relative">
                    <div className="relative max-w-4xl mx-auto">
                      <div className="relative flex items-center gap-2 bg-zinc-900/90 backdrop-blur-xl p-2 rounded-2xl border border-white/10 shadow-2xl">
                        <input 
                          type="text"
                          placeholder="Digite sua mensagem..."
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleSendMessage();
                            }
                          }}
                          className="flex-1 bg-transparent border-none focus:ring-0 text-sm placeholder:text-zinc-600"
                        />
                        
                        <button 
                          onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                          className="p-2 md:p-3 text-zinc-400 hover:text-white transition-colors relative"
                        >
                          <Smile className="w-4 h-4 md:w-5 md:h-5" />
                        </button>
                        
                        {chatInput.trim() ? (
                          <button 
                            onClick={handleSendMessage}
                            className="w-10 h-10 md:w-11 md:h-11 bg-zinc-700 hover:bg-zinc-600 rounded-xl flex items-center justify-center shadow-lg active:scale-95 transition-all"
                          >
                            <Send className="w-4 h-4 md:w-5 md:h-5 text-white" />
                          </button>
                        ) : (
                          <button 
                            onClick={isRecording ? stopRecording : startRecording}
                            className={`w-10 h-10 md:w-11 md:h-11 rounded-xl flex items-center justify-center shadow-lg active:scale-95 transition-all ${
                              isRecording 
                                ? 'bg-red-500 animate-pulse' 
                                : 'bg-zinc-700 hover:bg-zinc-600'
                            }`}
                          >
                            <Mic className="w-4 h-4 md:w-5 md:h-5 text-white" />
                          </button>
                        )}
                      </div>
                      
                      {/* Emoji Picker */}
                      {showEmojiPicker && (
                        <div className="absolute bottom-full mb-4 left-0 right-0 bg-zinc-900 border border-white/10 rounded-xl p-3 shadow-xl max-h-48 overflow-y-auto">
                          <div className="grid grid-cols-8 gap-2">
                            {['😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂', '🙂', '🙃', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘', '😗', '😚', '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭', '🤫', '🤔', '🤐', '🤨', '😐', '😑', '😶', '😏', '😒', '🙄', '😬', '🤥', '😌', '😔', '😪', '🤤', '😴', '😷', '🤒', '🤕', '🤢', '🤮', '🤧', '🥵', '🥶', '🥴', '😵', '🤯', '🤠', '🥳', '😎', '🤓', '🧐', '😕', '😟', '🙁', '😮', '😯', '😲', '😳', '🥺', '😦', '😧', '😨', '😰', '😥', '😢', '😭', '😱', '😖', '😣', '😞', '😓', '😩', '😫', '🥱', '😤', '😡', '😠', '🤬', '😈', '👿', '💀', '☠️', '💩', '🤡', '👹', '👺', '👻', '👽', '👾', '🤖'].map((emoji, index) => (
                              <button
                                key={index}
                                onClick={() => {
                                  setChatInput(prev => prev + emoji);
                                  setShowEmojiPicker(false);
                                }}
                                className="text-2xl hover:bg-zinc-800 rounded-lg p-1 transition-colors"
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Perfil Musical View */}
              {viewMode === 'perfil_musical' && selectedStudent && (
                <StudentMusicProfile
                  studentId={selectedStudent.id}
                  studentName={selectedStudent.full_name}
                />
              )}

              {/* Lessons Management View */}
              {viewMode === 'lessons' && (
                <div className="flex-1 flex flex-col bg-[#050505]">
                  <div className="p-4 md:p-6 border-b border-white/5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 bg-[#0d0d0d]/20">
                    <div className="flex flex-col md:flex-row items-start md:items-center gap-4">
                      <div className="flex items-center gap-3">
                        <div className="w-2 h-2 rounded-full bg-[#22c55e] animate-pulse" />
                        <h3 className="font-bold text-sm">Gerenciando Aulas: {selectedStudent.full_name}</h3>
                      </div>
                      
                      {/* Instrument Selector */}
                      {selectedStudent.instruments.length > 1 && (
                        <div className="flex gap-2">
                          {selectedStudent.instruments.map((inst) => (
                            <button
                              key={inst}
                              onClick={() => setSelectedStudentInstrument(inst)}
                              className={cn(
                                "px-3 py-1.5 rounded-full text-xs font-medium transition-colors border",
                                selectedStudentInstrument === inst
                                  ? "bg-[#22c55e] border-[#22c55e] text-black"
                                  : "bg-zinc-800 border-white/10 text-zinc-300 hover:bg-zinc-700"
                              )}
                            >
                              {inst}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    
                    {/* Mini VU Meter Horizontal */}
                    <div className="flex gap-[2px] items-end h-4">
                      {[...Array(20)].map((_, i) => (
                        <div key={i} className={cn("w-[3px] rounded-full", i < 15 ? "bg-[#22c55e]" : i < 18 ? "bg-[#f97316]" : "bg-zinc-800")} style={{ height: `${30 + (i * 3.5)}%` }} />
                      ))}
                    </div>
                  </div>

                  {/* Sub-Tabs: Módulos / Prontuário / Treinos (Fase 2 + Fase 3) */}
                  <div className="border-b border-white/5 px-4 md:px-6 pt-2 flex items-center gap-2 flex-wrap bg-[#0a0a0a]/30">
                    <button
                      type="button"
                      onClick={() => setStudentLessonsSubTab('modules')}
                      disabled={!(selectedStudentInstrument || selectedStudent.instruments.length > 0)}
                      className={cn(
                        "px-4 py-2 rounded-t-xl text-sm font-bold transition-colors flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed",
                        studentLessonsSubTab === 'modules'
                          ? "bg-[#050505] text-white border border-white/5 border-b-transparent"
                          : "text-zinc-500 hover:text-white"
                      )}
                    >
                      <BookOpen size={16} /> Módulos
                    </button>
                    {(selectedStudentInstrument || selectedStudent.instruments.length > 0) && (
                      <button
                        type="button"
                        onClick={() => setStudentLessonsSubTab('prontuario')}
                        className={cn(
                          "px-4 py-2 rounded-t-xl text-sm font-bold transition-colors flex items-center gap-2",
                          studentLessonsSubTab === 'prontuario'
                            ? "bg-[#050505] text-[#22c55e] border border-[#22c55e]/30 border-b-transparent"
                            : "text-zinc-500 hover:text-white"
                        )}
                      >
                        <NotebookPen size={16} /> Prontuário ({selectedStudentInstrument || selectedStudent.instruments[0]})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setStudentLessonsSubTab('treinos')}
                      className={cn(
                        "px-4 py-2 rounded-t-xl text-sm font-bold transition-colors flex items-center gap-2",
                        studentLessonsSubTab === 'treinos'
                          ? "bg-[#050505] text-[#f97316] border border-[#f97316]/30 border-b-transparent"
                          : "text-zinc-500 hover:text-white"
                      )}
                    >
                      <Dumbbell size={16} /> Diário de Treino
                      {practiceStatsTeacher.todayDone && <span className="w-2 h-2 rounded-full bg-[#22c55e]" />}
                    </button>
                  </div>

                  {/* === VISÃO ATUAL: LISTA DE MÓDULOS (view original - 100% intacta) === */}
                  {studentLessonsSubTab === 'modules' && (
                    <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-4 md:space-y-6">
                      {modules.map((module) => (
                        <div key={module.id} className="rounded-2xl border border-white/5 bg-zinc-900/20 overflow-hidden">
                          <button 
                            onClick={() => setOpenModules(prev => prev.includes(module.id) ? prev.filter(id => id !== module.id) : [...prev, module.id])}
                            className="w-full p-4 md:p-5 flex items-center justify-between hover:bg-white/5 transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center">
                                <BookOpen className="w-4 h-4 text-zinc-400" />
                              </div>
                              <span className="font-bold">{module.title}</span>
                            </div>
                            {openModules.includes(module.id) ? <ChevronUp className="w-5 h-5 text-zinc-500" /> : <ChevronDown className="w-5 h-5 text-zinc-500" />}
                          </button>

                        {openModules.includes(module.id) && (
                          <div className="px-4 md:px-5 pb-4 md:pb-5 grid grid-cols-1 gap-3">
                            {(module.lessons || []).map((lesson) => (
                              <div key={lesson.id} className={cn(
                                "flex flex-col md:flex-row items-start md:items-center justify-between p-4 rounded-xl border transition-all gap-4",
                                lesson.status === 'approved' && "bg-[#22c55e]/5 border-[#22c55e]/30",
                                lesson.status === 'pending_review' && "bg-[#eab308]/5 border-[#eab308]/40 shadow-[0_0_15px_rgba(234,179,8,0.1)]",
                                lesson.status === 'unlocked' && "bg-[#3b82f6]/5 border-[#3b82f6]/30",
                                lesson.status === 'locked' && "bg-black/40 border-white/5"
                              )}>
                                <div className="flex items-center gap-4 w-full md:w-auto flex-1 min-w-0">
                                  {lesson.has_exercise ? (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedLessonForExercise(lesson);
                                        setShowStudentExerciseModal(true);
                                        setStudentExerciseFeedback("");
                                      }}
                                      className="w-10 h-10 md:w-12 md:h-12 rounded-lg overflow-hidden flex-shrink-0 relative group bg-black/40"
                                    >
                                      <img
                                        src={lesson.exercise_thumbnail_url || lesson.exercise_video_url ? (lesson.exercise_thumbnail_url || "https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=200") : "https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=200"}
                                        alt="Envio do Aluno"
                                        className="w-full h-full object-cover opacity-70 group-hover:opacity-100 transition-opacity"
                                        onError={(e) => { (e.currentTarget as HTMLImageElement).src = "https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=200"; }}
                                      />
                                      <div className="absolute inset-0 flex items-center justify-center bg-black/40 group-hover:bg-black/60 transition-colors">
                                        <Play className="w-5 h-5 md:w-6 md:h-6 text-white fill-white" />
                                      </div>
                                    </button>
                                  ) : (
                                    <div className="w-10 h-10 md:w-12 md:h-12 rounded-lg bg-black/40 flex items-center justify-center overflow-hidden relative">
                                      <Video className="w-4 h-4 md:w-5 md:h-5 text-zinc-600" />
                                      <div className="absolute inset-0 bg-black/20" />
                                    </div>
                                  )}
                                  <div className="flex-1 min-w-0">
                                    <p className={cn(
                                      "text-sm font-bold truncate",
                                      lesson.status === 'locked' ? "text-zinc-500" : "text-white"
                                    )}>
                                      {lesson.title}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 mt-1">
                                      <span className={cn(
                                        "text-[0.625rem] font-black uppercase tracking-wider",
                                        lesson.status === 'approved' && "text-[#22c55e]",
                                        lesson.status === 'pending_review' && "text-[#eab308]",
                                        lesson.status === 'unlocked' && "text-[#3b82f6]",
                                        lesson.status === 'locked' && "text-zinc-600"
                                      )}>
                                        {lesson.status === 'approved' && "✅ AULA APROVADA"}
                                        {lesson.status === 'pending_review' && "🕒 VIDEO ENVIADO"}
                                        {lesson.status === 'unlocked' && "🔓 LIBERADA"}
                                        {lesson.status === 'locked' && "🔒 BLOQUEADA"}
                                      </span>
                                      {lesson.has_exercise && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedLessonForExercise(lesson);
                                            setShowStudentExerciseModal(true);
                                            setStudentExerciseFeedback("");
                                          }}
                                          className="px-2 py-0.5 rounded-full border border-[#eab308]/50 text-[#eab308] text-[0.625rem] font-bold active:scale-95 transition-transform"
                                        >
                                          Ver treino
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-4 w-full md:w-auto">
                                  <button
                                    onClick={() => toggleLessonLock(lesson.id, lesson.is_locked)}
                                    className={cn(
                                      "w-12 h-6 rounded-full relative transition-all duration-300 flex-shrink-0",
                                      lesson.is_locked ? "bg-zinc-800" : "bg-[#22c55e]"
                                    )}
                                  >
                                    <div className={cn(
                                      "absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-300 shadow-sm",
                                      lesson.is_locked ? "left-1" : "left-7"
                                    )} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                    </div>
                  )}

                  {/* === VISÃO NOVA: PRONTUÁRIO POR INSTRUMENTO (FASE 2) === */}
                  {studentLessonsSubTab === 'prontuario' && (() => {
                    const instrumentName = selectedStudentInstrument || selectedStudent.instruments?.[0] || null;
                    const course = courses.find(c => c.name.toLowerCase() === instrumentName?.toLowerCase()) || null;
                    const modulesOfInstrument = (modules || []).filter((m: any) => course ? m.instrument_id === course.id : false);
                    type AnyLesson = { id: string; module_id?: string; title?: string };
                    const lessonsOfInstrument: AnyLesson[] = modulesOfInstrument.flatMap((m: any) => (m.lessons || []) as AnyLesson[]);
                    return (
                      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5 bg-[#050505]">
                        {prontuarioLoading && (
                          <div className="flex items-center gap-3 text-sm text-zinc-400 py-10 justify-center">
                            <Loader2 className="animate-spin" size={20} /> Carregando prontuário...
                          </div>
                        )}

                        {!prontuarioLoading && !course && (
                          <div className="rounded-2xl border border-white/5 bg-zinc-900/40 p-8 text-center text-zinc-500">
                            Nenhum instrumento selecionado para este aluno.
                          </div>
                        )}

                        {!prontuarioLoading && course && (
                          <>
                            {/* CARD POSIÇÃO ATUAL */}
                            <div className="rounded-2xl border border-[#22c55e]/20 bg-gradient-to-br from-[#0d1a10]/50 to-zinc-900/20 overflow-hidden">
                              <div className="p-4 md:p-5 border-b border-white/5 flex items-center gap-3">
                                <NotebookPen size={18} className="text-[#22c55e]" />
                                <div className="flex flex-col">
                                  <h4 className="font-bold">Posição Atual</h4>
                                  <p className="text-xs text-zinc-500">Trilha: {course.name} — {selectedStudent.full_name}</p>
                                </div>
                                <div className="ml-auto">
                                  <button
                                    type="button"
                                    onClick={salvarProntuario}
                                    disabled={prontuarioSaving}
                                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#22c55e] text-black text-sm font-bold hover:brightness-110 disabled:opacity-60 active:scale-95 transition-all"
                                  >
                                    {prontuarioSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Salvar
                                  </button>
                                </div>
                              </div>
                              <div className="p-4 md:p-5 space-y-5">
                                <div className="grid md:grid-cols-2 gap-4">
                                  <div className="space-y-2">
                                    <label className="text-[0.6875rem] uppercase tracking-wider font-bold text-zinc-500">Módulo atual</label>
                                    <select
                                      value={prontuarioCurrentModuleId}
                                      onChange={(e) => setProntuarioCurrentModuleId(e.target.value)}
                                      className="w-full h-12 bg-zinc-900 border border-white/10 px-4 rounded-xl text-sm focus:outline-none focus:border-[#22c55e]/50 transition-colors"
                                    >
                                      <option value="">— Nenhum / ainda não começou —</option>
                                      {modulesOfInstrument.map((m: any) => (
                                        <option key={m.id} value={m.id}>{`Módulo ${m.order ?? ''} — ${m.title}`.trim()}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="space-y-2">
                                    <label className="text-[0.6875rem] uppercase tracking-wider font-bold text-zinc-500">Última aula concluída</label>
                                    <select
                                      value={prontuarioLastLessonId}
                                      onChange={(e) => setProntuarioLastLessonId(e.target.value)}
                                      className="w-full h-12 bg-zinc-900 border border-white/10 px-4 rounded-xl text-sm focus:outline-none focus:border-[#22c55e]/50 transition-colors"
                                    >
                                      <option value="">— Nenhuma —</option>
                                      {lessonsOfInstrument.map((l: any, idx: number) => (
                                        <option key={l.id} value={l.id}>
                                          Aula {l.order ?? (idx + 1)} — {l.title || l.id.slice(0, 8)}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[0.6875rem] uppercase tracking-wider font-bold text-zinc-500 flex items-center gap-2">
                                    <FileText size={14} /> Observação sobre a posição atual
                                  </label>
                                  <textarea
                                    value={prontuarioPositionNote}
                                    onChange={(e) => setProntuarioPositionNote(e.target.value)}
                                    placeholder="Ex: Travou na pestana do acorde F. Praticar 10min/dia antes da próxima aula..."
                                    rows={3}
                                    className="w-full bg-zinc-900 border border-white/10 px-4 py-3 rounded-xl text-sm focus:outline-none focus:border-[#22c55e]/50 transition-colors resize-none"
                                  />
                                </div>
                                {prontuarioEnrollment && (
                                  <div className="flex flex-wrap items-center gap-4 pt-2 text-[0.6875rem] text-zinc-500 border-t border-white/5">
                                    <span>ID: <span className="font-mono">{prontuarioEnrollment.id.slice(0, 10)}...</span></span>
                                    <span>Criado em: {new Date(prontuarioEnrollment.created_at).toLocaleDateString('pt-BR')}</span>
                                    {prontuarioEnrollment.updated_at && (
                                      <span>Última atualização: {new Date(prontuarioEnrollment.updated_at).toLocaleString('pt-BR')}</span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* FORM ADICIONAR ANOTAÇÃO */}
                            <div className="rounded-2xl border border-white/5 bg-zinc-900/20 overflow-hidden">
                              <div className="p-4 md:p-5 border-b border-white/5 flex items-center gap-3">
                                <Plus size={18} className="text-zinc-300" />
                                <h4 className="font-bold">Adicionar Anotação</h4>
                              </div>
                              <div className="p-4 md:p-5 space-y-3">
                                <input
                                  type="text"
                                  value={novaNotaTitulo}
                                  onChange={(e) => setNovaNotaTitulo(e.target.value)}
                                  placeholder="Título (opcional): Ex: Observações pós-aula 12/08"
                                  className="w-full h-11 bg-zinc-900 border border-white/10 px-4 rounded-xl text-sm focus:outline-none focus:border-[#22c55e]/40 transition-colors"
                                />
                                <textarea
                                  value={novaNotaCorpo}
                                  onChange={(e) => setNovaNotaCorpo(e.target.value)}
                                  placeholder="Escreva aqui a anotação pedagógica (postura, dificuldades, próximos passos)..."
                                  rows={4}
                                  className="w-full bg-zinc-900 border border-white/10 px-4 py-3 rounded-xl text-sm focus:outline-none focus:border-[#22c55e]/40 transition-colors resize-none"
                                />
                                <div className="flex justify-end">
                                  <button
                                    type="button"
                                    onClick={adicionarAnotacao}
                                    disabled={novaNotaSalvando || !novaNotaCorpo.trim()}
                                    className="flex items-center gap-2 px-5 py-2 rounded-xl bg-zinc-100 text-black text-sm font-bold hover:bg-white disabled:opacity-50 active:scale-95 transition-all"
                                  >
                                    {novaNotaSalvando ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                                    Adicionar
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* HISTÓRICO DE ANOTAÇÕES */}
                            <div className="space-y-3">
                              <div className="flex items-center justify-between px-2">
                                <h4 className="font-bold text-zinc-200">Histórico ({prontuarioNotes.length})</h4>
                              </div>
                              {prontuarioNotes.length === 0 && (
                                <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center text-zinc-500 text-sm">
                                  Nenhuma anotação registrada para este instrumento ainda.
                                </div>
                              )}
                              {prontuarioNotes.map((n) => (
                                <div key={n.id} className="rounded-2xl border border-white/5 bg-zinc-900/30 p-4 md:p-5">
                                  {editingNoteId === n.id ? (
                                    <div className="space-y-3">
                                      <input
                                        type="text"
                                        value={editingNoteTitulo}
                                        onChange={(e) => setEditingNoteTitulo(e.target.value)}
                                        placeholder="Título"
                                        className="w-full h-10 bg-zinc-800 border border-white/10 px-3 rounded-lg text-sm focus:outline-none focus:border-[#22c55e]/40"
                                      />
                                      <textarea
                                        value={editingNoteCorpo}
                                        onChange={(e) => setEditingNoteCorpo(e.target.value)}
                                        rows={4}
                                        className="w-full bg-zinc-800 border border-white/10 px-3 py-2 rounded-lg text-sm focus:outline-none focus:border-[#22c55e]/40 resize-none"
                                      />
                                      <div className="flex items-center justify-end gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setEditingNoteId(null)}
                                          className="px-3 py-1.5 rounded-lg text-xs font-bold text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                                        >Cancelar</button>
                                        <button
                                          type="button"
                                          onClick={() => editarAnotacao(n.id)}
                                          disabled={editingNoteSalvando}
                                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22c55e] text-black text-xs font-bold disabled:opacity-60 active:scale-95 transition-all"
                                        >
                                          {editingNoteSalvando ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Salvar
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <>
                                      <div className="flex items-start justify-between gap-4">
                                        <div className="flex-1 min-w-0">
                                          {(n.title || '').trim() ? (
                                            <h5 className="font-bold text-sm mb-2">{n.title}</h5>
                                          ) : null}
                                          <pre className="whitespace-pre-wrap break-words text-sm text-zinc-300 font-sans">{n.body}</pre>
                                          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.6875rem] text-zinc-500">
                                            <span>Por: <span className="text-zinc-300 font-medium">{n.profiles?.full_name || n.profiles?.username || 'Professor'}</span></span>
                                            <span>{new Date(n.created_at).toLocaleString('pt-BR')}</span>
                                            {n.updated_at && new Date(n.updated_at).getTime() > new Date(n.created_at).getTime() + 2000 && (
                                              <span>Editado em: {new Date(n.updated_at).toLocaleString('pt-BR')}</span>
                                            )}
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-1 flex-shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingNoteId(n.id);
                                              setEditingNoteTitulo(n.title || '');
                                              setEditingNoteCorpo(n.body);
                                            }}
                                            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors"
                                            title="Editar"
                                          >
                                            <Pencil size={14} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (confirm(`Excluir esta anotação?`)) void excluirAnotacao(n.id);
                                            }}
                                            disabled={deletedNoteId === n.id}
                                            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-50 transition-colors"
                                            title="Excluir"
                                          >
                                            {deletedNoteId === n.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                                          </button>
                                        </div>
                                      </div>
                                    </>
                                  )}
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {/* === VISÃO NOVA: DIÁRIO DE TREINO (FASE 3 - Professor) === */}
                  {studentLessonsSubTab === 'treinos' && (
                    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5 bg-[#050505]">
                      {practiceLogsLoading && (
                        <div className="flex items-center gap-3 text-sm text-zinc-400 py-10 justify-center">
                          <Loader2 className="animate-spin" size={20} /> Carregando histórico de treinos...
                        </div>
                      )}

                      {!practiceLogsLoading && (
                        <>
                          {/* Header Stats */}
                          <div className="rounded-2xl border border-[#f97316]/15 bg-gradient-to-br from-[#1a0d05]/40 via-zinc-900/30 to-black overflow-hidden">
                            <div className="p-4 md:p-5 border-b border-white/5 flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-[#f97316]/15 flex items-center justify-center">
                                <Dumbbell className="w-5 h-5 text-[#f97316]" />
                              </div>
                              <div>
                                <h4 className="font-bold text-white">Consistência de Treino</h4>
                                <p className="text-xs text-zinc-500">Aluno: {selectedStudent?.full_name}</p>
                              </div>
                              <div className="ml-auto flex items-center gap-2">
                                {practiceStatsTeacher.todayDone ? (
                                  <span className="px-2.5 py-1 rounded-full bg-[#22c55e]/15 text-[#22c55e] text-[0.6875rem] font-black uppercase tracking-wider border border-[#22c55e]/30">Hoje treinou ✅</span>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-full bg-zinc-800/60 text-zinc-400 text-[0.6875rem] font-black uppercase tracking-wider border border-white/5">Sem registro hoje</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => fetchPracticeLogs(selectedStudent, true)}
                                  className="w-9 h-9 rounded-lg border border-white/10 bg-zinc-900 text-zinc-400 hover:text-white hover:bg-zinc-800 flex items-center justify-center transition-all active:scale-95"
                                  title="Atualizar"
                                >
                                  <Loader2 size={16} className={cn(practiceLogsLoading && 'animate-spin')} />
                                </button>
                              </div>
                            </div>

                            <div className="p-4 md:p-5 grid grid-cols-2 md:grid-cols-4 gap-3">
                              <div className="rounded-xl bg-black/40 border border-white/5 p-3.5">
                                <div className="text-zinc-500 text-[0.65rem] font-black uppercase tracking-wider mb-1">7 dias</div>
                                <div className="text-white font-black text-2xl tabular-nums">{practiceStatsTeacher.last7Min}<span className="text-zinc-500 text-xs font-bold ml-0.5">min</span></div>
                                <div className="text-zinc-500 text-[0.6875rem] mt-1">Total semana</div>
                              </div>
                              <div className="rounded-xl bg-black/40 border border-white/5 p-3.5">
                                <div className="text-zinc-500 text-[0.65rem] font-black uppercase tracking-wider mb-1">30 dias</div>
                                <div className="text-white font-black text-2xl tabular-nums">{practiceStatsTeacher.last30Min}<span className="text-zinc-500 text-xs font-bold ml-0.5">min</span></div>
                                <div className="text-zinc-500 text-[0.6875rem] mt-1">Dias ativos: <span className="text-white font-bold">{practiceStatsTeacher.daysTrained}</span></div>
                              </div>
                              <div className="rounded-xl bg-black/40 border border-white/5 p-3.5">
                                <div className="text-zinc-500 text-[0.65rem] font-black uppercase tracking-wider mb-1">Sequência</div>
                                <div className="text-white font-black text-2xl tabular-nums flex items-center gap-1">
                                  {practiceStatsTeacher.streak}<span className="text-zinc-500 text-xs font-bold">dias</span>
                                  {practiceStatsTeacher.streak >= 3 && <span className="text-base">🔥</span>}
                                </div>
                                <div className="text-zinc-500 text-[0.6875rem] mt-1">Dias consecutivos</div>
                              </div>
                              <div className="rounded-xl bg-black/40 border border-white/5 p-3.5">
                                <div className="text-zinc-500 text-[0.65rem] font-black uppercase tracking-wider mb-1">Total geral</div>
                                <div className="text-white font-black text-2xl tabular-nums">{Math.floor(practiceStatsTeacher.totalMin / 60)}<span className="text-zinc-500 text-xs font-bold ml-0.5">h</span> {practiceStatsTeacher.totalMin % 60}<span className="text-zinc-500 text-xs font-bold ml-0.5">m</span></div>
                                <div className="text-zinc-500 text-[0.6875rem] mt-1">Todos os registros</div>
                              </div>
                            </div>
                          </div>

                          {/* Histórico completo */}
                          <div className="rounded-2xl border border-white/5 bg-zinc-900/20 overflow-hidden">
                            <div className="px-4 md:px-5 py-3.5 border-b border-white/5 flex items-center gap-2">
                              <CalendarDays className="w-4 h-4 text-[#f97316]" />
                              <span className="text-white font-bold text-sm">Histórico de treinos</span>
                              <span className="ml-auto text-zinc-500 text-xs font-bold">{practiceLogs.length} registros</span>
                            </div>

                            {!practiceLogs.length ? (
                              <div className="p-10 text-center">
                                <Dumbbell className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
                                <p className="text-zinc-500 font-bold">Nenhum treino registrado ainda</p>
                                <p className="text-zinc-600 text-xs mt-1">Quando o aluno registrar um treino, ele aparecerá aqui.</p>
                              </div>
                            ) : (
                              <div className="divide-y divide-white/5">
                                {practiceLogs.map((log) => {
                                  const d = new Date(log.practice_date + 'T00:00:00');
                                  const diaSemana = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][d.getDay()];
                                  const dataStr = `${diaSemana}, ${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
                                  const durH = Math.floor((log.duration_minutes||0) / 60);
                                  const durM = (log.duration_minutes||0) % 60;
                                  return (
                                    <div key={log.id} className="p-4 md:p-5 hover:bg-white/[0.02] transition-colors">
                                      <div className="flex items-start gap-4">
                                        <div className="w-11 h-11 rounded-xl bg-[#f97316]/10 border border-[#f97316]/20 flex items-center justify-center flex-shrink-0">
                                          <Dumbbell className="w-5 h-5 text-[#f97316]" />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                          <div className="flex items-center gap-2 flex-wrap mb-1">
                                            <span className="text-white font-bold text-sm">{dataStr}</span>
                                            <span className="px-2 py-0.5 rounded-full bg-[#22c55e]/10 text-[#22c55e] text-[0.6875rem] font-black tabular-nums border border-[#22c55e]/20">
                                              {durH > 0 ? `${durH}h ` : ''}{durM > 0 ? `${durM}min` : (durH > 0 ? '' : `${log.duration_minutes}min`)}
                                            </span>
                                          </div>
                                          {log.notes ? (
                                            <p className="text-zinc-300 text-sm whitespace-pre-wrap break-words leading-relaxed">{log.notes}</p>
                                          ) : (
                                            <p className="text-zinc-600 text-xs italic">Sem observações</p>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-zinc-600">
            <div className="w-20 h-20 rounded-full bg-zinc-900 flex items-center justify-center mb-6">
              <Users className="w-10 h-10" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Selecione um aluno</h3>
            <p className="text-sm max-w-xs text-center">Escolha um aluno na lista ao lado para gerenciar suas aulas ou enviar mensagens.</p>
          </div>
        )}
      </main>

      {/* Modal: Visualizar Exercicio do Aluno + Aprovar + Feedback */}
      {showStudentExerciseModal && selectedLessonForExercise && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[120] flex items-center justify-center p-3 md:p-6">
          <div className="w-full max-w-3xl max-h-[95vh] overflow-y-auto bg-zinc-900 rounded-3xl border border-white/5 shadow-2xl">
            {/* Header */}
            <div className="flex items-start justify-between gap-4 p-5 md:p-6 border-b border-white/5">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  <span className={cn(
                    "px-3 py-1 rounded-full text-[0.6875rem] font-black uppercase tracking-wider",
                    selectedLessonForExercise.status === 'approved' && "bg-[#22c55e] text-black",
                    selectedLessonForExercise.status === 'pending_review' && "bg-[#eab308] text-black",
                    selectedLessonForExercise.status === 'unlocked' && "bg-[#3b82f6] text-white",
                    (!selectedLessonForExercise.status || selectedLessonForExercise.status === 'locked') && "bg-zinc-800 text-zinc-500"
                  )}>
                    {selectedLessonForExercise.status === 'approved' && "✅ Aula Aprovada"}
                    {selectedLessonForExercise.status === 'pending_review' && "🕒 Aguardando Avaliacao"}
                    {selectedLessonForExercise.status === 'unlocked' && "🔓 Liberada para Estudo"}
                    {(selectedLessonForExercise.status === 'locked' || !selectedLessonForExercise.status) && "🔒 Bloqueada"}
                  </span>
                </div>
                <h2 className="text-xl md:text-2xl font-bold text-white truncate">{selectedLessonForExercise.title}</h2>
                <p className="text-zinc-500 text-xs md:text-sm mt-1">Envio do exercicio do aluno - {selectedStudent?.full_name}</p>
              </div>
              <button
                onClick={() => {
                  setShowStudentExerciseModal(false);
                  setSelectedLessonForExercise(null);
                  setStudentExerciseFeedback("");
                  if (exerciseTeacherVideoRef.current) { try { exerciseTeacherVideoRef.current.pause(); } catch (e) {} }
                }}
                className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors flex-shrink-0"
              >
                <X size={20}/>
              </button>
            </div>

            {/* Video Player */}
            <div className="bg-black aspect-video w-full">
              {selectedLessonForExercise.exercise_video_url ? (
                <video
                  ref={exerciseTeacherVideoRef}
                  src={selectedLessonForExercise.exercise_video_url}
                  controls
                  className="w-full h-full object-contain"
                  playsInline
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-500">
                  Sem video disponivel para este envio.
                </div>
              )}
            </div>

            {/* Acoes + Feedback */}
            <div className="p-5 md:p-6 space-y-5">
              {/* Aprovar Aula */}
              <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3 p-4 rounded-2xl bg-[#22c55e]/5 border border-[#22c55e]/20">
                <div className="flex-1">
                  <h3 className="font-bold text-white text-sm">Concluir e Aprovar Treino</h3>
                  <p className="text-zinc-500 text-xs mt-0.5">Marca a aula como APROVADA para o aluno.</p>
                </div>
                <button
                  onClick={() => approveLesson(selectedLessonForExercise)}
                  disabled={approvingLesson || selectedLessonForExercise.status === 'approved'}
                  className={cn(
                    "px-5 py-3 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2 flex-shrink-0",
                    selectedLessonForExercise.status === 'approved'
                      ? "bg-[#22c55e]/20 text-[#22c55e] cursor-default"
                      : approvingLesson
                        ? "bg-[#22c55e]/50 text-black/60 cursor-wait"
                        : "bg-[#22c55e] text-black active:scale-95 hover:brightness-110"
                  )}
                >
                  {approvingLesson ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Processando...</>
                  ) : selectedLessonForExercise.status === 'approved' ? (
                    <><CheckCircle2 className="w-5 h-5" /> Aprovado</>
                  ) : (
                    <><CheckCircle2 className="w-5 h-5" /> Aprovar Treino / Concluir Aula</>
                  )}
                </button>
              </div>

              {/* Feedback Chat */}
              <div className="p-4 rounded-2xl bg-[#3b82f6]/5 border border-[#3b82f6]/20 space-y-3">
                <div>
                  <h3 className="font-bold text-white text-sm flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-[#3b82f6]" />
                    Enviar Feedback para o Chat
                  </h3>
                  <p className="text-zinc-500 text-xs mt-0.5">
                    O comentario sera salvo no chat (juntamente com o link do video do treino, se existir).
                  </p>
                </div>
                <textarea
                  value={studentExerciseFeedback}
                  onChange={(e) => setStudentExerciseFeedback(e.target.value)}
                  placeholder="Escreva seu feedback para o aluno aqui... (Ex: 'Excelente execucao, continue praticando a mudanca de acorde!')"
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-white/5 rounded-2xl p-4 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#3b82f6]/40 resize-none"
                />
                <button
                  onClick={() => sendLessonFeedback(selectedLessonForExercise)}
                  disabled={sendingFeedback || !studentExerciseFeedback.trim()}
                  className={cn(
                    "w-full px-5 py-3 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2",
                    (sendingFeedback || !studentExerciseFeedback.trim())
                      ? "bg-zinc-800 text-zinc-500 cursor-not-allowed"
                      : "bg-[#3b82f6] text-white active:scale-95 hover:brightness-110"
                  )}
                >
                  {sendingFeedback ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Enviando...</>
                  ) : (
                    <><Send className="w-4 h-4" /> Enviar feedback para o Chat</>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Cadastro */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-2xl font-bold text-white">Novo Aluno</h2>
                <p className="text-zinc-500 text-sm">Preencha os dados para criar o acesso.</p>
              </div>
              <button onClick={() => setShowAddModal(false)} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors">
                <X size={20}/>
              </button>
            </div>

            <form onSubmit={handleAddStudent} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Nome Completo</label>
                <input 
                  placeholder="Ex: João Silva" 
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>
              
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Usuário</label>
                <input 
                  placeholder="Ex: joao.silva" 
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Senha</label>
                <div className="relative">
                  <input 
                    type={showPassword ? "text" : "password"}
                    placeholder="••••••••" 
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-6 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white transition-colors"
                  >
                    {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Telefone</label>
                <input 
                  placeholder="Ex: (11) 99999-9999" 
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Instrumentos</label>
                <div className="flex flex-wrap gap-2">
                  {courses.map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedInstruments(prev => 
                          prev.includes(c.name) 
                            ? prev.filter(i => i !== c.name) 
                            : [...prev, c.name]
                        );
                      }}
                      className={cn(
                        "px-4 py-2 rounded-xl text-sm font-medium transition-colors border",
                        selectedInstruments.includes(c.name)
                          ? "bg-[#22c55e] border-[#22c55e] text-black"
                          : "bg-zinc-800 border-white/10 text-zinc-300 hover:bg-zinc-700"
                      )}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 rounded-2xl font-bold text-white transition-all active:scale-[0.98] mt-4 flex items-center justify-center bg-gradient-to-r from-[#22c55e] to-[#16a34a] shadow-lg shadow-green-500/10"
              >
                {loading ? <Loader2 className="animate-spin" size={20} /> : "CADASTRAR ALUNO"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Edição de Aluno */}
      {showEditStudentModal && editingStudent && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-2xl font-bold text-white">Editar Aluno</h2>
                <p className="text-zinc-500 text-sm">Atualize os dados do aluno.</p>
              </div>
              <button onClick={() => { setShowEditStudentModal(false); setEditingStudent(null); }} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors">
                <X size={20}/>
              </button>
            </div>

            <form onSubmit={handleEditStudent} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Nome Completo</label>
                <input 
                  placeholder="Ex: João Silva" 
                  value={editStudentName}
                  onChange={e => setEditStudentName(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Telefone</label>
                <input 
                  placeholder="Ex: (11) 99999-9999" 
                  value={editStudentPhone}
                  onChange={e => setEditStudentPhone(e.target.value)}
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Instrumentos</label>
                <div className="flex flex-wrap gap-2">
                  {courses.map(c => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setEditSelectedInstruments(prev => 
                          prev.includes(c.name) 
                            ? prev.filter(i => i !== c.name) 
                            : [...prev, c.name]
                        );
                      }}
                      className={cn(
                        "px-4 py-2 rounded-xl text-sm font-medium transition-colors border",
                        editSelectedInstruments.includes(c.name)
                          ? "bg-[#22c55e] border-[#22c55e] text-black"
                          : "bg-zinc-800 border-white/10 text-zinc-300 hover:bg-zinc-700"
                      )}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 rounded-2xl font-bold text-white transition-all active:scale-[0.98] mt-4 flex items-center justify-center bg-gradient-to-r from-[#22c55e] to-[#16a34a] shadow-lg shadow-green-500/10"
              >
                {loading ? <Loader2 className="animate-spin" size={20} /> : "SALVAR ALTERAÇÕES"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Adicionar Curso */}
      {showAddCourseModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-2xl font-bold text-white">Novo Curso</h2>
                <p className="text-zinc-500 text-sm">Adicione um novo instrumento/curso.</p>
              </div>
              <button onClick={() => setShowAddCourseModal(false)} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors">
                <X size={20}/>
              </button>
            </div>

            <form onSubmit={handleAddCourse} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Nome do Curso</label>
                <input 
                  placeholder="Ex: Violão Clássico" 
                  value={courseName}
                  onChange={e => setCourseName(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 rounded-2xl font-bold text-white transition-all active:scale-[0.98] mt-4 flex items-center justify-center bg-gradient-to-r from-[#22c55e] to-[#16a34a] shadow-lg shadow-green-500/10"
              >
                {loading ? <Loader2 className="animate-spin" size={20} /> : "ADICIONAR CURSO"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Editar Curso */}
      {showEditCourseModal && editingCourse && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-2xl font-bold text-white">Editar Curso</h2>
                <p className="text-zinc-500 text-sm">Altere o nome do curso e gerencie módulos.</p>
              </div>
              <button onClick={() => { setShowEditCourseModal(false); setEditingCourse(null); }} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors">
                <X size={20}/>
              </button>
            </div>

            <form onSubmit={handleEditCourse} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Nome do Curso</label>
                <input 
                  placeholder="Ex: Violão Clássico" 
                  value={courseName}
                  onChange={e => setCourseName(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>

              <div className="border-t border-white/5 pt-6 mt-2">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-white">Módulos</h3>
                  <button
                    onClick={(e) => { 
                      e.preventDefault(); 
                      setSelectedCourseForModule(editingCourse?.id || null);
                      setShowAddModuleModal(true); 
                    }}
                    className="flex items-center gap-2 text-[#22c55e] text-sm font-bold hover:text-[#16a34a] transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar Módulo
                  </button>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {courseModules.map(module => (
                    <div key={module.id} className="flex items-center justify-between p-3 rounded-xl bg-zinc-800/50 border border-white/5">
                      <span className="text-sm text-white">{module.title}</span>
                      <button
                        className="p-2 text-zinc-500 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 rounded-2xl font-bold text-white transition-all active:scale-[0.98] mt-4 flex items-center justify-center bg-gradient-to-r from-[#22c55e] to-[#16a34a] shadow-lg shadow-green-500/10"
              >
                {loading ? <Loader2 className="animate-spin" size={20} /> : "SALVAR ALTERAÇÕES"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Adicionar Módulo */}
      {showAddModuleModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-2xl font-bold text-white">Novo Módulo</h2>
                <p className="text-zinc-500 text-sm">Adicione um novo módulo ao curso.</p>
              </div>
              <button onClick={() => setShowAddModuleModal(false)} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors">
                <X size={20}/>
              </button>
            </div>

            <form onSubmit={handleAddModule} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Curso</label>
                <select 
                  value={selectedCourseForModule || ""}
                  onChange={e => setSelectedCourseForModule(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none"
                >
                  <option value="">Selecione um curso</option>
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>{course.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Título do Módulo</label>
                <input 
                  placeholder="Ex: Módulo 1 - Fundamentos" 
                  value={moduleTitle}
                  onChange={e => setModuleTitle(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>
              
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Descrição (opcional)</label>
                <textarea 
                  placeholder="Breve descrição do módulo..." 
                  value={moduleDescription}
                  onChange={e => setModuleDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-white/5 px-6 py-4 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 rounded-2xl font-bold text-white transition-all active:scale-[0.98] mt-4 flex items-center justify-center bg-gradient-to-r from-[#22c55e] to-[#16a34a] shadow-lg shadow-green-500/10"
              >
                {loading ? <Loader2 className="animate-spin" size={20} /> : "ADICIONAR MÓDULO"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Reprodução de Vídeo */}
      {selectedLessonForModal && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[100] flex items-center justify-center p-4">
          <div className="w-full max-w-4xl bg-zinc-900 rounded-3xl border border-white/5 overflow-hidden">
            <div className="flex justify-between items-center p-4 border-b border-white/5">
              <h2 className="text-xl font-bold text-white">{selectedLessonForModal.title}</h2>
              <button 
                onClick={() => setSelectedLessonForModal(null)} 
                className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
              >
                <X size={20}/>
              </button>
            </div>
            <div className="p-4">
              {selectedLessonForModal.video_url && (
                <video 
                  src={selectedLessonForModal.video_url} 
                  controls 
                  autoPlay
                  className="w-full aspect-video rounded-xl bg-black"
                />
              )}
              {selectedLessonForModal.description && (
                <p className="text-zinc-400 mt-4 text-sm">{selectedLessonForModal.description}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Upload de Vídeo */}
      {showUploadModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-2xl font-bold text-white">Novo Vídeo de Aula</h2>
                <p className="text-zinc-500 text-sm">Preencha os dados e envie o vídeo.</p>
              </div>
              <button onClick={() => setShowUploadModal(false)} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors">
                <X size={20}/>
              </button>
            </div>

            <form onSubmit={handleUploadVideo} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Título do Vídeo</label>
                <input 
                  placeholder="Ex: Postura Correta para Tocar" 
                  value={videoTitle}
                  onChange={e => setVideoTitle(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>
              
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Descrição (opcional)</label>
                <textarea 
                  placeholder="Breve descrição do vídeo..." 
                  value={videoDescription}
                  onChange={e => setVideoDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-white/5 px-6 py-4 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Módulo</label>
                <select 
                  value={selectedModule}
                  onChange={e => setSelectedModule(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none"
                >
                  <option value="">Selecione um módulo</option>
                  {courseModules.map((module) => (
                    <option key={module.id} value={module.id}>{module.title}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Arquivo de Vídeo</label>
                <div className="relative">
                  <input 
                    type="file"
                    accept="video/*"
                    onChange={e => setSelectedVideoFile(e.target.files ? e.target.files[0] : null)}
                    required
                    className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-[#22c55e] file:text-black hover:file:bg-[#16a34a]"
                  />
                </div>
              </div>

              {/* Barra de Progresso do Upload */}
              {uploading && (
                <div className="space-y-2 mt-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-400">Enviando vídeo...</span>
                    <span className="text-[#22c55e] font-bold">{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-3 bg-zinc-800 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-[#22c55e] to-[#16a34a] transition-all duration-300 ease-out"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={uploading || !selectedVideoFile || !selectedModule}
                className="w-full h-14 rounded-2xl font-bold text-white transition-all active:scale-[0.98] mt-4 flex items-center justify-center bg-gradient-to-r from-[#22c55e] to-[#16a34a] shadow-lg shadow-green-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {uploading ? <Loader2 className="animate-spin" size={20} /> : "ENVIAR VÍDEO"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Edição de Aula */}
      {showEditLessonModal && editingLesson && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-2xl font-bold text-white">Editar Aula</h2>
                <p className="text-zinc-500 text-sm">Atualize os dados da aula</p>
              </div>
              <button 
                onClick={() => {
                  setShowEditLessonModal(false);
                  setEditingLesson(null);
                }} 
                className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
              >
                <X size={20}/>
              </button>
            </div>

            <form onSubmit={handleEditLesson} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Título da Aula</label>
                <input 
                  placeholder="Título da aula" 
                  value={editLessonTitle}
                  onChange={e => setEditLessonTitle(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>
              
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Descrição (opcional)</label>
                <textarea 
                  placeholder="Breve descrição da aula..." 
                  value={editLessonDescription}
                  onChange={e => setEditLessonDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-white/5 px-6 py-4 rounded-2xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={deletingLesson}
                className="w-full h-14 rounded-2xl font-bold text-white transition-all active:scale-[0.98] mt-4 flex items-center justify-center bg-gradient-to-r from-[#22c55e] to-[#16a34a] shadow-lg shadow-green-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deletingLesson ? <Loader2 className="animate-spin" size={20} /> : "SALVAR ALTERAÇÕES"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
