const SETUP_HEADING = /install|set ?up|getting started|quick ?start|usage|build|run|develop|prerequisite|require/i;

/** The setup-looking sections of a Markdown README (or the whole text if none match), capped. */
export function setupSection(md: string, max = 6000): string {
  const keep: string[] = [];
  let on = false;
  let level = 0;
  let fenced = false;
  for (const line of md.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const h = fenced ? null : line.match(/^(#{1,6})\s+(.*)/);
    if (h) {
      if (on && h[1].length <= level) on = false;
      if (!on && SETUP_HEADING.test(h[2])) [on, level] = [true, h[1].length];
    }
    if (on) keep.push(line);
  }
  return (keep.join("\n").trim() || md).slice(0, max);
}
