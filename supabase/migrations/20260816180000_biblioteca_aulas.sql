-- =====================================================================
-- BIBLIOTECA DE AULAS — campos pedagógicos e materiais (Camada 1)
--
-- ATENÇÃO: este arquivo estava corrompido no repositório (continha apenas
-- o caractere "c"), o que impedia a criação das colunas. Foi reconstruído.
--
-- Idempotente: pode ser executado com segurança mesmo que as colunas já
-- existam (usa ADD COLUMN IF NOT EXISTS).
-- =====================================================================

ALTER TABLE lessons ADD COLUMN IF NOT EXISTS long_description TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS objectives TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS difficulty TEXT DEFAULT 'beginner';
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS sheet_pdf_url TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS sheet_pdf_name TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS backing_track_url TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS backing_track_name TEXT;
