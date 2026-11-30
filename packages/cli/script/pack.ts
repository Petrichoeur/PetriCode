#!/usr/bin/env bun
import { $ } from "bun"
import { archiveDir, npmDir, offlineDir } from "@opencode/script/pack"
import { chmod, copyFile, mkdir, rm, utimes } from "node:fs/promises"
import { existsSync } from "node:fs"
import path from "node:path"

// Packs built PetriCode binaries (packages/cli/dist/cli-*) into:
// - dist/npm/         (split npm tarballs + self-contained single-file offline tarballs)
// - dist/archives/    (minimal raw binary tar.gz / zip)
// - dist/offline/     (turnkey air-gapped kits with install.sh, install.ps1, example config, and French guide)
const dir = path.resolve(import.meta.dir, "..")
const repoRoot = path.resolve(dir, "../..")
const root = path.join(dir, "dist")
const command = "petricode"
const npmPackage = process.env.PETRICODE_NPM_PACKAGE || "@petrichoeur/petricode"
const packagePrefix = `${npmPackage}-`

process.chdir(dir)
await rm(npmDir, { recursive: true, force: true })
await rm(archiveDir, { recursive: true, force: true })
await rm(offlineDir, { recursive: true, force: true })
await mkdir(npmDir, { recursive: true })
await mkdir(archiveDir, { recursive: true })
await mkdir(offlineDir, { recursive: true })

const binaries: Record<string, string> = {}
const directories = new Map<string, string>()

for (const filepath of new Bun.Glob("cli-*/package.json").scanSync({ cwd: root })) {
  const full = path.join(root, filepath)
  const item = await Bun.file(full).json()
  if (typeof item.name !== "string" || !item.name.startsWith(packagePrefix)) continue
  binaries[item.name] = item.version
  directories.set(item.name, path.dirname(full))
}

const versions = new Set(Object.values(binaries))
if (versions.size === 0) {
  throw new Error(`No built binary packages matching ${packagePrefix}* found in ${root}. Run "bun run build" first.`)
}
if (versions.size > 1) {
  throw new Error(`Binary package versions do not match: ${[...versions].join(", ")}`)
}
const version = versions.values().next().value!
console.log(`packing ${npmPackage}@${version}`, binaries)

const wrapperDir = path.join(root, "npm-wrapper")
await rm(wrapperDir, { recursive: true, force: true })
await mkdir(path.join(wrapperDir, "bin"), { recursive: true })
await copyFile(path.join(dir, "bin", "petricode.cjs"), path.join(wrapperDir, "bin", "petricode.cjs"))
await copyFile(path.join(dir, "script", "postinstall.mjs"), path.join(wrapperDir, "postinstall.mjs"))
if (process.platform !== "win32") {
  await chmod(path.join(wrapperDir, "bin", "petricode.cjs"), 0o755)
  await chmod(path.join(wrapperDir, "postinstall.mjs"), 0o755)
}

await Bun.write(
  path.join(wrapperDir, "package.json"),
  JSON.stringify(
    {
      name: npmPackage,
      version,
      description: "PetriCode - Self-hosted vLLM coding agent (CLI & TUI)",
      license: "MIT",
      repository: { type: "git", url: "git+https://github.com/Petrichoeur/PetriCode.git" },
      files: ["bin", "postinstall.mjs"],
      bin: {
        [command]: "./bin/petricode.cjs",
      },
      scripts: {
        postinstall: "node ./postinstall.mjs",
      },
      os: ["darwin", "linux", "win32"],
      cpu: ["arm64", "x64"],
      optionalDependencies: binaries,
    },
    null,
    2,
  ) + "\n",
)

await Promise.all([...directories.values()].map((targetDir) => pack(targetDir)))
await pack(wrapperDir)
await Promise.all(
  [...directories.entries()].map(([name, targetDir]) => {
    const target = name.slice(packagePrefix.length)
    return packSelfContainedNpm(targetDir, target)
  }),
)

await Promise.all(
  [...directories.entries()].map(([name, targetDir]) => {
    const target = name.slice(packagePrefix.length)
    return archive(path.join(targetDir, "bin"), target, command)
  }),
)

const exampleConfigPath = path.join(repoRoot, "examples", "petricode.enterprise.jsonc")
const exampleConfigText = existsSync(exampleConfigPath)
  ? await Bun.file(exampleConfigPath).text()
  : '{\n  "network": { "offline": true }\n}\n'

await Promise.all(
  [...directories.entries()].map(([name, targetDir]) => {
    const target = name.slice(packagePrefix.length)
    return packOfflineKit(path.join(targetDir, "bin"), target, command)
  }),
)

console.log(`npm tarballs written to ${npmDir}`)
console.log(`offline air-gapped kits written to ${offlineDir}`)

async function pack(directory: string) {
  if (process.platform !== "win32") await $`chmod -R 755 .`.cwd(directory)
  await $`bun pm pack --destination ${npmDir}`.cwd(directory)
}

async function packSelfContainedNpm(targetDir: string, target: string) {
  const isWindows = target.startsWith("windows-")
  const executable = `${command}${isWindows ? ".exe" : ""}`
  const source = path.join(targetDir, "bin", executable)
  if (!(await Bun.file(source).exists())) {
    throw new Error(`Missing binary for offline npm tarball: ${source}`)
  }

  const stage = path.join(root, `npm-offline-${target}`)
  await rm(stage, { recursive: true, force: true })
  await mkdir(path.join(stage, "bin"), { recursive: true })
  await copyFile(source, path.join(stage, "bin", executable))
  if (isWindows) {
    await copyFile(path.join(dir, "bin", "petricode.cjs"), path.join(stage, "bin", "petricode.cjs"))
  }

  const [osName, archName] = target.split("-")
  const nodeOs = osName === "windows" ? "win32" : osName
  const nodeCpu = archName === "arm64" ? "arm64" : "x64"

  // Single self-contained npm tarball: zero optionalDependencies, zero postinstall scripts.
  // Works with `npm install -g --offline --ignore-scripts ./<tarball>.tgz`.
  await Bun.write(
    path.join(stage, "package.json"),
    JSON.stringify(
      {
        name: npmPackage,
        version,
        description: `PetriCode (${target}) - Self-contained offline package for air-gapped / enterprise installs`,
        license: "MIT",
        files: ["bin"],
        bin: {
          [command]: isWindows ? "./bin/petricode.cjs" : `./bin/${executable}`,
        },
        os: [nodeOs],
        cpu: [nodeCpu],
      },
      null,
      2,
    ) + "\n",
  )

  if (process.platform !== "win32") await $`chmod -R 755 .`.cwd(stage)
  const slug = npmPackage.replace(/^@/, "").replace("/", "-")
  const outTarball = path.join(npmDir, `${slug}-offline-${target}-${version}.tgz`)
  await $`bun pm pack --filename ${outTarball}`.cwd(stage)
}

async function archive(bin: string, target: string, binary: string) {
  const executable = `${binary}${target.startsWith("windows-") ? ".exe" : ""}`
  const source = path.join(bin, executable)
  if (!(await Bun.file(source).exists()) || !(await Bun.file(source).size)) {
    throw new Error(`Missing binary: ${source}`)
  }
  await chmod(source, 0o755)
  await utimes(source, new Date("1980-01-01T00:00:00Z"), new Date("1980-01-01T00:00:00Z"))
  const extension = target.startsWith("windows-") ? "zip" : "tar.gz"
  const output = path.join(archiveDir, `${binary}-${target}.${extension}`)
  await rm(output, { force: true })
  if (extension === "tar.gz") {
    await $`tar --mtime=@0 --owner=0 --group=0 --numeric-owner -czf ${output} -C ${bin} ${executable}`
  } else {
    await $`zip -X -q ${output} ${executable}`.cwd(bin)
  }
  return output
}

function buildInstallSh() {
  return `#!/usr/bin/env sh
set -eu

# Installateur hors-ligne PetriCode (environnement air-gapped et entreprise)
# Usage :
#   ./install.sh [options]
# Options :
#   --prefix <dir>        Répertoire d'installation du binaire (défaut : $HOME/.local)
#   --system              Installe pour tous les utilisateurs dans /usr/local/bin et /etc/petricode
#   --config-dir <dir>    Répertoire de configuration cible
#   --proxy <url>         URL du proxy d'entreprise (ex: http://proxy.corp:8080)
#   --no-proxy <list>     Domaines/CIDR sans proxy (ex: .corp.internal,10.0.0.0/8)
#   --ca-cert <path>      Chemin vers le certificat CA PEM d'entreprise
#   --vllm <url>          URL du serveur vLLM local/interne (ex: https://vllm.corp:8000/v1)
#   --model <id>          Identifiant du modèle par défaut (ex: qwen3-coder)
#   --online              Désactive network.offline=true dans la config générée
#   -h, --help            Afficher cette aide

SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
PREFIX="\${PETRICODE_INSTALL_PREFIX:-$HOME/.local}"
CONFIG_DIR="\${PETRICODE_CONFIG_DIR:-}"
SYSTEM_INSTALL=0
PROXY_URL=""
NO_PROXY_LIST=".local,.internal,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"
CA_CERT=""
VLLM_URL=""
MODEL_ID="default"
OFFLINE_MODE=true

while [ "$#" -gt 0 ]; do
  case "$1" in
    --prefix) PREFIX="$2"; shift 2 ;;
    --system) SYSTEM_INSTALL=1; PREFIX="/usr/local"; shift ;;
    --config-dir) CONFIG_DIR="$2"; shift 2 ;;
    --proxy) PROXY_URL="$2"; shift 2 ;;
    --no-proxy) NO_PROXY_LIST="$2"; shift 2 ;;
    --ca-cert) CA_CERT="$2"; shift 2 ;;
    --vllm) VLLM_URL="$2"; shift 2 ;;
    --model) MODEL_ID="$2"; shift 2 ;;
    --online) OFFLINE_MODE=false; shift ;;
    -h|--help)
      sed -n '4,16p' "$0" | sed 's/^# //'
      exit 0
      ;;
    *) echo "Option inconnue : $1" >&2; exit 1 ;;
  esac
done

BIN_DIR="$PREFIX/bin"
if [ -z "$CONFIG_DIR" ]; then
  if [ "$SYSTEM_INSTALL" = "1" ]; then
    CONFIG_DIR="/etc/petricode"
  else
    CONFIG_DIR="\${XDG_CONFIG_HOME:-$HOME/.config}/petricode"
  fi
fi

mkdir -p "$BIN_DIR" "$CONFIG_DIR"
cp "$SCRIPT_DIR/bin/petricode" "$BIN_DIR/petricode"
chmod 755 "$BIN_DIR/petricode"
echo "✔ Binaire installé : $BIN_DIR/petricode"

if [ -f "$SCRIPT_DIR/bin/rg" ]; then
  cp "$SCRIPT_DIR/bin/rg" "$BIN_DIR/rg"
  chmod 755 "$BIN_DIR/rg"
  echo "✔ ripgrep installé : $BIN_DIR/rg"
elif ! command -v rg >/dev/null 2>&1; then
  echo "ℹ Note : 'rg' (ripgrep) n'est pas détecté dans le PATH."
  echo "  En air-gap, installez le paquet système 'ripgrep' ou placez le binaire 'rg' dans $BIN_DIR/rg."
fi

cp "$SCRIPT_DIR/petricode.enterprise.jsonc" "$CONFIG_DIR/petricode.enterprise.example.jsonc"

json_escape() {
  printf '%s' "$1" | tr -d '\r\n' | sed 's/\\\\/\\\\\\\\/g; s/"/\\\\"/g'
}

TARGET_CONFIG="$CONFIG_DIR/petricode.json"
if [ ! -f "$TARGET_CONFIG" ] && [ ! -f "$CONFIG_DIR/petricode.jsonc" ]; then
  ESC_PROXY=$(json_escape "$PROXY_URL")
  ESC_NO_PROXY=$(json_escape "$NO_PROXY_LIST")
  ESC_CA_CERT=$(json_escape "$CA_CERT")
  ESC_VLLM=$(json_escape "$VLLM_URL")
  ESC_MODEL=$(json_escape "$MODEL_ID")
  {
    printf '{\n'
    printf '  "network": {\n'
    printf '    "offline": %s,\n' "$OFFLINE_MODE"
    if [ -n "$ESC_PROXY" ]; then
      printf '    "proxy": "%s",\n' "$ESC_PROXY"
    fi
    if [ -n "$ESC_NO_PROXY" ]; then
      printf '    "noProxy": "%s",\n' "$ESC_NO_PROXY"
    fi
    if [ -n "$ESC_CA_CERT" ]; then
      printf '    "caCert": "%s",\n' "$ESC_CA_CERT"
    fi
    printf '    "tlsRejectUnauthorized": true\n'
    if [ -n "$ESC_VLLM" ]; then
      printf '  },\n'
      printf '  "providers": {\n'
      printf '    "vllm": {\n'
      printf '      "name": "vLLM Entreprise",\n'
      printf '      "package": "@ai-sdk/openai-compatible",\n'
      printf '      "settings": { "baseURL": "%s" },\n' "$ESC_VLLM"
      printf '      "models": { "%s": { "name": "%s" } }\n' "$ESC_MODEL" "$ESC_MODEL"
      printf '    }\n'
      printf '  },\n'
      printf '  "model": { "providerID": "vllm", "model": "%s" }\n' "$ESC_MODEL"
    else
      printf '  }\n'
    fi
    printf '}\n'
  } > "$TARGET_CONFIG"
  chmod 600 "$TARGET_CONFIG"
  echo "✔ Configuration générée : $TARGET_CONFIG"
else
  echo "ℹ Configuration existante conservée dans $CONFIG_DIR"
fi

case ":\${PATH}:" in
  *":$BIN_DIR:"*) ;;
  *)
    echo ""
    echo "⚠ Ajoutez $BIN_DIR à votre PATH :"
    echo "  export PATH=\\"$BIN_DIR:\\$PATH\\""
    ;;
esac

"$BIN_DIR/petricode" --version
`
}

function buildInstallPs1() {
  return `# Installateur hors-ligne PetriCode pour Windows (sans droits administrateur requis)
param(
  [string]$InstallDir = "$env:LOCALAPPDATA\\Programs\\petricode",
  [string]$ConfigDir = "",
  [string]$Proxy = "",
  [string]$NoProxy = ".local,.internal,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16",
  [string]$CaCert = "",
  [string]$VllmUrl = "",
  [string]$ModelId = "default",
  [switch]$System,
  [switch]$Online
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

if ($System) {
  $InstallDir = "$env:ProgramFiles\\petricode"
  if (-not $ConfigDir) { $ConfigDir = "$env:ProgramData\\petricode" }
} elseif (-not $ConfigDir) {
  if ($env:PETRICODE_CONFIG_DIR) { $ConfigDir = $env:PETRICODE_CONFIG_DIR }
  else { $ConfigDir = Join-Path $env:USERPROFILE ".config\\petricode" }
}

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null

Copy-Item (Join-Path $ScriptDir "bin\\petricode.exe") (Join-Path $InstallDir "petricode.exe") -Force
if (Test-Path (Join-Path $ScriptDir "bin\\rg.exe")) {
  Copy-Item (Join-Path $ScriptDir "bin\\rg.exe") (Join-Path $InstallDir "rg.exe") -Force
}
Copy-Item (Join-Path $ScriptDir "petricode.enterprise.jsonc") (Join-Path $ConfigDir "petricode.enterprise.example.jsonc") -Force

$TargetConfig = Join-Path $ConfigDir "petricode.json"
if (-not (Test-Path $TargetConfig)) {
  $cfg = @{
    network = @{
      offline = (-not $Online.IsPresent)
      tlsRejectUnauthorized = $true
    }
  }
  if ($Proxy) { $cfg.network.proxy = $Proxy }
  if ($NoProxy) { $cfg.network.noProxy = $NoProxy }
  if ($CaCert) { $cfg.network.caCert = $CaCert }
  if ($VllmUrl) {
    $cfg.providers = @{
      vllm = @{
        name = "vLLM Entreprise"
        package = "@ai-sdk/openai-compatible"
        settings = @{ baseURL = $VllmUrl }
        models = @{ $ModelId = @{ name = $ModelId } }
      }
    }
    $cfg.model = @{ providerID = "vllm"; model = $ModelId }
  }
  $cfg | ConvertTo-Json -Depth 8 | Set-Content -Path $TargetConfig -Encoding UTF8
  Write-Host "Configuration générée : $TargetConfig"
}

$CurrentUserPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($CurrentUserPath -notlike "*$InstallDir*") {
  [Environment]::SetEnvironmentVariable("Path", "$InstallDir;$CurrentUserPath", "User")
  Write-Host "PATH utilisateur mis à jour : ajoutez un redémarrage de terminal pour appliquer."
}

& (Join-Path $InstallDir "petricode.exe") --version
`
}

function buildOfflineReadme(target: string) {
  return `# Kit hors-ligne PetriCode (${target} — v${version})

Ce kit permet d'installer **PetriCode** sans aucun accès Internet, sans droits root, et avec prise en charge native du proxy d'entreprise et des certificats CA privés.

## 1. Installation rapide (Linux / macOS)

\`\`\`sh
./install.sh
\`\`\`

Avec proxy, CA d'entreprise et endpoint vLLM dès l'installation :

\`\`\`sh
./install.sh \\
  --proxy "http://proxy.corp.internal:8080" \\
  --no-proxy ".corp.internal,10.0.0.0/8" \\
  --ca-cert "/etc/ssl/certs/ca-entreprise.pem" \\
  --vllm "https://vllm.corp.internal:8000/v1" \\
  --model "qwen3-coder-32b"
\`\`\`

Installation système multi-utilisateurs (administrateur) : \`sudo ./install.sh --system\`

## 2. Installation rapide (Windows PowerShell)

\`\`\`powershell
.\\install.ps1 -Proxy "http://proxy.corp.internal:8080" -CaCert "C:\\certs\\ca-corp.pem" -VllmUrl "https://vllm.corp.internal:8000/v1"
\`\`\`

## 3. Configuration et diagnostic

- Exemple complet : \`petricode.enterprise.jsonc\`
- Vérifier les chemins actifs : \`petricode debug paths\`
- Vérifier le routage proxy / TLS / CA : \`petricode debug network https://vllm.corp.internal:8000/v1\`
`
}

async function packOfflineKit(bin: string, target: string, binary: string) {
  const isWindows = target.startsWith("windows-")
  const executable = `${binary}${isWindows ? ".exe" : ""}`
  const source = path.join(bin, executable)
  if (!(await Bun.file(source).exists())) {
    throw new Error(`Missing binary for offline kit: ${source}`)
  }

  const kitName = `${binary}-airgap-${target}-${version}`
  const kitDir = path.join(root, `kit-${target}`)
  await rm(kitDir, { recursive: true, force: true })
  await mkdir(path.join(kitDir, "bin"), { recursive: true })
  await copyFile(source, path.join(kitDir, "bin", executable))

  // Optionally include matching ripgrep if explicitly provided via PETRICODE_RG_BIN
  const customRg = process.env.PETRICODE_RG_BIN
  const platformSlug: Partial<Record<NodeJS.Platform, string>> = {
    linux: "linux",
    darwin: "darwin",
    win32: "windows",
  }
  const currentHostTarget = platformSlug[process.platform]
  if (customRg && existsSync(customRg) && currentHostTarget && target.startsWith(`${currentHostTarget}-${process.arch}`)) {
    const rgName = isWindows ? "rg.exe" : "rg"
    await copyFile(customRg, path.join(kitDir, "bin", rgName))
  }

  await Bun.write(path.join(kitDir, "install.sh"), buildInstallSh())
  await Bun.write(path.join(kitDir, "install.ps1"), buildInstallPs1())
  await Bun.write(path.join(kitDir, "petricode.enterprise.jsonc"), exampleConfigText)
  await Bun.write(path.join(kitDir, "README-OFFLINE.md"), buildOfflineReadme(target))

  if (process.platform !== "win32") {
    await chmod(path.join(kitDir, "bin", executable), 0o755)
    await chmod(path.join(kitDir, "install.sh"), 0o755)
    if (existsSync(path.join(kitDir, "bin", "rg"))) await chmod(path.join(kitDir, "bin", "rg"), 0o755)
  }

  const extension = isWindows ? "zip" : "tar.gz"
  const output = path.join(offlineDir, `${kitName}.${extension}`)
  await rm(output, { force: true })
  if (extension === "tar.gz") {
    await $`tar --mtime=@0 --owner=0 --group=0 --numeric-owner -czf ${output} -C ${path.dirname(kitDir)} --transform=${`s,^${path.basename(kitDir)},${kitName},`} ${path.basename(kitDir)}`
  } else {
    const wrapper = path.join(root, `kit-zip-${target}`)
    await rm(wrapper, { recursive: true, force: true })
    await mkdir(wrapper, { recursive: true })
    await $`mv ${kitDir} ${path.join(wrapper, kitName)}`
    await $`zip -X -r -q ${output} ${kitName}`.cwd(wrapper)
  }
  return output
}
