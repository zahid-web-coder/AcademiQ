// src/lib/backendAPI.js

let __printedBase = false;

export const getBaseURL = () => {
  // Prefer env var if present (useful on Render/Vercel)
  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL?.trim();
  if (envUrl && !envUrl.includes("localhost") && !envUrl.includes("127.0.0.1")) {
    return envUrl.replace(/\/+$/, "");
  }
  // Local dev default
  return "http://127.0.0.1:5000";
};

const buildUrl = (endpoint) => {
  const baseURL = getBaseURL();
  if (!__printedBase) {
    console.log(`🔗 Using backend: ${baseURL}`);
    __printedBase = true;
  }
  return `${baseURL}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
};

const parseResponse = async (res) => {
  const contentType = res.headers.get("content-type") || "";
  const text = await res.text();

  if (!text) return null;

  // If JSON, parse it.
  if (contentType.includes("application/json")) {
    try {
      return JSON.parse(text);
    } catch {
      // fallthrough to raw text
    }
  }

  // Otherwise try parsing anyway (some servers mislabel content-type)
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/**
 * Low-level call. Returns parsed JSON/text.
 * Does NOT throw on non-2xx (to preserve old behavior).
 */
export const callBackend = async (
  endpoint,
  method = "GET",
  body = null,
  isFormData = false
) => {
  const url = buildUrl(endpoint);

  const headers = {};
  if (!isFormData) headers["Content-Type"] = "application/json";

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const options = {
    method,
    headers,
    body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
    cache: "no-store", // Disable Next.js caching for dynamic API data
  };

  const res = await fetch(url, options);
  return parseResponse(res);
};

/**
 * Strict call. Throws if backend returns non-2xx.
 * Use this in pages where you don't want silent failures (zeros/empty).
 */
export const callBackendOrThrow = async (
  endpoint,
  method = "GET",
  body = null,
  isFormData = false
) => {
  const url = buildUrl(endpoint);

  const headers = {};
  if (!isFormData) headers["Content-Type"] = "application/json";

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const options = {
    method,
    headers,
    body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
    cache: "no-store", // Disable Next.js caching for dynamic API data
  };

  const res = await fetch(url, options);
  const data = await parseResponse(res);

  // Do not throw on 404; return a structured not-found response
  if (res.status === 404) {
    const msg =
      (data && typeof data === "object" && (data.error || data.message)) ||
      "Not found";
    return { ok: false, status: 404, error: msg, data };
  }

  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && (data.error || data.message)) ||
      `Backend error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
};

// -------------------- High-level API helpers --------------------

export const api = {
  // Faculty with computed metrics from backend
  listFacultyWithMetrics: () => callBackendOrThrow("/faculty?includeMetrics=1"),

  // Faculty detail + metrics + publications (for /faculty/[id])
  getFacultyDetail: (facultyId) =>
    callBackendOrThrow(
      `/faculty/${encodeURIComponent(facultyId)}?includeMetrics=1&includePublications=1`
    ),

  // Faculty metrics map (if you ever need merging)
  getFacultyMetricsMap: () => callBackendOrThrow("/faculty-metrics"),

  // Ranking list (backend calculates and returns breakdown)
  getRankings: () => callBackendOrThrow("/ranking"),

  // Publications listing (backend returns items + publications alias)
  listPublications: (params = {}) => {
    const usp = new URLSearchParams();
    if (params.faculty_id) usp.set("faculty_id", params.faculty_id);
    if (params.page) usp.set("page", String(params.page));
    if (params.limit) usp.set("limit", String(params.limit));
    const qs = usp.toString();
    return callBackendOrThrow(`/publications${qs ? `?${qs}` : ""}`);
  },

  // Publication detail
  getPublication: (pubId) =>
    callBackendOrThrow(`/publications/${encodeURIComponent(pubId)}`),
};
