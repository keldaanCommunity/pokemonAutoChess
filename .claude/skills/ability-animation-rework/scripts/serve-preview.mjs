// Serves the client bundled from the working tree, for when the running server has an old bundle.
// See "Served bundle" in ../viewer.md. Writes nothing: the bundle stays in memory, rebuilt on save.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs"
import { createServer, get } from "node:http"
import { basename, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"
import { context } from "esbuild"

const { values: options } = parseArgs({
  options: {
    port: { type: "string", default: "9124" },
    /** Running server, even outdated: gives the assets and tilemaps. */
    assets: { type: "string", default: "http://localhost:9000" }
  }
})

const root = fileURLToPath(new URL("../../../../", import.meta.url))
const dist = join(root, "app", "public", "dist", "client")
const PAGES = ["/", "/sprite-viewer"]
const TYPES = {
  js: "text/javascript",
  css: "text/css",
  json: "application/json"
}

/** The viewer needs no account: any value lets Firebase initialize. */
const env = Object.fromEntries(
  [
    ...["API_KEY", "AUTH_DOMAIN", "PROJECT_ID", "STORAGE_BUCKET"],
    ...["MESSAGING_SENDER_ID", "APP_ID"]
  ].map((key) => [`process.env.FIREBASE_${key}`, '"preview"'])
)
for (const key of [
  "FIREBASE_AUTH_EMULATOR_URL",
  "DISCORD_SERVER",
  "MIN_HUMAN_PLAYERS",
  "MODE"
]) {
  env[`process.env.${key}`] = '""'
}

let bundle = new Map()
const bundler = await context({
  absWorkingDir: root,
  entryPoints: ["./app/public/src/index.tsx"],
  outfile: join(dist, "index.js"),
  external: ["assets/*"],
  bundle: true,
  write: false,
  target: "es2016",
  define: env,
  plugins: [
    {
      name: "keep-in-memory",
      setup(build) {
        build.onEnd(({ errors, outputFiles }) => {
          if (errors.length) return
          bundle = new Map(
            outputFiles.map((file) => [
              `/${basename(file.path)}`,
              file.contents
            ])
          )
          console.log(`bundled ${new Date().toLocaleTimeString()}`)
        })
      }
    }
  ]
})
await bundler.rebuild()
await bundler.watch()

createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, "http://x").pathname)
  const type = TYPES[path.split(".").pop()] ?? "application/octet-stream"
  const headers = { "content-type": type, "cache-control": "no-store" }
  if (PAGES.includes(path)) {
    response.writeHead(200, { ...headers, "content-type": "text/html" })
    return response.end(readFileSync(join(root, "app", "views", "index.html")))
  }
  if (bundle.has(path)) {
    response.writeHead(200, headers)
    return response.end(bundle.get(path))
  }
  // Translations and changelogs: the running server may have old ones.
  const file = normalize(join(dist, path))
  if (file.startsWith(dist) && existsSync(file) && statSync(file).isFile()) {
    response.writeHead(200, headers)
    return createReadStream(file).pipe(response)
  }
  get(options.assets + request.url, (answer) => {
    response.writeHead(answer.statusCode, answer.headers)
    answer.pipe(response)
  }).on("error", () => {
    response.writeHead(502)
    response.end(`${options.assets} does not answer`)
  })
}).listen(Number(options.port), "127.0.0.1", () =>
  console.log(`http://127.0.0.1:${options.port}/sprite-viewer`)
)
