import Constants from "expo-constants";

// EXPO_PUBLIC_API_URL이 설정되어 있으면 우선 사용(EC2 배포용), 없으면 로컬 개발 서버(:3000) 자동 연결
const envApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
const debuggerHost = Constants.expoConfig?.hostUri?.split(":")[0];
export const API_BASE_URL =
  envApiUrl ||
  (debuggerHost ? `http://${debuggerHost}:3000` : "http://localhost:3000");

// 서버 응답 형식: { success, data?, message? }
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
  field?: string;
  errors?: Record<string, string>;
}

export class ApiError extends Error {
  status: number;
  field?: string;
  errors?: Record<string, string>;

  constructor(
    status: number,
    message: string,
    field?: string,
    errors?: Record<string, string>,
  ) {
    super(message);
    this.status = status;
    this.field = field;
    this.errors = errors;
  }
}

// 네트워크 자체가 실패한 경우 (A-02-6, E-01-6)
export class NetworkError extends Error {
  constructor() {
    super("네트워크에 연결할 수 없습니다.");
  }
}

let accessToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  onUnauthorized = handler;
};

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string | null; // 지정 시 저장된 토큰 대신 사용 (가입용 일회성 토큰 등)
  auth?: boolean; // 저장된 로그인 토큰을 붙일지
}

export async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = "GET", body, token, auth = false } = options;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const bearer = token ?? (auth ? accessToken : null);
  if (bearer) headers.Authorization = `Bearer ${bearer}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      cache: "no-store",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new NetworkError();
  }

  let json: ApiResponse<T> | null = null;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    json = null;
  }

  if (!res.ok || !json?.success) {
    if (res.status === 401 && auth && onUnauthorized) onUnauthorized();
    throw new ApiError(
      res.status,
      json?.message ?? "요청을 처리하지 못했습니다.",
      json?.field,
      json?.errors,
    );
  }
  return json.data as T;
}
