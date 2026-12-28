# Job Tracker API

[![CI](https://github.com/rafaelrcar/job-tracker-api/actions/workflows/ci.yml/badge.svg)](https://github.com/rafaelrcar/job-tracker-api/actions/workflows/ci.yml)

API REST + dashboard web para acompanhar candidaturas a vagas de emprego:
cadastro, status do processo seletivo, filtros, busca e paginação. Projeto de portfólio de
**Rafael Ribeiro Carvalho**, feito para demonstrar backend Python limpo, tipado
e testado. Todos os exemplos são fictícios.

## Stack

- **Python 3.12** + **FastAPI** (rotas síncronas, rodando no threadpool)
- **Pydantic v2** para validação de entrada/saída
- **SQLAlchemy 2** (sintaxe tipada com `Mapped`) + **PostgreSQL 16** via Docker
- **SQLite** apenas nos testes e no modo local sem Docker
- **pytest** + `TestClient` (httpx) — 26 testes cobrindo CRUD, auth, filtros, histórico, estatísticas e front-end
- Autenticação por **API key** no header `X-API-Key`
- **Front-end vanilla** (HTML/CSS/JS, sem build step) servido pelo próprio FastAPI

## Arquitetura

Estrutura em camadas, sem overengineering: o router traduz HTTP, o serviço
concentra a regra de negócio e o acesso a dados, e os schemas isolam o
contrato da API dos modelos do banco.

```
app/
├── main.py            # factory create_app, logging de requisições, lifespan
├── config.py          # Settings (pydantic-settings, lê .env)
├── database.py        # engine, sessionmaker, dependência get_db
├── models.py          # modelos ORM + enums de status/modelo de trabalho
├── schemas.py         # schemas Pydantic de entrada e saída
├── security.py        # autenticação por X-API-Key (comparação em tempo constante)
├── services.py        # regras de negócio e consultas
├── static/            # dashboard vanilla (index.html, styles.css, app.js, lib.js)
└── routers/
    ├── applications.py  # CRUD de candidaturas
    └── health.py        # healthcheck público
tests/                 # pytest: CRUD, autenticação, filtros, paginação, health
```

## Como rodar

### Com Docker Compose (API + PostgreSQL)

```bash
docker compose up --build
```

O dashboard sobe em <http://localhost:8000>, a API na mesma origem e a
documentação interativa em <http://localhost:8000/docs>. A chave padrão de desenvolvimento é
`dev-api-key-change-me`; para trocar, defina `API_KEY` no ambiente ou num
arquivo `.env` (veja `.env.example`).

### Localmente, sem Docker (SQLite)

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload
```

Sem `.env`, usa um arquivo SQLite local (`job_tracker.db`) e a chave de
desenvolvimento. Para apontar para um PostgreSQL próprio, copie
`.env.example` para `.env` e ajuste `DATABASE_URL` e `API_KEY`.

### Testes

```bash
pip install -e ".[dev]"
pytest
```

Cada teste roda com um SQLite temporário isolado; nenhum serviço externo é
necessário.

## Front-end (dashboard)

A raiz `/` serve um dashboard em HTML/CSS/JS vanilla (`app/static/`, sem
build step, sem framework), montado com `StaticFiles` depois dos routers
para não sombrear `/health`, `/applications` nem `/docs`. Basta subir a API
(compose ou uvicorn) e abrir <http://localhost:8000>.

Três visualizações, cada uma com seu endereço:

- **Quadro** (`#quadro`): kanban por etapa do processo. Arraste um card para
  mudar o status; o aviso que aparece permite desfazer;
- **Lista** (`#lista`): tabela ordenável por coluna, com troca de status na
  própria linha e filtro por status;
- **Painel** (`#painel`): candidaturas por semana, próximos prazos, funil do
  processo e origem das vagas.

E ainda:

- **Criação e edição completas** numa gaveta lateral, com o **histórico de
  status** da candidatura e aviso antes de descartar o que não foi salvo;
- **Resumo** no topo: em andamento, taxa de resposta, entrevistas e propostas,
  e prazos dos próximos 7 dias;
- **Prazos** destacados quando faltam 7 dias ou menos, ou quando já venceram;
- **Busca** em empresa, cargo, local, fonte e notas, ignorando acentos, e
  filtro por modelo de trabalho;
- Mover uma vaga de Salva para Candidatado preenche a data da candidatura
  com o dia de hoje, se ela estiver vazia;
- **Ajustes**: API key (guardada no `localStorage`), tema claro, escuro ou
  igual ao sistema, exportação em CSV e exemplos fictícios;
- Atalhos: `n` abre uma nova candidatura e `/` vai para a busca;
- Responsivo e sem dependências externas (nem fontes, nem CDN). Em telas de
  toque, mude o status pela Lista ou abrindo o card.

## Endpoints

Todos os endpoints de candidaturas exigem o header `X-API-Key`. O
healthcheck é público.

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/` | Dashboard web (front-end vanilla) |
| `GET` | `/health` | Status da API e do banco |
| `POST` | `/applications` | Cria uma candidatura (201) |
| `GET` | `/applications` | Lista com filtros e paginação |
| `GET` | `/applications/stats` | Totais por status, funil e taxa de resposta |
| `GET` | `/applications/{id}` | Detalhe de uma candidatura |
| `GET` | `/applications/{id}/history` | Histórico de status |
| `PATCH` | `/applications/{id}` | Atualização parcial |
| `DELETE` | `/applications/{id}` | Remove (204) |

Filtros da listagem: `status`, `work_model`, `search` (empresa ou cargo),
`limit` (1–100, padrão 20) e `offset`. A resposta traz `items`, `total`,
`limit` e `offset`.

Status possíveis: `saved`, `applied`, `screening`, `test`, `interview`,
`offer`, `rejected`, `withdrawn`. Modelos de trabalho: `remote`, `hybrid`,
`onsite`.

### Exemplo

```bash
curl -X POST http://localhost:8000/applications \
  -H "Content-Type: application/json" \
  -H "X-API-Key: dev-api-key-change-me" \
  -d '{
    "company": "Empresa Exemplo",
    "role": "Desenvolvedor Python Júnior",
    "status": "applied",
    "work_model": "remote",
    "source": "Gupy",
    "applied_on": "2027-01-10"
  }'

curl "http://localhost:8000/applications?status=applied&limit=10" \
  -H "X-API-Key: dev-api-key-change-me"
```

Erros seguem o padrão do FastAPI: `401` para API key ausente/inválida, `404`
para candidatura inexistente e `422` para payload inválido, sempre com
`{"detail": ...}`.

## Decisões técnicas

- **SQLAlchemy síncrono, não async.** Para este tamanho de projeto, o código
  síncrono é mais simples de ler, testar e depurar; rotas `def` do FastAPI
  rodam num threadpool e não bloqueiam o event loop. Com alta concorrência,
  a evolução natural seria SQLAlchemy async + asyncpg.
- **`create_all` em vez de Alembic (por enquanto).** Schema único, sem dados
  legados: criar as tabelas no startup é suficiente e mantém o projeto
  enxuto. Num sistema em evolução com dados reais, o passo seguinte é
  Alembic para migrações versionadas — está no roadmap.
- **API key em vez de JWT.** É uma API pessoal, de um único dono; uma chave
  secreta comparada com `secrets.compare_digest` resolve sem a complexidade
  de usuários, senhas e refresh tokens. JWT entra se houver múltiplos
  usuários.
- **Factory `create_app(settings)`.** Permite aos testes injetar banco e
  chave próprios sem variáveis globais nem monkeypatch.
- **Enums como `VARCHAR` (`native_enum=False`).** Evita dor de cabeça com
  tipos ENUM nativos do PostgreSQL ao adicionar novos status.
- **Front-end vanilla servido pelo FastAPI.** Para um dashboard pessoal,
  HTML/CSS/JS sem build step elimina toolchain de front, CORS e um segundo
  deploy: mesma origem, mesmo processo, e o `StaticFiles` montado por
  último não interfere nas rotas da API. A API key fica no `localStorage`
  (aceitável para uso local/pessoal; num produto multiusuário, o caminho
  seria sessão/JWT com cookie httpOnly). Se o front crescer, a evolução
  natural é extrair para um app React/Vite consumindo a mesma API.

## Roadmap curto

- [ ] Migrações com Alembic
- [ ] Lembretes de prazo por e-mail ou notificação
- [ ] CI com GitHub Actions rodando `pytest`
- [ ] Autenticação JWT multiusuário, se o projeto crescer

## Autor

Rafael Ribeiro Carvalho — desenvolvedor Python/backend, dados e IA aplicada.
