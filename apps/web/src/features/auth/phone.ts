import type { en } from "../../i18n/en";

export const resendDelayMs = 60_000;

export function normalizeIndianMobile(value: string) {
  const stripped = value.trim().replace(/[\s()-]/g, "");
  const local = stripped.startsWith("+91") ? stripped.slice(3) : stripped;
  return /^[6-9][0-9]{9}$/.test(local) ? `+91${local}` : null;
}

export function isOtp(value: string) {
  return /^[0-9]{6}$/.test(value);
}

export function authError(
  error: unknown,
  step: "send" | "verify" | "logout" | "password",
): keyof typeof en {
  const detail = error && typeof error === "object" ? error : {};
  const code = "code" in detail ? detail.code : null;
  const status = "status" in detail ? detail.status : null;
  const name = "name" in detail ? detail.name : null;
  if (
    status === 429 ||
    code === "over_sms_send_rate_limit" ||
    code === "over_request_rate_limit"
  )
    return "otpRateLimit";
  if (
    name === "TypeError" ||
    name === "AuthRetryableFetchError" ||
    status === 0 ||
    status === 408 ||
    status === 502 ||
    status === 503 ||
    status === 504
  )
    return "networkError";
  // GoTrue can use otp_expired for both mismatched and expired tokens.
  if (step === "verify" && code === "otp_expired") return "otpInvalidOrExpired";
  if (
    step === "verify" &&
    (code === "invalid_otp" || code === "validation_failed")
  )
    return "otpInvalid";
  if (step === "password") return "emailSignInError";
  return step === "send"
    ? "otpSendError"
    : step === "verify"
      ? "otpVerifyError"
      : "logoutError";
}
