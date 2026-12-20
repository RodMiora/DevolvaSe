-- =====================================================================
-- CONSOLIDAÇÃO — "Meus Cursos" + feedback/histórico de exercícios
-- Idempotente e zero-risco: pode ser rodada mais de uma vez sem erro.
--
-- Contexto: `course_modules`, `course_lessons`, `course_videos`,
-- `student_course_video_access` e as colunas `status`/`course_lesson_id`/
-- `feedback`/`reviewed_at` de `exercises` existiam SOMENTE no Supabase de
-- produção e nunca foram versionadas. Esta migração as garante.
-- =====================================================================

-- =====================================================================
-- 1. EXERCISES — colunas de status/feedback/histórico
-- =====================================================================
ALTER TABLE public.exercises ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'submitted';
ALTER TABLE public.exercises ADD COLUMN IF NOT EXISTS course_lesson_id UUID;
ALTER TABLE public.exercises ADD COLUMN IF NOT EXISTS feedback TEXT;
ALTER TABLE public.exercises ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

-- Normaliza valores antigos/nulos (não sobrescreve linhas já válidas)
UPDATE public.exercises SET status = 'submitted' WHERE status IS NULL;

CREATE INDEX IF NOT EXISTS idx_exercises_student       ON public.exercises(student_id);
CREATE INDEX IF NOT EXISTS idx_exercises_course_lesson ON public.exercises(course_lesson_id);
CREATE INDEX IF NOT EXISTS idx_exercises_lesson        ON public.exercises(lesson_id);

-- =====================================================================
-- 2. COURSE MODULES — módulos próprios de "Meus Cursos"
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.course_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  "order" INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_course_modules_course ON public.course_modules(course_id);

-- =====================================================================
-- 3. COURSE LESSONS — aulas próprias de "Meus Cursos"
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.course_lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id TEXT NOT NULL,
  module_id UUID,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  "order" INTEGER DEFAULT 0,
  library_lesson_id UUID,          -- vínculo OPCIONAL com a Biblioteca Guiada (lessons)
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_course_lessons_course ON public.course_lessons(course_id);
CREATE INDEX IF NOT EXISTS idx_course_lessons_module ON public.course_lessons(module_id);

-- =====================================================================
-- 4. COURSE VIDEOS — vídeos das aulas de "Meus Cursos"
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.course_videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id TEXT NOT NULL,
  student_id TEXT,
  course_id TEXT,
  lesson_id UUID,                  -- vínculo OPCIONAL (fluxo legado)
  course_lesson_id UUID,           -- vínculo com course_lessons
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  video_url TEXT,
  r2_key TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_course_videos_course        ON public.course_videos(course_id);
CREATE INDEX IF NOT EXISTS idx_course_videos_course_lesson ON public.course_videos(course_lesson_id);

-- =====================================================================
-- 5. STUDENT COURSE VIDEO ACCESS — liberação por aluno × vídeo
--    (student_id é TEXT para casar com o id enviado pelo app)
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.student_course_video_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id TEXT NOT NULL,
  course_video_id UUID REFERENCES public.course_videos(id) ON DELETE CASCADE,
  is_released BOOLEAN DEFAULT FALSE,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT student_course_video_access_uniq UNIQUE (student_id, course_video_id)
);
CREATE INDEX IF NOT EXISTS idx_scva_student ON public.student_course_video_access(student_id);

-- =====================================================================
-- 6. FOREIGN KEYS (opcionais / tolerantes a dados pré-existentes)
-- =====================================================================
DO $$ BEGIN
  ALTER TABLE public.course_lessons
    ADD CONSTRAINT course_lessons_module_fk
    FOREIGN KEY (module_id) REFERENCES public.course_modules(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.course_videos
    ADD CONSTRAINT course_videos_course_lesson_fk
    FOREIGN KEY (course_lesson_id) REFERENCES public.course_lessons(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN OTHERS THEN NULL; END $$;

-- =====================================================================
-- 7. GRANTS — backend FastAPI usa service_role
-- =====================================================================
GRANT ALL ON public.exercises                  TO service_role;
GRANT ALL ON public.course_modules             TO service_role;
GRANT ALL ON public.course_lessons             TO service_role;
GRANT ALL ON public.course_videos              TO service_role;
GRANT ALL ON public.student_course_video_access TO service_role;

-- =====================================================================
-- 8. RLS — habilita e garante acesso (backend = service_role; app lê via API)
--    Não quebra: service_role ignora RLS; usuários autenticados mantêm acesso.
-- =====================================================================
DO $$ BEGIN
  ALTER TABLE public.course_modules ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.course_lessons ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.course_videos ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.student_course_video_access ENABLE ROW LEVEL SECURITY;
EXCEPTION WHEN OTHERS THEN NULL; END $$;

DO $$ BEGIN
  DROP POLICY IF EXISTS course_modules_app_all ON public.course_modules;
  CREATE POLICY course_modules_app_all ON public.course_modules
    FOR ALL USING (auth.role() IN ('service_role','authenticated'))
    WITH CHECK (auth.role() IN ('service_role','authenticated'));

  DROP POLICY IF EXISTS course_lessons_app_all ON public.course_lessons;
  CREATE POLICY course_lessons_app_all ON public.course_lessons
    FOR ALL USING (auth.role() IN ('service_role','authenticated'))
    WITH CHECK (auth.role() IN ('service_role','authenticated'));

  DROP POLICY IF EXISTS course_videos_app_all ON public.course_videos;
  CREATE POLICY course_videos_app_all ON public.course_videos
    FOR ALL USING (auth.role() IN ('service_role','authenticated'))
    WITH CHECK (auth.role() IN ('service_role','authenticated'));

  DROP POLICY IF EXISTS scva_app_all ON public.student_course_video_access;
  CREATE POLICY scva_app_all ON public.student_course_video_access
    FOR ALL USING (auth.role() IN ('service_role','authenticated'))
    WITH CHECK (auth.role() IN ('service_role','authenticated'));
EXCEPTION WHEN OTHERS THEN NULL; END $$;

-- =====================================================================
-- 9. Recarrega o "schema cache" do PostgREST para reconhecer as colunas novas
-- =====================================================================
NOTIFY pgrst, 'reload schema';
