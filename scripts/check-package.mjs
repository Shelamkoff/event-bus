import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const npm = process.env.npm_execpath
assert.ok(npm, 'Run this check using npm run test:package')
const scratch = await mkdtemp(join(tmpdir(), 'event-bus-package-'))

function runNpm(args, cwd = root) {
  return execFileSync(process.execPath, [npm, ...args], { cwd, encoding: 'utf8' })
}

try {
  const [packed] = JSON.parse(runNpm(['pack', '--json', '--pack-destination', scratch]))
  const archive = join(scratch, packed.filename)
  await writeFile(join(scratch, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  runNpm(['install', '--ignore-scripts', '--no-audit', '--no-fund', '--offline', archive], scratch)
  const installed = join(scratch, 'node_modules', '@shelamkoff', 'event-bus')
  const metadata = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'))
  assert.deepEqual(metadata.exports['.'], { types: './dist/index.d.ts', import: './dist/index.js' },
    'All supported TypeScript consumers must use the same strict declaration entry')
  assert.ok(!packed.files.some(file => file.path === 'dist/legacy.d.ts'), 'No weakened legacy declarations')
  assert.deepEqual(metadata.dependencies ?? {}, {}, 'JavaScript consumers require no dependencies')
  assert.deepEqual(metadata.peerDependencies ?? {}, {}, 'JavaScript consumers do not require TypeScript')
  for (const path of ['index.js', 'index.d.ts', 'src/EventBus.js', 'src/EventBus.d.ts']) {
    assert.deepEqual(await readFile(join(installed, 'dist', path)), await readFile(join(root, path)))
  }

  const fixture = await readFile(join(root, 'type-tests', 'EventBus.types.mts'), 'utf8')
  const consumer = fixture.replace("from '../index.js'", "from '@shelamkoff/event-bus'")
  assert.notEqual(consumer, fixture, 'Run the full type contract through the installed package name')
  await writeFile(join(scratch, 'consumer.mts'), consumer)
  await cp(join(root, 'type-tests', 'tsconfig.json'), join(scratch, 'tsconfig.json'))

  for (const compiler of ['typescript-min', 'typescript']) {
    console.log(`Installed package, ${compiler}: ${require(`${compiler}/package.json`).version}`)
    execFileSync(process.execPath, [require.resolve(`${compiler}/lib/tsc.js`), '--project', 'tsconfig.json'],
      { cwd: scratch, stdio: 'inherit' })
  }

  execFileSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict'
    import { EventBus } from '@shelamkoff/event-bus'
    const bus = new EventBus()
    const values = []
    const unsubscribe = bus.on('change', value => values.push(value))
    bus.once('change', value => values.push(value * 10))
    bus.emit('change', 2)
    bus.emit('change', 3)
    unsubscribe()
    bus.emit('change', 4)
    assert.deepEqual(values, [2, 20, 3])
  `], { cwd: scratch, stdio: 'inherit' })
  console.log('Installed package runtime and declaration contracts passed.')
} finally {
  await rm(scratch, { recursive: true, force: true })
}
