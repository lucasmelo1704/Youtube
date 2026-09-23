import { API_KEY, CHANNEL_ID } from "./config.js";

const BASE = "https://www.googleapis.com/youtube/v3";

export function hasConfiguredKey() {
  return typeof API_KEY === "string" && API_KEY.startsWith("AIza") && API_KEY.length > 25;
}

function messageFor(reason, status, fallback) {
  const messages = {
    keyInvalid: "A API Key informada é inválida. Gere uma chave da YouTube Data API v3 no Google Cloud.",
    accessNotConfigured: "A YouTube Data API v3 não está habilitada no projeto dessa API Key.",
    quotaExceeded: "A quota da YouTube Data API foi atingida. Aguarde a renovação ou revise as quotas no Google Cloud.",
    dailyLimitExceeded: "O limite diário da API foi atingido.",
    forbidden: "A solicitação foi bloqueada. Confira as restrições da API Key e o domínio autorizado.",
    channelNotFound: "O canal configurado não foi encontrado.",
  };
  return messages[reason] || `YouTube API (${status}): ${fallback || "não foi possível concluir a consulta."}`;
}

async function get(path, params = {}, signal) {
  if (!hasConfiguredKey()) {
    throw new Error("API_KEY_NOT_CONFIGURED");
  }

  const url = new URL(`${BASE}/${path}`);
  const query = { ...params, key: API_KEY };
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  let response;
  try {
    response = await fetch(url, { signal, headers: { Accept: "application/json" } });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Não foi possível acessar a API do YouTube. Verifique sua internet e as restrições da chave.");
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = body?.error?.errors?.[0]?.reason;
    throw new Error(messageFor(reason, response.status, body?.error?.message));
  }
  return body;
}

export async function getChannel(signal) {
  const data = await get(
    "channels",
    {
      part: "snippet,statistics,contentDetails,brandingSettings",
      id: CHANNEL_ID,
      maxResults: 1,
    },
    signal,
  );
  if (!data.items?.length) throw new Error("O Channel ID configurado não retornou nenhum canal público.");
  return data.items[0];
}

async function getAllUploadIds(playlistId, signal, onProgress) {
  const ids = [];
  let pageToken = "";
  let pages = 0;
  do {
    const data = await get(
      "playlistItems",
      {
        part: "contentDetails",
        playlistId,
        maxResults: 50,
        pageToken,
      },
      signal,
    );
    ids.push(...(data.items || []).map((item) => item.contentDetails?.videoId).filter(Boolean));
    pageToken = data.nextPageToken || "";
    pages += 1;
    onProgress?.({ phase: "ids", loaded: ids.length, pages });
  } while (pageToken);
  return ids;
}

function chunks(list, size) {
  const result = [];
  for (let i = 0; i < list.length; i += size) result.push(list.slice(i, i + size));
  return result;
}

export async function getAllVideos(uploadsPlaylistId, signal, onProgress) {
  const ids = await getAllUploadIds(uploadsPlaylistId, signal, onProgress);
  const groups = chunks(ids, 50);
  const videos = [];

  for (let index = 0; index < groups.length; index += 1) {
    const data = await get(
      "videos",
      {
        part: "snippet,statistics,contentDetails,status",
        id: groups[index].join(","),
        maxResults: 50,
      },
      signal,
    );
    videos.push(...(data.items || []));
    onProgress?.({ phase: "details", loaded: videos.length, total: ids.length, pages: index + 1 });
  }

  // Alguns vídeos excluídos/privados podem existir na playlist de uploads, mas não
  // aparecem em videos.list para uma consulta pública. Retornamos apenas os públicos acessíveis.
  return videos;
}

export async function loadPublicReport({ signal, onProgress } = {}) {
  onProgress?.({ phase: "channel" });
  const channel = await getChannel(signal);
  const uploads = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error("A playlist pública de uploads do canal não foi encontrada.");
  const videos = await getAllVideos(uploads, signal, onProgress);
  return { channel, videos };
}
