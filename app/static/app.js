/* Dashboard vanilla: consome a própria API (mesma origem), sem build step. */

import {
  CLOSED, MODEL_LABEL, PIPELINE, STATUSES, STATUS_LABEL,
  addDays, buildExamples, createApi, deadlineInfo, escapeHtml, formatDay, formatSalary,
  formatShort, formatTimestamp, normalize, parseDay, safeUrl, toCsv, toDay,
} from "./lib.js?v=2";

const KEY_STORAGE = "job-tracker-api-key";
const THEME_STORAGE = "job-tracker-theme";
const DEV_KEY = "dev-api-key-change-me";
const VIEWS = ["quadro", "lista", "painel"];

const $ = (id) => document.getElementById(id);
const api = createApi(() => localStorage.getItem(KEY_STORAGE) || DEV_KEY);

const state = {
  apps: [],
  stats: null,
  loaded: false,
  view: "quadro",
  sort: { key: "created_at", dir: -1 },
};

/* ---------- Carregamento ---------- */

let loadSequence = 0;

async function load() {
  const sequence = ++loadSequence;
  try {
    const [apps, stats] = await Promise.all([api.all(), api.stats()]);
    if (sequence !== loadSequence) return; // chegou uma carga mais nova
    Object.assign(state, { apps, stats, loaded: true });
    $("banner").hidden = true;
  } catch (error) {
    if (sequence !== loadSequence) return;
    if (error.status === 401) Object.assign(state, { apps: [], stats: null, loaded: false });
    showError(error);
  }
  render();
}

function showError(error) {
  const unauthorized = error.status === 401;
  $("banner-title").textContent = unauthorized ? "A API recusou a chave" : "Algo deu errado";
  $("banner-text").textContent = unauthorized
    ? "Informe em Ajustes o mesmo valor de API_KEY usado no servidor."
    : error.message;
  $("banner-action").textContent = unauthorized ? "Abrir ajustes" : "Tentar de novo";
  $("banner-action").onclick = unauthorized ? openSettings : load;
  $("banner").hidden = false;
}

/* ---------- Renderização ---------- */

function filteredApps() {
  const terms = normalize($("search").value).split(/\s+/).filter(Boolean);
  const model = $("model-filter").value;
  // No quadro as colunas já separam por status.
  const status = state.view === "lista" ? $("status-filter").value : "";
  return state.apps.filter((app) => {
    if (model && app.work_model !== model) return false;
    if (status && app.status !== status) return false;
    const text = normalize([app.company, app.role, app.location, app.source, app.notes].join(" "));
    return terms.every((term) => text.includes(term));
  });
}

function render() {
  const focusKey = document.activeElement?.dataset?.focus;
  const scroll = document.querySelector(".board")?.scrollLeft ?? 0;
  const view = $("view");
  view.setAttribute("aria-busy", "false");

  document.querySelectorAll("[data-view]").forEach((tab) => {
    if (tab.dataset.view === state.view) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });

  const hasApps = state.apps.length > 0;
  $("filters").hidden = !hasApps || state.view === "painel";
  $("status-filter").hidden = state.view !== "lista";
  renderSummary();
  $("source-options").innerHTML = [...new Set(state.apps.map((a) => a.source).filter(Boolean))]
    .map((source) => `<option value="${escapeHtml(source)}"></option>`).join("");

  if (!state.loaded) { view.innerHTML = ""; return; }
  if (!hasApps) { view.innerHTML = welcomeHtml(); return; }

  const apps = filteredApps();
  const filtering = apps.length !== state.apps.length;
  $("clear-filters").hidden = !($("search").value || $("model-filter").value ||
    (state.view === "lista" && $("status-filter").value));
  $("result-count").textContent = filtering
    ? `${apps.length} de ${state.apps.length} candidaturas` : "";

  if (state.view === "painel") view.innerHTML = dashboardHtml();
  else if (apps.length === 0) {
    view.innerHTML = `<div class="empty"><h2>Nada encontrado</h2>
      <p>Nenhuma candidatura combina com esses filtros.</p></div>`;
  } else view.innerHTML = state.view === "lista" ? listHtml(apps) : boardHtml(apps);

  const board = document.querySelector(".board");
  if (board) board.scrollLeft = scroll;
  if (focusKey) view.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
}

function renderSummary() {
  const { stats, apps } = state;
  $("summary").hidden = !stats || stats.total === 0;
  if ($("summary").hidden) return;
  const dueSoon = apps.filter((app) => {
    const info = deadlineInfo(app);
    return info && info.days >= 0 && info.days <= 7;
  }).length;
  const rate = stats.response_rate === null ? "–" : `${Math.round(stats.response_rate * 100)}%`;
  const items = [
    ["Em andamento", stats.in_progress, `de ${stats.total} no total`],
    ["Taxa de resposta", rate, `${stats.responded} de ${stats.submitted} enviadas`],
    ["Entrevistas e propostas", stats.by_status.interview + stats.by_status.offer, "neste momento"],
    ["Prazos próximos", dueSoon, "nos próximos 7 dias"],
  ];
  $("summary").innerHTML = items.map(([label, value, note]) =>
    `<div><dt>${label}</dt><dd><b>${value}</b> <span>${note}</span></dd></div>`).join("");
}

function welcomeHtml() {
  return `<div class="empty">
    <h2>Comece pela primeira vaga</h2>
    <p>Salve uma vaga que chamou sua atenção ou registre uma candidatura que já enviou.
       Depois é só arrastar pelas etapas conforme o processo avança.</p>
    <div class="empty-actions">
      <button class="btn btn-primary" type="button" data-action="new">Nova candidatura</button>
      <button class="btn" type="button" data-action="seed">Carregar exemplos</button>
    </div></div>`;
}

const statusTag = (status) =>
  `<span class="status" data-status="${status}">${STATUS_LABEL[status]}</span>`;

function deadlineHtml(app) {
  const info = deadlineInfo(app);
  return info ? `<span class="deadline ${info.tone}">${info.text}</span>` : "";
}

function cardHtml(app) {
  const place = [MODEL_LABEL[app.work_model], app.location].filter(Boolean).map(escapeHtml).join(", ");
  const foot = [
    app.salary_expectation != null ? `<span>${formatSalary(app.salary_expectation)}</span>` : "",
    deadlineHtml(app),
  ].join("");
  return `<article class="card" role="button" tabindex="0" draggable="true"
      data-id="${app.id}" data-focus="app-${app.id}">
    <p class="card-role">${escapeHtml(app.role)}</p>
    <p class="card-company">${escapeHtml(app.company)}</p>
    ${place ? `<p class="card-place">${place}</p>` : ""}
    ${foot ? `<p class="card-foot">${foot}</p>` : ""}
  </article>`;
}

function boardHtml(apps) {
  const zone = (status) => {
    const items = apps.filter((app) => app.status === status);
    return `<section class="zone" data-drop="${status}" aria-label="${STATUS_LABEL[status]}">
      <h2>${statusTag(status)}<span class="count">${items.length}</span></h2>
      <div class="cards">${items.map(cardHtml).join("")}</div>
      ${status === "saved" ? `<button class="add" type="button" data-action="new-saved">Salvar vaga</button>` : ""}
    </section>`;
  };
  return `<div class="board" tabindex="-1">
    ${PIPELINE.map((status) => `<div class="column">${zone(status)}</div>`).join("")}
    <div class="column">${CLOSED.map(zone).join("")}</div>
  </div>`;
}

const LIST_COLUMNS = [
  ["role", "Vaga"],
  ["status", "Status"],
  ["work_model", "Modelo"],
  ["salary_expectation", "Pretensão"],
  ["applied_on", "Candidatura"],
  ["deadline", "Prazo"],
];

function sortApps(apps) {
  const { key, dir } = state.sort;
  const value = (app) => {
    if (key === "status") return STATUSES.indexOf(app.status);
    if (key === "work_model") return MODEL_LABEL[app.work_model] ?? null;
    return app[key];
  };
  return [...apps].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return (x === null) - (y === null); // vazios no fim
    const order = typeof x === "number" ? x - y : x.localeCompare(y, "pt-BR");
    return order * dir || b.id - a.id;
  });
}

function statusOptions(selected) {
  return STATUSES.map((status) =>
    `<option value="${status}" ${status === selected ? "selected" : ""}>${STATUS_LABEL[status]}</option>`).join("");
}

function listHtml(apps) {
  const head = LIST_COLUMNS.map(([key, label]) => {
    const active = state.sort.key === key;
    const aria = active ? (state.sort.dir === 1 ? "ascending" : "descending") : "none";
    return `<th aria-sort="${aria}" class="col-${key}">
      <button type="button" data-sort="${key}" data-focus="sort-${key}">${label}</button></th>`;
  }).join("");
  const rows = sortApps(apps).map((app) => `<tr>
    <td class="col-role"><button type="button" class="row-open" data-id="${app.id}" data-focus="app-${app.id}">
      ${escapeHtml(app.role)}</button><span>${escapeHtml(app.company)}</span></td>
    <td class="col-status"><span class="status" data-status="${app.status}">
      <select data-status-for="${app.id}" data-focus="status-${app.id}"
        aria-label="Status de ${escapeHtml(app.role)}, ${escapeHtml(app.company)}">${statusOptions(app.status)}</select></span></td>
    <td class="col-work_model">${MODEL_LABEL[app.work_model] ?? ""}</td>
    <td class="col-salary_expectation">${app.salary_expectation != null ? formatSalary(app.salary_expectation) : ""}</td>
    <td class="col-applied_on" data-label="Enviada em ">${app.applied_on ? formatDay(app.applied_on) : ""}</td>
    <td class="col-deadline">${deadlineHtml(app)}</td>
  </tr>`).join("");
  return `<div class="panel table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* ---------- Painel ---------- */

function barsHtml(rows, max) {
  return `<ul class="bars">${rows.map(({ label, count, note }) => `
    <li><span class="bar-label">${escapeHtml(label)}</span>
      <span class="bar-track"><span class="bar" style="width:${max ? (count / max) * 100 : 0}%"></span></span>
      <span class="bar-value"><b>${count}</b>${note ? ` <span>${note}</span>` : ""}</span></li>`).join("")}</ul>`;
}

function weeklyHtml() {
  const today = new Date();
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const weeks = Array.from({ length: 10 }, (_, i) => {
    const start = addDays(monday, (i - 9) * 7);
    return { start, end: addDays(start, 6), count: 0 };
  });
  for (const app of state.apps) {
    if (!app.applied_on) continue;
    const day = parseDay(app.applied_on);
    const week = weeks.find((w) => day >= w.start && day <= w.end);
    if (week) week.count += 1;
  }
  const max = Math.max(...weeks.map((w) => w.count));
  if (max === 0) {
    return `<p class="muted">Nenhuma candidatura com data nas últimas 10 semanas.
      Preencha a data da candidatura para acompanhar seu ritmo aqui.</p>`;
  }
  return `<ol class="weeks">${weeks.map((week) => {
    const range = `${formatShort(week.start)} a ${formatShort(week.end)}`;
    const text = `${week.count} ${week.count === 1 ? "candidatura" : "candidaturas"}`;
    return `<li tabindex="0" data-tip="${range}: ${text}" aria-label="${range}: ${text}">
      <span class="week-plot">${week.count ? `<b>${week.count}</b>` : ""}
        <span class="week-bar" style="height:${(week.count / max) * 82}%"></span></span>
      <span class="week-label">${formatShort(week.start)}</span></li>`;
  }).join("")}</ol>`;
}

function dashboardHtml() {
  const { funnel, submitted } = state.stats;
  const funnelRows = funnel.map(({ status, count }, i) => ({
    label: STATUS_LABEL[status],
    count,
    note: i > 0 && submitted ? `${Math.round((count / submitted) * 100)}%` : "",
  }));

  const sources = new Map();
  for (const app of state.apps) {
    const name = app.source || "Sem fonte";
    sources.set(name, (sources.get(name) ?? 0) + 1);
  }
  const sorted = [...sources].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
  const top = sorted.slice(0, 6);
  const rest = sorted.slice(6).reduce((sum, row) => sum + row.count, 0);
  if (rest) top.push({ label: "Outras", count: rest });

  const upcoming = state.apps.filter((app) => deadlineInfo(app))
    .sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, 6);

  return `<div class="dashboard">
    <section class="panel"><h2>Candidaturas por semana</h2>${weeklyHtml()}</section>
    <section class="panel"><h2>Próximos prazos</h2>${upcoming.length
      ? `<ul class="due">${upcoming.map((app) => `<li>
          <div><button type="button" class="row-open" data-id="${app.id}" data-focus="app-${app.id}">${escapeHtml(app.role)}</button>
          <span>${escapeHtml(app.company)}</span></div>${deadlineHtml(app)}</li>`).join("")}</ul>`
      : `<p class="muted">Nenhum prazo em aberto. Preencha o campo Prazo de uma candidatura para vê-lo aqui.</p>`}</section>
    <section class="panel"><h2>Até onde chegaram</h2>
      <p class="muted">Das ${submitted} enviadas, quantas alcançaram cada etapa ou passaram dela.</p>
      ${barsHtml(funnelRows, submitted)}</section>
    <section class="panel"><h2>De onde vieram</h2>
      <p class="muted">Todas as candidaturas, por fonte.</p>
      ${barsHtml(top, Math.max(...top.map((row) => row.count)))}</section>
  </div>`;
}

/* ---------- Mudança de status ---------- */

async function changeStatus(id, status) {
  const app = state.apps.find((item) => item.id === id);
  if (!app || app.status === status) return;
  const before = { status: app.status, applied_on: app.applied_on };
  const change = { status };
  // Ao enviar uma vaga salva, registra a data para o gráfico semanal.
  if (before.status === "saved" && status === "applied" && !app.applied_on) {
    change.applied_on = toDay(new Date());
  }
  const saved = await applyChange(app, change);
  if (!saved) return;
  toast(`${app.company}: ${STATUS_LABEL[status]}`, () => {
    const current = state.apps.find((item) => item.id === id);
    if (!current) return;
    const undo = { status: before.status };
    if (change.applied_on) undo.applied_on = before.applied_on;
    applyChange(current, undo);
  });
}

/** Mostra a mudança na hora; load() devolve o estado real se a API falhar. */
async function applyChange(app, change) {
  Object.assign(app, change);
  render();
  let failure = null;
  try {
    await api.update(app.id, change);
  } catch (error) {
    failure = error;
  }
  await load();
  if (failure) showError(failure);
  return !failure;
}

/* ---------- Gaveta de criação e edição ---------- */

const editor = $("editor");
const form = $("editor-form");
let editing = null; // candidatura aberta, ou null ao criar
let initial = "";

function readForm() {
  const data = Object.fromEntries(new FormData(form));
  for (const key of Object.keys(data)) data[key] = data[key].trim() || null;
  if (data.salary_expectation !== null) data.salary_expectation = Number(data.salary_expectation);
  return data;
}

function updateJobLink() {
  const url = safeUrl(form.elements.url.value.trim());
  $("job-link").hidden = !url;
  if (url) $("job-link").href = url;
}

function openEditor(app = null, defaults = {}) {
  editing = app;
  form.reset();
  const values = app ?? { status: "applied", applied_on: toDay(new Date()), ...defaults };
  for (const field of form.elements) {
    if (field.name) field.value = values[field.name] ?? "";
  }
  $("editor-title").textContent = app ? "Editar candidatura" : "Nova candidatura";
  $("save-btn").textContent = app ? "Salvar alterações" : "Criar candidatura";
  $("delete-btn").hidden = !app;
  $("form-error").hidden = true;
  $("history-section").hidden = !app;
  updateJobLink();
  initial = JSON.stringify(readForm());
  editor.showModal();
  if (app) loadHistory(app.id);
}

async function loadHistory(id) {
  $("history").innerHTML = `<li class="muted">Carregando…</li>`;
  let html;
  try {
    const events = await api.history(id);
    html = events.length
      ? events.reverse().map((event) =>
          `<li>${statusTag(event.status)}<time>${formatTimestamp(event.changed_at)}</time></li>`).join("")
      : `<li class="muted">As próximas mudanças de status aparecem aqui.</li>`;
  } catch {
    html = `<li class="muted">Não foi possível carregar o histórico.</li>`;
  }
  if (editing?.id === id) $("history").innerHTML = html;
}

async function closeEditor() {
  if (JSON.stringify(readForm()) !== initial) {
    const discard = await ask("Descartar o que você digitou?",
      "As alterações desta candidatura ainda não foram salvas.", "Descartar", "Continuar editando");
    if (!discard) return;
  }
  editor.close();
}

editor.addEventListener("cancel", (event) => { event.preventDefault(); closeEditor(); });
// Rede de segurança: o navegador pode fechar à força no segundo Esc.
editor.addEventListener("close", () => { editing = null; });
form.elements.url.addEventListener("input", updateJobLink);

function showFormError(message, field) {
  $("form-error").textContent = message;
  $("form-error").hidden = false;
  field?.focus();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = readForm();
  for (const [name, label] of [["role", "o cargo"], ["company", "a empresa"]]) {
    if (!data[name]) return showFormError(`Informe ${label}.`, form.elements[name]);
  }
  const invalid = [...form.elements].find((field) => field.name && !field.validity.valid);
  if (invalid) {
    const messages = {
      url: "O link precisa ser completo, começando com https://",
      salary_expectation: "A pretensão precisa ser um número inteiro, sem centavos.",
    };
    return showFormError(messages[invalid.name] ?? "Confira a data informada.", invalid);
  }

  const target = editing;
  $("save-btn").disabled = true;
  $("form-error").hidden = true;
  try {
    if (target) {
      const before = JSON.parse(initial);
      const changes = Object.fromEntries(Object.entries(data).filter(([key, value]) => value !== before[key]));
      if (Object.keys(changes).length) await api.update(target.id, changes);
    } else {
      await api.create(data);
    }
    editor.close();
    toast(target ? "Alterações salvas" : "Candidatura criada");
    await load();
  } catch (error) {
    showFormError(error.status === 401 ? "A API recusou a chave. Confira em Ajustes." : error.message);
  } finally {
    $("save-btn").disabled = false;
  }
});

$("delete-btn").addEventListener("click", async () => {
  const app = editing;
  const confirmed = await ask("Excluir esta candidatura?",
    `${app.role}, ${app.company}. O histórico também será apagado, sem volta.`, "Excluir");
  if (!confirmed) return;
  try {
    await api.remove(app.id);
    editor.close();
    toast("Candidatura excluída");
    await load();
  } catch (error) {
    showFormError(error.message);
  }
});

/* ---------- Diálogos e avisos ---------- */

function ask(title, text, yes, no = "Cancelar") {
  const dialog = $("confirm");
  $("confirm-title").textContent = title;
  $("confirm-text").textContent = text;
  $("confirm-yes").textContent = yes;
  $("confirm-no").textContent = no;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "yes"), { once: true });
  });
}
$("confirm-yes").addEventListener("click", () => $("confirm").close("yes"));
$("confirm-no").addEventListener("click", () => $("confirm").close(""));

let toastTimer = null;
function toast(message, undo = null) {
  const element = $("toast");
  $("toast-text").textContent = message;
  $("toast-undo").hidden = !undo;
  $("toast-undo").onclick = () => { element.hidePopover(); undo?.(); };
  // Reabre para ficar acima de qualquer diálogo aberto.
  if (element.matches(":popover-open")) element.hidePopover();
  element.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.hidePopover(), undo ? 7000 : 3200);
}

function openSettings() {
  $("api-key").value = localStorage.getItem(KEY_STORAGE) || DEV_KEY;
  $("theme").value = localStorage.getItem(THEME_STORAGE) || "auto";
  $("export-btn").disabled = state.apps.length === 0;
  $("settings").showModal();
}

$("key-form").addEventListener("submit", (event) => {
  event.preventDefault();
  localStorage.setItem(KEY_STORAGE, $("api-key").value.trim());
  $("settings").close();
  load();
});

$("toggle-key").addEventListener("click", () => {
  const input = $("api-key");
  const hidden = input.type === "password";
  input.type = hidden ? "text" : "password";
  $("toggle-key").textContent = hidden ? "Ocultar" : "Mostrar";
});

$("theme").addEventListener("change", (event) => {
  const theme = event.target.value;
  if (theme === "auto") {
    localStorage.removeItem(THEME_STORAGE);
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem(THEME_STORAGE, theme);
    document.documentElement.dataset.theme = theme;
  }
});

$("export-btn").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([toCsv(state.apps)], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), {
    href: url, download: `candidaturas-${toDay(new Date())}.csv`,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

let seeding = false;
async function seedExamples() {
  if (seeding) return;
  seeding = true;
  $("settings").close();
  toast("Criando exemplos…");
  let failure = null;
  try {
    for (const { path, ...data } of buildExamples()) {
      const { id } = await api.create({ ...data, status: path[0] });
      for (const status of path.slice(1)) await api.update(id, { status });
    }
    toast("Exemplos criados");
  } catch (error) {
    failure = error;
  }
  seeding = false;
  await load();
  if (failure) showError(failure);
}
$("seed-btn").addEventListener("click", seedExamples);

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => {
    const dialog = button.closest("dialog");
    if (dialog === editor) closeEditor();
    else dialog.close();
  });
});

/* ---------- Eventos da área principal ---------- */

const view = $("view");
const findApp = (id) => state.apps.find((app) => app.id === Number(id));

view.addEventListener("click", (event) => {
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (action === "new") return openEditor();
  if (action === "new-saved") return openEditor(null, { status: "saved", applied_on: null });
  if (action === "seed") return seedExamples();

  const sortKey = event.target.closest("[data-sort]")?.dataset.sort;
  if (sortKey) {
    const same = state.sort.key === sortKey;
    state.sort = { key: sortKey, dir: same ? -state.sort.dir : 1 };
    return render();
  }
  const opener = event.target.closest("[data-id]");
  if (opener) openEditor(findApp(opener.dataset.id));
});

view.addEventListener("keydown", (event) => {
  const card = event.target.closest(".card");
  if (card && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    openEditor(findApp(card.dataset.id));
  }
});

view.addEventListener("change", (event) => {
  const id = event.target.dataset.statusFor;
  if (id) changeStatus(Number(id), event.target.value);
});

let draggedId = null;
const clearDropTarget = () =>
  view.querySelectorAll(".drop-target").forEach((zone) => zone.classList.remove("drop-target"));

view.addEventListener("dragstart", (event) => {
  const card = event.target.closest?.(".card");
  if (!card) return;
  draggedId = Number(card.dataset.id);
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", card.querySelector(".card-role").textContent);
  requestAnimationFrame(() => card.classList.add("dragging"));
});
view.addEventListener("dragover", (event) => {
  const zone = event.target.closest("[data-drop]");
  if (draggedId === null || !zone) return;
  event.preventDefault();
  if (!zone.classList.contains("drop-target")) {
    clearDropTarget();
    zone.classList.add("drop-target");
  }
});
view.addEventListener("dragleave", (event) => {
  if (!view.contains(event.relatedTarget)) clearDropTarget();
});
view.addEventListener("drop", (event) => {
  const zone = event.target.closest("[data-drop]");
  if (draggedId === null || !zone) return;
  event.preventDefault();
  const id = draggedId;
  draggedId = null;
  clearDropTarget();
  changeStatus(id, zone.dataset.drop);
});
view.addEventListener("dragend", () => {
  draggedId = null;
  clearDropTarget();
  view.querySelector(".dragging")?.classList.remove("dragging");
});

/* ---------- Topo, filtros e atalhos ---------- */

$("new-btn").addEventListener("click", () => openEditor());
$("settings-btn").addEventListener("click", openSettings);
$("search").addEventListener("input", render);
$("status-filter").addEventListener("change", render);
$("model-filter").addEventListener("change", render);
$("clear-filters").addEventListener("click", () => {
  for (const id of ["search", "status-filter", "model-filter"]) $(id).value = "";
  render();
  $("search").focus();
});

document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (document.querySelector("dialog[open]") || event.target.closest("input, select, textarea")) return;
  if (event.key === "/" && !$("filters").hidden) { event.preventDefault(); $("search").focus(); }
  if (event.key === "n") { event.preventDefault(); openEditor(); }
});

function syncView() {
  const name = location.hash.slice(1);
  state.view = VIEWS.includes(name) ? name : "quadro";
  if (state.loaded) render();
}
window.addEventListener("hashchange", syncView);

/* ---------- Início ---------- */

form.elements.status.innerHTML = statusOptions();
$("status-filter").insertAdjacentHTML("beforeend", statusOptions());
for (const select of [form.elements.work_model, $("model-filter")]) {
  select.insertAdjacentHTML("beforeend", Object.entries(MODEL_LABEL)
    .map(([value, label]) => `<option value="${value}">${label}</option>`).join(""));
}
syncView();
load();
