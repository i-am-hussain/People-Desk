export interface ApiErrorDetail {
  path: string;
  message: string;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Field name → first message, for showing inline validation errors. */
  get fieldErrors(): Record<string, string> {
    const result: Record<string, string> = {};
    if (Array.isArray(this.details)) {
      for (const item of this.details as ApiErrorDetail[]) {
        if (item && typeof item.path === "string" && typeof item.message === "string" && !result[item.path]) {
          result[item.path] = item.message;
        }
      }
    } else if (this.details && typeof this.details === "object") {
      const fields = (this.details as { fields?: unknown }).fields;
      if (Array.isArray(fields)) {
        for (const field of fields) {
          if (typeof field === "string") result[field] = this.message;
        }
      }
    }
    return result;
  }
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginationMeta;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") || "/api";

export const UNAUTHORIZED_EVENT = "ems:unauthorized";

export interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  /** Do not trigger the global "session ended" handler on 401 (used by the login request). */
  skipAuthEvent?: boolean;
  query?: Record<string, string | number | boolean | null | undefined>;
}

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const queryString = params.toString();
  return queryString ? `${url}?${queryString}` : url;
}

async function parseBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (response.status === 204 || !contentType.includes("application/json")) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
  const { body, skipAuthEvent, query, headers, ...rest } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  const finalHeaders = new Headers(headers);
  if (!isFormData && body !== undefined) finalHeaders.set("Content-Type", "application/json");
  finalHeaders.set("Accept", "application/json");

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      ...rest,
      headers: finalHeaders,
      credentials: "include",
      body: body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the server. Check your connection and try again.");
  }

  const payload = await parseBody(response);

  if (!response.ok) {
    const errorPayload =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: { code?: string; message?: string; details?: unknown } }).error
        : undefined;

    if (response.status === 401 && !skipAuthEvent) {
      window.dispatchEvent(
        new CustomEvent(UNAUTHORIZED_EVENT, {
          detail: { code: errorPayload?.code ?? "UNAUTHENTICATED", message: errorPayload?.message },
        }),
      );
    }

    throw new ApiError(
      response.status,
      errorPayload?.code ?? "REQUEST_FAILED",
      errorPayload?.message ?? `Request failed (${response.status}).`,
      errorPayload?.details,
    );
  }

  return (payload ?? { success: true, data: null }) as ApiResponse<T>;
}

export async function apiGet<T>(
  path: string,
  query?: RequestOptions["query"],
  options?: RequestOptions,
): Promise<ApiResponse<T>> {
  return apiRequest<T>(path, { ...options, method: "GET", query });
}

export async function apiPost<T>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
  return apiRequest<T>(path, { ...options, method: "POST", body });
}

export async function apiPatch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
  return apiRequest<T>(path, { ...options, method: "PATCH", body });
}

export async function apiDelete<T>(path: string, options?: RequestOptions): Promise<ApiResponse<T>> {
  return apiRequest<T>(path, { ...options, method: "DELETE" });
}

/** Fetch a protected file (for example a document download) and save it in the browser. */
export async function apiDownload(path: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { credentials: "include" });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the server. Check your connection and try again.");
  }

  if (!response.ok) {
    const payload = await parseBody(response);
    const errorPayload =
      payload && typeof payload === "object" && "error" in payload
        ? (payload as { error?: { code?: string; message?: string } }).error
        : undefined;
    if (response.status === 401) {
      window.dispatchEvent(
        new CustomEvent(UNAUTHORIZED_EVENT, {
          detail: { code: errorPayload?.code ?? "UNAUTHENTICATED", message: errorPayload?.message },
        }),
      );
    }
    throw new ApiError(
      response.status,
      errorPayload?.code ?? "DOWNLOAD_FAILED",
      errorPayload?.message ?? "The file could not be downloaded.",
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const utfMatch = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const plainMatch = /filename="?([^";]+)"?/i.exec(disposition);
  const fileName = utfMatch ? decodeURIComponent(utfMatch[1]) : plainMatch ? plainMatch[1] : "download";

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Try again.";
}
