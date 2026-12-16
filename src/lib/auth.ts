export const SESSION_COOKIE_NAME = "techlingo_session";

export function isPasscodeGateEnabled(): boolean {
  return Boolean(process.env.APP_PASSWORD?.trim());
}

function getSigningSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.APP_PASSWORD?.trim() ||
    "techlingo-local-dev-secret"
  );
}

async function computeExpectedToken(): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(getSigningSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode("techlingo-authorized-v1")
  );
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function createSessionToken(): Promise<string> {
  return computeExpectedToken();
}

export async function verifySessionToken(
  token: string | undefined
): Promise<boolean> {
  if (!token) return false;
  const expected = await computeExpectedToken();
  if (token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) {
    diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

export function verifyPasscode(input: string): boolean {
  const configured = process.env.APP_PASSWORD?.trim();
  if (!configured) return true;
  if (input.length !== configured.length) return false;
  let diff = 0;
  for (let i = 0; i < input.length; i++) {
    diff |= input.charCodeAt(i) ^ configured.charCodeAt(i);
  }
  return diff === 0;
}
