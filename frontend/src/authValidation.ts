export type AuthMode = "login" | "register";

export interface AuthFormValues {
  email: string;
  password: string;
  accept_terms: boolean;
  accept_privacy: boolean;
  accept_data: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAuthForm(mode: AuthMode, values: AuthFormValues): string | null {
  const email = values.email.trim();
  if (!email) return "Enter your email address.";
  if (!EMAIL_PATTERN.test(email)) return "Enter a valid email address, like name@example.com.";
  if (!values.password) return "Enter your password.";
  if (mode === "register" && values.password.length < 8) return "Password must be at least 8 characters.";
  if (mode === "register" && !(values.accept_terms && values.accept_privacy && values.accept_data)) {
    return "Please accept the terms, privacy notice, and data notice.";
  }
  return null;
}
