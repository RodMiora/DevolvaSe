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
  ChevronRight,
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
  Download,
  HelpCircle,
  Volume2,
  Vibrate,
  Info,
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

type InstrumentRow = {
  id: string;
  name: string;
  emoji?: string;
  missing?: boolean;
  modules_count?: number;
  lessons_count?: number;
  is_fixed?: boolean;
};

type ModuleRow = {
  id: string;
  instrument_id: string;
  title: string;
  description?: string | null;
  long_description?: string | null;
  objectives?: string | null;
  estimated_hours?: number | null;
  difficulty?: "beginner" | "intermediate" | "advanced" | string | null;
  order?: number;
  lessons?: LessonRow[];
};

type LessonRow = {
  id: string;
  module_id: string;
  title: string;
  description?: string | null;
  long_description?: string | null;
  objectives?: string | null;
  difficulty?: "beginner" | "intermediate" | "advanced" | string;
  sheet_pdf_url?: string | null;
  sheet_pdf_name?: string | null;
  backing_track_url?: string | null;
  backing_track_name?: string | null;
  video_url?: string | null;
  order?: number;
};

interface Student {
  id: string;
  full_name: string;
  avatar_url?: string;
  instruments: string[];
  phone?: string | null;
  notes?: string | null;
  created_at?: string | null;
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

interface CourseVideoRow {
  id: string;
  teacher_id?: string | null;
  student_id?: string | null;
  course_id?: string | null;
  lesson_id?: string | null;
  course_lesson_id?: string | null;
  title: string;
  description?: string | null;
  video_url?: string | null;
  thumbnail_url?: string | null;
  created_at?: string | null;
  lesson?: { id: string; title: string; module?: { title: string } } | null;
  /** true = vídeo enviado ANTES da dissociação, ainda vivendo em lessons.video_url */
  is_legacy?: boolean;
}

/** Aula PRÓPRIA do curso (Meus Cursos) — título/descrição exibidos ao aluno. */
interface CourseLessonRow {
  id: string;
  course_id: string;
  module_id: string;
  title: string;
  description?: string | null;
  order?: number | null;
  library_lesson_id?: string | null;
}

/** ==== Meus Cursos no detalhe do aluno (aba Módulos) ====
 * Estrutura montada pelo professor (course_modules > course_lessons > course_videos)
 * com a liberação por aluno (student_course_video_access) por vídeo. */
interface StudentCourseVideoLite {
  id: string;
  title: string;
  video_url?: string | null;
  is_released: boolean;
}
interface StudentCourseLessonLite {
  id: string;
  title: string;
  videos: StudentCourseVideoLite[];
  exercise_id?: string | null;
  exercise_status?: string | null;
  exercise_feedback?: string | null;
  exercise_video_url?: string | null;
  exercise_thumbnail_url?: string | null;
  has_exercise: boolean;
}
interface StudentCourseModuleLite {
  id: string;
  title: string;
  lessons: StudentCourseLessonLite[];
}
interface StudentHistoryItem {
  id: string;
  title: string;
  status: string;
  feedback?: string | null;
  video_url?: string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
}

export default function TeacherDashboard() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'biblioteca' | 'biblioteca_musical' | 'cursos' | 'alunos' | 'config'>('dashboard');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [viewMode, setViewMode] = useState<'chat' | 'perfil_musical' | 'lessons'>('chat');
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseVideos, setCourseVideos] = useState<CourseVideo[]>([]);
  const [courseVideosList, setCourseVideosList] = useState<CourseVideoRow[]>([]);
  const [selectedCourseForUpload, setSelectedCourseForUpload] = useState<string | null>(null);
  const [selectedStudentForUpload, setSelectedStudentForUpload] = useState<string | null>(null);
  const [uploadAssocInstrumentId, setUploadAssocInstrumentId] = useState<string | null>(null);
  const [uploadAssocModuleId, setUploadAssocModuleId] = useState<string | null>(null);
  const [uploadAssocLessonId, setUploadAssocLessonId] = useState<string | null>(null);
  // Aula PRÓPRIA do curso (course_lessons) à qual o vídeo será vinculado (opcional).
  const [uploadAssocCourseLessonId, setUploadAssocCourseLessonId] = useState<string | null>(null);
  // Filtro da listagem de vídeos por aula própria do curso.
  const [videoFilterLessonId, setVideoFilterLessonId] = useState<string | null>(null);
  const [uploadAssocInstruments, setUploadAssocInstruments] = useState<InstrumentRow[]>([]);
  const [uploadAssocModules, setUploadAssocModules] = useState<ModuleRow[]>([]);
  const [uploadAssocLessons, setUploadAssocLessons] = useState<LessonRow[]>([]);
  const [deletingCourseVideo, setDeletingCourseVideo] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [modules, setModules] = useState<Module[]>([]);
  const [allModules, setAllModules] = useState<Module[]>([]);
  // ==== Meus Cursos no detalhe do aluno (aba Módulos do professor) ====
  const [studentCourseTree, setStudentCourseTree] = useState<StudentCourseModuleLite[]>([]);
  const [studentCourseOpenModules, setStudentCourseOpenModules] = useState<string[]>([]);
  // Rascunho de feedback (só texto) por aula de "Meus Cursos"
  const [courseFeedbackDrafts, setCourseFeedbackDrafts] = useState<Record<string, string>>({});
  const [savingCourseFeedbackId, setSavingCourseFeedbackId] = useState<string | null>(null);
  const [courseFeedbackSavedId, setCourseFeedbackSavedId] = useState<string | null>(null);
  const [viewStudentSubmission, setViewStudentSubmission] = useState<{ title: string; video_url: string | null } | null>(null);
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
  const [messageMenuPos, setMessageMenuPos] = useState<{ top: number; right: number } | null>(null);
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
        setMessageMenuPos(null);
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
  const [editStudentUsername, setEditStudentUsername] = useState("");
  const [editStudentUsernameOriginal, setEditStudentUsernameOriginal] = useState("");
  const [editStudentPassword, setEditStudentPassword] = useState("");
  const [editStudentNotes, setEditStudentNotes] = useState("");
  const [editStudentCreatedAt, setEditStudentCreatedAt] = useState<string | null>(null);
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [loadingCredentials, setLoadingCredentials] = useState(false);
  
  // Upload Video Form State
  const [videoTitle, setVideoTitle] = useState("");
  const [videoDescription, setVideoDescription] = useState("");
  const [selectedModule, setSelectedModule] = useState("");
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [courseModules, setCourseModules] = useState<Module[]>([]);
  // Aulas PRÓPRIAS do curso (Meus Cursos) — independentes da Biblioteca Guiada.
  const [courseLessons, setCourseLessons] = useState<CourseLessonRow[]>([]);
  const [showAddCourseLessonModal, setShowAddCourseLessonModal] = useState(false);
  const [courseLessonModuleId, setCourseLessonModuleId] = useState<string>("");
  const [courseLessonTitle, setCourseLessonTitle] = useState("");
  const [courseLessonDescription, setCourseLessonDescription] = useState("");
  const [expandedCourseModuleId, setExpandedCourseModuleId] = useState<string | null>(null);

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
  const [savingProfile, setSavingProfile] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [accountUsername, setAccountUsername] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [notifSound, setNotifSound] = useState(true);
  const [notifVibrate, setNotifVibrate] = useState(true);

  // Preferências de notificação (som/vibração) — persistidas localmente
  useEffect(() => {
    try {
      setNotifSound(localStorage.getItem("notif_sound") !== "0");
      setNotifVibrate(localStorage.getItem("notif_vibrate") !== "0");
    } catch {}
  }, []);


  // Student Lessons View State (colocado DEPOIS de teacherProfile pois usa em array deps
  const [selectedStudentInstrument, setSelectedStudentInstrument] = useState<string | null>(null);
  const [studentLessonsSubTab, setStudentLessonsSubTab] = useState<'modules' | 'prontuario' | 'treinos' | 'historico'>('modules');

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

  // ============================================================
  // HISTÓRICO DO ALUNO (linha do tempo de envios/aprovações)
  // ============================================================
  const [studentHistory, setStudentHistory] = useState<StudentHistoryItem[]>([]);
  const [studentHistoryLoading, setStudentHistoryLoading] = useState(false);
  const studentHistoryLastFetchRef = useRef<string>('');

  const fetchStudentHistory = useCallback(async (student: any, force = false) => {
    if (!student) { setStudentHistory([]); studentHistoryLastFetchRef.current = ''; return; }
    const cacheKey = `${student.id}`;
    if (!force && studentHistoryLastFetchRef.current === cacheKey && studentHistory.length > 0) return;
    studentHistoryLastFetchRef.current = cacheKey;
    setStudentHistoryLoading(true);
    try {
      const res = await apiFetch(`/students/${encodeURIComponent(student.id)}/history`, { method: 'GET' }, { prefix: 'Erro ao carregar histórico', throwOnError: false });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setStudentHistory(Array.isArray(data?.data) ? data.data : []);
      } else {
        setStudentHistory([]);
      }
    } catch (e) {
      console.warn('[history] fetch falhou:', e);
      setStudentHistory([]);
    } finally {
      if (studentHistoryLastFetchRef.current === cacheKey) setStudentHistoryLoading(false);
    }
  }, [studentHistory.length]);

  useEffect(() => {
    if (!selectedStudent) return;
    if (studentLessonsSubTab === 'historico' || studentHistory.length > 0) {
      void fetchStudentHistory(selectedStudent, studentLessonsSubTab === 'historico');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent?.id, studentLessonsSubTab]);

  useEffect(() => {
    if (!selectedStudent) { setStudentHistory([]); studentHistoryLastFetchRef.current = ''; return; }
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
        setAccountUsername((user.email || "").split("@")[0]);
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
    try {
      const params = new URLSearchParams();
      if (teacherId) params.append('teacher_id', teacherId);
      if (courseId) params.append('course_id', courseId);
      if (selectedStudent?.id) params.append('student_id', selectedStudent.id);

      const res = await apiFetch(
        `/course-videos?${params.toString()}`,
        { method: 'GET' },
        { throwOnError: false, prefix: 'Erro ao buscar vídeos do curso' }
      );
      if (res && res.ok) {
        const data = await res.json().catch(() => ({} as any));
        // O backend devolve SEMPRE { success, data: [...] } (array puro aceito por segurança).
        const list: CourseVideoRow[] = Array.isArray(data?.data)
          ? data.data
          : (Array.isArray(data?.course_videos) ? data.course_videos : (Array.isArray(data) ? data : []));
        setCourseVideosList(list);
        const legacy: CourseVideo[] = list.map((cv) => ({
          id: cv.id,
          title: cv.title,
          module: cv.lesson?.module?.title || cv.lesson?.title || 'Geral',
          thumbnail: cv.thumbnail_url || 'https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=400',
          views: 0,
          exercises_count: 0,
        }));
        setCourseVideos(legacy);
      } else {
        setCourseVideosList([]);
        setCourseVideos([]);
      }
    } catch (e) {
      console.warn('[fetchCourseVideos] falhou:', e);
      setCourseVideosList([]);
      setCourseVideos([]);
    }
  };

  const loadUploadAssocInstruments = useCallback(async () => {
    try {
      const res = await apiFetch(
        `/instruments`,
        { method: 'GET' },
        { throwOnError: false, prefix: 'Erro ao buscar instrumentos' }
      );
      if (res && res.ok) {
        const data = await res.json().catch(() => ({} as any));
        const arr: InstrumentRow[] = Array.isArray(data?.instruments) ? data.instruments : (Array.isArray(data) ? data : []);
        if (arr.length === 0) {
          const { data: sbData } = await supabase.from('instruments').select('*').order('name');
          setUploadAssocInstruments((sbData || []) as InstrumentRow[]);
        } else {
          setUploadAssocInstruments(arr);
        }
      } else {
        const { data: sbData } = await supabase.from('instruments').select('*').order('name');
        setUploadAssocInstruments((sbData || []) as InstrumentRow[]);
      }
    } catch (e) {
      console.warn('[loadUploadAssocInstruments] falhou:', e);
      const { data: sbData } = await supabase.from('instruments').select('*').order('name');
      setUploadAssocInstruments((sbData || []) as InstrumentRow[]);
    }
  }, []);

  const loadUploadAssocModules = useCallback(async (instrumentId: string) => {
    if (!instrumentId) { setUploadAssocModules([]); return; }
    try {
      const res = await apiFetch(
        `/modules?instrument_id=${encodeURIComponent(instrumentId)}`,
        { method: 'GET' },
        { throwOnError: false, prefix: 'Erro ao buscar módulos' }
      );
      if (res && res.ok) {
        const data = await res.json().catch(() => ({} as any));
        const arr: ModuleRow[] = Array.isArray(data?.modules) ? data.modules : (Array.isArray(data) ? data : []);
        if (arr.length === 0) {
          const { data: sbData } = await supabase.from('modules').select('*').eq('instrument_id', instrumentId).order('order');
          setUploadAssocModules((sbData || []) as ModuleRow[]);
        } else {
          setUploadAssocModules(arr);
        }
      } else {
        const { data: sbData } = await supabase.from('modules').select('*').eq('instrument_id', instrumentId).order('order');
        setUploadAssocModules((sbData || []) as ModuleRow[]);
      }
    } catch (e) {
      console.warn('[loadUploadAssocModules] falhou:', e);
      const { data: sbData } = await supabase.from('modules').select('*').eq('instrument_id', instrumentId).order('order');
      setUploadAssocModules((sbData || []) as ModuleRow[]);
    }
  }, []);

  const loadUploadAssocLessons = useCallback(async (moduleId: string) => {
    if (!moduleId) { setUploadAssocLessons([]); return; }
    try {
      const { data: sbData, error } = await supabase
        .from('lessons')
        .select('*')
        .eq('module_id', moduleId)
        .order('order');
      if (error) throw error;
      setUploadAssocLessons((sbData || []) as LessonRow[]);
    } catch (e) {
      console.warn('[loadUploadAssocLessons] falhou:', e);
      setUploadAssocLessons([]);
    }
  }, []);

  useEffect(() => {
    if (showUploadModal && uploadAssocInstruments.length === 0) {
      loadUploadAssocInstruments();
    }
  }, [showUploadModal, uploadAssocInstruments.length, loadUploadAssocInstruments]);

  useEffect(() => {
    setUploadAssocModuleId(null);
    setUploadAssocLessonId(null);
    setUploadAssocLessons([]);
    if (uploadAssocInstrumentId) {
      loadUploadAssocModules(uploadAssocInstrumentId);
    } else {
      setUploadAssocModules([]);
    }
  }, [uploadAssocInstrumentId, loadUploadAssocModules]);

  useEffect(() => {
    setUploadAssocLessonId(null);
    if (uploadAssocModuleId) {
      loadUploadAssocLessons(uploadAssocModuleId);
    } else {
      setUploadAssocLessons([]);
    }
  }, [uploadAssocModuleId, loadUploadAssocLessons]);

  const resetUploadAssoc = () => {
    setUploadAssocInstrumentId(null);
    setUploadAssocModuleId(null);
    setUploadAssocLessonId(null);
    setUploadAssocCourseLessonId(null);
    setUploadAssocModules([]);
    setUploadAssocLessons([]);
  };

  useEffect(() => {
    console.log('useEffect selectedCourse changed:', selectedCourse);
    if (selectedCourse) {
      // Ao trocar de curso, limpa filtros/expansões que apontavam para o curso anterior.
      // Sem isso, um filtro de aula antiga continua ativo e a lista de vídeos fica vazia.
      setVideoFilterLessonId(null);
      setExpandedCourseModuleId(null);
      setUploadAssocCourseLessonId(null);
      fetchCourseVideos(selectedCourse.id);
      fetchCourseModules(selectedCourse.id);
      fetchCourseLessons(selectedCourse.id);
    }
  }, [selectedCourse]);

  const fetchCourseModules = async (courseId: string) => {
    try {
      const res = await apiFetch(`/course-modules?course_id=${encodeURIComponent(courseId)}`, {
        method: 'GET',
      }, {
        jsonBody: false,
        bearer: true,
        throwOnError: false,
        prefix: 'Erro ao buscar módulos do curso',
      });
      const body = res && res.ok ? await res.json().catch(() => ({} as any)) : {};
      const data = Array.isArray(body?.data) ? body.data : [];
      console.log('fetchCourseModules (course_modules SEPARADO):', data);
      setCourseModules((data || []).map((m: any) => ({ 
        id: m.id, 
        title: m.title, 
        description: m.description || '', 
        instrument_id: courseId, 
        order: typeof m.order === 'number' ? m.order : 0, 
        lessons: (m as any).lessons || [] 
      })));
    } catch (error: any) {
      console.error('Error fetching course_modules:', error);
      setCourseModules([]);
    }
  };

  /** Busca as AULAS PRÓPRIAS do curso (course_lessons) — independentes da Biblioteca Guiada. */
  const fetchCourseLessons = async (courseId: string) => {
    try {
      const res = await apiFetch(`/course-lessons?course_id=${encodeURIComponent(courseId)}`, {
        method: 'GET',
      }, {
        jsonBody: false,
        bearer: true,
        throwOnError: false,
        prefix: 'Erro ao buscar aulas do curso',
      });
      const body = res && res.ok ? await res.json().catch(() => ({} as any)) : {};
      setCourseLessons(Array.isArray(body?.data) ? body.data : []);
    } catch (error: any) {
      console.error('Error fetching course_lessons:', error);
      setCourseLessons([]);
    }
  };

  const handleAddCourseLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    const courseId = selectedCourse?.id;
    if (!courseId) {
      alert('Selecione um curso antes de adicionar uma aula.');
      return;
    }
    if (!courseLessonModuleId) {
      alert('Selecione o módulo do curso onde a aula vai ficar.');
      return;
    }
    if (!courseLessonTitle.trim()) {
      alert('Informe o título da aula.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/course-lessons', {
        method: 'POST',
        body: {
          course_id: courseId,
          module_id: courseLessonModuleId,
          title: courseLessonTitle.trim(),
          description: courseLessonDescription.trim(),
        },
      }, {
        jsonBody: true,
        bearer: true,
        throwOnError: false,
        prefix: 'Erro ao criar aula do curso',
      });
      const body = res && res.ok ? await res.json().catch(() => ({} as any)) : {};
      if (!res || !res.ok || !body?.success) {
        const msg = body?.detail || body?.message || body?.error || 'Erro ao criar aula';
        alert('Erro: ' + String(msg));
        return;
      }
      setShowAddCourseLessonModal(false);
      setCourseLessonTitle("");
      setCourseLessonDescription("");
      const keepModule = courseLessonModuleId;
      setCourseLessonModuleId("");
      await fetchCourseLessons(courseId);
      setExpandedCourseModuleId(keepModule);
    } catch (err: any) {
      console.error('Erro ao criar aula do curso:', err);
      alert('Erro ao criar aula: ' + (err?.message || err));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCourseLesson = async (lesson: CourseLessonRow) => {
    if (!window.confirm(`Apagar a aula "${lesson.title}" deste curso?`)) return;
    try {
      await apiFetch(`/course-lessons/${encodeURIComponent(lesson.id)}`, {
        method: 'DELETE',
      }, {
        jsonBody: false, bearer: true, throwOnError: false, prefix: 'Erro ao apagar aula do curso',
      });
      if (selectedCourse?.id) await fetchCourseLessons(selectedCourse.id);
    } catch (err) {
      console.error('Erro ao apagar aula do curso:', err);
    }
  };

  const handleDeleteCourseModule = async (module: Module) => {
    const lessonsCount = courseLessons.filter(l => l.module_id === module.id).length;
    const msg = lessonsCount > 0
      ? `Apagar o módulo "${module.title}" e suas ${lessonsCount} aula(s) deste curso?\n\n(Nada na Biblioteca Guiada será afetado.)`
      : `Apagar o módulo "${module.title}" deste curso?`;
    if (!window.confirm(msg)) return;
    try {
      await apiFetch(`/course-modules/${encodeURIComponent(module.id)}`, {
        method: 'DELETE',
      }, {
        jsonBody: false, bearer: true, throwOnError: false, prefix: 'Erro ao apagar módulo do curso',
      });
      const cid = selectedCourse?.id || editingCourse?.id;
      if (cid) {
        await fetchCourseModules(cid);
        await fetchCourseLessons(cid);
      }
    } catch (err) {
      console.error('Erro ao apagar módulo do curso:', err);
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
            // Evita DUPLICATA (ex.: eco do próprio envio otimista — dedup por id)
            setMessages(prev => prev.some(m => m.id === newMsg.id) ? prev : [...prev, newMsg]);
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

  // ==== Aba Módulos do aluno: carrega Meus Cursos (course_modules/lessons/videos) ====
  useEffect(() => {
    if (studentLessonsSubTab !== 'modules') return;
    if (selectedStudent?.id && selectedStudentInstrument) {
      setStudentCourseOpenModules([]);
      void fetchStudentCourseTree(selectedStudent.id, selectedStudentInstrument);
    } else {
      setStudentCourseTree([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent?.id, selectedStudentInstrument, studentLessonsSubTab, courses]);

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
      const studentsWithData = data.map(s => {
        const rawInstruments = Array.isArray(s.instruments)
          ? s.instruments
          : String(s.instrument || '').split(',');
        const seen = new Set<string>();
        const instruments = rawInstruments
          .map((value: unknown) => String(value || '').trim())
          .filter((name: string) => {
            const key = name.toLocaleLowerCase('pt-BR');
            if (!name || seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        return {
          ...s,
          instruments,
          unread_count: Math.floor(Math.random() * 5),
          progress: Math.floor(Math.random() * 100)
        };
      });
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

      const { data, error } = await supabase
        .from('chat_messages')
        .insert(messageData)
        .select('*')
        .single();

      if (error) {
        // Rollback optimistic update on error
        setMessages(prev => prev.filter(m => m.id !== tempId));
        throw error;
      }

      // Substitui a mensagem otimista pela real (sem duplicar)
      setMessages(prev => {
        const withoutTemp = prev.filter(m => m.id !== tempId);
        return (data && withoutTemp.some(m => m.id === (data as any).id))
          ? withoutTemp
          : [...withoutTemp, (data as any)];
      });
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

  /** ==== Aba Módulos do aluno: carrega Meus Cursos (course_modules > course_lessons > course_videos)
   *  + liberação por aluno (student_course_video_access) + envios do aluno (exercises.course_lesson_id). */
  const fetchStudentCourseTree = async (studentId: string, instrumentName?: string) => {
    try {
      const course = courses.find(c => (c.name || '').toLowerCase() === (instrumentName || '').toLowerCase());
      if (!course) {
        setStudentCourseTree([]);
        return;
      }
      const cid = course.id;
      const [modsRes, lessonsRes, videosRes, accRes] = await Promise.all([
        apiFetch(`/course-modules?course_id=${encodeURIComponent(cid)}`, { method: 'GET' }, { bearer: true, jsonBody: false, throwOnError: false }),
        apiFetch(`/course-lessons?course_id=${encodeURIComponent(cid)}`, { method: 'GET' }, { bearer: true, jsonBody: false, throwOnError: false }),
        apiFetch(`/course-videos?course_id=${encodeURIComponent(cid)}&include_legacy=false`, { method: 'GET' }, { bearer: true, jsonBody: false, throwOnError: false }),
        apiFetch(`/course-videos/access?student_id=${encodeURIComponent(studentId)}&course_id=${encodeURIComponent(cid)}`, { method: 'GET' }, { bearer: true, jsonBody: false, throwOnError: false }),
      ]);
      const { data: exData } = await supabase.from('exercises').select('*').eq('student_id', studentId);
      const allExercises: any[] = exData || [];

      const modsBody = modsRes && modsRes.ok ? await modsRes.json().catch(() => ({})) : {};
      const lessonsBody = lessonsRes && lessonsRes.ok ? await lessonsRes.json().catch(() => ({})) : {};
      const videosBody = videosRes && videosRes.ok ? await videosRes.json().catch(() => ({})) : {};
      const accBody = accRes && accRes.ok ? await accRes.json().catch(() => ({})) : {};
      const mods: any[] = Array.isArray(modsBody?.data) ? modsBody.data : [];
      const lsns: any[] = Array.isArray(lessonsBody?.data) ? lessonsBody.data : [];
      const vids: any[] = Array.isArray(videosBody?.data) ? videosBody.data : [];
      const accRows: any[] = Array.isArray(accBody?.data) ? accBody.data : [];

      const releasedSet = new Set<string>();
      for (const r of accRows) {
        if (r?.course_video_id && r.is_released) releasedSet.add(String(r.course_video_id));
      }

      const tree: StudentCourseModuleLite[] = (mods || [])
        .sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0))
        .map((mod: any) => ({
          id: mod.id,
          title: mod.title,
          lessons: (lsns || [])
            .filter((l: any) => l.module_id === mod.id)
            .sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0))
            .map((lesson: any) => {
              const videos: StudentCourseVideoLite[] = vids
                .filter((v: any) => v.course_lesson_id === lesson.id && !v.is_legacy && v.video_url)
                .map((v: any) => ({
                  id: v.id,
                  title: v.title,
                  video_url: v.video_url,
                  is_released: releasedSet.has(String(v.id)),
                }));
              const exercise = allExercises.find((e: any) => e.course_lesson_id === lesson.id);
              return {
                id: lesson.id,
                title: lesson.title,
                videos,
                exercise_id: exercise?.id ?? null,
                exercise_status: exercise?.status ?? null,
                exercise_feedback: exercise?.feedback ?? null,
                exercise_video_url: exercise?.video_url ?? null,
                exercise_thumbnail_url: exercise?.thumbnail_url ?? null,
                has_exercise: !!exercise,
              };
            }),
        }));

      setStudentCourseTree(tree);
      if (tree.length > 0) setStudentCourseOpenModules(prev => (prev.length === 0 ? [tree[0].id] : prev));
    } catch (e) {
      console.warn('[TeacherDashboard] fetchStudentCourseTree falhou:', e);
      setStudentCourseTree([]);
    }
  };

  const toggleCourseVideoRelease = async (videoId: string, currentReleased: boolean) => {
    if (!selectedStudent) return;
    try {
      const response = await apiFetch('/course-videos/release', {
        method: 'POST',
        body: JSON.stringify({
          student_id: selectedStudent.id,
          items: [{ course_video_id: videoId, is_released: !currentReleased }]
        })
      }, { prefix: 'Não foi possível liberar/bloquear o vídeo', jsonBody: true, bearer: true });
      if (response.ok) {
        setStudentCourseTree(prev => prev.map(mod => ({
          ...mod,
          lessons: mod.lessons.map(l => ({
            ...l,
            videos: l.videos.map(v => v.id === videoId ? { ...v, is_released: !currentReleased } : v)
          }))
        })));
      } else {
        const t = await response.text().catch(() => '');
        throw new Error(t || `HTTP ${response.status}`);
      }
    } catch (error) {
      console.error('Erro ao liberar/bloquear vídeo do curso:', error);
      apiAlert('Não foi possível liberar/bloquear o vídeo', error);
    }
  };

  /** Aprova/reprova e/ou salva o feedback (só texto) do exercício do aluno em "Meus Cursos". */
  const setCourseExerciseStatus = async (
    lesson: StudentCourseLessonLite,
    status?: 'approved' | 'rejected',
    feedback?: string,
  ) => {
    if (!selectedStudent) return;
    if (!status && feedback === undefined) return;
    setSavingCourseFeedbackId(lesson.id);
    try {
      const payload: Record<string, unknown> = {
        student_id: selectedStudent.id,
        exercise_id: lesson.exercise_id || null,
        course_lesson_id: lesson.id,
      };
      if (status) payload.status = status;
      if (feedback !== undefined) payload.feedback = feedback;
      const response = await apiFetch('/course-exercises/status', {
        method: 'POST',
        body: JSON.stringify(payload)
      }, { prefix: 'Não foi possível atualizar o exercício', jsonBody: true, bearer: true });
      if (!response.ok) {
        const t = await response.text().catch(() => '');
        throw new Error(t || `HTTP ${response.status}`);
      }
      setStudentCourseTree(prev => prev.map(mod => ({
        ...mod,
        lessons: mod.lessons.map(l => l.id === lesson.id
          ? {
              ...l,
              ...(status ? { exercise_status: status } : {}),
              ...(feedback !== undefined ? { exercise_feedback: feedback } : {}),
            }
          : l)
      })));
      // Confirmação visual: mostra "Salvo!" no botão por 2s.
      setCourseFeedbackSavedId(lesson.id);
      window.setTimeout(() => {
        setCourseFeedbackSavedId(cur => (cur === lesson.id ? null : cur));
      }, 2000);
    } catch (error) {
      console.error('Erro ao atualizar o exercício:', error);
      apiAlert('Não foi possível atualizar o exercício', error);
    } finally {
      setSavingCourseFeedbackId(null);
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

  const loadStudentCredentials = async (studentId: string) => {
    if (!studentId) return;
    setLoadingCredentials(true);
    try {
      const resp = await apiFetch(`/admin/students/${studentId}/credentials`, {
        method: 'GET',
      }, { prefix: 'Não foi possível carregar os dados de login', bearer: true, throwOnError: true });
      const data = await resp.json();
      setEditStudentUsername(String(data?.username || ""));
      setEditStudentUsernameOriginal(String(data?.username || ""));
      if (data?.notes != null) setEditStudentNotes(String(data.notes));
      if (data?.created_at) setEditStudentCreatedAt(String(data.created_at));
    } catch (err) {
      console.error('Erro ao carregar credenciais do aluno:', err);
    } finally {
      setLoadingCredentials(false);
    }
  };

  const handleEditStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;

    setLoading(true);
    try {
      await apiFetch(`/admin/students/${editingStudent.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          full_name: editStudentName,
          instruments: editSelectedInstruments,
          phone: editStudentPhone || null,
          notes: editStudentNotes,
        }),
      }, { prefix: 'Não foi possível editar o aluno', jsonBody: true, bearer: true });

      // Credenciais: só chama se o login ou a senha foram alterados
      const credentialsPayload: { username?: string; password?: string } = {};
      const typedUsername = editStudentUsername.trim();
      if (typedUsername && typedUsername.toLowerCase() !== editStudentUsernameOriginal.trim().toLowerCase()) {
        credentialsPayload.username = typedUsername;
      }
      if (editStudentPassword.trim()) {
        credentialsPayload.password = editStudentPassword.trim();
      }
      if (credentialsPayload.username || credentialsPayload.password) {
        await apiFetch(`/admin/students/${editingStudent.id}/credentials`, {
          method: 'PUT',
          body: JSON.stringify(credentialsPayload),
        }, { prefix: 'Não foi possível atualizar o login/senha', jsonBody: true, bearer: true });
      }

      setShowEditStudentModal(false);
      setEditingStudent(null);
      setEditStudentName("");
      setEditSelectedInstruments([]);
      setEditStudentPhone("");
      setEditStudentUsername("");
      setEditStudentUsernameOriginal("");
      setEditStudentPassword("");
      setEditStudentNotes("");
      setEditStudentCreatedAt(null);
      fetchStudents();
    } catch (err) {
      console.error('Erro ao editar aluno:', err);
      apiAlert('Não foi possível editar o aluno', err);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try { clearTeacherNav(navUserId || teacherId); } catch {}
    try { clearTeacherModals(navUserId || teacherId); } catch {}
    await supabase.auth.signOut();
  };

  const handleAvatarUpload = async (file: File) => {
    if (!teacherId || !file) return;
    if (!file.type.startsWith('image/')) {
      alert('Selecione um arquivo de imagem (JPG, PNG ou WEBP).');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      alert('A imagem é muito grande. Escolha uma com até 4MB.');
      return;
    }
    setUploadingAvatar(true);
    try {
      const form = new FormData();
      form.append('teacher_id', teacherId);
      form.append('file', file);
      const resp = await apiFetch('/upload-avatar', {
        method: 'POST',
        body: form,
      }, { prefix: 'Não foi possível enviar a foto', jsonBody: false, bearer: true, throwOnError: true });
      const data = await resp.json();
      const url = String(data?.avatar_url || '');
      if (url) {
        setTeacherAvatar(url);
        setTeacherProfile((prev: any) => ({ ...prev, avatar_url: url }));
      }
      alert('Foto atualizada com sucesso!');
    } catch (err) {
      console.error('Erro ao enviar avatar:', err);
      apiAlert('Não foi possível enviar a foto', err);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleExportStudentsCsv = () => {
    if (!students || students.length === 0) {
      alert('Nenhum aluno para exportar.');
      return;
    }
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['Nome', 'Telefone', 'Instrumentos'];
    const lines = students.map((s) => [
      esc(s.full_name),
      esc(s.phone || ''),
      esc((s.instruments || []).join(', ')),
    ].join(','));
    const csv = '\uFEFF' + [header.join(','), ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alunos-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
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

  console.log('handleAddModule called! (course_modules SEPARADO)', { selectedCourse, selectedCourseForModule, targetCourseId, moduleTitle, moduleDescription });

  if (!targetCourseId) {
    console.error('Nenhum curso selecionado!');
    alert('Por favor, selecione um curso na lista lateral ou no campo de seleção antes de adicionar um módulo!');
    return;
  }

  if (!moduleTitle || !String(moduleTitle).trim()) {
    alert('Título do módulo é obrigatório.');
    return;
  }

  setLoading(true);
  try {
    const res = await apiFetch('/course-modules', {
      method: 'POST',
      body: {
        course_id: targetCourseId,
        title: String(moduleTitle).trim(),
        description: String(moduleDescription || '').trim(),
      },
    }, {
      jsonBody: true,
      bearer: true,
      throwOnError: false,
      prefix: 'Erro ao criar módulo',
    });

    // Leia também o JSON de respostas 4xx/5xx para mostrar o motivo real enviado pela API.
    const resBody = res ? await res.json().catch(() => ({} as any)) : {};
    if (!res || !res.ok || !resBody?.success) {
      const msg = resBody?.detail || resBody?.message || resBody?.error || 'O backend não enviou detalhes do erro.';
      alert(`Não foi possível criar o módulo (HTTP ${res?.status || 'sem resposta'}): ${String(msg)}`);
      setLoading(false);
      return;
    }
    
    console.log('Módulo criado com sucesso (course_modules):', resBody.data);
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

  const handleImportLegacyCourseVideo = async (video: CourseVideoRow) => {
    if (!selectedCourse || !teacherId) {
      alert('Selecione um curso e confirme o login do professor.');
      return;
    }
    try {
      const params = new URLSearchParams({
        lesson_id: video.id,
        teacher_id: teacherId,
        course_id: selectedCourse.id,
      });
      const res = await apiFetch(`/course-videos/import-legacy?${params.toString()}`, {
        method: 'POST',
      }, {
        jsonBody: false, bearer: true, throwOnError: false,
        prefix: 'Não foi possível criar uma cópia independente do vídeo',
      });
      const body = res ? await res.json().catch(() => ({} as any)) : {};
      if (!res?.ok || !body?.success) {
        alert(body?.detail || 'Não foi possível criar a cópia independente.');
        return;
      }
      await fetchCourseVideos(selectedCourse.id);
    } catch (err: any) {
      console.error('Erro ao copiar vídeo legado:', err);
      apiAlert('Não foi possível criar uma cópia independente do vídeo', err);
    }
  };

  const handleDeleteCourseVideo = async (videoId: string) => {
    const video = courseVideosList.find(v => v.id === videoId);
    const title = video?.title || 'este vídeo';
    if (!window.confirm(`Tem certeza que deseja excluir o vídeo "${title}"?`)) {
      return;
    }

    setDeletingCourseVideo(true);
    try {
      await apiFetch(`/course-videos/${videoId}`, {
        method: 'DELETE'
      }, { prefix: 'Não foi possível excluir o vídeo', bearer: true, throwOnError: true });

      if (selectedCourse) {
        fetchCourseVideos(selectedCourse.id);
      }
    } catch (err) {
      console.error('Erro ao excluir vídeo:', err);
      apiAlert('Não foi possível excluir o vídeo', err);
    } finally {
      setDeletingCourseVideo(false);
    }
  };

  const handleRemoveLegacyCourseVideo = async (cv: any) => {
    const lessonId = cv?.lesson_id || cv?.id;
    if (!lessonId) return;
    if (!window.confirm(`Remover o vídeo de "${cv.title}" da Biblioteca Guiada?\n\nA AULA NÃO será apagada — apenas o vídeo será removido (do banco e do R2).`)) {
      return;
    }
    setDeletingCourseVideo(true);
    try {
      await apiFetch('/library/lesson/remove-video', {
        method: 'POST',
        body: JSON.stringify({ lesson_id: lessonId })
      }, { prefix: 'Não foi possível remover o vídeo', jsonBody: true, bearer: true, throwOnError: true });

      if (selectedCourse) {
        fetchCourseVideos(selectedCourse.id);
      }
    } catch (err) {
      console.error('Erro ao remover vídeo da aula:', err);
      apiAlert('Não foi possível remover o vídeo', err);
    } finally {
      setDeletingCourseVideo(false);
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
    if (!videoTitle.trim() || !selectedVideoFile) return;
    if (!teacherId) {
      alert('Professor não identificado. Faça login novamente.');
      return;
    }

    setUploading(true);
    setUploadProgress(5);

    try {
      const formData = new FormData();
      formData.append('teacher_id', teacherId);
      formData.append('title', videoTitle.trim());
      if (videoDescription.trim()) {
        formData.append('description', videoDescription.trim());
      }

      const effectiveCourseId = selectedCourseForUpload || selectedCourse?.id || null;
      if (effectiveCourseId) {
        formData.append('course_id', effectiveCourseId);
      }

      const effectiveStudentId = selectedStudentForUpload || selectedStudent?.id || null;
      if (effectiveStudentId) {
        formData.append('student_id', effectiveStudentId);
      }

      if (uploadAssocLessonId) {
        formData.append('lesson_id', uploadAssocLessonId);
      }

      // Vínculo com aula PRÓPRIA do curso (course_lessons) — opcional.
      const effectiveCourseLessonId = uploadAssocCourseLessonId || videoFilterLessonId || null;
      if (effectiveCourseLessonId) {
        formData.append('course_lesson_id', effectiveCourseLessonId);
      }

      formData.append('file', selectedVideoFile);

      setUploadProgress(15);

      const response = await apiFetch(
        '/course-videos/upload',
        {
          method: 'POST',
          body: formData,
        },
        {
          jsonBody: false,
          bearer: true,
          throwOnError: true,
          prefix: 'Não foi possível enviar o vídeo',
        }
      );

      setUploadProgress(100);

      await new Promise((r) => setTimeout(r, 400));

      setShowUploadModal(false);
      setVideoTitle("");
      setVideoDescription("");
      setSelectedModule("");
      setSelectedVideoFile(null);
      setUploadProgress(0);
      setSelectedCourseForUpload(null);
      setSelectedStudentForUpload(null);
      resetUploadAssoc();

      if (selectedCourse) {
        fetchCourseVideos(selectedCourse.id);
      }
    } catch (err) {
      console.error('Erro ao enviar vídeo:', err);
      apiAlert('Não foi possível enviar o vídeo', err);
      setUploadProgress(0);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex h-dvh pt-[env(safe-area-inset-top)] bg-[#0A0A0A] text-white overflow-hidden font-sans">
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
                      setEditStudentUsername("");
                      setEditStudentPassword("");
                      setEditStudentNotes(student.notes || "");
                      setEditStudentCreatedAt(student.created_at || null);
                      setShowEditPassword(false);
                      setShowEditStudentModal(true);
                      loadStudentCredentials(student.id);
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
        "flex-1 flex flex-col bg-black relative min-w-0",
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
            {/* Mobile: 2 por linha (antes ficava 1 card ocupando a tela inteira) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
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
                      {uploadingAvatar ? <Loader2 className="w-4 h-4 text-black animate-spin" /> : <Plus className="w-4 h-4 text-black" />}
                      <input 
                        type="file" 
                        className="hidden" 
                        accept="image/*" 
                        disabled={uploadingAvatar}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleAvatarUpload(file);
                          e.target.value = "";
                        }} 
                      />
                    </label>
                  </div>
                </div>

                <p className="text-[0.6875rem] text-zinc-600 -mt-2">JPG, PNG ou WEBP até 4MB. A foto é enviada para o servidor e não pesa no banco de dados.</p>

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

            {/* Seção Conta & Acesso */}
            <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
              <h3 className="font-bold mb-4">Conta & Acesso</h3>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-zinc-500 mb-1 block">Usuário de Login</label>
                  <input
                    type="text"
                    readOnly
                    value={accountUsername || "—"}
                    className="w-full px-4 py-3 rounded-xl bg-zinc-800/40 border border-white/5 text-sm text-zinc-400 cursor-not-allowed"
                  />
                </div>

                <button 
                  onClick={() => setShowChangePassword(!showChangePassword)}
                  className="w-full px-4 py-3 rounded-xl bg-zinc-800 text-sm font-bold hover:bg-zinc-700 transition-colors text-left flex items-center justify-between"
                >
                  Trocar Senha
                  {showChangePassword ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showChangePassword && (
                  <div className="space-y-3 pt-3 border-t border-white/5">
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
                        if (!newPassword) {
                          alert("Digite uma nova senha!");
                          return;
                        }
                        if (newPassword.length < 6) {
                          alert("A senha deve ter pelo menos 6 caracteres.");
                          return;
                        }
                        if (newPassword !== confirmPassword) {
                          alert("As senhas não conferem!");
                          return;
                        }

                        setChangingPassword(true);

                        try {
                          const { error } = await supabase.auth.updateUser({
                            password: newPassword
                          });

                          if (error) throw error;

                          alert("Senha alterada com sucesso!");
                          setNewPassword("");
                          setConfirmPassword("");
                          setShowChangePassword(false);
                        } catch (err) {
                          console.error('Erro ao alterar senha:', err);
                          alert("Erro ao alterar senha! A nova senha deve ter pelo menos 6 caracteres.");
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

                <button
                  onClick={handleLogout}
                  className="w-full px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-bold hover:bg-red-500/20 transition-colors flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  Sair da conta
                </button>
              </div>
            </div>

            {/* Seção Notificações */}
            <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
              <h3 className="font-bold mb-4">Notificações</h3>
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    const v = !notifSound;
                    setNotifSound(v);
                    try { localStorage.setItem('notif_sound', v ? '1' : '0'); } catch {}
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 transition-colors"
                >
                  <span className="text-sm font-medium flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-zinc-400" /> Som de alerta
                  </span>
                  <span className={cn("w-11 h-6 rounded-full transition-colors relative flex-shrink-0", notifSound ? "bg-[#22c55e]" : "bg-zinc-600")}>
                    <span className={cn("absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all", notifSound ? "left-[22px]" : "left-0.5")} />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const v = !notifVibrate;
                    setNotifVibrate(v);
                    try { localStorage.setItem('notif_vibrate', v ? '1' : '0'); } catch {}
                  }}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 transition-colors"
                >
                  <span className="text-sm font-medium flex items-center gap-2">
                    <Vibrate className="w-4 h-4 text-zinc-400" /> Vibrar
                  </span>
                  <span className={cn("w-11 h-6 rounded-full transition-colors relative flex-shrink-0", notifVibrate ? "bg-[#22c55e]" : "bg-zinc-600")}>
                    <span className={cn("absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all", notifVibrate ? "left-[22px]" : "left-0.5")} />
                  </span>
                </button>
              </div>
              <p className="text-xs text-zinc-600 mt-3">Avisos quando chega novidade (exercício enviado, aprovação, feedback). O som pode ser bloqueado pelo navegador até a primeira interação na tela.</p>
            </div>

            {/* Seção Sobre & Suporte */}
            <div className="bg-zinc-900/40 rounded-2xl border border-white/5 p-5">
              <h3 className="font-bold mb-4">Sobre & Suporte</h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm px-1">
                  <span className="text-zinc-400 flex items-center gap-2"><Info className="w-4 h-4" /> Versão do app</span>
                  <span className="text-zinc-200 font-semibold">0.1.0</span>
                </div>

                <button
                  type="button"
                  onClick={handleExportStudentsCsv}
                  className="w-full px-4 py-3 rounded-xl bg-zinc-800 text-sm font-bold hover:bg-zinc-700 transition-colors text-left flex items-center gap-2"
                >
                  <Download className="w-4 h-4 text-zinc-400" /> Exportar alunos (CSV)
                </button>

                <a
                  href="mailto:contato@devolvase.app?subject=Suporte%20DevolvaSe"
                  className="w-full px-4 py-3 rounded-xl bg-zinc-800 text-sm font-bold hover:bg-zinc-700 transition-colors text-left flex items-center gap-2"
                >
                  <HelpCircle className="w-4 h-4 text-zinc-400" /> Falar com o suporte
                </a>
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
              
              <div className="flex-1 overflow-y-auto p-4 md:p-8">
                <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-6 items-start">

                  {/* ===== COLUNA ESQUERDA: MÓDULOS E AULAS PRÓPRIOS DO CURSO ===== */}
                  <aside className="bg-black/40 rounded-2xl border border-white/5 p-4 space-y-3 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-white truncate">Módulos do Curso</h3>
                        <p className="text-[0.6875rem] text-zinc-500">Conteúdo que o aluno vê</p>
                      </div>
                      <button
                        onClick={() => {
                          setSelectedCourseForModule(selectedCourse?.id || null);
                          setShowAddModuleModal(true);
                        }}
                        className="shrink-0 flex items-center gap-1 px-3 py-2 rounded-xl bg-zinc-800 text-white text-xs font-bold hover:bg-zinc-700 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Módulo
                      </button>
                    </div>

                    {courseModules.length === 0 ? (
                      <div className="text-center py-6">
                        <p className="text-xs text-zinc-500">Nenhum módulo neste curso ainda.</p>
                        <p className="text-[0.6875rem] text-zinc-600 mt-1">Clique em "Módulo" para começar.</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {courseModules.map((module) => {
                          const moduleLessons = courseLessons.filter(l => l.module_id === module.id);
                          const isExpanded = expandedCourseModuleId === module.id;
                          return (
                            <div key={module.id} className="rounded-xl bg-zinc-900/60 border border-white/5 overflow-hidden">
                              <div className="flex items-start gap-2 p-2.5">
                                <button
                                  onClick={() => setExpandedCourseModuleId(isExpanded ? null : module.id)}
                                  className="mt-0.5 shrink-0 p-1 text-zinc-500 hover:text-white transition-colors"
                                  title={isExpanded ? 'Recolher' : 'Expandir aulas'}
                                >
                                  <ChevronRight className={cn("w-4 h-4 transition-transform", isExpanded && "rotate-90")} />
                                </button>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-bold text-white truncate">{module.title}</p>
                                  {module.description ? (
                                    <p className="text-[0.6875rem] text-zinc-500 line-clamp-2 mt-0.5">{module.description}</p>
                                  ) : null}
                                  <p className="text-[0.625rem] text-zinc-600 mt-1">
                                    {moduleLessons.length} aula{moduleLessons.length === 1 ? '' : 's'}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    onClick={() => {
                                      setCourseLessonModuleId(module.id);
                                      setCourseLessonTitle("");
                                      setCourseLessonDescription("");
                                      setShowAddCourseLessonModal(true);
                                    }}
                                    className="p-2 text-zinc-500 hover:text-[#22c55e] transition-colors"
                                    title="Adicionar aula neste módulo"
                                  >
                                    <Plus className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteCourseModule(module)}
                                    className="p-2 text-zinc-500 hover:text-red-500 transition-colors"
                                    title="Apagar este módulo"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="border-t border-white/5 p-2 space-y-1.5 bg-black/30">
                                  {moduleLessons.length === 0 ? (
                                    <p className="text-[0.6875rem] text-zinc-600 px-2 py-2">
                                      Nenhuma aula. Use o "+" acima para adicionar.
                                    </p>
                                  ) : (
                                    moduleLessons.map((cl) => {
                                      const videoCount = courseVideosList.filter(
                                        v => v.course_lesson_id === cl.id || (!v.course_lesson_id && v.lesson_id === cl.library_lesson_id)
                                      ).length;
                                      const isActive = videoFilterLessonId === cl.id;
                                      return (
                                        <div
                                          key={cl.id}
                                          className={cn(
                                            "rounded-lg border p-2 transition-colors cursor-pointer",
                                            isActive ? "border-[#22c55e]/40 bg-[#22c55e]/5" : "border-white/5 bg-zinc-900/40 hover:border-white/10"
                                          )}
                                          onClick={() => setVideoFilterLessonId(isActive ? null : cl.id)}
                                        >
                                          <div className="flex items-start gap-2">
                                            <div className="flex-1 min-w-0">
                                              <p className="text-xs font-bold text-white truncate">{cl.title}</p>
                                              {cl.description ? (
                                                <p className="text-[0.625rem] text-zinc-500 line-clamp-2 mt-0.5">{cl.description}</p>
                                              ) : null}
                                              {videoCount > 0 && (
                                                <p className="text-[0.625rem] text-[#22c55e] mt-1">
                                                  🎬 {videoCount} vídeo{videoCount === 1 ? '' : 's'}
                                                </p>
                                              )}
                                            </div>
                                            <button
                                              onClick={(e) => { e.stopPropagation(); handleDeleteCourseLesson(cl); }}
                                              className="p-1.5 text-zinc-600 hover:text-red-500 transition-colors shrink-0"
                                              title="Apagar esta aula"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </aside>

                  {/* ===== COLUNA DIREITA: VÍDEOS DO CURSO ===== */}
                  <section className="space-y-4 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-white mr-auto">
                        Vídeos do Curso
                        <span className="text-zinc-500 font-normal ml-2">
                          {courseVideosList.filter(v => !videoFilterLessonId || v.course_lesson_id === videoFilterLessonId).length}
                        </span>
                      </h3>
                      {videoFilterLessonId && (
                        <button
                          onClick={() => setVideoFilterLessonId(null)}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#22c55e]/15 text-[#22c55e] text-xs font-bold border border-[#22c55e]/30 hover:bg-[#22c55e]/25 transition-colors"
                        >
                          Aula: {courseLessons.find(l => l.id === videoFilterLessonId)?.title || 'selecionada'}
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {(() => {
                      const visibleVideos = courseVideosList.filter(
                        v => !videoFilterLessonId || v.course_lesson_id === videoFilterLessonId
                      );
                      if (visibleVideos.length === 0) {
                        return (
                          <div className="flex flex-col items-center justify-center text-zinc-600 py-12">
                            <div className="w-20 h-20 rounded-full bg-zinc-900 flex items-center justify-center mb-6">
                              <Video className="w-10 h-10" />
                            </div>
                            <h3 className="text-xl font-bold text-white mb-2">Nenhum vídeo encontrado</h3>
                            <p className="text-sm max-w-xs text-center">Clique em "Upload de Novo Vídeo" para adicionar o primeiro conteúdo.</p>
                          </div>
                        );
                      }
                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                          {visibleVideos.map((cv) => (
                            <div key={cv.id} className="bg-black/40 rounded-2xl border border-white/5 overflow-hidden group hover:border-[#22c55e]/30 transition-all">
                              <div
                                className="relative aspect-video bg-zinc-800 cursor-pointer"
                                onClick={() => cv.video_url && setSelectedLessonForModal({ id: cv.id, title: cv.title, video_url: cv.video_url, description: cv.description, is_locked: false } as any)}
                              >
                                {cv.video_url ? (
                                  <video
                                    src={cv.video_url}
                                    controls
                                    preload="metadata"
                                    className="w-full h-full object-cover"
                                    onClick={(e) => e.stopPropagation()}
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Video className="w-12 h-12 text-zinc-600" />
                                  </div>
                                )}
                                {!cv.video_url && (
                                  <div className="absolute inset-0 flex items-center justify-center">
                                    <button
                                      onClick={() => setSelectedLessonForModal({ id: cv.id, title: cv.title, video_url: cv.video_url, description: cv.description, is_locked: false } as any)}
                                      className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center hover:bg-white/30 transition-all"
                                    >
                                      <Play className="w-6 h-6 text-white fill-white" />
                                    </button>
                                  </div>
                                )}
                                {cv.is_legacy ? (
                                  <div className="absolute top-2 left-2 bg-amber-500/90 text-black text-[0.625rem] font-black px-2 py-1 rounded-full backdrop-blur-sm">
                                    LEGADO — BIBLIOTECA
                                  </div>
                                ) : cv.course_lesson_id ? (
                                  <div className="absolute top-2 left-2 bg-[#22c55e]/90 text-black text-[0.625rem] font-black px-2 py-1 rounded-full flex items-center gap-1 backdrop-blur-sm">
                                    🔗 Aula do curso
                                  </div>
                                ) : cv.lesson_id ? (
                                  <div className="absolute top-2 left-2 bg-blue-500/90 text-white text-[0.625rem] font-black px-2 py-1 rounded-full flex items-center gap-1 backdrop-blur-sm">
                                    🔗 Biblioteca
                                  </div>
                                ) : null}
                              </div>
                              <div className="p-4 space-y-3">
                                <div className="flex justify-between items-start gap-2">
                                  <div className="flex-1 min-w-0">
                                    <h4 className="font-bold text-sm leading-tight truncate">{cv.title}</h4>
                                    {cv.is_legacy && (
                                      <p className="text-[0.625rem] text-amber-500 mt-1">
                                        Vídeo antigo (ainda na Biblioteca Guiada)
                                      </p>
                                    )}
                                    {!cv.is_legacy && cv.course_lesson_id && (
                                      <p className="text-[0.625rem] text-[#22c55e] mt-1 truncate">
                                        🔗 Aula: <span className="font-bold">{courseLessons.find(l => l.id === cv.course_lesson_id)?.title || 'deste curso'}</span>
                                      </p>
                                    )}
                                    {!cv.is_legacy && !cv.course_lesson_id && cv.lesson_id && (
                                      <p className="text-[0.625rem] text-blue-400 mt-1 truncate">
                                        🔗 Biblioteca: <span className="font-bold">{cv.lesson?.title || 'Biblioteca Guiada'}</span>
                                      </p>
                                    )}
                                  </div>
                                  <div className="relative" ref={openDropdownLessonId === cv.id ? dropdownRef : null}>
                                    <button
                                      className="text-zinc-600 hover:text-white transition-colors shrink-0"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setOpenDropdownLessonId(openDropdownLessonId === cv.id ? null : cv.id);
                                      }}
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>

                                    {openDropdownLessonId === cv.id && (
                                      <div className="absolute right-0 top-full mt-2 w-48 bg-zinc-800 border border-white/5 rounded-xl shadow-xl z-50 animate-in fade-in zoom-in-95 duration-100">
                                        {cv.is_legacy ? (
                                          <>
                                            <div className="px-4 py-3 text-[0.6875rem] text-amber-400 leading-snug">
                                              Vídeo da Biblioteca Guiada. A aula permanece — só o vídeo é removido.
                                            </div>
                                            <button
                                              className="w-full px-4 py-3 text-left text-sm text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors flex items-center gap-2 rounded-xl"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setOpenDropdownLessonId(null);
                                                handleRemoveLegacyCourseVideo(cv);
                                              }}
                                            >
                                              🗑️ Remover vídeo (mantém a aula)
                                            </button>
                                          </>
                                        ) : (
                                          <button
                                            className="w-full px-4 py-3 text-left text-sm text-red-400 hover:bg-red-500/10 hover:text-red-300 transition-colors flex items-center gap-2 rounded-xl"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setOpenDropdownLessonId(null);
                                              handleDeleteCourseVideo(cv.id);
                                            }}
                                          >
                                            🗑️ Excluir
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {cv.description && (
                                  <p className="text-xs text-zinc-500 line-clamp-2">{cv.description}</p>
                                )}
                                <div className="flex gap-2 pt-1">
                                  {cv.is_legacy ? (
                                    <>
                                      <button
                                        onClick={() => handleImportLegacyCourseVideo(cv)}
                                        className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-amber-500/10 text-amber-400 text-[0.6875rem] font-bold hover:bg-amber-500/20 transition-colors border border-amber-500/20 text-center"
                                        title="Cria um registro independente em Meus Cursos; não apaga nem altera a aula da Biblioteca"
                                      >
                                        Criar cópia independente
                                      </button>
                                      <button
                                        onClick={() => handleRemoveLegacyCourseVideo(cv)}
                                        disabled={deletingCourseVideo}
                                        className="flex-1 min-h-[44px] py-2 px-3 rounded-xl bg-red-500/10 text-red-500 text-[0.6875rem] font-bold hover:bg-red-500/20 transition-colors border border-red-500/20 disabled:opacity-50 disabled:cursor-not-allowed text-center"
                                        title="Remove apenas o VÍDEO desta aula da Biblioteca (a aula permanece)"
                                      >
                                        Remover vídeo
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      onClick={() => handleDeleteCourseVideo(cv.id)}
                                      disabled={deletingCourseVideo}
                                      className="flex-1 py-2 rounded-xl bg-red-500/10 text-red-500 text-[0.6875rem] font-bold hover:bg-red-500/20 transition-colors border border-red-500/10 disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                      Excluir Vídeo
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </section>
                </div>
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
                          {/* Menu dropdown da mensagem (fixed: não é cortado pelo scroll/header) */}
                          {menuOpen && messageMenuPos && (
                            <div
                              ref={messageMenuRef}
                              style={{ top: messageMenuPos.top, right: messageMenuPos.right }}
                              className="fixed z-[60] bg-zinc-800 border border-white/10 rounded-xl shadow-2xl overflow-hidden w-40"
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
                                if (menuOpen) {
                                  setOpenMessageMenuId(null);
                                  setMessageMenuPos(null);
                                  return;
                                }
                                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                const menuH = 48;
                                const menuW = 160;
                                const openUp = r.bottom + menuH + 8 > window.innerHeight;
                                setMessageMenuPos({
                                  top: openUp ? Math.max(8, r.top - menuH - 8) : r.bottom + 4,
                                  right: Math.max(8, Math.min(window.innerWidth - menuW, window.innerWidth - r.right)),
                                });
                                setOpenMessageMenuId(msg.id);
                              }}
                              className={cn(
                                "absolute p-1 rounded-md transition-all hover:bg-white/10 opacity-100 md:opacity-0 md:group-hover:opacity-100 bg-black/40 md:bg-transparent",
                                isMe ? "-left-6 top-1 md:-left-8 md:top-2" : "-right-6 top-1 md:-right-8 md:top-2"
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
                    <button
                      type="button"
                      onClick={() => setStudentLessonsSubTab('historico')}
                      className={cn(
                        "px-4 py-2 rounded-t-xl text-sm font-bold transition-colors flex items-center gap-2",
                        studentLessonsSubTab === 'historico'
                          ? "bg-[#050505] text-[#3b82f6] border border-[#3b82f6]/30 border-b-transparent"
                          : "text-zinc-500 hover:text-white"
                      )}
                    >
                      <Clock size={16} /> Histórico
                    </button>
                  </div>

                  {/* === VISÃO: MÓDULOS DE "MEUS CURSOS" (course_modules > course_lessons > course_videos) ===
                       Liberação por aluno (cada vídeo) + revisão do envio do aluno. */}
                  {studentLessonsSubTab === 'modules' && (
                    <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-4 md:space-y-6">
                      {studentCourseTree.length === 0 && (
                        <div className="rounded-2xl border border-white/5 bg-zinc-900/20 p-8 text-center text-zinc-500 text-sm">
                          Nenhum módulo em <span className="font-bold text-zinc-400">Meus Cursos</span> para
                          {' '}<span className="font-bold text-zinc-400">{selectedStudentInstrument || 'este instrumento'}</span>.
                          Crie módulos, aulas e vídeos na aba “Meus Cursos”.
                        </div>
                      )}
                      {studentCourseTree.map((module) => (
                        <div key={module.id} className="rounded-2xl border border-white/5 bg-zinc-900/20 overflow-hidden">
                          <button
                            onClick={() => setStudentCourseOpenModules(prev => prev.includes(module.id) ? prev.filter(id => id !== module.id) : [...prev, module.id])}
                            className="w-full p-4 md:p-5 flex items-center justify-between hover:bg-white/5 transition-colors"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center">
                                <BookOpen className="w-4 h-4 text-zinc-400" />
                              </div>
                              <span className="font-bold">{module.title}</span>
                            </div>
                            {studentCourseOpenModules.includes(module.id) ? <ChevronUp className="w-5 h-5 text-zinc-500" /> : <ChevronDown className="w-5 h-5 text-zinc-500" />}
                          </button>

                          {studentCourseOpenModules.includes(module.id) && (
                            <div className="px-4 md:px-5 pb-4 md:pb-5 space-y-3">
                              {module.lessons.length === 0 && (
                                <p className="text-xs text-zinc-600">Nenhuma aula neste módulo.</p>
                              )}
                              {module.lessons.map((lesson) => (
                                <div
                                  key={lesson.id}
                                  className={cn(
                                    "rounded-xl border p-4 transition-colors",
                                    lesson.has_exercise && lesson.exercise_status === 'approved' && "border-[#3b82f6]/50 bg-[#3b82f6]/5",
                                    lesson.has_exercise && lesson.exercise_status === 'rejected' && "border-[#ef4444]/50 bg-[#ef4444]/5",
                                    lesson.has_exercise && lesson.exercise_status !== 'approved' && lesson.exercise_status !== 'rejected' && "border-[#eab308]/40 bg-[#eab308]/5",
                                    !lesson.has_exercise && "border-white/5 bg-black/40"
                                  )}
                                >
                                  {/* Revisão do envio do aluno */}
                                  <div className="flex items-center gap-3 mb-3">
                                    {lesson.has_exercise ? (
                                      <button
                                        onClick={() => setViewStudentSubmission({ title: lesson.title, video_url: lesson.exercise_video_url || null })}
                                        className="w-11 h-11 md:w-12 md:h-12 rounded-lg overflow-hidden flex-shrink-0 relative group bg-black/40"
                                      >
                                        <img
                                          src={lesson.exercise_thumbnail_url || lesson.exercise_video_url ? (lesson.exercise_thumbnail_url || "https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=200") : "https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=200"}
                                          alt="Envio do Aluno"
                                          className="w-full h-full object-cover opacity-70 group-hover:opacity-100 transition-opacity"
                                          onError={(e) => { (e.currentTarget as HTMLImageElement).src = "https://images.unsplash.com/photo-1510915361894-db8b60106cb1?w=200"; }}
                                        />
                                        <div className="absolute inset-0 flex items-center justify-center bg-black/40 group-hover:bg-black/60 transition-colors">
                                          <Play className="w-5 h-5 text-white fill-white" />
                                        </div>
                                      </button>
                                    ) : (
                                      <div className="w-11 h-11 md:w-12 md:h-12 rounded-lg bg-black/40 flex items-center justify-center overflow-hidden relative flex-shrink-0">
                                        <Video className="w-4 h-4 md:w-5 md:h-5 text-zinc-600" />
                                        <div className="absolute inset-0 bg-black/20" />
                                      </div>
                                    )}
                                    <div className="flex-1 min-w-0">
                                      <p className="text-sm font-bold truncate text-white">{lesson.title}</p>
                                      <div className="flex flex-wrap items-center gap-2 mt-1">
                                        <span className={cn(
                                          "text-[0.625rem] font-black uppercase tracking-wider",
                                          !lesson.has_exercise && "text-zinc-600",
                                          lesson.has_exercise && lesson.exercise_status === 'approved' && "text-[#3b82f6]",
                                          lesson.has_exercise && lesson.exercise_status === 'rejected' && "text-[#ef4444]",
                                          lesson.has_exercise && lesson.exercise_status !== 'approved' && lesson.exercise_status !== 'rejected' && "text-[#eab308]"
                                        )}>
                                          {!lesson.has_exercise && "Aguardando envio do aluno"}
                                          {lesson.has_exercise && lesson.exercise_status === 'approved' && "✅ Exercício aprovado"}
                                          {lesson.has_exercise && lesson.exercise_status === 'rejected' && "❌ Reprovado — aluno deve reenviar"}
                                          {lesson.has_exercise && lesson.exercise_status !== 'approved' && lesson.exercise_status !== 'rejected' && "🕒 Aguardando avaliação"}
                                        </span>
                                        {lesson.has_exercise && lesson.exercise_video_url && (
                                          <button
                                            onClick={() => setViewStudentSubmission({ title: lesson.title, video_url: lesson.exercise_video_url || null })}
                                            className="px-2 py-0.5 rounded-full border border-white/20 text-zinc-300 text-[0.625rem] font-bold active:scale-95 transition-transform"
                                          >
                                            Ver envio
                                          </button>
                                        )}
                                      </div>
                                      {lesson.has_exercise && (
                                        <div className="flex flex-wrap items-center gap-2 mt-2">
                                          <button
                                            onClick={() => setCourseExerciseStatus(lesson, 'approved')}
                                            disabled={lesson.exercise_status === 'approved'}
                                            className={cn(
                                              "px-3 py-1.5 rounded-lg text-[0.6875rem] font-bold active:scale-95 transition-all",
                                              lesson.exercise_status === 'approved'
                                                ? "bg-[#3b82f6] text-white cursor-default"
                                                : "border border-[#3b82f6]/60 text-[#3b82f6] hover:bg-[#3b82f6]/10"
                                            )}
                                          >
                                            ✅ Aprovar
                                          </button>
                                          <button
                                            onClick={() => setCourseExerciseStatus(lesson, 'rejected')}
                                            disabled={lesson.exercise_status === 'rejected'}
                                            className={cn(
                                              "px-3 py-1.5 rounded-lg text-[0.6875rem] font-bold active:scale-95 transition-all",
                                              lesson.exercise_status === 'rejected'
                                                ? "bg-[#ef4444] text-white cursor-default"
                                                : "border border-[#ef4444]/60 text-[#ef4444] hover:bg-[#ef4444]/10"
                                            )}
                                          >
                                            ❌ Reprovar
                                          </button>
                                        </div>
                                      )}
                                      {lesson.has_exercise && (
                                        <div className="mt-2 space-y-2">
                                          <textarea
                                            value={courseFeedbackDrafts[lesson.id] ?? lesson.exercise_feedback ?? ''}
                                            onChange={(e) => setCourseFeedbackDrafts(prev => ({ ...prev, [lesson.id]: e.target.value }))}
                                            placeholder="Feedback para o aluno (só texto)..."
                                            rows={2}
                                            className="w-full bg-zinc-800/60 border border-white/5 rounded-lg p-2.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#3b82f6]/40 resize-none"
                                          />
                                          <button
                                            onClick={() => {
                                              const val = (courseFeedbackDrafts[lesson.id] ?? lesson.exercise_feedback ?? '').trim();
                                              setCourseExerciseStatus(lesson, undefined, val);
                                            }}
                                            disabled={savingCourseFeedbackId === lesson.id}
                                            className={cn(
                                              "px-3 py-1.5 rounded-lg text-[0.6875rem] font-bold active:scale-95 transition-all inline-flex items-center gap-1.5",
                                              courseFeedbackSavedId === lesson.id
                                                ? "bg-[#22c55e]/15 text-[#22c55e] border border-[#22c55e]/40"
                                                : savingCourseFeedbackId === lesson.id
                                                  ? "bg-zinc-800 text-zinc-500 cursor-wait"
                                                  : "bg-[#3b82f6]/15 text-[#3b82f6] border border-[#3b82f6]/40 hover:bg-[#3b82f6]/25"
                                            )}
                                          >
                                            {courseFeedbackSavedId === lesson.id
                                              ? <CheckCircle2 className="w-3.5 h-3.5" />
                                              : savingCourseFeedbackId === lesson.id
                                                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                : <Save className="w-3.5 h-3.5" />}
                                            {courseFeedbackSavedId === lesson.id ? 'Salvo!' : 'Salvar feedback'}
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Vídeos da aula + liberação por aluno */}
                                  {lesson.videos.length === 0 ? (
                                    <p className="text-xs text-zinc-600 pl-1">Nenhum vídeo nesta aula. Adicione em “Meus Cursos”.</p>
                                  ) : (
                                    <div className="space-y-2">
                                      {lesson.videos.map((video) => (
                                        <div key={video.id} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-zinc-900/40 border border-white/5">
                                          <div className="flex items-center gap-3 min-w-0">
                                            <Video className="w-4 h-4 text-zinc-500 flex-shrink-0" />
                                            <span className={cn(
                                              "text-[0.8125rem] font-medium truncate",
                                              video.is_released ? "text-white" : "text-zinc-500"
                                            )}>
                                              {video.title}
                                            </span>
                                            <span className={cn(
                                              "text-[0.625rem] font-black uppercase tracking-wider flex-shrink-0",
                                              video.is_released ? "text-[#22c55e]" : "text-zinc-600"
                                            )}>
                                              {video.is_released ? "🔓 Liberado" : "🔒 Bloqueado"}
                                            </span>
                                          </div>
                                          <button
                                            onClick={() => toggleCourseVideoRelease(video.id, video.is_released)}
                                            className={cn(
                                              "w-12 h-6 rounded-full relative transition-all duration-300 flex-shrink-0",
                                              video.is_released ? "bg-[#22c55e]" : "bg-zinc-800"
                                            )}
                                          >
                                            <div className={cn(
                                              "absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-300 shadow-sm",
                                              video.is_released ? "left-7" : "left-1"
                                            )} />
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}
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

                  {/* === VISÃO: HISTÓRICO DO ALUNO (linha do tempo de envios/aprovações) === */}
                  {studentLessonsSubTab === 'historico' && (
                    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5 bg-[#050505]">
                      <div className="rounded-2xl border border-[#3b82f6]/15 bg-gradient-to-br from-[#050b18]/60 via-zinc-900/30 to-black overflow-hidden">
                        <div className="p-4 md:p-5 border-b border-white/5 flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#3b82f6]/15 flex items-center justify-center">
                            <Clock className="w-5 h-5 text-[#3b82f6]" />
                          </div>
                          <div>
                            <h4 className="font-bold text-white">Histórico do Aluno</h4>
                            <p className="text-xs text-zinc-500">Linha do tempo de {selectedStudent?.full_name}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => fetchStudentHistory(selectedStudent, true)}
                            className="ml-auto w-9 h-9 rounded-lg border border-white/10 bg-zinc-900 text-zinc-400 hover:text-white hover:bg-zinc-800 flex items-center justify-center transition-all active:scale-95"
                            title="Atualizar"
                          >
                            <Loader2 size={16} className={cn(studentHistoryLoading && 'animate-spin')} />
                          </button>
                        </div>

                        {studentHistoryLoading && !studentHistory.length ? (
                          <div className="flex items-center gap-3 text-sm text-zinc-400 py-10 justify-center">
                            <Loader2 className="animate-spin" size={20} /> Carregando histórico...
                          </div>
                        ) : !studentHistory.length ? (
                          <div className="p-10 text-center">
                            <Clock className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
                            <p className="text-zinc-500 font-bold">Nenhum envio registrado ainda</p>
                            <p className="text-zinc-600 text-xs mt-1">Quando o aluno enviar um exercício, ele aparecerá aqui.</p>
                          </div>
                        ) : (
                          <div className="divide-y divide-white/5">
                            {studentHistory.map((item) => {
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
                                <div key={item.id} className="p-4 md:p-5 hover:bg-white/[0.02] transition-colors">
                                  <div className="flex items-start gap-4">
                                    <div className={cn(
                                      "w-11 h-11 rounded-xl border flex items-center justify-center flex-shrink-0",
                                      st === 'approved' && "bg-[#3b82f6]/10 border-[#3b82f6]/20",
                                      st === 'rejected' && "bg-[#ef4444]/10 border-[#ef4444]/20",
                                      st !== 'approved' && st !== 'rejected' && "bg-[#eab308]/10 border-[#eab308]/20"
                                    )}>
                                      {st === 'approved' && <CheckCircle2 className="w-5 h-5 text-[#3b82f6]" />}
                                      {st === 'rejected' && <X className="w-5 h-5 text-[#ef4444]" />}
                                      {st !== 'approved' && st !== 'rejected' && <Clock className="w-5 h-5 text-[#eab308]" />}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap mb-1">
                                        <span className="text-white font-bold text-sm break-words">{item.title}</span>
                                        <span className={cn(
                                          "px-2 py-0.5 rounded-full text-[0.6875rem] font-black uppercase tracking-wider border",
                                          st === 'approved' && "bg-[#3b82f6]/10 text-[#3b82f6] border-[#3b82f6]/20",
                                          st === 'rejected' && "bg-[#ef4444]/10 text-[#ef4444] border-[#ef4444]/20",
                                          st !== 'approved' && st !== 'rejected' && "bg-[#eab308]/10 text-[#eab308] border-[#eab308]/20"
                                        )}>
                                          {st === 'approved' ? 'Aprovado' : st === 'rejected' ? 'Reprovado' : 'Aguardando'}
                                        </span>
                                      </div>
                                      {dataStr && <p className="text-zinc-500 text-xs">{dataStr}</p>}
                                      {item.feedback && (
                                        <div className={cn(
                                          "mt-2 flex items-start gap-2 text-xs rounded-lg p-2.5 border",
                                          st === 'rejected' ? "text-[#ef4444] border-[#ef4444]/25 bg-[#ef4444]/5" : "text-[#3b82f6] border-[#3b82f6]/25 bg-[#3b82f6]/5"
                                        )}>
                                          <MessageCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                                          <span className="whitespace-pre-wrap break-words leading-snug">{item.feedback}</span>
                                        </div>
                                      )}
                                      {item.video_url && (
                                        <button
                                          type="button"
                                          onClick={() => setViewStudentSubmission({ title: item.title, video_url: item.video_url || null })}
                                          className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/20 text-zinc-300 text-[0.6875rem] font-bold active:scale-95 transition-transform"
                                        >
                                          <Play className="w-3 h-3 fill-current" /> Ver envio
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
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

      {/* Modal: Visualizar ENVIO do aluno (Meus Cursos — somente leitura) */}
      {viewStudentSubmission && (
        <div className="fixed inset-0 z-[130] bg-black flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 bg-black/80 border-b border-white/5">
            <h3 className="text-white font-bold truncate">{viewStudentSubmission.title}</h3>
            <button onClick={() => setViewStudentSubmission(null)} className="p-2 active:scale-95 transition-transform">
              <X className="w-6 h-6 text-white" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center bg-black">
            {viewStudentSubmission.video_url ? (
              <video
                src={viewStudentSubmission.video_url}
                controls
                className="w-full h-full max-h-[80vh] object-contain"
                playsInline
              />
            ) : (
              <div className="text-zinc-400 text-center p-8">Sem vídeo disponível para este envio.</div>
            )}
          </div>
        </div>
      )}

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
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>
              
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Usuário</label>
                <input 
                  placeholder="Ex: joao.silva" 
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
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
                    className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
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
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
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
          <div className="w-full max-w-md bg-zinc-900 rounded-[2.5rem] border border-white/5 shadow-2xl animate-in zoom-in-95 duration-200 max-h-[90dvh] overflow-y-auto">
            <div className="sticky top-0 z-10 bg-zinc-900/95 backdrop-blur rounded-t-[2.5rem] px-8 pt-8 pb-4 flex justify-between items-center border-b border-white/5">
              <div>
                <h2 className="text-2xl font-bold text-white">Editar Aluno</h2>
                <p className="text-zinc-500 text-sm">Atualize os dados do aluno.</p>
              </div>
              <button type="button" onClick={() => { setShowEditStudentModal(false); setEditingStudent(null); }} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors">
                <X size={20}/>
              </button>
            </div>

            <form onSubmit={handleEditStudent} className="flex flex-col gap-4 px-8 pb-8 pt-6">
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Nome Completo</label>
                <input 
                  placeholder="Ex: João Silva" 
                  value={editStudentName}
                  onChange={e => setEditStudentName(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Telefone</label>
                <input 
                  placeholder="Ex: (11) 99999-9999" 
                  value={editStudentPhone}
                  onChange={e => setEditStudentPhone(e.target.value)}
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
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

              {/* Login do aluno */}
              <div className="mt-2 pt-4 border-t border-white/5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-400 uppercase tracking-wide">Login do Aluno</span>
                  {loadingCredentials && <Loader2 className="animate-spin text-zinc-500" size={14} />}
                </div>

                <div className="space-y-1">
                  <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Usuário de Login</label>
                  <input 
                    placeholder="Ex: joao.silva" 
                    value={editStudentUsername}
                    onChange={e => setEditStudentUsername(e.target.value)}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between ml-4">
                    <label className="text-[0.625rem] font-bold text-zinc-500 uppercase">Redefinir Senha</label>
                    <button
                      type="button"
                      onClick={() => { setShowEditPassword(v => !v); setEditStudentPassword(""); }}
                      className="text-[0.625rem] font-bold text-[#22c55e] uppercase"
                    >
                      {showEditPassword ? "Cancelar" : "Definir nova senha"}
                    </button>
                  </div>
                  {showEditPassword && (
                    <input 
                      type="text"
                      placeholder="Digite a nova senha" 
                      value={editStudentPassword}
                      onChange={e => setEditStudentPassword(e.target.value)}
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                    />
                  )}
                  <p className="text-[0.625rem] text-zinc-600 ml-4">A senha atual não pode ser exibida (é criptografada). Você só pode definir uma nova.</p>
                </div>

                <div className="space-y-1">
                  <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Data de Entrada</label>
                  <div className="w-full h-14 bg-zinc-800/30 border border-white/5 px-6 rounded-2xl text-sm text-zinc-400 flex items-center">
                    {editStudentCreatedAt
                      ? new Date(editStudentCreatedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
                      : '—'}
                  </div>
                </div>
              </div>

              {/* Observações internas */}
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Observações Internas</label>
                <textarea 
                  placeholder="Anotações visíveis apenas para você (ex: objetivos, dificuldades, combinados)." 
                  value={editStudentNotes}
                  onChange={e => setEditStudentNotes(e.target.value)}
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-white/5 px-6 py-4 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 rounded-2xl font-bold text-white transition-all active:scale-[0.98] mt-4 flex items-center justify-center bg-gradient-to-r from-[#22c55e] to-[#16a34a] shadow-lg shadow-green-500/10 disabled:opacity-60"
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
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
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
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8 shrink-0 sticky top-0 bg-zinc-900 -mt-2 pt-2 pb-3 z-10">
              <div>
                <h2 className="text-2xl font-bold text-white">Editar Curso</h2>
                <p className="text-zinc-500 text-sm">Altere o nome do curso e gerencie módulos.</p>
              </div>
              <button onClick={() => { setShowEditCourseModal(false); setEditingCourse(null); }} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors shrink-0">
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
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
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
                        type="button"
                        onClick={() => handleDeleteCourseModule(module)}
                        className="p-2 text-zinc-500 hover:text-red-500 transition-colors"
                        title="Apagar este módulo"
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
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8 shrink-0 sticky top-0 bg-zinc-900 -mt-2 pt-2 pb-3 z-10">
              <div>
                <h2 className="text-2xl font-bold text-white">Novo Módulo</h2>
                <p className="text-zinc-500 text-sm">Adicione um novo módulo ao curso.</p>
              </div>
              <button onClick={() => setShowAddModuleModal(false)} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors shrink-0">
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
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none"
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
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>
              
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Descrição (opcional)</label>
                <textarea 
                  placeholder="Breve descrição do módulo..." 
                  value={moduleDescription}
                  onChange={e => setModuleDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-white/5 px-6 py-4 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors resize-none"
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

      {/* Modal de Nova Aula PRÓPRIA do Curso */}
      {showAddCourseLessonModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8 shrink-0 sticky top-0 bg-zinc-900 -mt-2 pt-2 pb-3 z-10">
              <div>
                <h2 className="text-2xl font-bold text-white">Nova Aula</h2>
                <p className="text-zinc-500 text-sm">Título e descrição que o aluno vai ver.</p>
              </div>
              <button onClick={() => setShowAddCourseLessonModal(false)} className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-white transition-colors shrink-0">
                <X size={20}/>
              </button>
            </div>

            <form onSubmit={handleAddCourseLesson} className="flex flex-col gap-4">
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Módulo</label>
                <select
                  value={courseLessonModuleId}
                  onChange={e => setCourseLessonModuleId(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none"
                >
                  <option value="">Selecione um módulo</option>
                  {courseModules.map((m) => (
                    <option key={m.id} value={m.id}>{m.title}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Título da Aula</label>
                <input
                  placeholder="Ex: Aula 1 - Postura e palhetada"
                  value={courseLessonTitle}
                  onChange={e => setCourseLessonTitle(e.target.value)}
                  required
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Descrição (opcional)</label>
                <textarea
                  placeholder="Breve descrição do que o aluno vai estudar..."
                  value={courseLessonDescription}
                  onChange={e => setCourseLessonDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-white/5 px-6 py-4 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-14 rounded-2xl font-bold text-white transition-all active:scale-[0.98] mt-4 flex items-center justify-center bg-gradient-to-r from-[#22c55e] to-[#16a34a] shadow-lg shadow-green-500/10"
              >
                {loading ? <Loader2 className="animate-spin" size={20} /> : "ADICIONAR AULA"}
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
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-zinc-900 rounded-[2.5rem] border border-white/5 p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center mb-8 shrink-0 sticky top-0 bg-zinc-900 -mt-2 pt-2 pb-3 z-10">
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
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Descrição (opcional)</label>
                <textarea
                  placeholder="Breve descrição do vídeo..."
                  value={videoDescription}
                  onChange={e => setVideoDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-white/5 px-6 py-4 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Curso (opcional)</label>
                <select
                  value={selectedCourseForUpload || selectedCourse?.id || ''}
                  onChange={e => setSelectedCourseForUpload(e.target.value || null)}
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none"
                >
                  <option value="">— Nenhum / Geral —</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Aluno (opcional — vídeo específico)</label>
                <select
                  value={selectedStudentForUpload || selectedStudent?.id || ''}
                  onChange={e => setSelectedStudentForUpload(e.target.value || null)}
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none"
                >
                  <option value="">— Nenhum / para todos —</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>{s.full_name}</option>
                  ))}
                </select>
              </div>

              <div className="bg-zinc-800/30 border border-white/10 rounded-3xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <span className="text-lg">🔗</span>
                  <h3 className="font-bold text-sm text-white">Associação opcional com Biblioteca Guiada</h3>
                </div>
                <p className="text-[0.6875rem] text-zinc-500 -mt-2 ml-7">Selecione para vincular o vídeo a uma aula da biblioteca (opcional).</p>

                <div className="space-y-1">
                  <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Instrumento (Opcional)</label>
                  <select
                    value={uploadAssocInstrumentId || ''}
                    onChange={e => setUploadAssocInstrumentId(e.target.value || null)}
                    className="w-full h-12 bg-zinc-900/70 border border-white/5 px-5 rounded-xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none"
                  >
                    <option value="">— Não associar —</option>
                    {uploadAssocInstruments.map((inst) => (
                      <option key={inst.id} value={inst.id}>{inst.emoji ? `${inst.emoji} ` : ''}{inst.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Módulo</label>
                  <select
                    value={uploadAssocModuleId || ''}
                    onChange={e => setUploadAssocModuleId(e.target.value || null)}
                    disabled={!uploadAssocInstrumentId}
                    className="w-full h-12 bg-zinc-900/70 border border-white/5 px-5 rounded-xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="">{uploadAssocInstrumentId ? 'Selecione um módulo' : 'Selecione o instrumento antes'}</option>
                    {uploadAssocModules.map((m) => (
                      <option key={m.id} value={m.id}>{m.order ? `Módulo ${m.order} — ` : ''}{m.title}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Aula</label>
                  <select
                    value={uploadAssocLessonId || ''}
                    onChange={e => setUploadAssocLessonId(e.target.value || null)}
                    disabled={!uploadAssocModuleId}
                    className="w-full h-12 bg-zinc-900/70 border border-white/5 px-5 rounded-xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="">{uploadAssocModuleId ? 'Selecione uma aula' : 'Selecione o módulo antes'}</option>
                    {uploadAssocLessons.map((l) => (
                      <option key={l.id} value={l.id}>{l.order ? `Aula ${l.order} — ` : ''}{l.title}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Vínculo OPCIONAL com uma AULA PRÓPRIA do curso (course_lessons) */}
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">
                  Vincular à aula do curso (opcional)
                </label>
                <select
                  value={uploadAssocCourseLessonId || ''}
                  onChange={e => setUploadAssocCourseLessonId(e.target.value || null)}
                  disabled={courseLessons.length === 0}
                  className="w-full h-12 bg-zinc-900/70 border border-white/5 px-5 rounded-xl text-sm focus:outline-none focus:border-[#22c55e]/30 transition-colors appearance-none disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <option value="">
                    {courseLessons.length === 0 ? 'Nenhuma aula neste curso ainda' : 'Sem vínculo'}
                  </option>
                  {courseLessons.map((cl) => {
                    const mod = courseModules.find(m => m.id === cl.module_id);
                    return (
                      <option key={cl.id} value={cl.id}>
                        {mod ? `${mod.title} — ` : ''}{cl.title}
                      </option>
                    );
                  })}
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
                    className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-[#22c55e] file:text-black hover:file:bg-[#16a34a]"
                  />
                </div>
              </div>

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
                disabled={uploading || !selectedVideoFile || !videoTitle.trim()}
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
                  className="w-full h-14 bg-zinc-800/50 border border-white/5 px-6 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors"
                />
              </div>
              
              <div className="space-y-1">
                <label className="text-[0.625rem] font-bold text-zinc-500 uppercase ml-4">Descrição (opcional)</label>
                <textarea 
                  placeholder="Breve descrição da aula..." 
                  value={editLessonDescription}
                  onChange={e => setEditLessonDescription(e.target.value)}
                  rows={3}
                  className="w-full bg-zinc-800/50 border border-white/5 px-6 py-4 rounded-2xl text-base focus:outline-none focus:border-[#22c55e]/30 transition-colors resize-none"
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
