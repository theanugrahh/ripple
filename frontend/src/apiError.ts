export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }

  toString(): string {
    return this.message;
  }
}

interface ApiErrorDetail {
  code?: string;
  message?: string;
}

type ApiErrorBody = {
  detail?: string | ApiErrorDetail | Array<{ loc?: Array<string | number>; msg?: string }>;
};

const STATUS_MESSAGES: Record<number, string> = {
  400: "Please check your details and try again.",
  401: "Please sign in again.",
  403: "You do not have access to this action.",
  404: "We could not find what you were looking for.",
  409: "That conflicts with an existing record.",
  422: "Please check your details and try again.",
  429: "Too many requests. Please wait a moment and try again.",
};

const DETAIL_MESSAGES: Record<string, string> = {
  "could not create account": "You already have an account with this email. Log in instead.",
  "invalid email or password": "That email or password is incorrect.",
  "must accept terms, privacy, and data notice": "Please accept the terms, privacy notice, and data notice.",
  "not authenticated": "Your session expired. Please sign in again.",
};

function fallbackMessage(status: number): string {
  return STATUS_MESSAGES[status] ?? "Something went wrong. Please try again.";
}

function validationMessage(field: string): string {
  if (field === "email") return "Enter a valid email address, like name@example.com.";
  if (field === "password") return "Check your password and try again.";
  if (field === "accept_terms" || field === "accept_privacy" || field === "accept_data") {
    return "Please accept all required notices.";
  }
  return "Please check your details and try again.";
}

export async function apiErrorFromResponse(response: Response): Promise<ApiError> {
  let body: ApiErrorBody | null = null;
  try {
    body = (await response.json()) as ApiErrorBody;
  } catch {
    body = null;
  }

  const detail = body?.detail;
  if (detail && typeof detail === "object" && !Array.isArray(detail)) {
    return new ApiError(response.status, detail.message ?? fallbackMessage(response.status), detail.code);
  }

  if (Array.isArray(detail)) {
    const location = detail[0]?.loc ?? [];
    const field = String(location[location.length - 1] ?? "");
    return new ApiError(response.status, validationMessage(field), "validation_error");
  }

  if (typeof detail === "string" && detail && !detail.startsWith("{") && !detail.startsWith("[")) {
    const key = detail.toLowerCase();
    return new ApiError(response.status, DETAIL_MESSAGES[key] ?? STATUS_MESSAGES[response.status] ?? detail);
  }

  return new ApiError(response.status, fallbackMessage(response.status));
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}
