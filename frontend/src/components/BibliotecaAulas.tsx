import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Plus,
  PlusCircle,
  FileText,
  Trash2,
  Save,
  Pencil,
  UploadCloud,
  RefreshCw,
  BookA,
  Download,
  Link2,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  Layers3,
  CircleDot,
  MoreVertical,
  X,
  Play,
  Pause,
  Music4,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { apiFetch, apiAlert, API_BASE_URL, extractDetailText } from "@/lib/api";
import { useMediaPlayer } from "./MediaPlayer";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  useDraggable,
  useDroppable,
  defaultDropAnimationSideEffects,
  pointerWithin,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

// ==============================
// TYPES
// ==============================
type InstrumentRow = {
  id: string;
  name: string;
  emoji?: string;
  missing?: boolean;
  modules_count?: number;
  lessons_count?: number;
  is_fixed?: boolean;
};

type DifficultyValue = "iniciante" | "basico" | "intermediario" | "intermediario_avancado" | "avancado";

type ModuleRow = {
  id: string;
  instrument_id: string;
  title: string;
  description?: string | null;
  long_description?: string | null;
  objectives?: string | null;
  estimated_hours?: number | null;
  difficulty?: DifficultyValue | string | null;
  order?: number;
  lessons?: LessonRow[];
};

type SupportLink = {
  url: string;
  title?: string | null;
  thumbnail?: string | null;
  provider?: string | null;
};

type LessonRow = {
  id: string;
  module_id: string;
  title: string;
  description?: string | null;
  long_description?: string | null;
  objectives?: string | null;
  difficulty?: DifficultyValue | string;
  sheet_pdf_url?: string | null;
  sheet_pdf_name?: string | null;
  backing_track_url?: string | null;
  backing_track_name?: string | null;
  suggested_songs?: string | null;
  support_links?: SupportLink[] | null;
  video_url?: string | null;
  order?: number;
};

/**
 * Níveis de dificuldade da Biblioteca — módulos e aulas usam a mesma escala,
 * igual à do perfil musical do aluno / biblioteca musical.
 * `v` é o que vai pro banco; `label`/`short` são os rótulos da tela.
 */
const DIFFICULTY_LEVELS: {
  v: DifficultyValue;
  label: string;
  short: string;
  btn: string;
  badge: string;
}[] = [
  {
    v: "iniciante",
    label: "Iniciante",
    short: "Inic.",
    btn: "text-[#22c55e] bg-[#22c55e]/10 border-[#22c55e]/30 hover:bg-[#22c55e]/20",
    badge: "text-[#22c55e] bg-[#22c55e]/10 border-[#22c55e]/20",
  },
  {
    v: "basico",
    label: "Básico",
    short: "Bás.",
    btn: "text-[#84cc16] bg-[#84cc16]/10 border-[#84cc16]/30 hover:bg-[#84cc16]/20",
    badge: "text-[#84cc16] bg-[#84cc16]/10 border-[#84cc16]/20",
  },
  {
    v: "intermediario",
    label: "Intermediário",
    short: "Int.",
    btn: "text-[#eab308] bg-[#eab308]/10 border-[#eab308]/30 hover:bg-[#eab308]/20",
    badge: "text-[#eab308] bg-[#eab308]/10 border-[#eab308]/20",
  },
  {
    v: "intermediario_avancado",
    label: "Intermediário/Avançado",
    short: "Int./Av.",
    btn: "text-[#f97316] bg-[#f97316]/10 border-[#f97316]/30 hover:bg-[#f97316]/20",
    badge: "text-[#f97316] bg-[#f97316]/10 border-[#f97316]/20",
  },
  {
    v: "avancado",
    label: "Avançado",
    short: "Avan.",
    btn: "text-[#ef4444] bg-[#ef4444]/10 border-[#ef4444]/30 hover:bg-[#ef4444]/20",
    badge: "text-[#ef4444] bg-[#ef4444]/10 border-[#ef4444]/20",
  },
];

const DIFFICULTY_VALUES: readonly string[] = DIFFICULTY_LEVELS.map((l) => l.v);

/** Valores do padrão antigo (3 níveis) -> escala nova. */
const LEGACY_DIFFICULTY: Record<string, DifficultyValue> = {
  beginner: "iniciante",
  basic: "basico",
  intermediate: "intermediario",
  intermediate_advanced: "intermediario_avancado",
  advanced: "avancado",
};

/** Devolve o valor canônico do nível (aceita os valores antigos) ou null. */
function normalizeDifficulty(v: unknown): DifficultyValue | null {
  if (typeof v !== "string") return null;
  const key = v.trim().toLowerCase();
  if (DIFFICULTY_VALUES.includes(key)) return key as DifficultyValue;
  return LEGACY_DIFFICULTY[key] ?? null;
}

function difficultyMeta(d?: string | null) {
  const key = normalizeDifficulty(d) ?? "iniciante";
  return DIFFICULTY_LEVELS.find((l) => l.v === key) ?? DIFFICULTY_LEVELS[0];
}

const INSTRUMENTOS_FIXOS = [
  { name: "Guitarra", emoji: "🎸" },
  { name: "Baixo", emoji: "🎸" },
  { name: "Bateria", emoji: "🥁" },
  { name: "Violão", emoji: "🎸" },
  { name: "Teclado", emoji: "🎹" },
  { name: "Ukulele", emoji: "🎵" },
];

/**
 * Menu flutuante renderizado num portal no <body>.
 * O painel da Trilha tem header com `backdrop-blur` e a coluna usa
 * `lg:overflow-hidden` — isso cria stacking/clipping context e fazia o menu
 * dos 3 pontinhos aparecer ATRÁS da lista/abas, ilegível. Com `position: fixed`
 * via portal o menu sempre fica por cima e legível em qualquer tamanho de tela.
 */
function FloatingMenu({
  anchorEl,
  onClose,
  width = 240,
  children,
}: {
  anchorEl: HTMLElement | null;
  onClose: () => void;
  width?: number;
  children: React.ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!anchorEl) return;
    const place = () => {
      const r = anchorEl.getBoundingClientRect();
      const margin = 8;
      const w = Math.max(width, 200);
      let left = r.right - w;
      if (left < margin) left = margin;
      if (left + w > window.innerWidth - margin) left = window.innerWidth - margin - w;
      let top = r.bottom + 6;
      const h = boxRef.current?.offsetHeight ?? 320;
      if (top + h > window.innerHeight - margin) {
        top = Math.max(margin, r.top - 6 - h);
      }
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorEl, width]);

  // Fecha ao clicar fora (fora do menu e fora do botão-âncora) ou com Esc.
  useEffect(() => {
    const h = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (boxRef.current && t && boxRef.current.contains(t)) return;
      if (anchorEl && t && anchorEl.contains(t)) return;
      onClose();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", h);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", h);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose, anchorEl]);

  if (!anchorEl) return null;

  return createPortal(
    <div
      ref={boxRef}
      data-floating-menu
      className="fixed z-[300] rounded-xl border border-white/10 bg-[#111111] shadow-2xl p-1.5 space-y-0.5"
      style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, width, visibility: pos ? "visible" : "hidden" }}
    >
      {children}
    </div>,
    document.body
  );
}

function ModuleMenuDropdown({
  mod,
  idxMod,
  modulesTotal,
  onClose,
  onMoveToPosition,
  anchorEl,
}: {
  mod: ModuleRow;
  idxMod: number;
  modulesTotal: number;
  onClose: () => void;
  onMoveToPosition: (modId: string, newIdx: number) => void;
  anchorEl: HTMLElement | null;
}) {
  return (
    <FloatingMenu anchorEl={anchorEl} onClose={onClose}>
      <div className="flex items-center justify-between px-2 py-1 mb-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Mover módulo</div>
        <button
          onClick={(e) => { e.stopPropagation(); onClose(); }}
          className="w-6 h-6 inline-flex items-center justify-center rounded-md hover:bg-white/10 text-zinc-400 hover:text-white"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
      {idxMod > 0 && (
        <button
          onClick={(e) => { e.stopPropagation(); onMoveToPosition(mod.id, 0); }}
          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-white/5 hover:text-white"
        >
          ⬆ Mover para primeira posição
        </button>
      )}
      {idxMod < modulesTotal - 1 && (
        <button
          onClick={(e) => { e.stopPropagation(); onMoveToPosition(mod.id, modulesTotal - 1); }}
          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-white/5 hover:text-white"
        >
          ⬇ Mover para última posição
        </button>
      )}
      <div className="border-t border-white/5 my-1" />
      <div className="max-h-[180px] overflow-y-auto space-y-0.5 px-1">
        {Array.from({ length: modulesTotal }).map((_, i) => {
          const same = i === idxMod;
          return (
            <button
              key={i}
              disabled={same}
              onClick={(e) => { e.stopPropagation(); onMoveToPosition(mod.id, i); }}
              className={cn(
                "w-full text-left px-2 py-1.5 rounded-md text-xs transition",
                same
                  ? "text-zinc-500 bg-white/[0.02] cursor-default"
                  : "text-zinc-200 hover:bg-[#22c55e]/10 hover:text-[#22c55e]"
              )}
            >
              Mover para posição <span className="font-bold">#{i + 1}</span>
            </button>
          );
        })}
      </div>
    </FloatingMenu>
  );
}

function LessonMenuDropdown({
  lesson,
  moduleId,
  idxLess,
  lessonsTotal,
  allModules,
  onClose,
  onMoveUp,
  onMoveDown,
  onMoveToPosition,
  onMoveToModule,
  anchorEl,
}: {
  lesson: LessonRow;
  moduleId: string;
  idxLess: number;
  lessonsTotal: number;
  allModules: ModuleRow[];
  onClose: () => void;
  onMoveUp: (lid: string) => void;
  onMoveDown: (lid: string) => void;
  onMoveToPosition: (lid: string, pos1Based: number) => void;
  onMoveToModule: (lid: string, targetModId: string) => void;
  anchorEl: HTMLElement | null;
}) {
  const otherModules = allModules.filter((m) => m.id !== moduleId);
  return (
    <FloatingMenu anchorEl={anchorEl} onClose={onClose}>
      <div className="flex items-center justify-between px-2 py-1 mb-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Mover aula</div>
        <button
          onClick={(e) => { e.stopPropagation(); onClose(); }}
          className="w-6 h-6 inline-flex items-center justify-center rounded-md hover:bg-white/10 text-zinc-400 hover:text-white"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
      {idxLess > 0 && (
        <button
          onClick={(e) => { e.stopPropagation(); onMoveUp(lesson.id); }}
          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-white/5 hover:text-white"
        >
          ↑ Mover 1 posição acima
        </button>
      )}
      {idxLess < lessonsTotal - 1 && (
        <button
          onClick={(e) => { e.stopPropagation(); onMoveDown(lesson.id); }}
          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-white/5 hover:text-white"
        >
          ↓ Mover 1 posição abaixo
        </button>
      )}
      {lessonsTotal > 1 && (
        <>
          <div className="border-t border-white/5 my-1" />
          <div className="max-h-[140px] overflow-y-auto space-y-0.5 px-1">
            {Array.from({ length: lessonsTotal }).map((_, i) => {
              const same = i === idxLess;
              return (
                <button
                  key={i}
                  disabled={same}
                  onClick={(e) => { e.stopPropagation(); onMoveToPosition(lesson.id, i + 1); }}
                  className={cn(
                    "w-full text-left px-2 py-1.5 rounded-md text-xs transition",
                    same
                      ? "text-zinc-500 bg-white/[0.02] cursor-default"
                      : "text-zinc-200 hover:bg-[#f97316]/10 hover:text-[#f97316]"
                  )}
                >
                  Mover para posição <span className="font-bold">#{i + 1}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      {otherModules.length > 0 && (
        <>
          <div className="border-t border-white/5 my-1" />
          <div className="px-2 py-1">
            <div className="text-[10px] uppercase font-bold tracking-wider text-zinc-500 mb-1">Mover para outro módulo</div>
          </div>
          <div className="max-h-[140px] overflow-y-auto space-y-0.5 px-1">
            {otherModules.map((m) => (
              <button
                key={m.id}
                onClick={(e) => { e.stopPropagation(); onMoveToModule(lesson.id, m.id); }}
                className="w-full text-left px-2 py-1.5 rounded-md text-xs text-zinc-200 hover:bg-[#22c55e]/10 hover:text-[#22c55e] truncate"
                title={`${m.title}`}
              >
                📁 Fim do módulo: <span className="font-semibold">{m.title}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </FloatingMenu>
  );
}

type SortableModuleCardProps = {
  mod: ModuleRow;
  idxMod: number;
  modulesTotal: number;
  isOpen: boolean;
  isModuleSelected: boolean;
  onToggleModule: (mid: string) => void;
  onSelectModule: () => void;
  onDeleteModule: (mid: string) => void;
  onDeleteLesson: (lid: string) => void;
  selectedType: "module" | "lesson" | null;
  selectedLessonId: string | null;
  selectedModuleId: string | null;
  instrumentId: string | null;
  loadTree: () => void;
  menuOpenItemId: string | null;
  setMenuOpenItemId: (id: string | null) => void;
  onMoveModuleToPosition: (modId: string, newIdx: number) => void;
  onMoveLessonUp: (lid: string) => void;
  onMoveLessonDown: (lid: string) => void;
  onMoveLessonToPosition: (lid: string, pos1Based: number) => void;
  onMoveLessonToModule: (lid: string, targetModId: string) => void;
  allModules: ModuleRow[];
  /** Editor do módulo renderizado "no lugar" (mobile) */
  inlineEditor?: React.ReactNode;
  /** Renderiza o editor de uma aula "no lugar" (mobile) */
  renderLessonEditor?: (lessonId: string) => React.ReactNode;
};

function SortableModuleCard(props: SortableModuleCardProps) {
  const {
    mod, idxMod, modulesTotal, isOpen, isModuleSelected,
    onToggleModule, onSelectModule, onDeleteModule,
    onDeleteLesson,
    selectedType, selectedLessonId, selectedModuleId,
    instrumentId, loadTree, menuOpenItemId, setMenuOpenItemId,
    onMoveModuleToPosition, onMoveLessonUp, onMoveLessonDown,
    onMoveLessonToPosition, onMoveLessonToModule, allModules,
    inlineEditor, renderLessonEditor,
  } = props;
  void selectedType;
  void selectedLessonId;
  void selectedModuleId;
  void instrumentId;
  const lessons = mod.lessons || [];
  const moduleDragId = `module:${mod.id}`;
  const sortable = useSortable({ id: moduleDragId });
  const droppable = useDroppable({ id: moduleDragId });
  const style = {
    transform: CSS.Transform.toString(sortable.transform),
    transition: sortable.transition,
  };
  const menuOpen = menuOpenItemId === `menu:module:${mod.id}`;
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  return (
    <div
      ref={(node) => { (sortable.setNodeRef as any)(node); (droppable.setNodeRef as any)(node); }}
      style={style}
      className={cn(
        "rounded-xl border transition relative mb-3",
        isModuleSelected ? "border-[#22c55e]/40 bg-[#22c55e]/[0.035]" : "border-white/5 bg-[#0d0d0d]",
        sortable.isDragging && "opacity-50"
      )}
      {...sortable.attributes}
    >
      <div
        {...sortable.listeners}
        onClick={onSelectModule}
        id={isModuleSelected ? "bib-selected-anchor" : undefined}
        className="w-full text-left flex items-center gap-2 px-3 py-2.5 hover:bg-white/5 rounded-t-xl transition cursor-pointer"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleModule(mod.id);
          }}
          className="w-10 h-10 md:w-6 md:h-6 inline-flex items-center justify-center rounded-md hover:bg-white/10 text-zinc-400 hover:text-white shrink-0"
        >
          {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-5 inline-flex items-center justify-center rounded-md bg-zinc-800 text-[10px] font-bold text-zinc-300 py-0.5">
              {String(idxMod + 1).padStart(2, "0")}
            </span>
            <span className="text-sm font-semibold text-white truncate">{mod.title}</span>
            {mod.difficulty && <DifficultyBadge d={mod.difficulty} />}
          </div>
          <div className="mt-0.5 pl-7 text-[10.5px] text-zinc-500 flex items-center gap-2">
            <span>{lessons.length} aula{lessons.length === 1 ? "" : "s"}</span>
            {typeof mod.estimated_hours === "number" && (
              <>
                <span className="opacity-50">·</span>
                <span>{mod.estimated_hours}h estimado</span>
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <div className="relative">
            <button
              ref={menuBtnRef}
              type="button"
              title="Mover módulo"
              aria-label="Mover módulo"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpenItemId(menuOpen ? null : `menu:module:${mod.id}`);
              }}
              className="w-9 h-9 md:w-7 md:h-7 inline-flex items-center justify-center rounded-md hover:bg-white/10 text-zinc-400 hover:text-white shrink-0 transition"
            >
              <MoreVertical className="w-3.5 h-3.5" />
            </button>
            {menuOpen && (
              <ModuleMenuDropdown
                mod={mod}
                idxMod={idxMod}
                modulesTotal={modulesTotal}
                anchorEl={menuBtnRef.current}
                onClose={() => setMenuOpenItemId(null)}
                onMoveToPosition={onMoveModuleToPosition}
              />
            )}
          </div>
          <button
            type="button"
            title="Apagar este módulo"
            aria-label="Apagar este módulo"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteModule(mod.id);
            }}
            className="w-9 h-9 md:w-7 md:h-7 inline-flex items-center justify-center rounded-md hover:bg-[#ef4444]/10 text-zinc-400 hover:text-[#ef4444] shrink-0 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <AddLessonButton
            moduleId={mod.id}
            onCreated={() => loadTree()}
          />
        </div>
      </div>

      {/* Mobile: o editor do módulo abre aqui, logo abaixo do módulo (acordeão) */}
      {inlineEditor}

      {isOpen && lessons.length > 0 && (
        <SortableContext
          items={lessons.map((l) => `lesson:${l.id}`)}
          strategy={verticalListSortingStrategy}
        >
          <ul className="pb-2 px-3 pt-1 space-y-1 border-t border-white/5 mt-1">
            {lessons.map((l, idxLess) => (
              <SortableLessonCard
                key={l.id}
                lesson={l}
                moduleId={mod.id}
                idxLess={idxLess}
                lessonsTotal={lessons.length}
                allModules={allModules}
                selectedType={selectedType}
                selectedLessonId={selectedLessonId}
                selectedModuleId={selectedModuleId}
                menuOpenItemId={menuOpenItemId}
                setMenuOpenItemId={setMenuOpenItemId}
                onMoveUp={onMoveLessonUp}
                onMoveDown={onMoveLessonDown}
                onMoveToPosition={onMoveLessonToPosition}
                onMoveToModule={onMoveLessonToModule}
                onDeleteLesson={onDeleteLesson}
                inlineEditor={renderLessonEditor?.(l.id)}
              />
            ))}
          </ul>
        </SortableContext>
      )}
      {isOpen && lessons.length === 0 && (
        <div className="text-[11px] text-zinc-600 px-4 py-3 border-t border-white/5 mt-1 italic">
          Nenhuma aula neste módulo. Clique no + acima para adicionar.
        </div>
      )}
    </div>
  );
}

type SortableLessonCardProps = {
  lesson: LessonRow;
  moduleId: string;
  idxLess: number;
  lessonsTotal: number;
  allModules: ModuleRow[];
  selectedType: "module" | "lesson" | null;
  selectedLessonId: string | null;
  selectedModuleId: string | null;
  menuOpenItemId: string | null;
  setMenuOpenItemId: (id: string | null) => void;
  onMoveUp: (lid: string) => void;
  onMoveDown: (lid: string) => void;
  onMoveToPosition: (lid: string, pos1Based: number) => void;
  onMoveToModule: (lid: string, targetModId: string) => void;
  onDeleteLesson: (lid: string) => void;
  /** Editor da aula renderizado "no lugar" (mobile) */
  inlineEditor?: React.ReactNode;
};

function SortableLessonCard(props: SortableLessonCardProps) {
  const {
    lesson, moduleId, idxLess, lessonsTotal, allModules,
    selectedType, selectedLessonId, selectedModuleId,
    menuOpenItemId, setMenuOpenItemId,
    onMoveUp, onMoveDown, onMoveToPosition, onMoveToModule,
    onDeleteLesson, inlineEditor,
  } = props;
  const lessonDragId = `lesson:${lesson.id}`;
  const sortable = useSortable({ id: lessonDragId });
  const style = {
    transform: CSS.Transform.toString(sortable.transform),
    transition: sortable.transition,
  };
  const isSel = selectedType === "lesson" && selectedLessonId === lesson.id;
  const menuOpen = menuOpenItemId === `menu:lesson:${lesson.id}`;
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const selectLessonLocal = () => {
    void selectedModuleId;
  };
  void selectLessonLocal;
  return (
    <li
      ref={sortable.setNodeRef as any}
      style={style}
      className={cn(sortable.isDragging && "opacity-50")}
      {...sortable.attributes}
    >
      <div
        {...sortable.listeners}
        onClick={() => {
          const ev = new CustomEvent("__bibSelectLesson", {
            detail: { lessonId: lesson.id, moduleId },
          });
          window.dispatchEvent(ev);
        }}
        id={isSel ? "bib-selected-anchor" : undefined}
        className={cn(
          "w-full text-left group rounded-lg pl-9 pr-2 py-2 transition flex items-center gap-2 relative",
          isSel
            ? "bg-gradient-to-r from-[#f97316]/15 to-transparent border border-[#f97316]/20"
            : "hover:bg-white/[0.04] cursor-pointer"
        )}
      >
        <span className={cn(
          "w-[18px] shrink-0 inline-flex items-center justify-center text-[10px] font-bold rounded-sm",
          isSel ? "bg-[#f97316] text-white" : "bg-zinc-800 text-zinc-400"
        )}>
          {String(idxLess + 1).padStart(2, "0")}
        </span>
        <div className="flex-1 min-w-0">
          <div className={cn("text-[13px] font-medium truncate", isSel ? "text-white" : "text-zinc-200")}>
            {lesson.title}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[10px] text-zinc-500">
            <DifficultyBadge d={lesson.difficulty} />
            {lesson.sheet_pdf_url && (
              <span className="inline-flex items-center gap-1 text-blue-400/90">
                <FileText className="w-2.5 h-2.5" /> PDF
              </span>
            )}
            {lesson.backing_track_url && (
              <span className="inline-flex items-center gap-1 text-[#22c55e]/90">
                <Music4 className="w-2.5 h-2.5" /> Áudio
              </span>
            )}
            {(lesson.support_links?.length ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 text-[#ef4444]/90">
                <Play className="w-2.5 h-2.5" /> {lesson.support_links?.length} link{(lesson.support_links?.length ?? 0) > 1 ? "s" : ""}
              </span>
            )}
          </div>
        </div>
        <div className="relative shrink-0">
          <button
            ref={menuBtnRef}
            type="button"
            title="Mover aula"
            aria-label="Mover aula"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpenItemId(menuOpen ? null : `menu:lesson:${lesson.id}`);
            }}
            className="w-8 h-8 md:w-6 md:h-6 inline-flex items-center justify-center rounded-md hover:bg-white/10 text-zinc-400 hover:text-[#f97316] transition"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
          {menuOpen && (
            <LessonMenuDropdown
              lesson={lesson}
              moduleId={moduleId}
              idxLess={idxLess}
              lessonsTotal={lessonsTotal}
              allModules={allModules}
              anchorEl={menuBtnRef.current}
              onClose={() => setMenuOpenItemId(null)}
              onMoveUp={onMoveUp}
              onMoveDown={onMoveDown}
              onMoveToPosition={onMoveToPosition}
              onMoveToModule={onMoveToModule}
            />
          )}
        </div>
        <button
          type="button"
          title="Apagar esta aula"
          aria-label="Apagar esta aula"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpenItemId(null);
            onDeleteLesson(lesson.id);
          }}
          className="w-8 h-8 md:w-6 md:h-6 inline-flex items-center justify-center rounded-md hover:bg-[#ef4444]/10 text-zinc-400 hover:text-[#ef4444] shrink-0 transition"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Mobile: o editor da aula abre aqui, logo abaixo da aula (acordeão) */}
      {inlineEditor}
    </li>
  );
}

/** Detecta telas de celular (< 1024px).
 *  No mobile o conteúdo do módulo/aula abre "embaixo" do próprio item (acordeão),
 *  assim o usuário não perde a referência ao rolar. */
function useIsMobile(query = "(max-width: 1023px)") {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setIsMobile(mql.matches);
    onChange();
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    }
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, [query]);
  return isMobile;
}

export default function BibliotecaAulas() {
  // ====== States globais ======
  const [instruments, setInstruments] = useState<InstrumentRow[]>([]);
  const [loadingInst, setLoadingInst] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [selectedInstId, setSelectedInstId] = useState<string | null>(null);
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [loadingTree, setLoadingTree] = useState(false);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [selectedType, setSelectedType] = useState<"module" | "lesson" | null>(null);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);
  // Mobile (< 1024px): o conteúdo abre embaixo do próprio item (acordeão)
  const isMobile = useIsMobile();
  // Botão flutuante "Voltar": aparece quando o conteúdo aberto sai da tela
  const [showBackFab, setShowBackFab] = useState(false);

  // ====== DnD states ======
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [activeDragType, setActiveDragType] = useState<"module" | "lesson" | null>(null);
  const [activeDragData, setActiveDragData] = useState<any>(null);
  const [menuOpenItemId, setMenuOpenItemId] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpenItemId) return;
    const h = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      // O menu dos 3 pontinhos é renderizado num portal no <body> (fora do menuRef),
      // então ignoramos cliques dentro dele para não fechar antes da ação rodar.
      if (target && typeof target.closest === "function" && target.closest("[data-floating-menu]")) return;
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpenItemId(null);
      }
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpenItemId(null);
    };
    window.addEventListener("mousedown", h);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", h);
      window.removeEventListener("keydown", esc);
    };
  }, [menuOpenItemId]);

  const pointerSensor = useSensor(PointerSensor, {
    activationConstraint: {
      distance: 5,
    },
  });
  const sensors = useSensors(pointerSensor);

  const refreshInstruments = useCallback(async (showAlertOnMissing = false) => {
    setLoadingInst(true);
    try {
      const res = await apiFetch(
        "/admin/library/instruments",
        { method: "GET" },
        { throwOnError: false, prefix: "Erro ao buscar instrumentos" }
      );
      if (res && res.ok) {
        const data = await res.json().catch(() => ({} as any));
        const arr: InstrumentRow[] = Array.isArray(data?.instruments) ? data.instruments : [];
        setInstruments(arr);
        const missing = arr.filter((i) => !!i.missing || !i.id).length;
        if (missing > 0 && showAlertOnMissing) {
          if (confirm(`🎯 Faltam ${missing} instrumentos fixos na biblioteca. Deseja criá-los automaticamente?`)) {
            await runBootstrap();
          }
        }
        // Auto-seleciona o 1° instrumento que tiver id (se ainda não selecionado)
        if (!selectedInstId) {
          const first = arr.find((x) => !!x.id);
          if (first) setSelectedInstId(first.id);
        }
      }
    } finally {
      setLoadingInst(false);
    }
  }, [selectedInstId]);

  const runBootstrap = useCallback(async () => {
    setBootstrapping(true);
    try {
      const res = await apiFetch(
        "/admin/library/bootstrap",
        { method: "POST", body: {} },
        { throwOnError: false, prefix: "Erro ao criar instrumentos" }
      );
      if (res && res.ok) {
        const d = await res.json().catch(() => ({}));
        const created = (d?.created || []).length;
        const already = (d?.already_exists || []).length;
        if (created > 0 || already > 0) {
          alert(`✅ Instrumentos preparados: ${created} criados · ${already} já existiam.`);
        }
      }
      await refreshInstruments(false);
    } catch (e) {
      apiAlert("Erro ao inicializar biblioteca", e);
    } finally {
      setBootstrapping(false);
    }
  }, [refreshInstruments]);

  const loadInstrumentTree = useCallback(async (instId: string) => {
    if (!instId) return;
    setLoadingTree(true);
    setSelectedModuleId(null);
    setSelectedLessonId(null);
    setSelectedType(null);
    try {
      const res = await apiFetch(
        `/admin/library/instrument/${instId}/tree`,
        { method: "GET" },
        { throwOnError: false, prefix: "Erro ao carregar trilha" }
      );
      if (res && res.ok) {
        const data = await res.json().catch(() => ({} as any));
        const mods: ModuleRow[] = Array.isArray(data?.modules) ? data.modules : [];
        setModules(mods);
      } else {
        setModules([]);
      }
    } catch {
      setModules([]);
    } finally {
      setLoadingTree(false);
    }
  }, []);

  // Primeira carga
  useEffect(() => {
    refreshInstruments(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Quando troca instrumento
  useEffect(() => {
    setExpandedModules({}); // troca de curso começa com tudo fechado
    if (selectedInstId) loadInstrumentTree(selectedInstId);
    else setModules([]);
  }, [selectedInstId, loadInstrumentTree]);

  const toggleModule = (mid: string) => {
    setExpandedModules((prev) => ({ ...prev, [mid]: !prev[mid] }));
  };

  const selectModule = (mid: string) => {
    setSelectedType("module");
    setSelectedModuleId(mid);
    setSelectedLessonId(null);
  };

  const selectLesson = (lid: string, mid: string) => {
    setSelectedType("lesson");
    setSelectedLessonId(lid);
    setSelectedModuleId(mid);
  };

  const activeInstrument = instruments.find((i) => i.id === selectedInstId) || null;

  // Botão voltar no mobile: limpa seleção para voltar a ver a árvore
  useEffect(() => {
    (window as any).__bibClearSelection = () => {
      // "Minimizar": fecha o conteúdo aberto no próprio lugar em que ele está.
      // (Antes rolava até a trilha, o que jogava o usuário pro fim da página.)
      setSelectedType(null);
      setSelectedModuleId(null);
      setSelectedLessonId(null);
    };
    return () => {
      delete (window as any).__bibClearSelection;
    };
  }, []);

  useEffect(() => {
    const h = (e: Event) => {
      const ce = e as CustomEvent;
      if (ce.detail?.lessonId && ce.detail?.moduleId) {
        selectLesson(ce.detail.lessonId, ce.detail.moduleId);
      }
    };
    window.addEventListener("__bibSelectLesson", h as any);
    return () => window.removeEventListener("__bibSelectLesson", h as any);
  }, []);

  // No mobile o conteúdo abre "no lugar" (embaixo do item clicado). Só alinhamos
  // o item selecionado no topo da tela para o conteúdo ficar visível logo abaixo.
  const editorColRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!isMobile || !selectedType) return;
    const t = setTimeout(() => {
      document.getElementById("bib-selected-anchor")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 70);
    return () => clearTimeout(t);
  }, [isMobile, selectedType, selectedModuleId, selectedLessonId]);

  // Mostra o botão flutuante "Voltar" quando o item selecionado sai da parte de cima da tela.
  useEffect(() => {
    if (!isMobile || !selectedType) {
      setShowBackFab(false);
      return;
    }
    const el = document.getElementById("bib-selected-anchor");
    if (!el || typeof IntersectionObserver === "undefined") {
      setShowBackFab(false);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => setShowBackFab(!entries[0]?.isIntersecting),
      { rootMargin: "-72px 0px 0px 0px", threshold: 0 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [isMobile, selectedType, selectedModuleId, selectedLessonId]);

  const handleDeleteModule = useCallback(
    async (moduleId: string) => {
      if (!moduleId) return;
      const mod = modules.find((m) => m.id === moduleId);
      if (!mod) return;
      const nLessons = (mod.lessons || []).length;
      let msg: string;
      if (nLessons > 0) {
        msg =
          `ATENÇÃO: O módulo "${mod.title}" tem ${nLessons} aula${nLessons === 1 ? "" : "s"} (e todos os seus PDFs / MP3s vinculados).\n\n` +
          `Tem certeza que deseja APAGAR este módulo e TODO o seu conteúdo?\n\nEsta ação NÃO pode ser desfeita.`;
      } else {
        msg = `Tem certeza que deseja apagar o módulo "${mod.title}"?`;
      }
      if (!window.confirm(msg)) return;

      try {
        await apiFetch(
          `/modules/${moduleId}`,
          { method: "DELETE" },
          { throwOnError: true, prefix: "Erro ao apagar módulo", bearer: true }
        );
        if (selectedModuleId === moduleId) {
          setSelectedType(null);
          setSelectedModuleId(null);
          setSelectedLessonId(null);
        }
        setExpandedModules((prev) => {
          const n = { ...prev };
          delete n[moduleId];
          return n;
        });
        if (activeInstrument?.id) loadInstrumentTree(activeInstrument.id);
        else refreshInstruments(true);
      } catch (e) {
        console.error("[handleDeleteModule] Erro:", e);
        apiAlert("Erro ao apagar módulo", e);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [modules, selectedModuleId, activeInstrument?.id]
  );

  const parseDragId = (fullId: string | number | null | undefined): { type: "module" | "lesson" | null; rawId: string } => {
    const s = String(fullId ?? "");
    if (s.startsWith("module:")) return { type: "module", rawId: s.slice("module:".length) };
    if (s.startsWith("lesson:")) return { type: "lesson", rawId: s.slice("lesson:".length) };
    return { type: null, rawId: s };
  };

  const findModuleAndLessonByLessonId = (lid: string): { mod: ModuleRow | null; lesson: LessonRow | null; lessonIdx: number } => {
    for (const m of modules) {
      const ls = m.lessons || [];
      const i = ls.findIndex((l) => l.id === lid);
      if (i >= 0) return { mod: m, lesson: ls[i], lessonIdx: i };
    }
    return { mod: null, lesson: null, lessonIdx: -1 };
  };

  const handleDeleteLesson = useCallback(
    async (lessonId: string) => {
      if (!lessonId) return;
      const { lesson } = findModuleAndLessonByLessonId(lessonId);
      const nome = lesson?.title ? `"${lesson.title}"` : "esta aula";
      const extras: string[] = [];
      if (lesson?.sheet_pdf_url) extras.push("PDF/cifra");
      if (lesson?.backing_track_url) extras.push("áudio de acompanhamento");
      if ((lesson?.support_links?.length ?? 0) > 0) extras.push(`${lesson?.support_links?.length} link(s)`);
      const extraMsg = extras.length ? `\n\nTambém serão apagados: ${extras.join(", ")}.` : "";
      if (!window.confirm(`Apagar a aula ${nome}?${extraMsg}\n\nEsta ação NÃO pode ser desfeita.`)) return;

      try {
        await apiFetch(
          `/lessons/${lessonId}`,
          { method: "DELETE" },
          { throwOnError: true, prefix: "Erro ao apagar aula", bearer: true }
        );
        if (selectedLessonId === lessonId) {
          setSelectedType(null);
          setSelectedLessonId(null);
        }
        if (activeInstrument?.id) loadInstrumentTree(activeInstrument.id);
      } catch (e) {
        console.error("[handleDeleteLesson] Erro:", e);
        apiAlert("Erro ao apagar aula", e);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [modules, selectedLessonId, activeInstrument?.id]
  );

  const handleDragStart = (e: DragStartEvent) => {
    const { type, rawId } = parseDragId(e.active.id);
    setActiveDragId(String(e.active.id));
    setActiveDragType(type);
    if (type === "module") {
      const m = modules.find((x) => x.id === rawId);
      setActiveDragData({ id: rawId, title: m?.title || rawId });
    } else if (type === "lesson") {
      const { lesson } = findModuleAndLessonByLessonId(rawId);
      setActiveDragData({ id: rawId, title: lesson?.title || rawId, module_id: lesson?.module_id });
    } else {
      setActiveDragData(null);
    }
  };

  const reorderModulesLocal = (fromIdx: number, toIdx: number): ModuleRow[] => {
    const moved = arrayMove(modules, fromIdx, toIdx);
    return moved.map((m, i) => ({ ...m, order: i + 1 }));
  };

  const postModulesReorder = async (newMods: ModuleRow[]) => {
    if (!activeInstrument?.id) return;
    if (!window.confirm("Reordenar módulos?")) return;
    try {
      const res = await apiFetch(
        "/modules/reorder",
        {
          method: "POST",
          body: {
            instrument_id: activeInstrument.id,
            module_ids: newMods.map((m) => m.id),
          },
        },
        { throwOnError: false, prefix: "Erro ao reordenar módulos", jsonBody: true, bearer: true }
      );
      if (res && res.ok) {
        setActiveDragId(null);
        setActiveDragType(null);
        setActiveDragData(null);
        loadInstrumentTree(activeInstrument.id);
      }
    } catch (e) {
      apiAlert("Erro ao reordenar módulos", e);
    }
  };

  const postLessonsReorder = async (moduleId: string, lessons: LessonRow[]) => {
    if (!window.confirm("Reordenar aulas?")) return;
    try {
      const res = await apiFetch(
        "/lessons/reorder",
        {
          method: "POST",
          body: {
            module_id: moduleId,
            lesson_ids: lessons.map((l) => l.id),
          },
        },
        { throwOnError: false, prefix: "Erro ao reordenar aulas", jsonBody: true, bearer: true }
      );
      if (res && res.ok) {
        setActiveDragId(null);
        setActiveDragType(null);
        setActiveDragData(null);
        if (activeInstrument?.id) loadInstrumentTree(activeInstrument.id);
      }
    } catch (e) {
      apiAlert("Erro ao reordenar aulas", e);
    }
  };

  const postLessonMove = async (lessonId: string, targetModuleId: string, targetIndex: number | null, lessonTitle: string, targetModTitle: string) => {
    if (!window.confirm(`Deseja mover a aula "${lessonTitle}" para o módulo "${targetModTitle}"?`)) return;
    try {
      const body: any = {
        lesson_id: lessonId,
        target_module_id: targetModuleId,
      };
      if (targetIndex !== null) body.target_index = targetIndex;
      const res = await apiFetch(
        "/lessons/move",
        { method: "POST", body },
        { throwOnError: false, prefix: "Erro ao mover aula", jsonBody: true, bearer: true }
      );
      if (res && res.ok) {
        setActiveDragId(null);
        setActiveDragType(null);
        setActiveDragData(null);
        if (activeInstrument?.id) loadInstrumentTree(activeInstrument.id);
      }
    } catch (e) {
      apiAlert("Erro ao mover aula", e);
    }
  };

  const handleDragEnd = async (e: DragEndEvent) => {
    const activeParse = parseDragId(e.active.id);
    const overId = e.over?.id ?? null;
    if (!overId || !activeParse.type) {
      setActiveDragId(null);
      setActiveDragType(null);
      setActiveDragData(null);
      return;
    }

    if (activeParse.type === "module") {
      const overParse = parseDragId(overId);
      if (overParse.type !== "module") {
        setActiveDragId(null);
        setActiveDragType(null);
        setActiveDragData(null);
        return;
      }
      const fromIdx = modules.findIndex((m) => m.id === activeParse.rawId);
      const toIdx = modules.findIndex((m) => m.id === overParse.rawId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) {
        setActiveDragId(null);
        setActiveDragType(null);
        setActiveDragData(null);
        return;
      }
      const newMods = reorderModulesLocal(fromIdx, toIdx);
      await postModulesReorder(newMods);
      return;
    }

    if (activeParse.type === "lesson") {
      const overParse = parseDragId(overId);
      const src = findModuleAndLessonByLessonId(activeParse.rawId);
      if (!src.mod || !src.lesson) {
        setActiveDragId(null);
        setActiveDragType(null);
        setActiveDragData(null);
        return;
      }

      let targetModuleId: string;
      let targetLessonIdxInTarget: number;

      if (overParse.type === "module") {
        targetModuleId = overParse.rawId;
        const targetMod = modules.find((m) => m.id === targetModuleId);
        targetLessonIdxInTarget = targetMod ? (targetMod.lessons || []).length : 0;
      } else if (overParse.type === "lesson") {
        const tgt = findModuleAndLessonByLessonId(overParse.rawId);
        if (!tgt.mod) {
          setActiveDragId(null);
          setActiveDragType(null);
          setActiveDragData(null);
          return;
        }
        targetModuleId = tgt.mod.id;
        targetLessonIdxInTarget = tgt.lessonIdx;
      } else {
        setActiveDragId(null);
        setActiveDragType(null);
        setActiveDragData(null);
        return;
      }

      if (targetModuleId === src.mod.id) {
        const lessonsList = [...(src.mod.lessons || [])];
        const fromI = src.lessonIdx;
        const toI = targetLessonIdxInTarget;
        if (fromI === toI) {
          setActiveDragId(null);
          setActiveDragType(null);
          setActiveDragData(null);
          return;
        }
        const newLessons = arrayMove(lessonsList, fromI, toI).map((l, i) => ({ ...l, order: i + 1 }));
        await postLessonsReorder(src.mod.id, newLessons);
      } else {
        const targetMod = modules.find((m) => m.id === targetModuleId);
        if (!targetMod) {
          setActiveDragId(null);
          setActiveDragType(null);
          setActiveDragData(null);
          return;
        }
        await postLessonMove(
          activeParse.rawId,
          targetModuleId,
          overParse.type === "lesson" ? targetLessonIdxInTarget : null,
          src.lesson.title,
          targetMod.title
        );
      }
    }
  };

  const menuMoveModuleToPosition = async (modId: string, newIdx: number) => {
    const fromIdx = modules.findIndex((m) => m.id === modId);
    if (fromIdx < 0) return;
    const clamped = Math.max(0, Math.min(modules.length - 1, newIdx));
    if (fromIdx === clamped) {
      setMenuOpenItemId(null);
      return;
    }
    const newMods = reorderModulesLocal(fromIdx, clamped);
    setMenuOpenItemId(null);
    await postModulesReorder(newMods);
  };

  const menuMoveLessonUp = async (lessonId: string) => {
    const { mod, lessonIdx } = findModuleAndLessonByLessonId(lessonId);
    if (!mod || lessonIdx <= 0) {
      setMenuOpenItemId(null);
      return;
    }
    const list = [...(mod.lessons || [])];
    const newLessons = arrayMove(list, lessonIdx, lessonIdx - 1).map((l, i) => ({ ...l, order: i + 1 }));
    setMenuOpenItemId(null);
    await postLessonsReorder(mod.id, newLessons);
  };

  const menuMoveLessonDown = async (lessonId: string) => {
    const { mod, lessonIdx } = findModuleAndLessonByLessonId(lessonId);
    if (!mod) {
      setMenuOpenItemId(null);
      return;
    }
    const list = mod.lessons || [];
    if (lessonIdx < 0 || lessonIdx >= list.length - 1) {
      setMenuOpenItemId(null);
      return;
    }
    const newLessons = arrayMove(list, lessonIdx, lessonIdx + 1).map((l, i) => ({ ...l, order: i + 1 }));
    setMenuOpenItemId(null);
    await postLessonsReorder(mod.id, newLessons);
  };

  const menuMoveLessonToPosition = async (lessonId: string, pos1Based: number) => {
    const { mod, lesson, lessonIdx } = findModuleAndLessonByLessonId(lessonId);
    if (!mod || !lesson) {
      setMenuOpenItemId(null);
      return;
    }
    const list = [...(mod.lessons || [])];
    const newIdx = Math.max(0, Math.min(list.length - 1, pos1Based - 1));
    if (newIdx === lessonIdx) {
      setMenuOpenItemId(null);
      return;
    }
    const newLessons = arrayMove(list, lessonIdx, newIdx).map((l, i) => ({ ...l, order: i + 1 }));
    setMenuOpenItemId(null);
    await postLessonsReorder(mod.id, newLessons);
  };

  const menuMoveLessonToModule = async (lessonId: string, targetModuleId: string) => {
    const { lesson } = findModuleAndLessonByLessonId(lessonId);
    const targetMod = modules.find((m) => m.id === targetModuleId);
    if (!lesson || !targetMod) {
      setMenuOpenItemId(null);
      return;
    }
    setMenuOpenItemId(null);
    await postLessonMove(lessonId, targetModuleId, null, lesson.title, targetMod.title);
  };

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-[#050505] w-full overflow-visible"
      style={{ WebkitOverflowScrolling: 'touch' as any }}
    >
      {/* ====== HEADER DA BIBLIOTECA ====== */}
      <header className="border-b border-white/5 bg-[#0d0d0d]/60 backdrop-blur px-2.5 md:px-8 py-2.5 md:py-5 space-y-2 md:space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 md:gap-3">
          <div className="flex items-center gap-2 md:gap-3">
            <div className="w-9 h-9 md:w-11 md:h-11 rounded-xl md:rounded-2xl bg-gradient-to-br from-[#22c55e]/30 via-[#f97316]/30 to-[#eab308]/30 flex items-center justify-center text-xl md:text-2xl border border-white/5 shrink-0">
              <Layers3 className="w-5 h-5 md:w-6 md:h-6 text-[#eab308]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[17px] md:text-2xl font-bold text-white truncate leading-tight">
                Biblioteca Guiada
              </h1>
              <p className="text-[10.5px] md:text-sm text-zinc-500 truncate leading-tight">
                6 instrumentos · Roteiro completo
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 md:gap-2 w-full md:w-auto justify-start md:justify-end">
            <button
              onClick={() => refreshInstruments(false)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 md:px-3 md:py-2 rounded-lg md:rounded-xl bg-zinc-800 text-[11px] md:text-sm font-semibold text-zinc-300 hover:bg-zinc-700 hover:text-white transition shrink-0"
            >
              <RefreshCw className={cn("w-3.5 h-3.5 md:w-4 md:h-4", loadingInst && "animate-spin")} />
              Atualizar
            </button>
            <button
              onClick={runBootstrap}
              disabled={bootstrapping}
              className="inline-flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 md:py-2 rounded-lg md:rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white text-[11px] md:text-sm font-bold shadow-lg shadow-green-500/10 disabled:opacity-70 active:scale-[0.98] transition whitespace-nowrap shrink-0"
            >
              <Sparkles className={cn("w-3.5 h-3.5 md:w-4 md:h-4", bootstrapping && "animate-spin")} />
              {bootstrapping ? "Preparando…" : "Preparar 6 instrumentos"}
            </button>
          </div>
        </div>

        {/* ====== SELETOR 6 INSTRUMENTOS ====== */}
        <div className="grid grid-cols-3 md:grid-cols-6 gap-2 md:gap-3 pb-4 md:pb-1">
          {(loadingInst ? INSTRUMENTOS_FIXOS.map((f) => ({ ...f, id: "load", modules_count: 0, lessons_count: 0 } as InstrumentRow)) : instruments.length ? instruments : INSTRUMENTOS_FIXOS.map((f) => ({ name: f.name, emoji: f.emoji, id: "", missing: true, modules_count: 0, lessons_count: 0 }))).map((inst) => {
            const isActive = selectedInstId === inst.id;
            const missing = !!inst.missing || !inst.id;
            return (
              <button
                key={inst.name + (inst.id || "")}
                disabled={missing && !bootstrapping}
                onClick={() => {
                  if (missing) runBootstrap();
                  else setSelectedInstId(inst.id);
                }}
                className={cn(
                  "group relative transition-all text-left rounded-xl md:rounded-2xl border",
                  // Portrait mobile (3 cols): SUPER compacto para os 6 cards ocuparem NO MAX 30% da tela
                  // landscape/desktop: visual normal
                  "p-1.5 md:p-4",
                  isActive
                    ? "border-[#22c55e]/50 bg-gradient-to-br from-[#22c55e]/15 via-[#f97316]/10 to-transparent shadow-[0_0_30px_rgba(34,197,94,0.13)]"
                    : missing
                      ? "border-dashed border-zinc-700 bg-zinc-900/40 hover:border-zinc-500 hover:bg-zinc-800/60"
                      : "border-white/5 bg-[#0d0d0d] hover:border-white/10 hover:bg-zinc-900/80"
                )}
              >
                <div className="flex items-start justify-between gap-1 md:gap-2">
                  <div className="text-lg md:text-3xl leading-none">{inst.emoji || "🎵"}</div>
                  {missing && (
                    <div className="px-1.5 py-0.5 rounded-md bg-yellow-500/10 border border-yellow-500/20 text-[9px] font-bold uppercase text-yellow-400 tracking-wide">
                      Não criado
                    </div>
                  )}
                  {!missing && isActive && (
                    <CircleDot className="w-3.5 h-3.5 text-[#22c55e]" />
                  )}
                </div>
                <div className="mt-0.5 md:mt-2">
                  <div className="text-[12px] md:text-[15px] font-bold text-white truncate leading-tight">{inst.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 md:gap-2 text-[8.5px] md:text-[11px] text-zinc-500 leading-tight">
                    <BookA className="w-3 h-3 opacity-70" />
                    <span>{inst.modules_count || 0} módulos</span>
                    <span className="opacity-50">·</span>
                    <span>{inst.lessons_count || 0} aulas</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </header>

      {/* ====== CORPO ====== */}
      {!activeInstrument && !loadingTree ? (
        <EmptyState instrumentsReady={instruments.some((i) => !!i.id && !i.missing)} onBootstrap={runBootstrap} />
      ) : (
        <div
          className={cn(
            "w-full border-t border-white/5",
            // Desktop: 2 colunas lado a lado
            "lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.55fr)] lg:gap-0 lg:items-start"
          )}
        >
          {/* ====== COLUNA ESQUERDA: ÁRVORE MÓDULOS / AULAS ====== */}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <aside
              ref={menuRef}
              className={cn(
                "border-r border-white/5 bg-[#0a0a0a] flex flex-col w-full relative",
                // Mobile: altura natural, scrolla com a página
                "h-auto",
                // Desktop: STICKY no topo + scroll interno independente
                "lg:sticky lg:top-0 lg:max-h-[100dvh] lg:overflow-hidden"
              )}
            >
              {/* Header: Trilha (nome do instrumento + botão "+ Módulo") */}
              <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between gap-2 bg-[#0d0d0d]/70 backdrop-blur-sm shrink-0">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">Trilha</div>
                  <div className="text-sm font-semibold text-white truncate">
                    {activeInstrument ? `${activeInstrument.emoji} ${activeInstrument.name}` : "—"}
                  </div>
                </div>
                <AddModuleButton
                  instrumentId={activeInstrument?.id || null}
                  onCreated={() => loadInstrumentTree(activeInstrument!.id)}
                />
              </div>

              <div
                className={cn(
                  "w-full p-3 pb-16 lg:pb-6",
                  // Desktop: apenas a LISTA tem scroll interno
                  "lg:overflow-y-auto lg:min-h-0 lg:flex-1"
                )}
                style={{ WebkitOverflowScrolling: 'touch' as any }}
              >
                {loadingTree && (
                  <div className="flex items-center gap-2 px-2 py-3 text-xs text-zinc-500">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Carregando trilha…
                  </div>
                )}
                {!loadingTree && modules.length === 0 && (
                  <div className="mt-3 text-center px-3 py-8 rounded-xl border border-dashed border-white/10 bg-[#0d0d0d]/50 w-full max-w-[320px] mx-auto overflow-hidden">
                    <div className="text-3xl mb-2">📁</div>
                    <div className="text-[15px] md:text-sm font-semibold text-white">Sem módulos ainda</div>
                    <p className="mt-2 text-[12px] md:text-[12px] text-zinc-400 leading-relaxed w-full break-words">
                      Toque no botão{" "}
                      <span className="text-[#22c55e] font-bold inline-flex items-center gap-1 whitespace-nowrap">
                        <PlusCircle className="w-3.5 h-3.5 shrink-0" /> Módulo
                      </span>{" "}
                      ali em cima 👆 para criar a trilha de <span className="text-white font-semibold whitespace-nowrap">{activeInstrument?.name || ""}</span>.
                    </p>
                  </div>
                )}
                <SortableContext
                  items={modules.map((m) => `module:${m.id}`)}
                  strategy={verticalListSortingStrategy}
                >
                  {modules.map((mod, idxMod) => (
                    <SortableModuleCard
                      key={mod.id}
                      mod={mod}
                      idxMod={idxMod}
                      modulesTotal={modules.length}
                      isOpen={!!expandedModules[mod.id]}
                      isModuleSelected={selectedType === "module" && selectedModuleId === mod.id}
                      onToggleModule={toggleModule}
                      onSelectModule={() => selectModule(mod.id)}
                      onDeleteModule={handleDeleteModule}
                      onDeleteLesson={handleDeleteLesson}
                      selectedType={selectedType}
                      selectedLessonId={selectedLessonId}
                      selectedModuleId={selectedModuleId}
                      instrumentId={activeInstrument?.id || null}
                      loadTree={() => activeInstrument?.id && loadInstrumentTree(activeInstrument.id)}
                      menuOpenItemId={menuOpenItemId}
                      setMenuOpenItemId={setMenuOpenItemId}
                      onMoveModuleToPosition={menuMoveModuleToPosition}
                      onMoveLessonUp={menuMoveLessonUp}
                      onMoveLessonDown={menuMoveLessonDown}
                      onMoveLessonToPosition={menuMoveLessonToPosition}
                      onMoveLessonToModule={menuMoveLessonToModule}
                      allModules={modules}
                      inlineEditor={
                        isMobile && selectedType === "module" && selectedModuleId === mod.id ? (
                          <div className="border-t border-white/5 bg-[#0a0a0a] px-3 py-3">
                            <ModuleEditor
                              key={"m" + mod.id}
                              instrumentId={activeInstrument?.id || null}
                              instrumentName={activeInstrument?.name || ""}
                              moduleRow={mod}
                              onSaved={() => activeInstrument?.id && loadInstrumentTree(activeInstrument.id)}
                              onDelete={handleDeleteModule}
                            />
                          </div>
                        ) : null
                      }
                      renderLessonEditor={(lessonId) =>
                        isMobile && selectedType === "lesson" && selectedLessonId === lessonId ? (
                          <div className="border-t border-white/5 bg-[#0a0a0a] px-3 py-3">
                            <LessonEditor
                              key={"l" + lessonId}
                              instrumentId={activeInstrument?.id || null}
                              instrumentName={activeInstrument?.name || ""}
                              moduleId={mod.id}
                              lessonRow={(mod.lessons || []).find((l) => l.id === lessonId) || null}
                              onSaved={() => activeInstrument?.id && loadInstrumentTree(activeInstrument.id)}
                            />
                          </div>
                        ) : null
                      }
                    />
                  ))}
                </SortableContext>
              </div>
            </aside>
            <DragOverlay
              dropAnimation={{
                sideEffects: defaultDropAnimationSideEffects({
                  styles: { active: { opacity: "0.4" } },
                }),
              }}
            >
              {activeDragId && activeDragData && (
                <div className="rounded-xl border border-[#22c55e]/40 bg-[#0d0d0d] shadow-2xl px-3 py-2.5 max-w-[260px] pointer-events-none opacity-95">
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center justify-center rounded-md text-[10px] font-bold py-0.5 px-1.5 ${
                      activeDragType === "module" ? "bg-zinc-800 text-zinc-300 w-5" : "bg-[#f97316] text-white w-[18px]"
                    }`}>
                      {activeDragType === "module" ? "M" : "A"}
                    </span>
                    <span className="text-sm font-semibold text-white truncate">{activeDragData.title}</span>
                  </div>
                </div>
              )}
            </DragOverlay>
          </DndContext>

          {/* ====== COLUNA DIREITA: DETALHE (só desktop) ======
              No mobile o editor abre "no lugar" (acordeão) dentro da lista,
              por isso esta coluna fica escondida em telas pequenas. */}
          <section
            ref={editorColRef as any}
            className={cn(
              "hidden lg:block bg-[#050505] w-full min-h-[40vh]",
              "mt-0 lg:mt-0"
            )}
          >
            <div className="px-3 py-3 md:px-6 md:py-5 lg:pb-24 pb-32 w-full max-w-5xl mx-auto">
              {selectedType === "module" && selectedModuleId && (
                <ModuleEditor
                  key={"m" + selectedModuleId}
                  instrumentId={activeInstrument?.id || null}
                  instrumentName={activeInstrument?.name || ""}
                  moduleRow={modules.find((m) => m.id === selectedModuleId) || null}
                  onSaved={() => loadInstrumentTree(activeInstrument!.id)}
                  onDelete={handleDeleteModule}
                />
              )}
              {selectedType === "lesson" && selectedLessonId && (
                <LessonEditor
                  key={"l" + selectedLessonId}
                  instrumentId={activeInstrument?.id || null}
                  instrumentName={activeInstrument?.name || ""}
                  moduleId={selectedModuleId!}
                  lessonRow={
                    (modules.find((m) => m.id === selectedModuleId)?.lessons || []).find(
                      (l) => l.id === selectedLessonId
                    ) || null
                  }
                  onSaved={() => loadInstrumentTree(activeInstrument!.id)}
                />
              )}
              {!selectedType && (
                <NothingSelectedHint instrument={activeInstrument?.name || ""} modulesCount={modules.length} />
              )}
            </div>
          </section>
        </div>
      )}

      {/* Botão flutuante "Voltar" (mobile): aparece quando o conteúdo aberto sai da
          tela. Ao tocar, apenas minimiza o conteúdo no próprio lugar (acordeão). */}
      {isMobile && selectedType && showBackFab && typeof document !== "undefined" &&
        createPortal(
          <button
            type="button"
            onClick={() => { (window as any).__bibClearSelection?.(); }}
            style={{ bottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
            className="fixed left-1/2 -translate-x-1/2 z-[80] inline-flex items-center gap-1.5 px-5 py-3 rounded-full bg-[#f97316] text-white text-sm font-bold shadow-2xl shadow-black/60 active:scale-95 transition"
          >
            <ChevronLeft className="w-4 h-4" /> Voltar
          </button>,
          document.body
        )}
    </div>
  );
}

// ==============================
// EMPTY STATE
// ==============================
function EmptyState({ instrumentsReady, onBootstrap }: { instrumentsReady: boolean; onBootstrap: () => void }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-5 md:px-6 pt-10 pb-28 md:py-16 md:pb-24 text-center w-full mx-auto max-w-lg">
      <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#22c55e]/20 via-[#f97316]/15 to-[#eab308]/10 flex items-center justify-center text-5xl border border-white/5 shadow-2xl shrink-0">
        📚
      </div>
      <h2 className="mt-5 text-lg md:text-2xl font-bold text-white">
        {instrumentsReady ? "Selecione um instrumento" : "Biblioteca ainda não inicializada"}
      </h2>
      <p className="mt-3 w-full max-w-md text-sm md:text-[15px] leading-relaxed text-zinc-500 break-words">
        {instrumentsReady
          ? "Clique em um dos 6 cards de instrumento no topo para começar a construir a sua trilha pedagógica completa."
          : "Os 6 instrumentos (Guitarra, Baixo, Bateria, Violão, Teclado, Ukulele) ainda não foram criados no banco. Basta clicar abaixo para gerá-los automaticamente."}
      </p>
      {!instrumentsReady && (
        <button
          onClick={onBootstrap}
          className="mt-6 inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white font-bold shadow-[0_10px_30px_rgba(34,197,94,0.25)] active:scale-[0.98] transition"
        >
          <Sparkles className="w-5 h-5" />
          Criar 6 instrumentos agora
        </button>
      )}
    </div>
  );
}

function NothingSelectedHint({ instrument, modulesCount }: { instrument: string; modulesCount: number }) {
  return (
    <div className="w-full flex-1 flex flex-col items-center justify-center px-4 py-10 md:py-16 md:pb-28 text-center max-w-xl mx-auto">
      <div className="w-16 h-16 rounded-2xl bg-zinc-900/80 border border-white/5 flex items-center justify-center text-3xl shrink-0">
        ✨
      </div>
      <h3 className="mt-5 text-base md:text-lg font-bold text-white">
        {instrument ? `${instrument} · ${modulesCount} módulo${modulesCount === 1 ? "" : "s"}` : "Navegue pela trilha"}
      </h3>
      <p className="mt-3 text-[13px] md:text-sm leading-relaxed text-zinc-500 max-w-sm break-words">
        Clique em um <span className="text-[#22c55e] font-semibold">módulo</span> para editar seus
        objetivos e duração. <br className="hidden md:block" />
        Clique em uma <span className="text-[#f97316] font-semibold">aula</span> para descrever o conteúdo e anexar
        PDFs de cifras/tablaturas e backing tracks em MP3.
      </p>
    </div>
  );
}

// ==============================
// ADD MODAL: MÓDULO
// ==============================
function AddModuleButton({ instrumentId, onCreated }: { instrumentId: string | null; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!instrumentId || !title.trim()) return;
    setSaving(true);
    try {
      const res = await apiFetch(
        "/modules",
        {
          method: "POST",
          body: {
            instrument_id: instrumentId,
            title: title.trim(),
            description: "",
          },
        },
        { throwOnError: true, prefix: "Erro ao criar módulo", jsonBody: true, bearer: true }
      );
      if (res && res.ok) {
        setTitle("");
        setOpen(false);
        onCreated();
      }
    } catch (e) {
      console.error("[AddModuleButton] Erro ao criar módulo:", e);
      apiAlert("Erro ao criar módulo", e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        disabled={!instrumentId}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#22c55e]/10 hover:bg-[#22c55e]/20 border border-[#22c55e]/20 text-[11px] font-bold text-[#22c55e] disabled:opacity-40 transition"
      >
        <Plus className="w-3.5 h-3.5" /> Módulo
      </button>
      {open && (
        <SimpleModal title="Novo módulo" onClose={() => setOpen(false)}>
          <Label>Módulo de qual instrumento?</Label>
          <div className="text-sm font-bold text-white mb-3">{instrumentId ? instrumentId : "—"}</div>
          <Label>Título do módulo</Label>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Acordes abertos e pestana básica"
            className="w-full px-3 py-2.5 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#22c55e]/40 outline-none text-white text-sm"
          />
          <div className="mt-5 flex justify-end gap-2">
            <button
              onClick={() => setOpen(false)}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold text-zinc-400 hover:text-white hover:bg-zinc-900 transition"
            >
              Cancelar
            </button>
            <button
              onClick={save}
              disabled={saving || !title.trim()}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white text-sm font-bold shadow-lg shadow-green-500/10 disabled:opacity-60 active:scale-[0.98] transition"
            >
              {saving ? "Criando…" : "Criar módulo"}
            </button>
          </div>
        </SimpleModal>
      )}
    </>
  );
}

// ==============================
// ADD MODAL: AULA
// ==============================
function AddLessonButton({ moduleId, onCreated }: { moduleId: string | null; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [suggestedSongs, setSuggestedSongs] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!moduleId || !title.trim()) return;
    setSaving(true);
    try {
      const res = await apiFetch(
        "/admin/library/create-lesson",
        {
          method: "POST",
          body: {
            module_id: moduleId,
            title: title.trim(),
            description: "",
            suggested_songs: suggestedSongs.trim(),
          },
        },
        { throwOnError: false, prefix: "Erro ao criar aula" }
      );
      if (res && res.ok) {
        setTitle("");
        setSuggestedSongs("");
        setOpen(false);
        onCreated();
        return;
      }
      const detail = res ? await extractDetailText(res) : "";
      alert(
        `Não foi possível criar a aula${res?.status ? ` — HTTP ${res.status}` : ""}\n\n${detail || "Sem detalhes do servidor."}`
      );
    } catch (e) {
      apiAlert("Erro ao criar aula", e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <button
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        disabled={!moduleId}
        aria-label="Adicionar aula"
        className="w-11 h-11 md:w-7 md:h-7 inline-flex items-center justify-center rounded-lg hover:bg-white/10 text-zinc-500 hover:text-[#22c55e] shrink-0 transition"
      >
        <Plus className="w-5 h-5 md:w-4 md:h-4" />
      </button>
      {open && (
        <SimpleModal title="Nova aula" onClose={() => setOpen(false)}>
          <Label>Título da aula</Label>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Forma do acorde Dm + pestana com dedo 1"
            className="w-full px-3 py-2.5 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#22c55e]/40 outline-none text-white text-sm"
          />
          <div className="mt-4">
            <Label>Músicas sugeridas (opcional)</Label>
            <textarea
              value={suggestedSongs}
              onChange={(e) => setSuggestedSongs(e.target.value)}
              rows={3}
              placeholder={"Ex: Evidências — Chitãozinho & Xororó\nTrem Bala — Ana Vilela"}
              className="w-full px-3 py-2.5 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#22c55e]/40 outline-none text-white text-sm resize-y"
            />
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              onClick={() => setOpen(false)}
              className="px-4 py-2.5 rounded-xl text-sm font-semibold text-zinc-400 hover:text-white hover:bg-zinc-900 transition"
            >
              Cancelar
            </button>
            <button
              onClick={save}
              disabled={saving || !title.trim()}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ef4444] text-white text-sm font-bold shadow-lg shadow-orange-500/10 disabled:opacity-60 active:scale-[0.98] transition"
            >
              {saving ? "Criando…" : "Criar aula"}
            </button>
          </div>
        </SimpleModal>
      )}
    </>
  );
}

// ==============================
// MODULE EDITOR
// ==============================
function ModuleEditor({
  instrumentId,
  instrumentName,
  moduleRow,
  onSaved,
  onDelete,
}: {
  instrumentId: string | null;
  instrumentName: string;
  moduleRow: ModuleRow | null;
  onSaved: () => void;
  onDelete?: (moduleId: string) => void;
}) {
  const [title, setTitle] = useState(moduleRow?.title || "");
  const [description, setDescription] = useState(moduleRow?.description || "");
  const [longDescription, setLongDescription] = useState(moduleRow?.long_description || "");
  const [objectives, setObjectives] = useState(moduleRow?.objectives || "");
  const [estimatedHours, setEstimatedHours] = useState<string>(String(moduleRow?.estimated_hours ?? ""));
  const [difficulty, setDifficulty] = useState<"" | DifficultyValue>(
    normalizeDifficulty(moduleRow?.difficulty) ?? ""
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Modo de exibição (padrão) vs edição — evita toques acidentais, principalmente no celular.
  const [isEditing, setIsEditing] = useState(false);

  const resetFromRow = useCallback(() => {
    if (!moduleRow) return;
    setTitle(moduleRow.title || "");
    setDescription(moduleRow.description || "");
    setLongDescription(moduleRow.long_description || "");
    setObjectives(moduleRow.objectives || "");
    setEstimatedHours(String(moduleRow.estimated_hours ?? ""));
    setDifficulty(normalizeDifficulty(moduleRow.difficulty) ?? "");
  }, [moduleRow]);

  useEffect(() => {
    resetFromRow();
  }, [resetFromRow]);

  // Ao trocar de módulo, sempre volta para o modo de visualização.
  useEffect(() => {
    setIsEditing(false);
  }, [moduleRow?.id]);

  async function save() {
    if (!instrumentId || !moduleRow) return;
    setSaving(true);
    try {
      const res = await apiFetch(
        `/modules/${moduleRow.id}`,
        {
          method: "PUT",
          body: {
            title,
            description,
            long_description: longDescription || null,
            objectives: objectives || null,
            estimated_hours: estimatedHours.trim() ? parseInt(estimatedHours) : null,
            difficulty: difficulty || null,
          },
        },
        { throwOnError: true, prefix: "Erro ao salvar módulo", bearer: true, jsonBody: true }
      );
      if (res && res.ok) {
        onSaved();
        setIsEditing(false);
      }
    } catch (e) {
      console.error("[ModuleEditor] Erro ao salvar:", e);
      apiAlert("Erro ao salvar módulo", e);
    } finally {
      setSaving(false);
    }
  }

  async function deleteModule() {
    if (!moduleRow || !onDelete) return;
    setDeleting(true);
    try {
      await onDelete(moduleRow.id);
    } finally {
      setDeleting(false);
    }
  }

  if (!moduleRow) {
    return <div className="p-8 text-zinc-500 text-sm">Nenhum módulo selecionado.</div>;
  }
  const nLessons = (moduleRow.lessons || []).length;

  return (
    <div className="p-5 md:p-7 lg:p-8 space-y-6 max-w-4xl mx-auto">
      <button
        onClick={() => { (window as any).__bibClearSelection?.(); }}
        className="lg:hidden inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-800/80 text-xs font-bold text-zinc-300 hover:bg-zinc-700 hover:text-white transition mb-2"
      >
        <ChevronLeft className="w-4 h-4" /> Voltar para trilha
      </button>
      <header className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase font-bold tracking-wider text-zinc-500">
            {instrumentName} · Módulo
          </div>
          <h2 className="mt-1 text-xl md:text-2xl font-bold text-white break-words">
            {isEditing ? "Editando módulo" : (moduleRow.title || "Módulo")}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs md:text-sm text-zinc-500">
            <span>{nLessons} aula{nLessons === 1 ? "" : "s"}</span>
            <span className="text-zinc-700">·</span>
            <span>Posição #{moduleRow.order ?? "?"} na trilha</span>
            {moduleRow.difficulty && (
              <>
                <span className="text-zinc-700">·</span>
                <DifficultyBadge d={moduleRow.difficulty} long />
              </>
            )}
          </div>
        </div>
        <div className="md:mt-1 flex items-center gap-2 flex-wrap">
          {onDelete && (
            <button
              onClick={deleteModule}
              disabled={deleting}
              className="inline-flex items-center gap-2 px-3.5 py-3 md:py-2.5 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/20 text-[#ef4444] hover:bg-[#ef4444]/15 text-xs md:text-sm font-bold disabled:opacity-50 active:scale-[0.98] transition whitespace-nowrap min-h-[44px]"
              title="Apagar este módulo"
            >
              <Trash2 className="w-4 h-4" /> {deleting ? "Apagando…" : "Apagar módulo"}
            </button>
          )}
          {isEditing ? (
            <>
              <button
                onClick={() => { resetFromRow(); setIsEditing(false); }}
                disabled={saving}
                className="inline-flex items-center gap-2 px-3.5 py-3 md:py-2.5 rounded-xl bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white text-sm font-bold transition whitespace-nowrap min-h-[44px] disabled:opacity-60"
              >
                <X className="w-4 h-4" /> Cancelar
              </button>
              <button
                onClick={save}
                disabled={saving || !title.trim()}
                className="inline-flex items-center gap-2 px-4 py-3 md:py-2.5 rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white text-sm font-bold shadow-lg shadow-green-500/10 disabled:opacity-60 active:scale-[0.98] transition whitespace-nowrap min-h-[44px]"
              >
                <Save className="w-4 h-4" /> {saving ? "Salvando…" : "Salvar módulo"}
              </button>
            </>
          ) : (
            <button
              onClick={() => setIsEditing(true)}
              disabled={!moduleRow}
              className="inline-flex items-center gap-2 px-4 py-3 md:py-2.5 rounded-xl bg-zinc-800 text-white hover:bg-zinc-700 text-sm font-bold transition whitespace-nowrap min-h-[44px] disabled:opacity-60"
            >
              <Pencil className="w-4 h-4" /> Editar módulo
            </button>
          )}
        </div>
      </header>

      {/* ====== MODO VISUALIZAÇÃO (somente leitura) ====== */}
      {!isEditing && (
        <div className="grid grid-cols-1 gap-5">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_200px] gap-4">
            <div>
              <Label>Título do módulo</Label>
              <ValueBox muted={!title}>{title || "Sem título"}</ValueBox>
            </div>
            <div>
              <Label>Nível do módulo</Label>
              <div className="w-full px-3.5 py-3 rounded-xl border border-white/5 bg-zinc-900/60">
                {difficulty ? (
                  <DifficultyBadge d={difficulty} long />
                ) : (
                  <span className="text-sm text-zinc-500">Sem nível</span>
                )}
              </div>
            </div>
          </div>

          <div>
            <Label>Descrição curta (1 linha, para listas)</Label>
            <ValueBox muted={!description}>{description || "Sem descrição"}</ValueBox>
          </div>

          <div>
            <Label>Horas estimadas para concluir o módulo</Label>
            <ValueBox muted={!estimatedHours}>
              {estimatedHours ? `${estimatedHours} horas de estudo sugerido` : "Não informado"}
            </ValueBox>
          </div>

          <div>
            <Label>Descrição longa / Programa completo do módulo</Label>
            <ValueBox muted={!longDescription}>{longDescription || "Sem descrição"}</ValueBox>
          </div>

          <div>
            <Label>Objetivos de aprendizagem</Label>
            <ValueBox muted={!objectives}>{objectives || "Sem objetivos definidos"}</ValueBox>
          </div>
        </div>
      )}

      {/* ====== MODO EDIÇÃO ====== */}
      <div className={cn("grid grid-cols-1 gap-5", !isEditing && "hidden")}>
        <div>
          <Label>Título do módulo</Label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#22c55e]/40 outline-none text-white text-sm"
          />
        </div>
        <div>
          <Label>Descrição curta (1 linha, para listas)</Label>
          <input
            value={description ?? ""}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex: Primeiros passos com as mãos e postura"
            className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#22c55e]/40 outline-none text-white text-sm"
          />
        </div>
        <div>
          <Label>Horas estimadas para concluir o módulo</Label>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex items-center gap-3">
              <input
                value={estimatedHours}
                onChange={(e) => setEstimatedHours(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                inputMode="numeric"
                placeholder="12"
                className="w-32 px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#22c55e]/40 outline-none text-white text-sm"
              />
              <span className="text-xs text-zinc-500">horas de estudo sugerido para o aluno finalizar</span>
            </div>
          </div>
        </div>
        <div>
          <Label>Nível do módulo</Label>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {DIFFICULTY_LEVELS.map((o) => {
              const active = difficulty === o.v;
              const idleColor =
                "text-zinc-400 bg-zinc-900 border-white/5 hover:bg-zinc-800 hover:text-zinc-200";
              return (
                <button
                  type="button"
                  key={o.v}
                  onClick={() => setDifficulty(active ? "" : o.v)}
                  title={o.label}
                  className={`min-h-[44px] px-2.5 py-2.5 rounded-xl border text-[11px] md:text-xs font-bold leading-tight transition active:scale-[0.98] ${active ? o.btn : idleColor}`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-zinc-500">
            Módulo e aulas têm NÍVEIS independentes: pode ter aula de revisão Iniciante em módulo Avançado. Clique de novo no nível para deixar sem nível.
          </p>
        </div>
        <div>
          <Label>Descrição longa / Programa completo do módulo</Label>
          <textarea
            value={longDescription ?? ""}
            onChange={(e) => setLongDescription(e.target.value)}
            rows={6}
            placeholder="Conteúdo detalhado que você vai cobrar, passo a passo. Ex: Semana 1 — Postura + dedilhado. Semana 2 — Acordes A, D, G…"
            className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#22c55e]/40 outline-none text-white text-sm resize-y min-h-[140px]"
          />
        </div>
        <div>
          <Label>Objetivos de aprendizagem</Label>
          <textarea
            value={objectives ?? ""}
            onChange={(e) => setObjectives(e.target.value)}
            rows={4}
            placeholder="✓ Conseguirá fazer batida em 4/4 em D, G, A sem parar\n✓ Terá a pestana F memorizada\n…"
            className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#22c55e]/40 outline-none text-white text-sm resize-y"
          />
        </div>
      </div>
    </div>
  );
}

// ==============================
// LESSON EDITOR (com drag & drop PDF / MP3)
// ==============================
function LessonEditor({
  instrumentId,
  instrumentName,
  moduleId,
  lessonRow,
  onSaved,
}: {
  instrumentId: string | null;
  instrumentName: string;
  moduleId: string;
  lessonRow: LessonRow | null;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(lessonRow?.title || "");
  const [description, setDescription] = useState(lessonRow?.description || "");
  const [longDescription, setLongDescription] = useState(lessonRow?.long_description || "");
  const [objectives, setObjectives] = useState(lessonRow?.objectives || "");
  const [difficulty, setDifficulty] = useState<DifficultyValue>(
    normalizeDifficulty(lessonRow?.difficulty) ?? "iniciante"
  );
  const [saving, setSaving] = useState(false);
  // Modo de exibição (padrão) vs edição — evita toques acidentais, principalmente no celular.
  const [isEditing, setIsEditing] = useState(false);

  const [suggestedSongs, setSuggestedSongs] = useState(lessonRow?.suggested_songs || "");
  const [links, setLinks] = useState<SupportLink[]>(lessonRow?.support_links || []);
  const [linkInput, setLinkInput] = useState("");
  const [linkLoading, setLinkLoading] = useState(false);

  const [sheetUrl, setSheetUrl] = useState(lessonRow?.sheet_pdf_url || null);
  const [sheetName, setSheetName] = useState(lessonRow?.sheet_pdf_name || null);
  const [sheetUploading, setSheetUploading] = useState(false);
  const [sheetDrag, setSheetDrag] = useState(false);
  const sheetInputRef = useRef<HTMLInputElement>(null);

  // Áudio de acompanhamento (comprimido no servidor: MP3 mono 48 kbps)
  const [audioUrl, setAudioUrl] = useState(lessonRow?.backing_track_url || null);
  const [audioName, setAudioName] = useState(lessonRow?.backing_track_name || null);
  const [audioUploading, setAudioUploading] = useState(false);
  const [audioDrag, setAudioDrag] = useState(false);
  const audioInputRef = useRef<HTMLInputElement>(null);

  // Player global (mini player de áudio / vídeo / visualizador de PDF)
  const player = useMediaPlayer();
  // Links já apagados no banco nesta sessão (o linkRow em memória ainda está velho).
  const deletedLinksRef = useRef<string[]>([]);
  const lastLessonIdRef = useRef<string | null>(null);

  const resetFromRow = useCallback(() => {
    if (!lessonRow) return;
    if (lastLessonIdRef.current !== lessonRow.id) {
      lastLessonIdRef.current = lessonRow.id;
      deletedLinksRef.current = [];
    }
    setTitle(lessonRow.title || "");
    setDescription(lessonRow.description || "");
    setLongDescription(lessonRow.long_description || "");
    setObjectives(lessonRow.objectives || "");
    setDifficulty(normalizeDifficulty(lessonRow.difficulty) ?? "iniciante");
    setSuggestedSongs(lessonRow.suggested_songs || "");
    const rowLinks = Array.isArray(lessonRow.support_links) ? lessonRow.support_links : [];
    setLinks(rowLinks.filter((l) => !deletedLinksRef.current.includes(l.url)));
    setSheetUrl(lessonRow.sheet_pdf_url || null);
    setSheetName(lessonRow.sheet_pdf_name || null);
    setAudioUrl(lessonRow.backing_track_url || null);
    setAudioName(lessonRow.backing_track_name || null);
    setLinkInput("");
  }, [lessonRow]);

  useEffect(() => {
    resetFromRow();
  }, [resetFromRow]);

  // Ao trocar de aula, sempre volta para o modo de visualização.
  useEffect(() => {
    setIsEditing(false);
  }, [lessonRow?.id]);

  async function save() {
    if (!lessonRow) return;
    setSaving(true);
    try {
      const res = await apiFetch(
        `/admin/library/lessons/${lessonRow.id}`,
        {
          method: "PATCH",
          body: {
            title,
            description,
            long_description: longDescription || null,
            objectives: objectives || null,
            difficulty,
            suggested_songs: suggestedSongs || null,
            support_links: links,
            sheet_pdf_url: sheetUrl,
            sheet_pdf_name: sheetName,
            backing_track_url: audioUrl,
            backing_track_name: audioName,
          },
        },
        { throwOnError: false, prefix: "Erro ao salvar aula" }
      );
      if (res && res.ok) {
        const note = (await res.json().catch(() => null))?.note;
        if (note && (note.includes("new_columns_missing_only") || note.includes("legacy_only_applied"))) {
          alert(
            "⚠️ Campos novos da Biblioteca não foram salvos no banco ainda.\n\n" +
              "Aplique as migrations SQL no Supabase (pasta supabase/migrations) para habilitar PDF, músicas sugeridas, links de suporte e descrições completas.\n" +
              "(O título e descrição legado foram salvos normalmente.)"
          );
        } else {
          alert("✅ Aula salva com sucesso!");
        }
        // O banco agora tem a lista definitiva de links.
        deletedLinksRef.current = [];
        onSaved();
        setIsEditing(false);
      }
    } catch (e) {
      apiAlert("Erro ao salvar aula", e);
    } finally {
      setSaving(false);
    }
  }

  async function handleSheetFiles(files: FileList | File[] | null) {
    if (!files) return;
    const file = (files as File[])[0] || (files as FileList)[0] || null;
    if (!file) return;
    if (!instrumentId || !moduleId || !lessonRow) {
      alert("Erro: identidade da aula não carregada. Recarregue a página.");
      return;
    }
    if (!(file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"))) {
      alert("Arquivo inválido: a cifra/tablatura precisa ser PDF.");
      return;
    }
    if (file.size > 30 * 1024 * 1024) {
      alert("PDF muito grande. Tamanho máximo permitido: 30 MB.");
      return;
    }

    setSheetUploading(true);
    try {
      const fd = new FormData();
      fd.append("instrument_id", instrumentId);
      fd.append("module_id", moduleId);
      fd.append("lesson_id", lessonRow.id);
      fd.append("material_type", "sheet_pdf");
      fd.append("file", file);
      const res = await apiFetch(
        "/admin/library/upload-material",
        {
          method: "POST",
          body: fd,
          // Não usar jsonBody automático pois é FormData
        } as any,
        { jsonBody: false, bearer: true, throwOnError: false, prefix: "Erro ao enviar arquivo" }
      );
      if (res && res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data?.public_url) {
          setSheetUrl(data.public_url);
          setSheetName(data.original_filename || file.name);
          alert(
            `✅ PDF enviado!\n\n` +
              `Armazenado em: library_materials/${instrumentId?.slice(0, 6)}…/${moduleId?.slice(0, 6)}…/${lessonRow.id.slice(0, 6)}…/\n\n` +
              `Clique em "Salvar aula" para gravar a referência definitivamente.`
          );
        }
      }
    } catch (e) {
      apiAlert("Erro ao enviar arquivo", e);
    } finally {
      setSheetUploading(false);
    }
  }

  /** Lê o link no backend (título + miniatura) e adiciona à lista. */
  async function addLink() {
    const raw = linkInput.trim();
    if (!raw) return;
    setLinkLoading(true);
    let preview: {
      url?: string;
      title?: string | null;
      thumbnail?: string | null;
      provider?: string | null;
    } | null = null;
    try {
      const res = await apiFetch(
        "/admin/library/link-preview",
        { method: "POST", body: { url: raw } },
        { throwOnError: false, prefix: "Erro ao ler o link" }
      );
      if (res && res.ok) preview = await res.json().catch(() => null);
    } catch {
      // Sem prévia: o link entra mesmo assim
    }
    const url: string = preview?.url || (raw.startsWith("http") ? raw : `https://${raw}`);
    setLinks((prev) =>
      prev.some((l) => l.url === url)
        ? prev
        : [
            ...prev,
            {
              url,
              title: preview?.title || null,
              thumbnail: preview?.thumbnail || null,
              provider: preview?.provider || null,
            },
          ]
    );
    setLinkInput("");
    setLinkLoading(false);
  }

  /** Remove o link e apaga no banco na hora (não fica link removido acumulado). */
  async function removeLink(index: number) {
    if (!lessonRow) return;
    const removed = links[index];
    const next = links.filter((_, i) => i !== index);
    setLinks(next);
    try {
      const res = await apiFetch(
        `/admin/library/lessons/${lessonRow.id}`,
        { method: "PATCH", body: { support_links: next } },
        { throwOnError: false, prefix: "Erro ao remover link" }
      );
      if (!res || !res.ok) throw new Error(`HTTP ${res?.status ?? "?"}`);
      const note = (await res.json().catch(() => null))?.note;
      if (note && (note.includes("new_columns_missing_only") || note.includes("legacy_only_applied"))) {
        alert(
          "⚠️ O link saiu da tela, mas o banco ainda não tem a coluna 'support_links'.\n\n" +
            "Aplique a migration supabase/migrations/20261222000000_biblioteca_aulas_suggested_links.sql no Supabase para a exclusão valer de verdade (senão o link volta ao recarregar a página)."
        );
      }
      if (removed) deletedLinksRef.current.push(removed.url);
    } catch (e) {
      setLinks(links);
      apiAlert("Erro ao remover link", e);
    }
  }

  /** Apaga o arquivo do R2 + limpa a referência no banco (exclusão definitiva). */
  async function deleteMaterial(url: string, materialType: "sheet_pdf" | "backing_track"): Promise<boolean> {
    try {
      const qs = new URLSearchParams({ url, material_type: materialType });
      if (lessonRow?.id) qs.set("lesson_id", lessonRow.id);
      const res = await apiFetch(
        `/admin/library/material?${qs.toString()}`,
        { method: "DELETE" },
        { throwOnError: false, prefix: "Erro ao apagar arquivo" }
      );
      if (!res || !res.ok) throw new Error(`HTTP ${res?.status ?? "?"}`);
      return true;
    } catch (e) {
      apiAlert("Erro ao apagar arquivo do banco", e);
      return false;
    }
  }

  async function removeSheet() {
    if (!lessonRow || !sheetUrl) return;
    if (!confirm("Apagar a cifra/tablatura? O arquivo sai do banco e do armazenamento.")) return;
    const prevUrl = sheetUrl;
    const prevName = sheetName;
    setSheetUrl(null);
    setSheetName(null);
    const ok = await deleteMaterial(prevUrl, "sheet_pdf");
    if (!ok) {
      setSheetUrl(prevUrl);
      setSheetName(prevName);
    }
  }

  async function removeAudio() {
    if (!lessonRow || !audioUrl) return;
    if (!confirm("Apagar o áudio de acompanhamento? O arquivo sai do banco e do armazenamento.")) return;
    const prevUrl = audioUrl;
    const prevName = audioName;
    if (player.currentAudio?.url === prevUrl) player.stopAudio();
    setAudioUrl(null);
    setAudioName(null);
    const ok = await deleteMaterial(prevUrl, "backing_track");
    if (!ok) {
      setAudioUrl(prevUrl);
      setAudioName(prevName);
    }
  }

  /** Envia o áudio (qualquer formato comum); o servidor comprime p/ MP3 mono 48 kbps. */
  async function handleAudioFiles(files: FileList | File[] | null) {
    if (!files) return;
    const file = (files as File[])[0] || (files as FileList)[0] || null;
    if (!file) return;
    if (!instrumentId || !moduleId || !lessonRow) {
      alert("Erro: identidade da aula não carregada. Recarregue a página.");
      return;
    }
    const lower = file.name.toLowerCase();
    const okExt = [".mp3", ".m4a", ".aac", ".wav", ".ogg", ".oga", ".opus", ".flac", ".weba", ".webm", ".wma", ".aiff", ".aif"]
      .some((e) => lower.endsWith(e));
    if (!okExt && !(file.type || "").startsWith("audio/")) {
      alert("Formato inválido. Use MP3, M4A, AAC, WAV, OGG, OPUS ou FLAC.");
      return;
    }
    if (file.size > 150 * 1024 * 1024) {
      alert("Áudio muito grande. Tamanho máximo: 150 MB (o arquivo fica pequeno depois de comprimido).");
      return;
    }

    setAudioUploading(true);
    try {
      const fd = new FormData();
      fd.append("instrument_id", instrumentId);
      fd.append("module_id", moduleId);
      fd.append("lesson_id", lessonRow.id);
      fd.append("material_type", "backing_track");
      fd.append("file", file);
      const res = await apiFetch(
        "/admin/library/upload-material",
        { method: "POST", body: fd } as any,
        { jsonBody: false, bearer: true, throwOnError: false, prefix: "Erro ao enviar áudio" }
      );
      if (!res || !res.ok) {
        const msg = res ? await extractDetailText(res) : "";
        alert(`Não foi possível enviar o áudio.${msg ? `\n\n${msg}` : ""}`);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (data?.public_url) {
        setAudioUrl(data.public_url);
        setAudioName(data.original_filename || file.name);
        alert("✅ Áudio adicionado e comprimido (MP3 mono 48 kbps). Já está salvo nesta aula.");
      }
    } catch (e) {
      apiAlert("Erro ao enviar áudio", e);
    } finally {
      setAudioUploading(false);
    }
  }

  return (
    <div className="p-5 md:p-7 lg:p-8 space-y-6 max-w-4xl mx-auto">
      <button
        onClick={() => { (window as any).__bibClearSelection?.(); }}
        className="lg:hidden inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-800/80 text-xs font-bold text-zinc-300 hover:bg-zinc-700 hover:text-white transition mb-2"
      >
        <ChevronLeft className="w-4 h-4" /> Voltar para trilha
      </button>
      <header className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase font-bold tracking-wider text-zinc-500">
            {instrumentName} · Aula
          </div>
          <h2 className="mt-1 text-xl md:text-2xl font-bold text-white break-words">
            {lessonRow
              ? `Aula ${String(lessonRow.order ?? "?").padStart(2, "0")}${title.trim() ? `: ${title}` : ""}`
              : "Nova aula"}
          </h2>
          <div className="mt-1 text-xs md:text-sm text-zinc-500 flex items-center gap-2 flex-wrap">
            <DifficultyBadge d={difficulty} long />
            {sheetUrl && (
              <span className="inline-flex items-center gap-1 text-blue-400/90 font-bold">
                <FileText className="w-3 h-3" /> Cifra/Tablatura anexada
              </span>
            )}
            {links.length > 0 && (
              <span className="inline-flex items-center gap-1 text-purple-400/90 font-bold">
                <Link2 className="w-3 h-3" /> {links.length} link{links.length > 1 ? "s" : ""} de suporte
              </span>
            )}
          </div>
        </div>
        <div className="md:mt-1 flex items-center gap-2 shrink-0">
          {isEditing ? (
            <>
              <button
                onClick={() => { resetFromRow(); setIsEditing(false); }}
                disabled={saving}
                className="inline-flex items-center gap-2 px-3.5 py-3 md:py-2.5 rounded-xl bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white text-sm font-bold transition whitespace-nowrap min-h-[44px] disabled:opacity-60"
              >
                <X className="w-4 h-4" /> Cancelar
              </button>
              <button
                onClick={save}
                disabled={saving || !title.trim() || !lessonRow}
                className="inline-flex items-center gap-2 px-4 py-3 md:py-2.5 rounded-xl bg-gradient-to-r from-[#f97316] to-[#ef4444] text-white text-sm font-bold shadow-lg shadow-orange-500/10 disabled:opacity-60 active:scale-[0.98] transition whitespace-nowrap min-h-[44px]"
              >
                <Save className="w-4 h-4" /> {saving ? "Salvando…" : "Salvar aula"}
              </button>
            </>
          ) : (
            <button
              onClick={() => setIsEditing(true)}
              disabled={!lessonRow}
              className="inline-flex items-center gap-2 px-4 py-3 md:py-2.5 rounded-xl bg-zinc-800 text-white hover:bg-zinc-700 text-sm font-bold transition whitespace-nowrap min-h-[44px] disabled:opacity-60"
            >
              <Pencil className="w-4 h-4" /> Editar aula
            </button>
          )}
        </div>
      </header>

      {/* ====== MODO VISUALIZAÇÃO (somente leitura) ====== */}
      {!isEditing && (
        <div className="grid grid-cols-1 gap-5">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_200px] gap-4">
            <div>
              <Label>Título da aula</Label>
              <ValueBox muted={!title}>{title || "Sem título"}</ValueBox>
            </div>
            <div>
              <Label>Dificuldade</Label>
              <div className="w-full px-3.5 py-3 rounded-xl border border-white/5 bg-zinc-900/60">
                <DifficultyBadge d={difficulty} long />
              </div>
            </div>
          </div>

          <div>
            <Label>Resumo curto (1 linha, para listagens)</Label>
            <ValueBox muted={!description}>{description || "Sem resumo"}</ValueBox>
          </div>

          <div>
            <Label>Descrição completa / Passo-a-passo do que ensinar</Label>
            <ValueBox muted={!longDescription}>{longDescription || "Sem descrição"}</ValueBox>
          </div>

          <div>
            <Label>Objetivos de aprendizagem da aula</Label>
            <ValueBox muted={!objectives}>{objectives || "Sem objetivos definidos"}</ValueBox>
          </div>

          <div>
            <Label>Músicas sugeridas</Label>
            <ValueBox muted={!suggestedSongs}>{suggestedSongs || "Nenhuma música sugerida"}</ValueBox>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {/* Cifra / PDF */}
            <div>
              <Label>
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-400" /> Cifra / Tablatura (PDF)
                </span>
              </Label>
              {sheetUrl ? (
                <div className="rounded-2xl border border-blue-500/20 bg-blue-500/[0.05] p-4 space-y-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 text-blue-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-white truncate">{sheetName || "Cifra.pdf"}</div>
                      <div className="text-[11px] text-zinc-500">Abre em tela cheia, sem sair do app</div>
                    </div>
                    <a
                      href={sheetUrl || undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[11px] font-bold text-blue-300 hover:bg-blue-500/20 transition shrink-0"
                    >
                      <Download className="w-3 h-3" /> Baixar
                    </a>
                  </div>
                  <button
                    onClick={() => player.openPdf({ url: sheetUrl, name: sheetName })}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-blue-500 to-blue-600 text-white text-sm font-bold shadow-lg shadow-blue-500/10 active:scale-[0.98] transition min-h-[44px]"
                  >
                    <FileText className="w-4 h-4" /> Ver PDF
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 bg-zinc-900/30 px-4 py-6 text-center text-[12px] text-zinc-500">
                  Nenhuma cifra anexada
                </div>
              )}
            </div>

            {/* Áudio de acompanhamento */}
            <div>
              <Label>
                <span className="inline-flex items-center gap-1.5">
                  <Music4 className="w-3.5 h-3.5 text-[#22c55e]" /> Áudio de acompanhamento
                </span>
              </Label>
              {audioUrl ? (
                <div className="rounded-2xl border border-[#22c55e]/20 bg-[#22c55e]/[0.05] p-4 space-y-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[#22c55e]/10 border border-[#22c55e]/20 flex items-center justify-center shrink-0">
                      <Music4 className="w-5 h-5 text-[#22c55e]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-white truncate">{audioName || "Audio.mp3"}</div>
                      <div className="text-[11px] text-zinc-500">
                        Toca no mini player e continua enquanto você navega
                      </div>
                    </div>
                    <a
                      href={audioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#22c55e]/10 border border-[#22c55e]/20 text-[11px] font-bold text-[#22c55e] hover:bg-[#22c55e]/20 transition shrink-0"
                    >
                      <Download className="w-3 h-3" /> Baixar
                    </a>
                  </div>
                  <button
                    onClick={() => player.playAudio({ url: audioUrl, title: audioName || title })}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] text-white text-sm font-bold shadow-lg shadow-green-500/10 active:scale-[0.98] transition min-h-[44px]"
                  >
                    {player.currentAudio?.url === audioUrl ? (
                      <><Pause className="w-4 h-4" /> Tocando agora</>
                    ) : (
                      <><Play className="w-4 h-4" /> Ouvir</>
                    )}
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 bg-zinc-900/30 px-4 py-6 text-center text-[12px] text-zinc-500">
                  Nenhum áudio anexado
                </div>
              )}
            </div>

            {/* Links de suporte */}
            <div className="md:col-span-2">
              <Label>
                <span className="inline-flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-purple-400" /> Links de suporte
                </span>
              </Label>
              {links.length > 0 ? (
                <div className="space-y-2">
                  {links.map((l, i) => (
                    <div
                      key={`${l.url}-${i}`}
                      className="flex items-center gap-3 p-3 rounded-2xl border border-purple-500/20 bg-purple-500/[0.05] hover:bg-purple-500/[0.1] transition min-w-0"
                    >
                      <button
                        type="button"
                        onClick={() => player.playVideo({ url: l.url, title: l.title, provider: l.provider })}
                        title="Tocar no app"
                        className="relative w-20 h-14 rounded-xl overflow-hidden bg-zinc-900 border border-white/10 shrink-0 flex items-center justify-center active:scale-95 transition"
                      >
                        {l.thumbnail ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={l.thumbnail} alt="" className="w-full h-full object-cover" loading="lazy" />
                        ) : (
                          <Link2 className="w-5 h-5 text-purple-400/70" />
                        )}
                        <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                          <Play className="w-4 h-4 text-white drop-shadow" />
                        </span>
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-bold text-white break-words">
                          {l.title || l.url}
                        </div>
                        {l.provider && (
                          <div className="text-[11px] text-purple-400/80 uppercase font-bold tracking-wide mt-0.5">
                            {l.provider}
                          </div>
                        )}
                        <div className="text-[11px] text-zinc-500 truncate">{l.url}</div>
                      </div>
                      <button
                        onClick={() => player.playVideo({ url: l.url, title: l.title, provider: l.provider })}
                        aria-label="Tocar vídeo no mini player"
                        className="w-11 h-11 inline-flex items-center justify-center rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-200 hover:bg-purple-500/25 transition shrink-0"
                      >
                        <Play className="w-5 h-5" />
                      </button>
                      <a
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="Abrir em nova aba"
                        className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition shrink-0"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 bg-zinc-900/30 px-4 py-6 text-center text-[12px] text-zinc-500">
                  Nenhum link de suporte adicionado
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====== MODO EDIÇÃO ====== */}
      <div className={cn("grid grid-cols-1 gap-5", !isEditing && "hidden")}>
        <div>
          <Label>Título da aula</Label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#f97316]/40 outline-none text-white text-sm"
          />
        </div>

        <div>
          <Label>Dificuldade da aula</Label>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {DIFFICULTY_LEVELS.map((o) => {
              const sel = difficulty === o.v;
              return (
                <button
                  key={o.v}
                  type="button"
                  onClick={() => setDifficulty(o.v)}
                  title={o.label}
                  className={cn(
                    "min-h-[44px] px-2.5 py-2.5 rounded-xl border text-[11px] md:text-xs font-bold leading-tight transition active:scale-[0.98]",
                    sel ? `${o.btn} shadow` : "bg-zinc-900 border-white/5 text-zinc-500 hover:text-white hover:bg-zinc-800"
                  )}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <Label>Resumo curto (1 linha, para listagens)</Label>
          <input
            value={description ?? ""}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex: Dedilhado em G usando os 4 dedos da mão direita com metrônomo em 80 BPM"
            className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#f97316]/40 outline-none text-white text-sm"
          />
        </div>

        <div>
          <Label>Descrição completa / Passo-a-passo do que ensinar</Label>
          <textarea
            value={longDescription ?? ""}
            onChange={(e) => setLongDescription(e.target.value)}
            rows={6}
            placeholder="Escreva aqui seu roteiro de aula. Ex: 1) Aquecimento dedilhado 5min. 2) Explicação da pestana F (2 posições). 3) Exercício lento com metrônomo em 60 BPM. 4) Exercício rápido 80 BPM. 5) Tocar 3 músicas que usam F."
            className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#f97316]/40 outline-none text-white text-sm resize-y min-h-[160px]"
          />
        </div>

        <div>
          <Label>Objetivos de aprendizagem da aula</Label>
          <textarea
            value={objectives ?? ""}
            onChange={(e) => setObjectives(e.target.value)}
            rows={3}
            placeholder="✓ Consegue fazer pestana F e Fm limpo (sem buzz) em 80% das tentativas\n✓ Consegue trocar do G pro F em menos de 1 segundo\n…"
            className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#f97316]/40 outline-none text-white text-sm resize-y"
          />
        </div>

        <div>
          <Label>Músicas sugeridas</Label>
          <textarea
            value={suggestedSongs ?? ""}
            onChange={(e) => setSuggestedSongs(e.target.value)}
            rows={3}
            placeholder="Ex: Evidências — Chitãozinho & Xororó&#10;Trem Bala — Ana Vilela"
            className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-[#f97316]/40 outline-none text-white text-sm resize-y"
          />
          <div className="text-[11px] text-zinc-500 mt-1.5 ml-0.5">
            Escreva livremente as músicas que combinam com esta aula (uma por linha).
          </div>
        </div>

        {/* UPLOADS */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          {/* ===== PDF / CIFRA ===== */}
          <div>
            <Label>
              <span className="inline-flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-blue-400" /> Cifra / Tablatura (PDF)
              </span>
            </Label>
            {!sheetUrl ? (
              <>
                <input
                  ref={sheetInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => handleSheetFiles(e.target.files)}
                />
                <div
                  onClick={() => sheetInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setSheetDrag(true); }}
                  onDragLeave={() => setSheetDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setSheetDrag(false);
                    handleSheetFiles(e.dataTransfer.files);
                  }}
                  className={cn(
                    "cursor-pointer rounded-2xl border-2 border-dashed px-4 py-8 text-center transition",
                    sheetUploading
                      ? "border-blue-500/60 bg-blue-500/[0.04]"
                      : sheetDrag
                        ? "border-blue-400 bg-blue-500/[0.07] scale-[1.01]"
                        : "border-white/10 bg-zinc-900/40 hover:border-white/20 hover:bg-zinc-900/70"
                  )}
                >
                  {sheetUploading ? (
                    <div className="flex flex-col items-center gap-2">
                      <RefreshCw className="w-8 h-8 text-blue-400 animate-spin" />
                      <div className="text-sm font-bold text-blue-300">Enviando PDF…</div>
                      <div className="text-[11px] text-zinc-500">Máx 30 MB</div>
                    </div>
                  ) : (
                    <>
                      <UploadCloud className="w-9 h-9 mx-auto text-blue-400/90 mb-1.5" />
                      <div className="text-sm font-bold text-white">Arraste o PDF aqui</div>
                      <div className="text-[11.5px] text-zinc-500 mt-1">
                        ou <span className="text-blue-400 font-semibold">clique para selecionar</span>
                      </div>
                      <div className="text-[10.5px] text-zinc-600 mt-2">PDF de cifra/tablatura · máx 30 MB</div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-blue-500/20 bg-blue-500/[0.05] p-4 space-y-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-blue-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-white truncate">{sheetName || "Cifra.pdf"}</div>
                    <div className="text-[11px] text-blue-400/90 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 opacity-70" /> Lembre de clicar em "Salvar aula"
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <a
                      href={sheetUrl || undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-[11px] font-bold text-blue-300 hover:bg-blue-500/20 transition"
                    >
                      <Download className="w-3 h-3" /> Baixar
                    </a>
                    <button
                      onClick={() => removeSheet()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-[11px] font-bold text-red-300 hover:bg-red-500/20 transition"
                    >
                      <Trash2 className="w-3 h-3" /> Remover
                    </button>
                  </div>
                </div>
                <iframe
                  src={(sheetUrl || "") + "#toolbar=1"}
                  className="w-full h-[360px] md:h-[260px] rounded-xl bg-white/5 border border-white/10"
                  title="Pré-visualização PDF"
                />
              </div>
            )}
          </div>

          {/* ===== ÁUDIO DE ACOMPANHAMENTO ===== */}
          <div>
            <Label>
              <span className="inline-flex items-center gap-1.5">
                <Music4 className="w-3.5 h-3.5 text-[#22c55e]" /> Áudio de acompanhamento
              </span>
            </Label>
            {!audioUrl ? (
              <>
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.weba,.webm,.wma,.aiff,.aif"
                  className="hidden"
                  onChange={(e) => handleAudioFiles(e.target.files)}
                />
                <div
                  onClick={() => audioInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setAudioDrag(true); }}
                  onDragLeave={() => setAudioDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setAudioDrag(false);
                    handleAudioFiles(e.dataTransfer.files);
                  }}
                  className={cn(
                    "cursor-pointer rounded-2xl border-2 border-dashed px-4 py-8 text-center transition",
                    audioUploading
                      ? "border-[#22c55e]/60 bg-[#22c55e]/[0.04]"
                      : audioDrag
                        ? "border-[#22c55e] bg-[#22c55e]/[0.07] scale-[1.01]"
                        : "border-white/10 bg-zinc-900/40 hover:border-white/20 hover:bg-zinc-900/70"
                  )}
                >
                  {audioUploading ? (
                    <div className="flex flex-col items-center gap-2">
                      <RefreshCw className="w-8 h-8 text-[#22c55e] animate-spin" />
                      <div className="text-sm font-bold text-[#22c55e]">Comprimindo áudio…</div>
                      <div className="text-[11px] text-zinc-500">Deixe a aba aberta</div>
                    </div>
                  ) : (
                    <>
                      <UploadCloud className="w-9 h-9 mx-auto text-[#22c55e]/90 mb-1.5" />
                      <div className="text-sm font-bold text-white">Arraste o áudio aqui</div>
                      <div className="text-[11.5px] text-zinc-500 mt-1">
                        ou <span className="text-[#22c55e] font-semibold">clique para selecionar</span>
                      </div>
                      <div className="text-[10.5px] text-zinc-600 mt-2">
                        MP3, M4A, WAV, OGG, OPUS, FLAC · máx 150 MB · fica pequeno depois
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-[#22c55e]/20 bg-[#22c55e]/[0.05] p-4 space-y-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#22c55e]/10 border border-[#22c55e]/20 flex items-center justify-center shrink-0">
                    <Music4 className="w-5 h-5 text-[#22c55e]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-white truncate">{audioName || "Audio.mp3"}</div>
                    <div className="text-[11px] text-[#22c55e]/90 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 opacity-70" /> Lembre de clicar em "Salvar aula"
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <a
                      href={audioUrl || undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#22c55e]/10 border border-[#22c55e]/20 text-[11px] font-bold text-[#22c55e] hover:bg-[#22c55e]/20 transition"
                    >
                      <Download className="w-3 h-3" /> Baixar
                    </a>
                    <button
                      onClick={() => removeAudio()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-[11px] font-bold text-red-300 hover:bg-red-500/20 transition"
                    >
                      <Trash2 className="w-3 h-3" /> Remover
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    player.currentAudio?.url === audioUrl
                      ? player.stopAudio()
                      : player.playAudio({ url: audioUrl as string, title: audioName || title })
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#22c55e]/15 border border-[#22c55e]/30 text-[#22c55e] text-sm font-bold hover:bg-[#22c55e]/25 transition min-h-[44px]"
                >
                  {player.currentAudio?.url === audioUrl ? (
                    <><Pause className="w-4 h-4" /> Tocando agora</>
                  ) : (
                    <><Play className="w-4 h-4" /> Ouvir</>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* ===== LINKS DE SUPORTE ===== */}
          <div className="md:col-span-2">
            <Label>
              <span className="inline-flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-purple-400" /> Links de suporte
              </span>
            </Label>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void addLink();
                  }
                }}
                placeholder="Cole o link (YouTube, etc.) e clique em Adicionar"
                inputMode="url"
                className="flex-1 min-w-0 px-3.5 py-3 rounded-xl bg-zinc-900 border border-white/5 focus:border-purple-400/40 outline-none text-white text-sm"
              />
              <button
                type="button"
                onClick={() => void addLink()}
                disabled={linkLoading || !linkInput.trim()}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-200 text-sm font-bold hover:bg-purple-500/25 transition disabled:opacity-50 whitespace-nowrap min-h-[44px]"
              >
                {linkLoading ? (
                  <><RefreshCw className="w-4 h-4 animate-spin" /> Lendo…</>
                ) : (
                  <><Plus className="w-4 h-4" /> Adicionar link</>
                )}
              </button>
            </div>
            <div className="text-[11px] text-zinc-500 mt-1.5 ml-0.5">
              Ao adicionar, o sistema lê o link e mostra o nome da música e a miniatura. Você pode adicionar quantos links quiser.
            </div>

            {links.length > 0 && (
              <div className="mt-3 space-y-2">
                {links.map((l, i) => (
                  <div
                    key={`${l.url}-${i}`}
                    className="flex items-center gap-3 p-3 rounded-2xl border border-purple-500/20 bg-purple-500/[0.05] min-w-0"
                  >
                    <div className="w-20 h-14 rounded-xl overflow-hidden bg-zinc-900 border border-white/10 shrink-0 flex items-center justify-center">
                      {l.thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={l.thumbnail} alt="" className="w-full h-full object-cover" loading="lazy" />
                      ) : (
                        <Link2 className="w-5 h-5 text-purple-400/70" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-white break-words">{l.title || l.url}</div>
                      {l.provider && (
                        <div className="text-[11px] text-purple-400/80 uppercase font-bold tracking-wide mt-0.5">
                          {l.provider}
                        </div>
                      )}
                      <div className="text-[11px] text-zinc-500 truncate">{l.url}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-white/5 border border-white/10 text-zinc-300 hover:bg-white/10 hover:text-white transition"
                        title="Abrir link"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => void removeLink(i)}
                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-red-500/10 border border-red-500/20 text-red-300 hover:bg-red-500/20 transition"
                        title="Remover link"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
                <div className="text-[11px] text-purple-400/90 flex items-center gap-1 ml-0.5">
                  <AlertTriangle className="w-3 h-3 opacity-70" /> Links novos entram no banco ao clicar em &quot;Salvar aula&quot;; os removidos são apagados na hora.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ==============================
// HELPERS UI
// ==============================
function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5 ml-0.5">{children}</div>
  );
}

function ValueBox({ children, muted = false }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <div
      className={cn(
        "w-full px-3.5 py-3 rounded-xl border border-white/5 bg-zinc-900/60 text-sm whitespace-pre-wrap break-words",
        muted ? "text-zinc-500 italic" : "text-white"
      )}
    >
      {children}
    </div>
  );
}

function DifficultyBadge({ d, long = false }: { d?: string; long?: boolean }) {
  const meta = difficultyMeta(d);
  return (
    <span className={cn("inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold uppercase", meta.badge)}>
      {long ? meta.label : meta.short}
    </span>
  );
}

function SimpleModal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", h);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", h); window.removeEventListener("keydown", esc); };
  }, [onClose]);
  if (!mounted) return null;
  // Portal no body: o header da Trilha tem backdrop-blur, que criaria um
  // stacking context e faria o modal aparecer ATRÁS da lista de módulos.
  return createPortal(
    <div className="fixed inset-0 z-[150] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-6">
      <div
        ref={ref}
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0d0d0d] p-5 md:p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-white">{title}</h3>
          <button
            onClick={onClose}
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            ✕
          </button>
        </div>
        <div className="space-y-3">{children}</div>
      </div>
    </div>,
    document.body
  );
}

// Expõe global interno (para fallback da feature de delete URL — vazio por enquanto)
if (typeof window !== "undefined") {
  (window as any).ENV_LIB_PUB = Object.assign((window as any).ENV_LIB_PUB || {}, {
    API_BASE: API_BASE_URL,
  });
}
