-- =====================================================================
-- BIBLIOTECA DE AULAS — Músicas sugeridas + Links de suporte
--
-- Adiciona (de forma IDEMPOTENTE) todas as colunas extras usadas pela
-- Biblioteca Guiada de aulas. Inclui também as colunas já previstas em
-- 20260816180000_biblioteca_aulas.sql, para que este arquivo possa ser
-- executado sozinho e deixe o schema 100% consistente.
--
-- Pode ser executado com segurança quantas vezes quiser.
-- =====================================================================

-- ----- Campos pedagógicos já existentes no código -----
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS long_description TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS objectives TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS difficulty TEXT DEFAULT 'beginner';

-- ----- Materiais (cifra em PDF) -----
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS sheet_pdf_url TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS sheet_pdf_name TEXT;

-- ----- Materiais legados (backing track MP3). Mantidas para não perder dados. -----
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS backing_track_url TEXT;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS backing_track_name TEXT;

-- ----- NOVO: músicas sugeridas (texto livre) -----
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS suggested_songs TEXT;

-- ----- NOVO: links de suporte (YouTube etc.) -----
-- Formato JSONB: [ { "url": "...", "title": "...", "thumbnail": "...", "provider": "youtube" } ]
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS support_links JSONB DEFAULT '[]'::jsonb;

-- Normaliza linhas antigas: garante array vazio em vez de NULL.
UPDATE lessons SET support_links = '[]'::jsonb WHERE support_links IS NULL;
