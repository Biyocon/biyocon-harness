/**
 * Unit tests for the Windows durable namespace helper with a mocked kernel32
 * binding. The real JSONL suite exercises the helper on native Windows; these
 * tests keep the Win32 error mapping and race handling covered on every host.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'

const MOVEFILE_WRITE_THROUGH = 0x00000008
const ERROR_FILE_NOT_FOUND = 2
const ERROR_PATH_NOT_FOUND = 3
const ERROR_ACCESS_DENIED = 5
const ERROR_NOT_SAME_DEVICE = 17
const ERROR_FILE_EXISTS = 80
const ERROR_INVALID_NAME = 123
const ERROR_ALREADY_EXISTS = 183

type MoveFileExW = (existing: string, replacement: string, flags: number, setLastError: (code: number) => void) => number

const roots: string[] = []

function stripNamespace(path: string): string {
  if (path.startsWith('\\\\?\\UNC\\')) return `\\\\${path.slice('\\\\?\\UNC\\'.length)}`
  if (path.startsWith('\\\\?\\')) return path.slice('\\\\?\\'.length)
  return path
}

async function tempRoot(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-jsonl-win32-'))
  roots.push(dir)
  return dir
}

async function importWithMove(moveFileExW: MoveFileExW): Promise<typeof import('../src/win32.ts')> {
  vi.resetModules()
  vi.doMock('koffi', () => {
    let lastError = 0
    const setLastError = (code: number): void => { lastError = code }
    const move: MoveFileExW = (existing, replacement, flags, setError) => {
      const ok = moveFileExW(existing, replacement, flags, setError)
      lastError = ok === 0 ? lastError : 0
      return ok
    }
    return {
      default: {
        load: () => ({
          func: (_convention: string, name: string, result: string) => {
            if (name === 'MoveFileExW') return (existing: string, replacement: string, flags: number) => {
              expect(result).toBe('int')
              const ok = move(existing, replacement, flags, setLastError)
              return ok
            }
            return () => lastError
          },
        }),
      },
    }
  })
  return import('../src/win32.ts')
}

async function importWithError(code: number): Promise<typeof import('../src/win32.ts')> {
  vi.resetModules()
  vi.doMock('koffi', () => ({
    default: {
      load: () => ({
        func: (_convention: string, name: string) => {
          if (name === 'MoveFileExW') return () => 0
          return () => code
        },
      }),
    },
  }))
  return import('../src/win32.ts')
}

async function importWithFilesystemMove(): Promise<typeof import('../src/win32.ts')> {
  return importWithMove((existing, replacement, flags, setLastError) => {
    expect(flags).toBe(MOVEFILE_WRITE_THROUGH)
    const from = stripNamespace(existing)
    const to = stripNamespace(replacement)
    if (!existsSync(from)) { setLastError(ERROR_FILE_NOT_FOUND); return 0 }
    if (existsSync(to)) { setLastError(ERROR_ALREADY_EXISTS); return 0 }
    renameSync(from, to)
    return 1
  })
}

afterEach(async () => {
  vi.doUnmock('koffi')
  vi.doUnmock('node:fs')
  vi.doUnmock('node:fs/promises')
  vi.doUnmock('node:path')
  vi.resetModules()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

describe('Windows durable namespace helpers', () => {
  it('keeps drive-root probes native while namespacing descendants', async () => {
    const probes: string[] = []
    vi.resetModules()
    vi.doMock('node:fs/promises', async (importOriginal) => {
      const actual = await importOriginal<typeof import('node:fs/promises')>()
      return {
        ...actual,
        stat: async (path: string) => {
          probes.push(path)
          return { isDirectory: () => true }
        },
      }
    })
    vi.doMock('node:path', async (importOriginal) => {
      const actual = await importOriginal<typeof import('node:path')>()
      return {
        ...actual,
        isAbsolute: (path: string) => actual.win32.isAbsolute(path),
        join: (...paths: string[]) => actual.win32.join(...paths),
        parse: (path: string) => actual.win32.parse(path),
        relative: (from: string, to: string) => actual.win32.relative(from, to),
        resolve: (...paths: string[]) => actual.win32.resolve(...paths),
        sep: actual.win32.sep,
        toNamespacedPath: (path: string) => actual.win32.toNamespacedPath(path),
      }
    })
    const { ensureDurableDirectoryWin32 } = await import('../src/win32.ts')

    await ensureDurableDirectoryWin32('C:\\existing')

    expect(probes).toEqual(['C:\\', '\\\\?\\C:\\existing'])
  })

  it('publishes a new file with write-through MoveFileExW semantics', async () => {
    const { publishNewFileWin32 } = await importWithFilesystemMove()
    const root = await tempRoot()
    const tmp = join(root, 'log.tmp')
    const final = join(root, 'log.jsonl')
    await writeFile(tmp, 'content')

    await publishNewFileWin32(tmp, final)
    expect(existsSync(tmp)).toBe(false)
    expect(readFileSync(final, 'utf8')).toBe('content')
  })

  it('maps Win32 publish failures to Node-style errno codes', async () => {
    const cases = [
      [ERROR_FILE_NOT_FOUND, 'ENOENT'],
      [ERROR_PATH_NOT_FOUND, 'ENOENT'],
      [ERROR_ACCESS_DENIED, 'EACCES'],
      [ERROR_NOT_SAME_DEVICE, 'EXDEV'],
      [ERROR_FILE_EXISTS, 'EEXIST'],
      [ERROR_ALREADY_EXISTS, 'EEXIST'],
      [ERROR_INVALID_NAME, 'EINVAL'],
      [9999, 'EIO'],
    ] as const
    for (const [win32Code, code] of cases) {
      const { publishNewFileWin32 } = await importWithError(win32Code)
      await expect(publishNewFileWin32('from', 'to')).rejects.toMatchObject({ code, win32Code, path: 'from', dest: 'to' })
    }
  })

  it('creates missing directories through staging siblings and tolerates an already-created race', async () => {
    const root = await tempRoot()
    const raced = join(root, 'raced')
    const { ensureDurableDirectoryWin32 } = await importWithMove((existing, replacement, flags, setLastError) => {
      expect(flags).toBe(MOVEFILE_WRITE_THROUGH)
      const from = stripNamespace(existing)
      const to = stripNamespace(replacement)
      if (to === raced) {
        mkdirSync(to)
        setLastError(ERROR_ALREADY_EXISTS)
        return 0
      }
      if (!existsSync(from)) { setLastError(ERROR_FILE_NOT_FOUND); return 0 }
      if (existsSync(to)) { setLastError(ERROR_ALREADY_EXISTS); return 0 }
      renameSync(from, to)
      return 1
    })

    await ensureDurableDirectoryWin32(join(root, 'a', 'b'))
    expect(existsSync(join(root, 'a', 'b'))).toBe(true)
    await ensureDurableDirectoryWin32(join(root, 'a', 'b'))
    await ensureDurableDirectoryWin32(raced)
    expect(existsSync(raced)).toBe(true)
  })

  it('keeps staging names valid for a maximum-length target component', async () => {
    const { ensureDurableDirectoryWin32 } = await importWithFilesystemMove()
    const root = await tempRoot()
    const target = join(root, 'x'.repeat(255))

    await ensureDurableDirectoryWin32(target)
    expect(existsSync(target)).toBe(true)
  })

  it('surfaces directory publication failures other than an existing-target race', async () => {
    const { ensureDurableDirectoryWin32 } = await importWithError(ERROR_ACCESS_DENIED)
    const root = await tempRoot()

    await expect(ensureDurableDirectoryWin32(join(root, 'denied'))).rejects.toMatchObject({ code: 'EACCES' })
  })

  it('rejects a non-directory component instead of treating it as missing', async () => {
    const { ensureDurableDirectoryWin32 } = await importWithFilesystemMove()
    const root = await tempRoot()
    const blocked = join(root, 'blocked')
    writeFileSync(blocked, 'x')

    await expect(ensureDurableDirectoryWin32(join(blocked, 'child'))).rejects.toMatchObject({ code: 'ENOTDIR' })
  })
})

describe('Windows provisioned storage root', () => {
  const linkType = process.platform === 'win32' ? 'junction' : 'dir'

  function thrownBy(run: () => void): NodeJS.ErrnoException {
    try {
      run()
    } catch (error) {
      return error as NodeJS.ErrnoException
    }
    throw new Error('expected the call to throw')
  }

  async function provisioned(): Promise<{ parent: string; root: string }> {
    const parent = await tempRoot()
    const root = join(parent, 'sessions')
    mkdirSync(root)
    return { parent, root }
  }

  it('creates directories below a provisioned root without inspecting its ancestors', async () => {
    const probes: string[] = []
    vi.resetModules()
    vi.doMock('node:fs/promises', async (importOriginal) => {
      const actual = await importOriginal<typeof import('node:fs/promises')>()
      return {
        ...actual,
        stat: async (path: string) => { probes.push(stripNamespace(path)); return actual.stat(path) },
        lstat: async (path: string) => { probes.push(stripNamespace(path)); return actual.lstat(path) },
      }
    })
    const { ensureDurableDirectoryWin32 } = await importWithFilesystemMove()
    const { root } = await provisioned()

    await ensureDurableDirectoryWin32(root, root)
    await ensureDurableDirectoryWin32(join(root, 'project', 'session'), root)

    expect(existsSync(join(root, 'project', 'session'))).toBe(true)
    expect(probes).toContain(root)
    expect(probes.filter(path => path !== root && !path.startsWith(root + sep))).toEqual([])
  })

  it('requires the provisioned root to exist and does not create it', async () => {
    const { ensureDurableDirectoryWin32 } = await importWithFilesystemMove()
    const parent = await tempRoot()
    const root = join(parent, 'missing')

    const missing = ensureDurableDirectoryWin32(join(root, 'project'), root)
    await expect(missing).rejects.toMatchObject({ code: 'ENOENT', path: root })
    await expect(missing).rejects.toThrow('must already exist')
    expect(existsSync(root)).toBe(false)
  })

  it('rejects directory links at or below the provisioned root while the default path follows them', async () => {
    const { ensureDurableDirectoryWin32 } = await importWithFilesystemMove()
    const { parent, root } = await provisioned()
    const outside = join(parent, 'outside')
    mkdirSync(outside)
    const linkedProject = join(root, 'project')
    symlinkSync(outside, linkedProject, linkType)
    const linkedRoot = join(parent, 'linked-root')
    symlinkSync(root, linkedRoot, linkType)

    for (const [target, anchor] of [[join(linkedProject, 'session'), root], [join(linkedRoot, 'project'), linkedRoot]] as const) {
      const refused = ensureDurableDirectoryWin32(target, anchor)
      await expect(refused).rejects.toMatchObject({ code: 'ENOTDIR' })
      await expect(refused).rejects.toThrow('directory links are not allowed')
    }
    expect(readdirSync(outside)).toEqual([])

    await ensureDurableDirectoryWin32(join(linkedProject, 'session'))
    expect(readdirSync(outside)).toEqual(['session'])
  })

  it('rejects targets outside the provisioned root, including a sibling with the same prefix', async () => {
    const { ensureDurableDirectoryWin32 } = await importWithFilesystemMove()
    const { parent, root } = await provisioned()

    for (const target of [parent, join(parent, 'sessions-other', 'project')]) {
      await expect(ensureDurableDirectoryWin32(target, root)).rejects.toThrow('outside the configured Windows storage root')
    }
    expect(existsSync(join(parent, 'sessions-other'))).toBe(false)
  })

  it('accepts only an existing, listable directory as the provisioned root', async () => {
    const { assertProvisionedRootWin32 } = await import('../src/win32.ts')
    const { parent, root } = await provisioned()
    const file = join(parent, 'file')
    writeFileSync(file, 'x')
    const linked = join(parent, 'linked')
    symlinkSync(root, linked, linkType)

    assertProvisionedRootWin32(root)
    const missing = thrownBy(() => { assertProvisionedRootWin32(join(parent, 'missing')) })
    expect(missing).toMatchObject({ code: 'ENOENT', path: join(parent, 'missing') })
    expect(missing.message).toContain('must already exist')
    for (const notDirectory of [file, linked]) {
      expect(thrownBy(() => { assertProvisionedRootWin32(notDirectory) }).message).toContain('must be a directory, not a link or file')
    }
  })

  it('propagates provisioned-root inspection failures other than a missing root', async () => {
    vi.resetModules()
    vi.doMock('node:fs', async (importOriginal) => {
      const actual = await importOriginal<typeof import('node:fs')>()
      return {
        ...actual,
        lstatSync: () => { throw Object.assign(new Error('denied'), { code: 'EACCES' }) },
      }
    })
    const { assertProvisionedRootWin32 } = await import('../src/win32.ts')

    expect(thrownBy(() => { assertProvisionedRootWin32('root') })).toMatchObject({ code: 'EACCES', message: 'denied' })
  })
})
