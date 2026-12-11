const DEFAULT_BASE_URL = import.meta.env.DEV
  ? "http://localhost:4000"
  : "";

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, "");
}

function getEnvValue(value: string | undefined) {
  return value?.trim() || undefined;
}

const API_BASE_URL = trimTrailingSlash(getEnvValue(import.meta.env.VITE_API_URL) ?? DEFAULT_BASE_URL);
const TOKEN_KEY = import.meta.env.VITE_AUTH_TOKEN_KEY ?? "auth_token";
const USER_KEY = import.meta.env.VITE_AUTH_USER_KEY ?? "auth_user";
const SESSION_ERROR_CODES = new Set(["UNAUTHORIZED", "TOKEN_EXPIRED", "INVALID_TOKEN"]);

let isRedirectingToLogin = false;

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
}

interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
  };
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export class SessionExpiredError extends Error {
  constructor() {
    super("Session expired");
    this.name = "SessionExpiredError";
  }
}

export function isSessionExpiredError(error: unknown): error is SessionExpiredError {
  return error instanceof SessionExpiredError;
}

function endExpiredSession(): never {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);

  if (!isRedirectingToLogin && window.location.pathname !== "/login") {
    isRedirectingToLogin = true;
    window.location.replace("/login");
  }

  throw new SessionExpiredError();
}

function throwApiError(status: number, error?: ApiErrorBody["error"]): never {
  const code = error?.code ?? "REQUEST_FAILED";

  if (SESSION_ERROR_CODES.has(code)) {
    endExpiredSession();
  }

  throw new ApiError(status, code, error?.message ?? "Request failed", error?.details);
}

/** Absolute URL for a path the API returns (e.g. an avatar's `/avatars/...`). */
export function apiAssetUrl(path: string) {
  return `${API_BASE_URL}${path}`;
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem(TOKEN_KEY);
  // Let the browser set the multipart boundary for file uploads.
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const body = (await response.json().catch(() => null)) as ApiErrorBody | { data: T } | null;

  if (!response.ok) {
    const error = (body as ApiErrorBody | null)?.error;
    throwApiError(response.status, error);
  }

  return (body as { data: T }).data;
}

export async function apiPaginatedRequest<T>(path: string, limit = 200): Promise<T[]> {
  const requestPage = async (page: number) => {
    const token = localStorage.getItem(TOKEN_KEY);
    const separator = path.includes("?") ? "&" : "?";
    const response = await fetch(`${API_BASE_URL}${path}${separator}page=${page}&limit=${limit}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    const body = (await response.json().catch(() => null)) as
      | ApiErrorBody
      | PaginatedResponse<T>
      | null;

    if (!response.ok) {
      const error = (body as ApiErrorBody | null)?.error;
      throwApiError(response.status, error);
    }

    return body as PaginatedResponse<T>;
  };

  const firstPage = await requestPage(1);
  const items = [...firstPage.data];
  const totalPages = Math.ceil(firstPage.meta.total / firstPage.meta.limit);

  for (let page = 2; page <= totalPages; page += 1) {
    const response = await requestPage(page);
    items.push(...response.data);
  }

  return items;
}

export type QueryParams = Record<string, string | number | boolean | undefined>;

export interface ListPage<T> {
  items: T[];
  /** Rows matching the query on the server, across all pages. */
  total: number;
}

function toQueryString(params: QueryParams) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : "";
}

/** One slice of a list endpoint: `offset` rows skipped, at most `limit` returned. */
export async function apiPage<T>(path: string, params: QueryParams): Promise<ListPage<T>> {
  const token = localStorage.getItem(TOKEN_KEY);
  const response = await fetch(`${API_BASE_URL}${path}${toQueryString(params)}`, {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const body = (await response.json().catch(() => null)) as
    | ApiErrorBody
    | { data: T[]; meta: { total: number } }
    | null;

  if (!response.ok) {
    throwApiError(response.status, (body as ApiErrorBody | null)?.error);
  }

  const page = body as { data: T[]; meta: { total: number } };
  return { items: page.data, total: page.meta.total };
}
