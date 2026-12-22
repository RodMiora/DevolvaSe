-- =====================================================================
-- BIBLIOTECA — 5 NÍVEIS DE DIFICULDADE (módulos e aulas)
--
-- Usa a MESMA escala já existente no app (perfil musical do aluno /
-- biblioteca musical):
--   iniciante              -> Iniciante
--   basico                 -> Básico
--   intermediario          -> Intermediário
--   intermediario_avancado -> Intermediário/Avançado
--   avancado               -> Avançado
--
-- Os valores antigos de módulo/aula (beginner/intermediate/advanced)
-- são convertidos abaixo, então nada se perde.
--
-- Idempotente: pode rodar várias vezes.
-- =====================================================================

-- 1) Garante a coluna nas duas tabelas
ALTER TABLE public.modules ADD COLUMN IF NOT EXISTS difficulty TEXT;
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS difficulty TEXT;

-- 2) Remove qualquer CHECK antigo sobre difficulty (o antigo só permitia 3 valores).
--    O nome pode variar, então procuramos no catálogo do Postgres.
DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT con.conname, rel.relname AS tbl
    FROM pg_constraint con
    JOIN pg_class rel      ON rel.oid = con.conrelid
    JOIN pg_namespace ns   ON ns.oid  = rel.relnamespace
    JOIN pg_attribute att  ON att.attrelid = rel.oid AND att.attnum = ANY (con.conkey)
    WHERE con.contype = 'c'
      AND ns.nspname = 'public'
      AND rel.relname IN ('modules', 'lessons')
      AND att.attname = 'difficulty'
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;
END $$;

-- 3) Converte os valores antigos para a escala nova
UPDATE public.modules SET difficulty = 'iniciante'                WHERE difficulty = 'beginner';
UPDATE public.modules SET difficulty = 'intermediario'            WHERE difficulty IN ('intermediate', 'basic');
UPDATE public.modules SET difficulty = 'avancado'                 WHERE difficulty = 'advanced';

UPDATE public.lessons SET difficulty = 'iniciante'                WHERE difficulty = 'beginner';
UPDATE public.lessons SET difficulty = 'intermediario'            WHERE difficulty IN ('intermediate', 'basic');
UPDATE public.lessons SET difficulty = 'avancado'                 WHERE difficulty = 'advanced';

-- 4) Campos vazios viram NULL (aula/módulo sem nível definido)
UPDATE public.modules SET difficulty = NULL WHERE difficulty IS NOT NULL AND trim(difficulty) = '';
UPDATE public.lessons SET difficulty = NULL WHERE difficulty IS NOT NULL AND trim(difficulty) = '';

-- 5) Valor padrão dos novos registros
ALTER TABLE public.modules ALTER COLUMN difficulty SET DEFAULT 'iniciante';
ALTER TABLE public.lessons ALTER COLUMN difficulty SET DEFAULT 'iniciante';

-- 6) Recria o CHECK com os 5 níveis (NULL continua permitido)
ALTER TABLE public.modules DROP CONSTRAINT IF EXISTS modules_difficulty_check;
ALTER TABLE public.modules ADD  CONSTRAINT modules_difficulty_check
  CHECK (difficulty IS NULL OR difficulty IN ('iniciante','basico','intermediario','intermediario_avancado','avancado'));

ALTER TABLE public.lessons DROP CONSTRAINT IF EXISTS lessons_difficulty_check;
ALTER TABLE public.lessons ADD  CONSTRAINT lessons_difficulty_check
  CHECK (difficulty IS NULL OR difficulty IN ('iniciante','basico','intermediario','intermediario_avancado','avancado'));
