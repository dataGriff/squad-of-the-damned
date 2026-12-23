/** Release notes from closed issues (#83): pure formatting, tested in test/release-notes.test.ts. */

export interface ClosedIssue {
  number: number;
  title: string;
  closed_at: string;
  state_reason?: string | null;
  milestone?: { title: string } | null;
  pull_request?: unknown;
}

/** Issues (not pull requests) closed as completed after `since`. */
export function completedSince(items: ClosedIssue[], since: string | null): ClosedIssue[] {
  return items.filter((i) => !i.pull_request && i.state_reason !== 'not_planned' && (!since || i.closed_at > since));
}

/** Markdown notes: a heading, then the issues grouped by milestone, newest milestone first. */
export function formatReleaseNotes(tag: string, issues: ClosedIssue[], previousTag: string | null): string {
  const groups = new Map<string, ClosedIssue[]>();
  for (const i of [...issues].sort((a, b) => a.number - b.number)) {
    const key = i.milestone?.title ?? 'Other changes';
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(i);
  }
  const order = [...groups.keys()].sort((a, b) => {
    if (a === 'Other changes') return 1;
    if (b === 'Other changes') return -1;
    return Math.max(...groups.get(b)!.map((i) => i.number)) - Math.max(...groups.get(a)!.map((i) => i.number));
  });
  const lines = [`# Squad of the Damned ${tag}`, ''];
  lines.push(previousTag ? `Changes since ${previousTag}.` : 'The first release.', '');
  if (!issues.length) lines.push('No issues were closed in this release.');
  for (const g of order) {
    lines.push(`## ${g}`, '');
    for (const i of groups.get(g)!) lines.push(`- ${i.title} (#${i.number})`);
    lines.push('');
  }
  lines.push('Play in the browser, or download the build for your system below.');
  return lines.join('\n').trimEnd() + '\n';
}
