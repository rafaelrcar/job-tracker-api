/* Constantes, formatação e acesso à API. Nada aqui mexe na página. */

export const PIPELINE = ["saved", "applied", "screening", "test", "interview", "offer"];
export const CLOSED = ["rejected", "withdrawn"];
export const STATUSES = [...PIPELINE, ...CLOSED];
export const STATUS_LABEL = {
  saved: "Salva",
  applied: "Candidatado",
  screening: "Triagem",
  test: "Teste técnico",
  interview: "Entrevista",
  offer: "Proposta",
  rejected: "Recusado",
  withdrawn: "Desisti",
};
export const MODEL_LABEL = { remote: "Remoto", hybrid: "Híbrido", onsite: "Presencial" };

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

/** Minúsculas e sem acento, para "sao" encontrar "São". */
export function normalize(value) {
  return String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/* Datas "AAAA-MM-DD" são tratadas no fuso local: new Date("2027-01-10")
   seria meia-noite UTC, ou seja, dia 9 no Brasil. */
export function parseDay(value) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function toDay(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function daysUntil(value) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseDay(value) - today) / 86_400_000);
}

export function formatDay(value) {
  return parseDay(value).toLocaleDateString("pt-BR");
}

export function formatShort(date) {
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

/** O SQLite devolve o horário UTC sem fuso; o PostgreSQL devolve com. */
export function formatTimestamp(value) {
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(value);
  return new Date(hasZone ? value : `${value}Z`).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function formatSalary(value) {
  return value.toLocaleString("pt-BR", {
    style: "currency", currency: "BRL", maximumFractionDigits: 0,
  });
}

/** Prazo só importa enquanto o processo está aberto. */
export function deadlineInfo(app) {
  if (!app.deadline || CLOSED.includes(app.status)) return null;
  const days = daysUntil(app.deadline);
  if (days < 0) return { days, tone: "late", text: `Venceu em ${formatShort(parseDay(app.deadline))}` };
  if (days === 0) return { days, tone: "soon", text: "Vence hoje" };
  if (days === 1) return { days, tone: "soon", text: "Vence amanhã" };
  if (days <= 7) return { days, tone: "soon", text: `Vence em ${days} dias` };
  return { days, tone: "", text: `Prazo ${formatShort(parseDay(app.deadline))}` };
}

export function safeUrl(value) {
  return /^https?:\/\//i.test(value ?? "") ? value : null;
}

const FIELD_LABEL = {
  company: "Empresa", role: "Cargo", url: "Link da vaga", location: "Local",
  source: "Fonte", salary_expectation: "Pretensão", applied_on: "Data da candidatura",
  deadline: "Prazo", status: "Status", work_model: "Modelo",
};

export function createApi(getKey) {
  async function request(path, options = {}) {
    let response;
    try {
      response = await fetch(path, {
        ...options,
        headers: { "Content-Type": "application/json", "X-API-Key": encodeURI(getKey()) },
      });
    } catch {
      throw new Error("Não foi possível falar com a API. Confira se o servidor está rodando.");
    }
    if (response.status === 204) return null;
    const body = await response.json().catch(() => null);
    if (response.ok) return body;

    const detail = body?.detail;
    const message = Array.isArray(detail)
      ? detail.map((d) => {
          const field = FIELD_LABEL[d.loc?.at(-1)];
          const text = d.msg.replace(/^Value error, /, "");
          return field ? `${field}: ${text}` : text;
        }).join("; ")
      : detail || `A API respondeu com erro ${response.status}.`;
    throw Object.assign(new Error(message), { status: response.status });
  }

  return {
    async all() {
      const items = [];
      for (;;) {
        const page = await request(`/applications?limit=100&offset=${items.length}`);
        items.push(...page.items);
        if (items.length >= page.total || page.items.length === 0) return items;
      }
    },
    stats: () => request("/applications/stats"),
    history: (id) => request(`/applications/${id}/history`),
    create: (data) => request("/applications", { method: "POST", body: JSON.stringify(data) }),
    update: (id, data) =>
      request(`/applications/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
    remove: (id) => request(`/applications/${id}`, { method: "DELETE" }),
  };
}

const CSV_COLUMNS = [
  ["Empresa", (a) => a.company],
  ["Cargo", (a) => a.role],
  ["Status", (a) => STATUS_LABEL[a.status]],
  ["Modelo", (a) => MODEL_LABEL[a.work_model]],
  ["Local", (a) => a.location],
  ["Fonte", (a) => a.source],
  ["Pretensão", (a) => a.salary_expectation],
  ["Candidatura", (a) => a.applied_on],
  ["Prazo", (a) => a.deadline],
  ["Link", (a) => a.url],
  ["Notas", (a) => a.notes],
];

/** Ponto e vírgula e BOM: é o que o Excel em português abre direto. */
export function toCsv(apps) {
  const cell = (value) => {
    let text = String(value ?? "");
    // Evita que a planilha execute como fórmula um texto digitado.
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const rows = [
    CSV_COLUMNS.map(([title]) => cell(title)),
    ...apps.map((app) => CSV_COLUMNS.map(([, get]) => cell(get(app)))),
  ];
  return "\uFEFF" + rows.map((row) => row.join(";")).join("\r\n");
}

/** Exemplos com datas relativas a hoje e o caminho percorrido no processo. */
export function buildExamples() {
  const day = (offset) => toDay(addDays(new Date(), offset));
  return [
    { path: ["applied", "screening", "interview"], company: "Nuvem Labs", role: "Desenvolvedor Python Júnior",
      work_model: "remote", source: "Gupy", salary_expectation: 5000, applied_on: day(-24), deadline: day(2),
      url: "https://example.com/vagas/python-junior",
      notes: "Exemplo fictício. Entrevista técnica marcada: revisar FastAPI e SQL." },
    { path: ["applied"], company: "Dados & Cia", role: "Analista de Dados Júnior",
      work_model: "hybrid", location: "São Paulo, SP", source: "Indeed", salary_expectation: 5000,
      applied_on: day(-3), notes: "Exemplo fictício." },
    { path: ["applied", "test"], company: "Fintech Exemplo", role: "Engenheiro de Software Júnior (IA)",
      work_model: "remote", source: "LinkedIn", salary_expectation: 6000, applied_on: day(-12), deadline: day(5),
      notes: "Exemplo fictício. Teste de integração com APIs." },
    { path: ["applied", "screening"], company: "Varejo Digital SA", role: "Cientista de Dados Pleno",
      work_model: "remote", source: "Site da empresa", salary_expectation: 7000, applied_on: day(-10),
      notes: "Exemplo fictício." },
    { path: ["saved"], company: "Startup Horizonte", role: "Desenvolvedor Backend Pleno",
      work_model: "hybrid", location: "São Paulo, SP", source: "Programathor", deadline: day(12),
      notes: "Exemplo fictício. Vaga salva para avaliar." },
    { path: ["applied", "screening", "rejected"], company: "Banco Exemplo", role: "Analista de IA Júnior",
      work_model: "onsite", location: "São Paulo, SP", source: "Gupy", applied_on: day(-38),
      notes: "Exemplo fictício. Processo encerrado." },
  ];
}
