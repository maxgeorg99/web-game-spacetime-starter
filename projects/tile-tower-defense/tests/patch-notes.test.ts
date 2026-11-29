import { expect, test } from 'bun:test';
import { diffBalance, type BalanceSnapshot } from '../scripts/lib/patch-notes-balance';
import { compareVersions, displayVersion, normalizeVersion } from '../scripts/lib/patch-notes';
import { renderPatchNotes } from '../scripts/lib/render-patch-notes';

test('release versions normalize to SemVer and sort numerically', () => {
  expect(normalizeVersion('0.69')).toBe('0.69.0');
  expect(displayVersion('0.69.0')).toBe('0.69');
  expect(displayVersion('0.69.1')).toBe('0.69.1');
  expect(compareVersions('0.100.0', '0.99.9')).toBeGreaterThan(0);
  expect(() => normalizeVersion('v0.69')).toThrow();
});

test('balance diff tracks additions, removals and zero-valued stats by stable ID', () => {
  const before: BalanceSnapshot = {
    Towers: { keep: { label: 'Keep', stats: { Splash: 0, Damage: 2 } } },
    Units: { old: { label: 'Old unit', stats: { Health: 2 } } },
  };
  const after: BalanceSnapshot = {
    Towers: { keep: { label: 'Keep', stats: { Splash: 1, Damage: 2 } } },
    Units: { fresh: { label: 'New unit', avatar: 'avatars/mage', stats: { Health: 5 } } },
  };
  expect(diffBalance(before, before)).toEqual([]);
  expect(diffBalance(before, after)).toEqual([
    {
      section: 'Towers',
      label: 'Keep',
      kind: 'Changed',
      stats: [{ label: 'Splash', before: 0, after: 1 }],
    },
    { section: 'Units', label: 'Old unit', kind: 'Removed', stats: [] },
    {
      section: 'Units',
      label: 'New unit',
      avatar: 'avatars/mage',
      kind: 'Added',
      stats: [{ label: 'Health', after: 5 }],
    },
  ]);
});

test('archive deep-links to each version and escapes player-facing content', () => {
  const html = renderPatchNotes([
    { version: '0.69.1', highlights: ['<x> & "y"'], changes: [] },
    {
      version: '0.69.0',
      highlights: [],
      changes: [
        {
          section: 'Towers',
          label: '<new tower>',
          avatar: 'mage-arcane',
          kind: 'Added',
          stats: [{ label: 'Stat', after: 0 }],
        },
      ],
    },
  ]);
  expect(html).toContain('href="#v0.69.1"');
  expect(html).toContain('id="v0.69"');
  expect(html).toContain('&lt;x&gt; &amp; &quot;y&quot;');
  expect(html).toContain('&lt;new tower&gt;');
  expect(html).toContain('src="/art/mage-arcane.png"');
  expect(html).toContain('<strong>0</strong>');
});

test('upgrade changes share one tower portrait but keep their own names and stats', () => {
  const tower = { id: 'catapult', label: 'Catapult', avatar: 'catapult-avatar' };
  const html = renderPatchNotes([
    {
      version: '0.69.0',
      highlights: [],
      changes: [
        {
          section: 'Tower upgrades',
          tower,
          label: 'Counterweight',
          icon: 'icons/skill-115',
          kind: 'Changed',
          stats: [{ label: 'Damage bonus per rank', before: '+20%', after: '+18%' }],
        },
        {
          section: 'Tower upgrades',
          tower,
          label: 'Great boulders',
          icon: 'icons/skill-90',
          kind: 'Changed',
          stats: [{ label: 'Damage bonus per rank', before: '+35%', after: '+30%' }],
        },
      ],
    },
  ]);
  expect(html.match(/src="\/art\/catapult-avatar\.png"/g)).toHaveLength(1);
  expect(html).toContain('src="/art/icons/skill-115.png"');
  expect(html).toContain('src="/art/icons/skill-90.png"');
  expect(html).toContain('<h5>Counterweight</h5>');
  expect(html).toContain('<h5>Great boulders</h5>');
  expect(html).toContain('<strong>+18%</strong>');
  expect(html).toContain('<strong>+30%</strong>');
});
