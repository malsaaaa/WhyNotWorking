const wrapAnsi = (open: number, close: number) => (on: boolean) => (s: string) => (on ? `\x1b[${open}m${s}\x1b[${close}m` : s);

export interface Style {
  bold: (s: string) => string;
  dim: (s: string) => string;
  red: (s: string) => string;
  green: (s: string) => string;
  yellow: (s: string) => string;
  width: number;
}

export function makeStyle(opts: { color?: boolean; width?: number } = {}): Style {
  const on = !!opts.color;
  return {
    bold: wrapAnsi(1, 22)(on),
    dim: wrapAnsi(2, 22)(on),
    red: wrapAnsi(31, 39)(on),
    green: wrapAnsi(32, 39)(on),
    yellow: wrapAnsi(33, 39)(on),
    width: Math.max(60, opts.width ?? 100),
  };
}

/** Greedy word wrap of plain text. The first line starts with `first`, the rest with `cont`. */
export function wrap(text: string, width: number, first: string, cont: string): string[] {
  const lines: string[] = [];
  let cur = first;
  let empty = true;
  for (const w of text.split(" ")) {
    if (!empty && cur.length + 1 + w.length > width) {
      lines.push(cur);
      cur = cont + w;
    } else {
      cur = empty ? cur + w : `${cur} ${w}`;
    }
    empty = false;
  }
  lines.push(cur);
  return lines;
}
