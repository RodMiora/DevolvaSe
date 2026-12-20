# Camadas de Dados — DevolvaSe

Documento de 1 página. Mostra **onde cada informação mora** e **por que existem 3 “camadas”** de aulas/vídeos.

## Visão geral

```
CAMADA 1 — BIBLIOTECA GUIADA        (conteúdo pedagógico do professor)
  modules ──< lessons ──< (video_url, sheet_pdf_url, backing_track_url)

CAMADA 2 — MEUS CURSOS              (curso por instrumento, com liberação por aluno)
  course_modules ──< course_lessons ──< course_videos
  student_course_video_access  (libera cada vídeo para cada aluno)

CAMADA 3 — VÍDEOS “LEGADO” (virtuais, só de leitura)
  derivados de lessons.video_url via _fetch_legacy_course_videos()  → is_legacy = true

TRANSVERSAIS
  exercises     (envios do aluno + status/feedback do professor)
  practice_logs (diário de treino do aluno)
  profiles      (papel: teacher | student)
```

## Tabelas e papel de cada uma

| Tabela | Camada | O que guarda |
|---|---|---|
| `modules` | 1 — Biblioteca Guiada | Módulos da biblioteca, ligados a `instrument_id` |
| `lessons` | 1 — Biblioteca Guiada | Aulas da biblioteca (`video_url`, PDF, backing track) |
| `course_modules` | 2 — Meus Cursos | Módulos do curso do professor (`course_id` = instrumento) |
| `course_lessons` | 2 — Meus Cursos | Aulas do curso, ligadas a um `course_module` |
| `course_videos` | 2 — Meus Cursos | Vídeos da aula (`course_lesson_id`, R2) |
| `student_course_video_access` | 2 — Meus Cursos | Libera/bloqueia **cada vídeo** para **cada aluno** (`is_released`) |
| `exercises` | transversal | Envio do aluno (vídeo do exercício) + `status`, `feedback`, datas |
| `practice_logs` | transversal | Registro de treino (data + minutos + observações) |
| `profiles` | transversal | `role` (`teacher`/`student`), nome, instrumentos, contato |

## Por que a Camada 3 existe

Antes da separação “Biblioteca Guiada × Meus Cursos”, o professor subia vídeo direto na
`lessons.video_url`. Esses vídeos **nunca** foram copiados para `course_videos`.

Para não perder histórico, `GET /course-videos` faz uma **migração de leitura**: chama
`_fetch_legacy_course_videos(course_id)`, que busca `lessons` do instrumento e devolve os
itens no mesmo formato de `course_videos`, marcados com:

- `is_legacy = true`
- `course_lesson_id = null`, `lesson_id = <id da lesson>`

Esses cards são **somente leitura/gestão** (não têm liberação por aluno). Filtre com o
parâmetro `include_legacy=false` quando não quiser exibi-los.

## Exercícios (`exercises`) — colunas relevantes

| Coluna | Usado para |
|---|---|
| `id`, `student_id`, `created_at` | identificação do envio |
| `lesson_id` | vínculo com a **Camada 1** (Biblioteca) |
| `course_lesson_id` | vínculo com a **Camada 2** (Meus Cursos) |
| `video_url`, `thumbnail_url` | o envio do aluno |
| `status` | `submitted` \| `approved` \| `rejected` |
| `feedback` | comentário do professor (**só texto**) |
| `reviewed_at` | data da aprovação/reprovação |

> ⚠️ **Atenção (produção):** as colunas `status`, `course_lesson_id`, `feedback` e
> `reviewed_at` **não estão nas migrações SQL versionadas** — existem apenas no Supabase de
> produção. A consolidação de migrações (`20261221000000_consolidate_meus_cursos.sql`)
> criará/garantirá essas tabelas e colunas.

## Fluxos principais

- **Feedback por exercício (só texto):** professor envia `POST /course-exercises/status`
  com `{ student_id, exercise_id | course_lesson_id | lesson_id, status?, feedback? }`.
  O backend grava em `exercises` (`feedback`, `status`, `reviewed_at`). O aluno vê o
  comentário na tela **Enviar** (ao lado da aula) e na aba **Histórico**.
- **Histórico do aluno:** `GET /students/{student_id}/history` devolve a linha do tempo
  (`title`, `status`, `feedback`, `video_url`, datas). Professor acessa qualquer aluno;
  o aluno acessa apenas o próprio id.
- **Liberação de vídeo:** `POST /course-videos/release` grava `is_released` em
  `student_course_video_access` (por aluno × por vídeo da Camada 2).

## Regras de acesso (resumo)

- Toda rota exige Bearer JWT do Supabase (401 sem token).
- `role = teacher` → acesso total.
- `role = student` → só rotas do app do aluno **e** só o próprio `id` (via URL/query no
  middleware, ou via corpo com `_enforce_self_id`).
