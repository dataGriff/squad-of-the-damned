/**
 * Writes release notes for a tag to stdout: issues closed as completed since
 * the previous tag, grouped by milestone. Used by .github/workflows/release.yml.
 *
 *   GITHUB_TOKEN=... GITHUB_REPOSITORY=owner/repo tsx scripts/release-notes.ts v1.1.0
 */
import { execFileSync } from 'node:child_process';
import { completedSince, formatReleaseNotes, type ClosedIssue } from './lib/release-notes';

const tag = process.argv[2] ?? process.env.GITHUB_REF_NAME;
const repo = process.env.GITHUB_REPOSITORY;
if (!tag || !repo) throw new Error('usage: GITHUB_REPOSITORY=owner/repo tsx scripts/release-notes.ts <tag>');

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
let previous: string | null = null;
try {
  previous = git('describe', '--tags', '--abbrev=0', '--match', 'v*', `${tag}^`);
} catch {
  previous = null;
}
const since = previous ? git('log', '-1', '--format=%cI', previous) : null;

const headers: Record<string, string> = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
const issues: ClosedIssue[] = [];
for (let page = 1; ; page++) {
  const q = new URLSearchParams({ state: 'closed', per_page: '100', page: String(page), ...(since ? { since } : {}) });
  const res = await fetch(`https://api.github.com/repos/${repo}/issues?${q}`, { headers });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  const batch = (await res.json()) as ClosedIssue[];
  issues.push(...batch);
  if (batch.length < 100) break;
}
process.stdout.write(formatReleaseNotes(tag, completedSince(issues, since ? new Date(since).toISOString() : null), previous));
