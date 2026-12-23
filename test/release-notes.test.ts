import { describe, expect, it } from 'vitest';
import { completedSince, formatReleaseNotes, type ClosedIssue } from '../scripts/lib/release-notes';

const issue = (number: number, title: string, closed_at: string, milestone?: string, extra: Partial<ClosedIssue> = {}): ClosedIssue => ({
  number,
  title,
  closed_at,
  state_reason: 'completed',
  milestone: milestone ? { title: milestone } : null,
  ...extra,
});

describe('release notes (#83)', () => {
  it('keeps issues closed as completed after the previous tag, and drops pull requests', () => {
    const items = [
      issue(1, 'Old', '2026-01-01T00:00:00Z'),
      issue(2, 'New', '2026-03-01T00:00:00Z'),
      issue(3, 'Won’t do', '2026-03-01T00:00:00Z', undefined, { state_reason: 'not_planned' }),
      issue(4, 'A PR', '2026-03-01T00:00:00Z', undefined, { pull_request: {} }),
    ];
    expect(completedSince(items, '2026-02-01T00:00:00Z').map((i) => i.number)).toEqual([2]);
    expect(completedSince(items, null).map((i) => i.number)).toEqual([1, 2]);
  });

  it('groups by milestone, newest milestone first, with ungrouped issues last', () => {
    const notes = formatReleaseNotes('v1.1.0', [issue(71, 'Set pieces', 'x', 'Version 1.1'), issue(12, 'Fix', 'x'), issue(59, 'Tokens', 'x', 'Design framework')], 'v1.0.0');
    expect(notes).toContain('# Squad of the Damned v1.1.0');
    expect(notes).toContain('Changes since v1.0.0.');
    expect(notes.indexOf('## Version 1.1')).toBeLessThan(notes.indexOf('## Design framework'));
    expect(notes.indexOf('## Design framework')).toBeLessThan(notes.indexOf('## Other changes'));
    expect(notes).toContain('- Set pieces (#71)');
  });

  it('says so when nothing was closed', () => {
    expect(formatReleaseNotes('v0.1.0', [], null)).toContain('The first release.');
    expect(formatReleaseNotes('v0.1.0', [], null)).toContain('No issues were closed');
  });
});
