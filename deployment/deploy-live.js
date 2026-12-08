const { spawn } = require("node:child_process")
const path = require("node:path")

const stepsByFlag = {
  "--install": "npm install --include=dev",
  "--assetpack": "npm run assetpack",
  "--build-prod": "npm run build-prod"
}

const args = process.argv.slice(2)

if (args.includes("--help")) {
  console.log(
    "Usage: npm run deploy-live [--install] [--assetpack] [--build-prod]\n" +
      "With no options, all three steps run (install, assetpack, build-prod)."
  )
  process.exit(0)
}

const unknownFlags = args.filter((arg) => !Object.hasOwn(stepsByFlag, arg))
if (unknownFlags.length > 0) {
  console.error(`Unknown deploy-live option(s): ${unknownFlags.join(", ")}`)
  console.error("Run `npm run deploy-live -- --help` for usage.")
  process.exit(1)
}

const selectedFlags = args.length > 0 ? args : Object.keys(stepsByFlag)
const postDeploySteps = selectedFlags.map((flag) => stepsByFlag[flag]).join(" && ")
const npmRunAllPath = path.join(
  __dirname,
  "..",
  "node_modules",
  "npm-run-all2",
  "bin",
  "npm-run-all",
  "index.js"
)

const child = spawn(
  process.execPath,
  [
    npmRunAllPath,
    "--print-label",
    "--parallel",
    "deploy-live-1",
    "deploy-live-2",
    "deploy-live-3",
    "deploy-live-4"
  ],
  {
    env: { ...process.env, DEPLOY_POST_DEPLOY: postDeploySteps },
    stdio: "inherit"
  }
)

child.on("error", (error) => {
  console.error("Failed to start live deployment:", error)
  process.exitCode = 1
})

child.on("close", (code) => {
  process.exitCode = code ?? 1
})
