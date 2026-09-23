import { CHANNEL_ID } from "./js/config.js";
import { hasConfiguredKey, loadPublicReport } from "./js/api.js";

const $ = (selector) => document.querySelector(selector);
const state = {
  channel: null,
  videos: [],
  filtered: [],
  visible: 24,
  sort: "date",
  search: "",
  period: "all",
  controller: null,
  lastLoaded: null,
};

const nf = new Intl.NumberFormat("pt-BR");
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

function number(value) {
  const n = Number(value);
  return Number.isFinite(n) ? nf.format(n) : "—";
}
function compactNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? compact.format(n) : "—";
}
function percent(value, digits = 2) {
  return Number.isFinite(value) ? `${value.toFixed(digits).replace(".", ",")}%` : "—";
}
function escapeHTML(value = "") {
  return String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
}
function safeImage(url = "") {
  return /^https:\/\//i.test(url) ? url : "";
}
function videoURL(id) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
}
function parseDuration(iso = "PT0S") {
  const match = iso.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  return (Number(match[1] || 0) * 86400) + (Number(match[2] || 0) * 3600) + (Number(match[3] || 0) * 60) + Number(match[4] || 0);
}
function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
function publishedDate(video) {
  return new Date(video.snippet?.publishedAt || 0);
}
function ageDays(video) {
  const age = (Date.now() - publishedDate(video).getTime()) / 86400000;
  return Math.max(1, age);
}
function stats(video) {
  const s = video.statistics || {};
  const views = Number(s.viewCount || 0);
  const likes = Number(s.likeCount || 0);
  const comments = Number(s.commentCount || 0);
  return {
    views,
    likes,
    comments,
    viewsDay: views / ageDays(video),
    engagement: views > 0 ? ((likes + comments) / views) * 100 : 0,
  };
}
function average(list) {
  return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : 0;
}
function median(list) {
  if (!list.length) return 0;
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
function daysBetween(a, b) {
  return Math.abs(a.getTime() - b.getTime()) / 86400000;
}
function uploadIntervals(videos) {
  const dates = videos.map(publishedDate).filter((d) => Number.isFinite(d.getTime())).sort((a, b) => a - b);
  const gaps = [];
  for (let i = 1; i < dates.length; i += 1) gaps.push(daysBetween(dates[i], dates[i - 1]));
  return gaps;
}
function totalVideoDuration(videos) {
  return videos.reduce((sum, video) => sum + parseDuration(video.contentDetails?.duration), 0);
}
function formatHours(seconds) {
  const hours = seconds / 3600;
  return hours >= 100 ? `${number(Math.round(hours))} h` : `${hours.toFixed(1).replace(".", ",")} h`;
}
function daysSince(date) {
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
}
function plural(value, singular, pluralForm) {
  return `${value} ${value === 1 ? singular : pluralForm}`;
}

function showSetup(message, error = false) {
  const setup = $("#setup");
  setup.classList.remove("hidden", "error-box");
  if (error) setup.classList.add("error-box");
  setup.innerHTML = message;
}
function hideSetup() {
  $("#setup").classList.add("hidden");
}
function setStatus(text) {
  $("#load-status").textContent = text;
}
function setLoadingState(mode) {
  const dot = $("#status-dot");
  const line = $("#loading-line");
  dot.classList.remove("loading", "ready", "error");
  dot.classList.add(mode);
  line.classList.toggle("active", mode === "loading");
}

function setupInstructions() {
  showSetup(`
    <h2>Configure sua API Key uma única vez</h2>
    <p>O dashboard já está pronto para funcionar sem login. O canal <code>${CHANNEL_ID}</code> também já está fixo. Falta apenas uma chave da YouTube Data API v3.</p>
    <ol>
      <li>Ative <strong>YouTube Data API v3</strong> no Google Cloud.</li>
      <li>Crie uma <strong>API Key</strong> (normalmente começa com <code>AIza...</code>).</li>
      <li>Cole em <code>js/config.js</code> na constante <code>API_KEY</code>.</li>
      <li>Restrinja a chave à YouTube Data API v3 e ao domínio onde o site ficará hospedado.</li>
    </ol>
    <p><strong>Depois disso, o uso é automático:</strong> abrir o site → visualizar o relatório.</p>
  `);
  setStatus("API Key ainda não configurada");
  $("#updated-at").textContent = "Configuração necessária";
  setLoadingState("error");
}

function renderHeader() {
  const c = state.channel;
  if (!c) return;
  const avatar = safeImage(c.snippet?.thumbnails?.high?.url || c.snippet?.thumbnails?.default?.url);
  $("#avatar").classList.remove("skeleton");
  $("#avatar").innerHTML = avatar ? `<img src="${escapeHTML(avatar)}" alt="Avatar do canal">` : "";
  $("#channel-title").textContent = c.snippet?.title || "Canal";
  $("#channel-description").textContent = c.snippet?.description || "Relatório público do canal.";
  $("#channel-link").href = `https://www.youtube.com/channel/${encodeURIComponent(c.id)}`;
}

function renderMetrics() {
  const channelStats = state.channel?.statistics || {};
  const videos = state.videos;
  const values = videos.map(stats);
  const views = values.map((x) => x.views);
  const totalViews = values.reduce((sum, x) => sum + x.views, 0);
  const totalInteractions = values.reduce((sum, x) => sum + x.likes + x.comments, 0);
  const gaps = uploadIntervals(videos);
  const thirtyDaysAgo = Date.now() - 30 * 86400000;
  const recentCount = videos.filter((v) => publishedDate(v).getTime() >= thirtyDaysAgo).length;
  const subscribers = channelStats.hiddenSubscriberCount ? "Ocultos" : number(channelStats.subscriberCount);

  const primary = [
    { label: "Inscritos", value: subscribers, foot: "Contagem pública atual", icon: "◎", featured: true },
    { label: "Visualizações", value: compactNumber(channelStats.viewCount), foot: `${number(channelStats.viewCount)} views no canal`, icon: "◉" },
    { label: "Vídeos públicos", value: number(channelStats.videoCount), foot: `${videos.length} acessíveis pela API`, icon: "▶" },
    { label: "Média de views", value: compactNumber(Math.round(average(views))), foot: "Por vídeo carregado", icon: "↗" },
  ];
  const secondary = [
    ["Mediana de views", compactNumber(Math.round(median(views)))],
    ["Engajamento", percent(totalViews ? (totalInteractions / totalViews) * 100 : 0)],
    ["Ritmo médio", gaps.length ? `${average(gaps).toFixed(1).replace(".", ",")} dias` : "—"],
    ["Últimos 30 dias", plural(recentCount, "vídeo", "vídeos")],
  ];

  $("#metrics-primary").innerHTML = primary.map((item) => `
    <article class="metric-card${item.featured ? " featured" : ""}">
      <div class="metric-top">
        <span class="metric-label">${escapeHTML(item.label)}</span>
        <span class="metric-icon" aria-hidden="true">${item.icon}</span>
      </div>
      <strong class="metric-value">${escapeHTML(item.value)}</strong>
      <span class="metric-foot">${escapeHTML(item.foot)}</span>
    </article>
  `).join("");

  $("#metrics-secondary").innerHTML = secondary.map(([label, value]) => `
    <div class="mini-metric">
      <span>${escapeHTML(label)}</span>
      <strong>${escapeHTML(value)}</strong>
    </div>
  `).join("");
}

function renderTopChart() {
  const top = [...state.videos].sort((a, b) => stats(b).views - stats(a).views).slice(0, 7);
  const max = Math.max(1, ...top.map((v) => stats(v).views));
  $("#top-chart").innerHTML = top.length ? top.map((video, index) => {
    const s = stats(video);
    const thumb = safeImage(video.snippet?.thumbnails?.medium?.url || video.snippet?.thumbnails?.default?.url);
    return `
      <div class="bar-row">
        <span class="bar-rank">${String(index + 1).padStart(2, "0")}</span>
        <a class="bar-label" href="${videoURL(video.id)}" target="_blank" rel="noopener noreferrer" title="${escapeHTML(video.snippet?.title || "Vídeo")}">
          ${thumb ? `<img src="${escapeHTML(thumb)}" alt="">` : ""}
          <span>${escapeHTML(video.snippet?.title || video.id)}</span>
        </a>
        <div class="bar-track" aria-label="${number(s.views)} visualizações"><div class="bar-fill" style="width:${Math.max(1, (s.views / max) * 100)}%"></div></div>
        <span class="bar-value">${compactNumber(s.views)}</span>
      </div>`;
  }).join("") : `<div class="empty">Nenhum vídeo público encontrado.</div>`;
}

function renderInsights() {
  const videos = [...state.videos].sort((a, b) => publishedDate(b) - publishedDate(a));
  const gaps = uploadIntervals(videos);
  const newest = videos[0];
  const newestDays = newest ? daysSince(publishedDate(newest)) : null;
  const top = [...videos].sort((a, b) => stats(b).views - stats(a).views)[0];
  const totalViews = videos.reduce((sum, v) => sum + stats(v).views, 0);
  const topShare = top && totalViews ? (stats(top).views / totalViews) * 100 : 0;
  const cutoff90 = Date.now() - 90 * 86400000;
  const recent90 = videos.filter((v) => publishedDate(v).getTime() >= cutoff90);
  const fastest = [...(recent90.length ? recent90 : videos)].sort((a, b) => stats(b).viewsDay - stats(a).viewsDay)[0];
  const durations = videos.map((v) => parseDuration(v.contentDetails?.duration)).filter(Boolean);
  const totalDuration = totalVideoDuration(videos);

  const items = [
    {
      icon: "↻",
      tone: newestDays !== null && newestDays <= 14 ? "good" : "warning",
      title: newest ? `Último upload há ${plural(newestDays, "dia", "dias")}` : "Sem publicação encontrada",
      text: newest ? `${dateFmt.format(publishedDate(newest))} · ${compactNumber(stats(newest).views)} views até agora.` : "Publique ao menos um vídeo para calcular a cadência.",
    },
    {
      icon: "⚡",
      tone: "good",
      title: fastest ? `Melhor velocidade: ${compactNumber(Math.round(stats(fastest).viewsDay))} views/dia` : "Velocidade indisponível",
      text: fastest ? `“${fastest.snippet?.title || "Vídeo"}” é a referência atual por ritmo médio de visualizações.` : "Não há dados suficientes.",
    },
    {
      icon: "◔",
      tone: topShare >= 50 ? "warning" : "",
      title: top ? `Seu vídeo #1 concentra ${percent(topShare, 1)} das views analisadas` : "Sem ranking disponível",
      text: topShare >= 50 ? "Uma parcela alta das views está concentrada em um único vídeo; use-o como pista, não como garantia de formato." : "As visualizações estão menos concentradas em um único vídeo.",
    },
    {
      icon: "≋",
      tone: "",
      title: gaps.length ? `Cadência média de ${average(gaps).toFixed(1).replace(".", ",")} dias` : "Cadência ainda não calculável",
      text: durations.length ? `Mediana entre uploads: ${median(gaps).toFixed(1).replace(".", ",")} dias · ${formatHours(totalDuration)} de conteúdo publicado, não de tempo assistido.` : "É preciso ter ao menos dois vídeos para calcular intervalos.",
    },
  ];

  $("#insights").innerHTML = items.map((item) => `
    <div class="insight ${item.tone}">
      <span class="insight-icon" aria-hidden="true">${item.icon}</span>
      <div>
        <strong>${escapeHTML(item.title)}</strong>
        <p>${escapeHTML(item.text)}</p>
      </div>
    </div>
  `).join("");
}

function performanceLabel(video, medianViewsDay) {
  const value = stats(video).viewsDay;
  if (!medianViewsDay || !Number.isFinite(value)) return { label: "Sem comparação", cls: "low" };
  const ratio = value / medianViewsDay;
  if (ratio >= 1.5) return { label: `${ratio.toFixed(1).replace(".", ",")}× a mediana`, cls: "strong" };
  if (ratio >= .8) return { label: "Na faixa da mediana", cls: "" };
  return { label: `${ratio.toFixed(1).replace(".", ",")}× a mediana`, cls: "low" };
}

function renderRecent() {
  const recent = [...state.videos].sort((a, b) => publishedDate(b) - publishedDate(a)).slice(0, 6);
  const medianViewsDay = median(state.videos.map((v) => stats(v).viewsDay));
  $("#recent-strip").innerHTML = recent.length ? recent.map((video) => {
    const s = stats(video);
    const thumb = safeImage(video.snippet?.thumbnails?.medium?.url || video.snippet?.thumbnails?.default?.url);
    const perf = performanceLabel(video, medianViewsDay);
    return `
      <a class="recent-card" href="${videoURL(video.id)}" target="_blank" rel="noopener noreferrer">
        <div class="recent-thumb">
          ${thumb ? `<img src="${escapeHTML(thumb)}" alt="Thumbnail de ${escapeHTML(video.snippet?.title || "vídeo")}">` : ""}
          <span class="duration-chip">${formatDuration(parseDuration(video.contentDetails?.duration))}</span>
        </div>
        <div class="recent-copy">
          <h3>${escapeHTML(video.snippet?.title || video.id)}</h3>
          <span class="recent-meta">${compactNumber(s.views)} views · ${dateFmt.format(publishedDate(video))}</span>
          <span class="performance-badge ${perf.cls}">${escapeHTML(perf.label)}</span>
        </div>
      </a>`;
  }).join("") : `<div class="empty">Nenhum vídeo encontrado.</div>`;
}

function sortVideos(videos) {
  const sorted = [...videos];
  sorted.sort((a, b) => {
    const sa = stats(a), sb = stats(b);
    if (state.sort === "views") return sb.views - sa.views;
    if (state.sort === "viewsDay") return sb.viewsDay - sa.viewsDay;
    if (state.sort === "engagement") return sb.engagement - sa.engagement;
    if (state.sort === "likes") return sb.likes - sa.likes;
    if (state.sort === "comments") return sb.comments - sa.comments;
    return publishedDate(b) - publishedDate(a);
  });
  return sorted;
}

function periodLabel() {
  if (state.period === "30") return "nos últimos 30 dias";
  if (state.period === "90") return "nos últimos 90 dias";
  if (state.period === "365") return "no último ano";
  return "no catálogo público";
}

function renderTable() {
  const term = state.search.trim().toLocaleLowerCase("pt-BR");
  const days = state.period === "all" ? null : Number(state.period);
  const cutoff = days ? Date.now() - days * 86400000 : null;
  const filtered = state.videos.filter((video) => {
    const matchesTerm = !term || (video.snippet?.title || "").toLocaleLowerCase("pt-BR").includes(term);
    const matchesPeriod = !cutoff || publishedDate(video).getTime() >= cutoff;
    return matchesTerm && matchesPeriod;
  });
  state.filtered = sortVideos(filtered);
  const visible = state.filtered.slice(0, state.visible);

  $("#videos-body").innerHTML = visible.length ? visible.map((video) => {
    const s = stats(video);
    const thumb = safeImage(video.snippet?.thumbnails?.default?.url || video.snippet?.thumbnails?.medium?.url);
    return `
      <tr>
        <td>
          <div class="video-cell">
            ${thumb ? `<img src="${escapeHTML(thumb)}" alt="">` : ""}
            <a href="${videoURL(video.id)}" target="_blank" rel="noopener noreferrer">${escapeHTML(video.snippet?.title || video.id)}</a>
          </div>
        </td>
        <td>${dateFmt.format(publishedDate(video))}</td>
        <td>${number(s.views)}</td>
        <td>${number(Math.round(s.viewsDay))}</td>
        <td>${number(s.likes)}</td>
        <td>${number(s.comments)}</td>
        <td>${formatDuration(parseDuration(video.contentDetails?.duration))}</td>
        <td>${percent(s.engagement)}</td>
      </tr>`;
  }).join("") : `<tr><td colspan="8" class="empty-cell">Nenhum vídeo corresponde aos filtros.</td></tr>`;

  $("#mobile-video-list").innerHTML = visible.length ? visible.map((video) => {
    const s = stats(video);
    const thumb = safeImage(video.snippet?.thumbnails?.medium?.url || video.snippet?.thumbnails?.default?.url);
    return `
      <article class="mobile-video-card">
        <div class="mobile-video-top">
          ${thumb ? `<img src="${escapeHTML(thumb)}" alt="">` : "<span></span>"}
          <div>
            <a href="${videoURL(video.id)}" target="_blank" rel="noopener noreferrer">${escapeHTML(video.snippet?.title || video.id)}</a>
            <div class="mobile-video-date">${dateFmt.format(publishedDate(video))} · ${formatDuration(parseDuration(video.contentDetails?.duration))}</div>
          </div>
        </div>
        <div class="mobile-stats">
          <div class="mobile-stat"><span>Views</span><strong>${compactNumber(s.views)}</strong></div>
          <div class="mobile-stat"><span>Views/dia</span><strong>${compactNumber(Math.round(s.viewsDay))}</strong></div>
          <div class="mobile-stat"><span>Likes</span><strong>${compactNumber(s.likes)}</strong></div>
          <div class="mobile-stat"><span>Engaj.</span><strong>${percent(s.engagement, 1)}</strong></div>
        </div>
      </article>`;
  }).join("") : `<div class="empty">Nenhum vídeo corresponde aos filtros.</div>`;

  const shown = Math.min(state.visible, state.filtered.length);
  $("#table-count").textContent = `${number(shown)} de ${number(state.filtered.length)} vídeos exibidos`;
  $("#table-summary").textContent = `${number(state.filtered.length)} ${state.filtered.length === 1 ? "vídeo" : "vídeos"} ${periodLabel()}`;
  $("#show-more").classList.toggle("hidden", state.visible >= state.filtered.length);
}

function renderAll() {
  renderHeader();
  renderMetrics();
  renderInsights();
  renderTopChart();
  renderRecent();
  renderTable();
}

async function loadReport() {
  if (!hasConfiguredKey()) {
    setupInstructions();
    return;
  }

  hideSetup();
  state.controller?.abort();
  state.controller = new AbortController();
  const button = $("#refresh-button");
  button.disabled = true;
  setLoadingState("loading");
  $("#updated-at").textContent = "Atualizando relatório";
  setStatus("Consultando dados públicos…");

  try {
    const report = await loadPublicReport({
      signal: state.controller.signal,
      onProgress(progress) {
        if (progress.phase === "channel") setStatus("Carregando informações do canal…");
        if (progress.phase === "ids") setStatus(`Localizando vídeos… ${number(progress.loaded)} encontrados`);
        if (progress.phase === "details") setStatus(`Carregando métricas… ${number(progress.loaded)} de ${number(progress.total)}`);
      },
    });

    state.channel = report.channel;
    state.videos = report.videos.filter((v) => v.status?.privacyStatus !== "private");
    state.lastLoaded = new Date();
    state.visible = 24;
    renderAll();

    setStatus(`${number(state.videos.length)} vídeos públicos analisados`);
    $("#updated-at").textContent = `Atualizado às ${timeFmt.format(state.lastLoaded)}`;
    $("#request-note").textContent = `${number(state.videos.length)} vídeos analisados · sem OAuth`;
    setLoadingState("ready");
  } catch (error) {
    if (error.name === "AbortError") return;
    showSetup(`<h2>Não foi possível carregar o relatório</h2><p>${escapeHTML(error.message)}</p><p>Confira a API Key em <code>js/config.js</code>, a ativação da YouTube Data API v3 e as restrições de HTTP referrer.</p>`, true);
    setStatus("Falha ao consultar a API");
    $("#updated-at").textContent = "Erro de atualização";
    setLoadingState("error");
  } finally {
    button.disabled = false;
  }
}

$("#refresh-button").addEventListener("click", loadReport);
$("#video-search").addEventListener("input", (event) => {
  state.search = event.target.value;
  state.visible = 24;
  renderTable();
});
$("#video-sort").addEventListener("change", (event) => {
  state.sort = event.target.value;
  state.visible = 24;
  renderTable();
});
$("#video-period").addEventListener("change", (event) => {
  state.period = event.target.value;
  state.visible = 24;
  renderTable();
});
$("#show-more").addEventListener("click", () => {
  state.visible += 24;
  renderTable();
});

$("#channel-link").href = `https://www.youtube.com/channel/${encodeURIComponent(CHANNEL_ID)}`;
loadReport();
