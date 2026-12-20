-- Adiciona colunas de contato e anotacoes internas a tabela profiles (se nao existirem).
-- Usado pelo modal "Editar Aluno" (professor): telefone e observacoes internas.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS notes TEXT;

-- Garante permissao total para o backend FastAPI (service_role).
GRANT ALL ON public.profiles TO service_role;
