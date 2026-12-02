import { homedir, hostname, userInfo } from "node:os";

export interface Identity {
  username?: string;
  home?: string;
  host?: string;
}

function localIdentity(): Identity {
  try {
    return { username: userInfo().username, home: homedir(), host: hostname() };
  } catch {
    return {};
  }
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const R = "<redacted>";

// Order matters: secrets first, identity after.
const SECRET_PATTERNS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, R],
  [/\b(?:sk-ant-[\w-]{8,}|sk-[\w-]{16,}|gh[pousr]_\w{16,}|github_pat_\w{16,}|xox[baprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|glpat-[\w-]{16,}|npm_\w{20,})/g, R],
  [/\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]{5,}/g, R], // JWT
  [/\bBearer\s+[\w.~+/=-]{8,}/gi, `Bearer ${R}`],
  [/(:\/\/)[^\s/@:]+:[^\s/@]+@/g, `$1${R}@`], // user:pass@host
  [/("[\w.-]*(?:secret|token|passw(?:or)?d|pwd|api[_-]?key|credential|private[_-]?key)[\w.-]*"\s*:\s*)"[^"]*"/gi, `$1"${R}"`],
  [/\b([\w.-]*(?:secret|token|passw(?:or)?d|pwd|api[_-]?key|credential|private[_-]?key)[\w.-]*\s*=\s*)("[^"]*"|'[^']*'|\S+)/gi, `$1${R}`],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "<email>"],
];

/** Strip secrets and personal identifiers from text before it leaves the machine. */
export function redact(text: string, id: Identity = localIdentity()): string {
  let out = text;
  for (const [re, to] of SECRET_PATTERNS) out = out.replace(re, to);
  if (id.home) {
    // match the home dir with either slash style
    const parts = id.home.split(/[\\/]+/).filter(Boolean).map(esc);
    out = out.replace(new RegExp(`(?:[A-Za-z]:)?[\\\\/]*${parts.join("[\\\\/]+")}`, "gi"), "~");
  }
  for (const [v, to] of [[id.username, "<user>"], [id.host, "<host>"]] as const) {
    if (v && v.length >= 3) out = out.replace(new RegExp(esc(v), "gi"), to);
  }
  return out;
}
