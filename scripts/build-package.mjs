import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const dist = new URL('../dist/', import.meta.url)

await rm(dist, { recursive: true, force: true })
await mkdir(dist, { recursive: true })
await cp(new URL('index.js', root), new URL('index.js', dist))
await cp(new URL('index.d.ts', root), new URL('index.d.ts', dist))
await cp(new URL('src/', root), new URL('src/', dist), { recursive: true })

// NoInfer became a compiler intrinsic in TypeScript 5.4. Keep the previous
// spread behaviour on older compilers without adding a global declaration.
const declarations = await readFile(new URL('src/EventBus.d.ts', dist), 'utf8')
await writeFile(new URL('legacy.d.ts', dist), 'type NoInfer<T> = T\n' + declarations)
