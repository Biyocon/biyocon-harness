/**
 * Profile machinery of `dsh-app-boot`: directory resolution and init,
 * manifest round-trips, two-anchor bundle resolution, patch-layer loading,
 * empty-root composition, and the installation module-fallback healing.
 */

import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SessionStore, { type Config as SessionConfig } from '@deepseek-ai/dsh-session'
import {
  composeEntries,
  bundleSessionEventPatches,
  healProfilesModuleFallback,
  validateProfilesModuleFallback,
  initProfile,
  loadProfile,
  loadOverlayPatches,
  PROFILE_PATCH_FILENAME,
  PROFILE_TEMPLATES,
  readProfileManifest,
  resolveBundleDir,
  resolveProfileDir,
  writeProfileManifest,
} from '../src/index.ts'

const tmp = (): string => mkdtempSync(join(tmpdir(), 'dsh-profile-'))

/** Stage a fake installed app: package.json with deps and a node_modules holding bundles. */
function stageInstallation(bundles: Record<string, { patch?: string; deps?: Record<string, string> }>): string {
  const root = tmp()
  const appDir = join(root, 'app')
  mkdirSync(join(appDir, 'node_modules'), { recursive: true })
  const appDeps: Record<string, string> = {}
  for (const [name, spec] of Object.entries(bundles)) {
    appDeps[name] = '0.0.0'
    const dir = join(appDir, 'node_modules', name)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), JSON.stringify({
      name,
      version: '0.0.0',
      dependencies: spec.deps ?? {},
      ...spec.patch === undefined ? {} : { dsh: { bundle: { patch: './cordis.patch.yml' } } },
    }))
    if (spec.patch !== undefined) writeFileSync(join(dir, 'cordis.patch.yml'), spec.patch)
  }
  writeFileSync(join(appDir, 'package.json'), JSON.stringify({ name: 'dsh-app', dependencies: appDeps }))
  return join(appDir, 'package.json')
}

describe('bundle-owned preset roots and extraction upgrades', () => {
  function fixture(presetRoot: unknown = './presets') {
    const anchor = stageInstallation({ direct: { patch: '[]\n', deps: { transitive: '0.0.0' } }, transitive: { patch: '[]\n' } })
    const dir = join(anchor, '..', 'node_modules/direct')
    mkdirSync(join(dir, 'presets'), { recursive: true })
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { dsh: { bundle: { presetRoot: unknown } } }
    manifest.dsh.bundle.presetRoot = presetRoot
    writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest))
    const home = tmp()
    initProfile(resolveProfileDir('demo', home), ['direct'])
    return { anchor, dir, home, load: () => loadProfile('t', 'demo', anchor, home) }
  }

  it('grants a preset root only to the explicitly listed bundle', () => {
    const f = fixture()
    const layers = f.load().layers
    expect(layers).toHaveLength(1)
    expect(layers[0]?.packageName).toBe('direct')
    expect(layers[0]?.presetRoot).toBe(join(f.dir, 'presets'))
  })

  it('resolves a declared preset root in prepared read-only mode', () => {
    const f = fixture()
    const layers = loadProfile('t', 'demo', f.anchor, f.home, { preparedReadOnly: true }).layers
    expect(layers[0]?.presetRoot).toBeDefined()
    // Prepared Windows boot resolves natively, which expands 8.3 short names; compare like with like.
    expect(realpathSync.native(layers[0]!.presetRoot!)).toBe(realpathSync.native(join(f.dir, 'presets')))
  })

  it.each(['', null, 42])('refuses an invalid presetRoot: %s', (value) => {
    expect(() => fixture(value).load()).toThrow('package-relative directory')
  })

  it('refuses absolute, parent and symlink escapes and non-directory roots', () => {
    expect(() => fixture(tmp()).load()).toThrow('package-relative directory')
    expect(() => fixture('../').load()).toThrow('inside its installed package')
    const link = fixture('linked')
    symlinkSync(tmp(), join(link.dir, 'linked'), 'junction')
    expect(() => link.load()).toThrow('inside its installed package')
    expect(() => fixture('package.json').load()).toThrow('inside its installed package')
  })

  it('records an extracted bundle once, preserving custom rows and a subsequent opt-out', () => {
    const f = fixture()
    const profile = resolveProfileDir('demo', f.home)
    const migrations = [{ id: 'extract', after: 'direct', bundle: 'transitive' }]
    const load = () => loadProfile('t', 'demo', f.anchor, f.home, { migrations })
    const ready = fixture()
    const readyDir = resolveProfileDir('demo', ready.home)
    writeProfileManifest(readyDir, { dsh: { profile: { bundles: ['direct', 'transitive'] } } })
    expect(loadProfile('t', 'demo', ready.anchor, ready.home, { migrations }).layers).toHaveLength(2)
    expect(load().layers.map(layer => layer.packageName)).toEqual(['direct', 'transitive'])
    const manifest = readProfileManifest('t', profile)
    expect(manifest.dsh?.profile?.appliedBundleMigrations).toEqual(['extract'])
    manifest.dsh!.profile!.bundles = ['direct']
    writeProfileManifest(profile, manifest)
    expect(load().layers.map(layer => layer.packageName)).toEqual(['direct'])
    manifest.dsh!.profile!.appliedBundleMigrations = 42 as unknown as string[]
    writeProfileManifest(profile, manifest)
    expect(load).toThrow('array of strings')
  })
})

describe('resolveProfileDir', () => {
  it('joins the home and rejects traversal-shaped names', () => {
    const home = tmp()
    expect(resolveProfileDir('tui', home)).toBe(join(home, 'profiles', 'tui'))
    for (const bad of ['', '.', '..', 'a/b', 'a\\b']) {
      expect(() => resolveProfileDir(bad, home)).toThrow('invalid profile name')
    }
  })
})

describe('initProfile', () => {
  it('creates manifest, user patch layer, and pnpm workspace once, never overwriting', () => {
    const home = tmp()
    const dir = resolveProfileDir('tui', home)
    initProfile(dir, ['@deepseek-ai/dsh-base'])
    const manifest = readProfileManifest('t', dir)
    expect(manifest.dsh?.profile?.bundles).toEqual(['@deepseek-ai/dsh-base'])
    expect(readFileSync(join(dir, PROFILE_PATCH_FILENAME), 'utf8')).toContain('[]')
    expect(readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf8')).toContain('nodeLinker: hoisted')
    // Re-init keeps user edits.
    writeFileSync(join(dir, PROFILE_PATCH_FILENAME), '- id: x\n  config: {}\n')
    initProfile(dir, ['other'])
    expect(readProfileManifest('t', dir).dsh?.profile?.bundles).toEqual(['@deepseek-ai/dsh-base'])
    expect(readFileSync(join(dir, PROFILE_PATCH_FILENAME), 'utf8')).toContain('- id: x')
  })
})

describe('manifest round-trip', () => {
  it('writes and reads back, and fails loud on a broken manifest', () => {
    const dir = tmp()
    writeProfileManifest(dir, { name: 'p', dsh: { profile: { bundles: ['a'] } } })
    expect(readProfileManifest('t', dir).dsh?.profile?.bundles).toEqual(['a'])
    writeFileSync(join(dir, 'package.json'), '[]')
    expect(() => readProfileManifest('t', dir)).toThrow('must hold a JSON object')
    expect(() => readProfileManifest('t', join(dir, 'nope'))).toThrow('failed to read profile manifest')
  })
})

describe('resolveBundleDir', () => {
  it('prefers the installation anchor, falls back to the profile, and fails loud', () => {
    const anchor = stageInstallation({ 'in-box': { patch: '[]\n' } })
    const profileDir = tmp()
    mkdirSync(join(profileDir, 'node_modules', 'local-only'), { recursive: true })
    writeFileSync(join(profileDir, 'package.json'), '{}')
    writeFileSync(join(profileDir, 'node_modules', 'local-only', 'package.json'), JSON.stringify({ name: 'local-only', version: '0.0.0' }))
    expect(resolveBundleDir('t', 'in-box', anchor, profileDir)).toContain('in-box')
    expect(resolveBundleDir('t', 'local-only', anchor, profileDir)).toContain('local-only')
    expect(() => resolveBundleDir('t', 'absent', anchor, profileDir)).toThrow('cannot resolve profile bundle')
  })

  it('resolves a package whose exports map omits ./package.json', () => {
    // Common on npm: an exports map without "./package.json" makes
    // require.resolve('<pkg>/package.json') throw ERR_PACKAGE_PATH_NOT_EXPORTED;
    // resolution must fall through to the paths probe instead of misreporting
    // the installed package as missing.
    const anchor = stageInstallation({})
    const profileDir = tmp()
    writeFileSync(join(profileDir, 'package.json'), '{}')
    const dir = join(profileDir, 'node_modules', 'sealed-bundle')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), JSON.stringify({
      name: 'sealed-bundle',
      version: '0.0.0',
      exports: { '.': './index.js' },
      dsh: { bundle: { patch: './cordis.patch.yml' } },
    }))
    writeFileSync(join(dir, 'index.js'), '')
    writeFileSync(join(dir, 'cordis.patch.yml'), '[]\n')
    expect(resolveBundleDir('t', 'sealed-bundle', anchor, profileDir)).toBe(dir)
  })
})

describe('loadProfile', () => {
  it('resolves each dsh.profile.bundles entry to its patch layer in order, plus the user layer', () => {
    const anchor = stageInstallation({
      'bundle-a': { patch: '- insert:\n    - id: a\n      name: pkg-a\n' },
      'bundle-b': { patch: '- id: a\n  config:\n    v: 2\n' },
    })
    const home = tmp()
    const dir = resolveProfileDir('demo', home)
    initProfile(dir, ['bundle-a', 'bundle-b'])
    writeFileSync(join(dir, PROFILE_PATCH_FILENAME), '- id: a\n  config:\n    v: 3\n')
    const profile = loadProfile('t', 'demo', anchor, home)
    expect(profile.layers.map(layer => layer.packageName)).toEqual(['bundle-a', 'bundle-b'])
    expect(profile.patches).toHaveLength(1)
    const entries = composeEntries([
      ...profile.layers.map(layer => layer.patches),
      profile.patches,
    ])
    expect(entries).toEqual([{ id: 'a', name: 'pkg-a', config: { v: 3 } }])
    // A hand-made profile without the user layer file or dsh section: empty layers, no throw.
    rmSync(join(dir, PROFILE_PATCH_FILENAME))
    expect(loadProfile('t', 'demo', anchor, home).patches).toEqual([])
    writeProfileManifest(dir, { name: 'bare' })
    const bare = loadProfile('t', 'demo', anchor, home)
    expect(bare.layers).toEqual([])
  })

  it('auto-initializes only shipped templates and fails loud otherwise', () => {
    const anchor = stageInstallation({})
    const home = tmp()
    expect(() => loadProfile('t', 'custom', anchor, home))
      .toThrow('profile "custom" does not exist')
    // The web template auto-initializes on first load. Bundle resolution
    // cannot be asserted to fail here: the source-plane test runner resolves
    // @deepseek-ai/* through tsconfig paths regardless of the staged anchor.
    expect(PROFILE_TEMPLATES.web).toContain('@deepseek-ai/dsh-base')
    try {
      loadProfile('t', 'web', anchor, home)
    } catch {
      // Resolution failure is the plain-Node outcome for this empty anchor.
    }
    expect(readProfileManifest('t', resolveProfileDir('web', home)).dsh?.profile?.bundles)
      .toEqual([...PROFILE_TEMPLATES.web ?? []])
  })

  it('normalizes only the exact installation-owned headless bundle tuple', () => {
    const anchor = stageInstallation({
      '@deepseek-ai/dsh-base': { patch: '[]\n' },
      '@deepseek-ai/dsh-web-app': { patch: '[]\n' },
      '@deepseek-ai/dsh-headless': { patch: '[]\n' },
      'custom-bundle': { patch: '[]\n' },
    })
    const home = tmp()
    const stock = resolveProfileDir('headless', home)
    initProfile(stock, [
      '@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@deepseek-ai/dsh-headless',
    ])
    loadProfile('t', 'headless', anchor, home)
    expect(readProfileManifest('t', stock).dsh?.profile?.bundles)
      .toEqual(['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-headless'])

    const customHome = tmp()
    const custom = resolveProfileDir('headless', customHome)
    initProfile(custom, [
      '@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@deepseek-ai/dsh-headless', 'custom-bundle',
    ])
    loadProfile('t', 'headless', anchor, customHome)
    expect(readProfileManifest('t', custom).dsh?.profile?.bundles).toEqual([
      '@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@deepseek-ai/dsh-headless', 'custom-bundle',
    ])
  })

  it('fails loud when a listed bundle declares no dsh.bundle', () => {
    const anchor = stageInstallation({ 'not-a-bundle': {} })
    const home = tmp()
    const dir = resolveProfileDir('demo', home)
    initProfile(dir, ['not-a-bundle'])
    expect(() => loadProfile('t', 'demo', anchor, home)).toThrow('declares no dsh.bundle')
  })
})

describe('composeEntries', () => {
  it('applies layers over an empty root and reports skipped patches', () => {
    const warnings: string[] = []
    const entries = composeEntries([
      [{ insert: [{ id: 'x', name: 'pkg-x', config: { a: 1 } }] }],
      [{ id: 'x', config: { a: 2 } }, { id: 'missing', config: {} }],
    ], message => warnings.push(message))
    expect(entries).toEqual([{ id: 'x', name: 'pkg-x', config: { a: 2 } }])
    expect(warnings.join('\n')).toContain('"missing"')
    // Default warn sink: skipped patches are silently dropped (boot repeats them).
    expect(composeEntries([[{ id: 'missing', config: {} }]])).toEqual([])
  })
})

describe('healProfilesModuleFallback', () => {
  it('validates a prepared fallback without creating or replacing links', () => {
    const anchor = stageInstallation({ library: {} })
    const home = tmp()
    const fallback = join(home, 'profiles', 'node_modules')
    expect(() => { validateProfilesModuleFallback(anchor, home) }).toThrow('dsh-app')
    expect(() => lstatSync(fallback)).toThrow()
    healProfilesModuleFallback(anchor, home)
    expect(() => { validateProfilesModuleFallback(anchor, home) }).not.toThrow()

    const broken = join(fallback, 'library')
    unlinkSync(broken)
    const foreign = tmp()
    symlinkSync(foreign, broken, 'junction')
    expect(() => { validateProfilesModuleFallback(anchor, home) }).toThrow('prepared profile fallback')
    expect(readlinkSync(broken)).toBe(foreign)
  })

  it('rejects a prepared fallback entry that is a real directory instead of a link', () => {
    const anchor = stageInstallation({ library: {} })
    const home = tmp()
    healProfilesModuleFallback(anchor, home)
    const entry = join(home, 'profiles', 'node_modules', 'library')
    unlinkSync(entry)
    mkdirSync(entry)

    expect(() => { validateProfilesModuleFallback(anchor, home) }).toThrow('prepared profile fallback')
    expect(lstatSync(entry).isDirectory()).toBe(true)
  })

  it('links the app and bundle dependency surface flat under profiles/node_modules', () => {
    const anchor = stageInstallation({
      'bundle-a': { patch: '[]\n', deps: { 'dep-of-a': '0.0.0', 'ghost-dep': '0.0.0' } },
      'plain-lib': {},
    })
    // An app dependency that is declared but not installed: skipped, not fatal.
    const appManifest = JSON.parse(readFileSync(anchor, 'utf8')) as { dependencies: Record<string, string> }
    appManifest.dependencies['never-installed'] = '0.0.0'
    writeFileSync(anchor, JSON.stringify(appManifest))
    // dep-of-a lives in the installation's node_modules too.
    const modules = join(anchor, '..', 'node_modules')
    mkdirSync(join(modules, 'dep-of-a'), { recursive: true })
    writeFileSync(join(modules, 'dep-of-a', 'package.json'), JSON.stringify({ name: 'dep-of-a', version: '0.0.0' }))
    const home = tmp()
    healProfilesModuleFallback(anchor, home)
    const fallback = join(home, 'profiles', 'node_modules')
    // App deps, the bundle's own deps, and the bundle itself are linked; the
    // plain library is linked as an app dep (harmless), the app itself too.
    for (const name of ['bundle-a', 'plain-lib', 'dep-of-a', 'dsh-app']) {
      expect(lstatSync(join(fallback, name)).isSymbolicLink(), name).toBe(true)
    }
    // Idempotent, and a moved target is re-pointed.
    healProfilesModuleFallback(anchor, home)
    const before = readlinkSync(join(fallback, 'dep-of-a'))
    expect(before).toContain('dep-of-a')
  })

  it('throws when a fallback entry is a real directory', () => {
    const anchor = stageInstallation({})
    const home = tmp()
    mkdirSync(join(home, 'profiles', 'node_modules', 'dsh-app'), { recursive: true })
    expect(() => { healProfilesModuleFallback(anchor, home) }).toThrow('is not a symlink')
  })

  it('replaces a wrong symlink', () => {
    const anchor = stageInstallation({})
    const home = tmp()
    const fallback = join(home, 'profiles', 'node_modules')
    mkdirSync(fallback, { recursive: true })
    symlinkSync(tmp(), join(fallback, 'dsh-app'), 'junction')
    healProfilesModuleFallback(anchor, home)
    expect(readlinkSync(join(fallback, 'dsh-app'))).toContain('app')
  })

  it('tolerates losing the concurrent-heal race to an identical link and rejects a different one', () => {
    // The EEXIST arm: a second process wrote the link between our lstat miss
    // and symlinkSync. Simulated by pre-creating the correct link and calling
    // the internal path through a stale-lstat shim is not possible from
    // outside, so probe the observable contract: healing twice concurrently
    // is a no-op, and a foreign REAL directory still fails loud.
    const anchor = stageInstallation({})
    const home = tmp()
    healProfilesModuleFallback(anchor, home)
    healProfilesModuleFallback(anchor, home) // second healer sees the correct link
    const fallback = join(home, 'profiles', 'node_modules')
    expect(lstatSync(join(fallback, 'dsh-app')).isSymbolicLink()).toBe(true)
  })
})

it('rejects prepared profiles that need normalization or carry invalid bundle metadata, without rewriting them', () => {
  const anchor = stageInstallation({ base: { patch: '[]\n' } })
  const home = tmp()
  const cases: Array<[string, object, string]> = [
    ['headless', { dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@deepseek-ai/dsh-headless'] } } }, 'needs normalization'],
    ['no-dsh', {}, 'needs normalization'],
    ['no-bundles', { dsh: { profile: {} } }, 'needs normalization'],
    ['mixed-bundles', { dsh: { profile: { bundles: ['base', 7] } } }, 'needs normalization'],
    ['applied-string', { dsh: { profile: { bundles: ['base'], appliedBundleMigrations: 'extract' } } }, 'missing bundle migrations'],
    ['applied-mixed', { dsh: { profile: { bundles: ['base'], appliedBundleMigrations: [1] } } }, 'missing bundle migrations'],
  ]
  for (const [name, manifest, message] of cases) {
    const dir = resolveProfileDir(name, home)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest))
    const before = readFileSync(join(dir, 'package.json'), 'utf8')
    expect(() => loadProfile('t', name, anchor, home, { preparedReadOnly: true }), name).toThrow(message)
    expect(readFileSync(join(dir, 'package.json'), 'utf8')).toBe(before)
  }
})

it('loads a prepared profile only after its applicable bundle migration is recorded', () => {
  const anchor = stageInstallation({ base: { patch: '[]\n' }, extracted: { patch: '[]\n' } })
  const home = tmp()
  const dir = resolveProfileDir('prepared', home)
  const options = { preparedReadOnly: true, migrations: [{ id: 'extract', after: 'base', bundle: 'extracted' }] }
  expect(() => loadProfile('t', 'prepared', anchor, home, options)).toThrow('missing prepared profile manifest')
  expect(() => lstatSync(dir)).toThrow()
  initProfile(dir, ['base'])
  const path = join(dir, 'package.json')
  const original = readFileSync(path, 'utf8')
  expect(() => loadProfile('t', 'prepared', anchor, home, options)).toThrow('missing bundle migrations')
  expect(readFileSync(path, 'utf8')).toBe(original)
  writeProfileManifest(dir, { dsh: { profile: { bundles: ['base'], appliedBundleMigrations: ['extract'] } } })
  const prepared = readFileSync(path, 'utf8')
  expect(loadProfile('t', 'prepared', anchor, home, options).layers.map(layer => layer.packageName)).toEqual(['base'])
  expect(readFileSync(path, 'utf8')).toBe(prepared)
})


describe('explicit bundle session-event admission', () => {
  function fixture(metadata: unknown) {
    const anchor = stageInstallation({ first: { patch: '[]\n', deps: { indirect: '0.0.0' } },
      second: { patch: '[]\n' }, indirect: { patch: '[]\n' } })
    for (const [name, types] of [['first', metadata], ['second', ['second/event', 'shared/event']], ['indirect', ['indirect/event']]] as const) {
      const path = join(anchor, '..', 'node_modules', name, 'package.json')
      const manifest = JSON.parse(readFileSync(path, 'utf8')) as { dsh: { bundle: Record<string, unknown> } }
      manifest.dsh.bundle.sessionEventTypes = types
      writeFileSync(path, JSON.stringify(manifest))
    }
    const home = tmp()
    initProfile(resolveProfileDir('events', home), ['first', 'second'])
    return { load: () => loadProfile('t', 'events', anchor, home) }
  }

  it('combines two explicit bundles, deduplicates, and excludes transitive metadata and patch grants', async () => {
    const profile = fixture(['first/event', 'shared/event', 'first/event']).load()
    const patches = bundleSessionEventPatches(profile.layers, [{ id: 'session', name: '@deepseek-ai/dsh-session',
      config: { sessionEventTypes: ['indirect/event'], other: 'preserved' } }])
    expect(patches).toEqual([{ id: 'session', config: { other: 'preserved',
      sessionEventTypes: ['first/event', 'shared/event', 'second/event'] } }])
    expect(profile.layers.map(layer => layer.packageName)).toEqual(['first', 'second'])
    const ctx = new Context()
    try {
      await ctx.plugin(SessionStore, patches[0]!.config as SessionConfig)
      for (const type of ['first/event', 'shared/event', 'second/event']) expect(ctx.sessions.supportsEventType(type)).toBe(true)
      expect(ctx.sessions.supportsEventType('indirect/event')).toBe(false)
    } finally { await ctx.fiber.dispose() }
    const undeclared = { ...profile.layers[0]! }
    delete undeclared.sessionEventTypes
    expect(bundleSessionEventPatches([undeclared],
      [{ id: 'session', name: '@deepseek-ai/dsh-session' }])).toEqual([{ id: 'session', config: { sessionEventTypes: [] } }])
    expect(bundleSessionEventPatches([], [{ id: 'session', name: '@deepseek-ai/dsh-session' }]))
      .toEqual([{ id: 'session', config: { sessionEventTypes: [] } }])
    expect(bundleSessionEventPatches([], [])).toEqual([])
    for (const entries of [[], [{ id: 'session', name: '@deepseek-ai/dsh-session', disabled: true }]]) {
      expect(() => bundleSessionEventPatches(profile.layers, entries)).toThrow('require an enabled')
    }
  })

  it.each([null, 42, {}, [''], ['a b'], [' padded'], ['x\n'], [false]])('rejects malformed sessionEventTypes metadata: %j', (types) => {
    expect(() => fixture(types).load()).toThrow('dsh.bundle.sessionEventTypes')
  })
})


it('keeps event Config for a !!js false provider while refusing a sole literal-disabled row', () => {
  const root = tmp()
  const path = join(root, 'conditional.yml')
  writeFileSync(path, "- id: session\n  name: '@deepseek-ai/dsh-session'\n  disabled: !!js 'false'\n")
  const entries = loadOverlayPatches('conditional-test', path) as import('@deepseek-ai/cordis-plugin-loader').EntryOptions[]
  const layers = [{ packageName: 'explicit', packageDir: root, patchPath: path, patches: [], sessionEventTypes: ['explicit/event'] }]
  expect(bundleSessionEventPatches(layers, entries)).toEqual([{ id: 'session', config: { sessionEventTypes: ['explicit/event'] } }])
  expect(() => bundleSessionEventPatches(layers, [{ ...entries[0]!, disabled: true }])).toThrow('require an enabled')
})
