# PetriCode

> Fork local, minimaliste et sécurisé d'[OpenCode](https://github.com/anomalyco/opencode) (CLI + TUI en français) pensé pour les modèles auto-hébergés sur **vLLM** ou tout serveur compatible OpenAI/Anthropic, **sans télémétrie** et **prêt pour les environnements d'entreprise / air-gapped**.

---

## Caractéristiques

- **Aucun runtime requis en entreprise** : le binaire final `petricode` est un exécutable natif autonome (**ni `bun`, ni Node.js ne sont nécessaires** sur les postes utilisateurs).
- **Zéro télémétrie & zéro téléchargement caché** :
  - Aucun export OTLP, aucune connexion à `opencode.ai` ou `models.opencode.ai`, aucune vérification de mise à jour.
  - Aucun téléchargement silencieux depuis GitHub au lancement (ni `ripgrep`, ni grammaires `tree-sitter`, ni réinstallation `npm` dans `postinstall`).
- **Proxy d'entreprise, `NO_PROXY` CIDR & certificats CA privés intégrés** :
  - Configurable via **fichier JSON/JSONC** (`network.*`, y compris au niveau système `/etc/petricode/`) **ou via variables d'environnement** (`HTTPS_PROXY`, `HTTP_PROXY`, `NO_PROXY`, `NODE_EXTRA_CA_CERTS`, `PETRICODE_CA_CERT`, etc.).
- **Direction Artistique PetriCode** : thème *Graphite & Cobalt* (sombre et clair), interface traduite en français, **agents**, **subagents** (avec filtrage des skills autorisés par agent), **skills**, **plugins**, **MCP**, **webfetch** et **automations**.
- **Isolation complète** :
  - Binaire : `petricode`
  - Configuration système (admin) : `/etc/petricode/petricode.json[c]` (Linux), `/Library/Application Support/petricode/` (macOS), `%ProgramData%\petricode\` (Windows)
  - Configuration utilisateur : `~/.config/petricode/petricode.json[c]`
  - Configuration projet : `petricode.json[c]`, `.petricode/`
  - Données / état / cache : `~/.local/share/petricode`, `~/.local/state/petricode`, `~/.cache/petricode`

---

## 1. Déploiement Air-Gapped & Entreprise (sans Bun, sans Internet, sans root)

Deux formats prêts à transférer sont générés dans `dist/` lors de la compilation sur votre poste de build :

### Option A — Kit autonome `petricode-airgap-*.tar.gz` / `.zip` *(recommandé, 0 dépendance)*

Idéal sur serveur ou poste verrouillé : ne nécessite **ni Bun, ni Node.js, ni npm, ni droits `root`**.

```sh
# 1. Extraire le kit transféré sur la machine isolée
tar -xzf petricode-airgap-linux-x64-*.tar.gz
cd petricode-airgap-linux-x64-*

# 2. Installer pour l'utilisateur courant dans ~/.local/bin (sans root)
./install.sh

# Ou installer avec le proxy, le certificat CA et le serveur vLLM dès le départ :
./install.sh \
  --proxy "http://proxy.entreprise.interne:8080" \
  --no-proxy ".entreprise.interne,10.0.0.0/8,172.16.0.0/12" \
  --ca-cert "/etc/ssl/certs/ca-entreprise.pem" \
  --vllm "https://vllm.entreprise.interne:8000/v1" \
  --model "Qwen/Qwen2.5-Coder-32B-Instruct"
```

- Pour une installation **système multi-utilisateurs** (`/usr/local/bin` + `/etc/petricode`) : `sudo ./install.sh --system`
- Sous **Windows** (PowerShell, sans droits admin) : `.\install.ps1 -Proxy "..." -CaCert "C:\certs\ca.pem" -VllmUrl "https://vllm:8000/v1"`
- Si votre environnement ne dispose pas de `ripgrep` (`rg`) dans le `PATH`, installez le paquet OS `ripgrep`, copiez le binaire `rg` dans `~/.local/bin/rg` (à côté de `petricode`), ou exportez `PETRICODE_RIPGREP_PATH=/chemin/vers/rg`.

### Option B — Paquet npm autonome en un seul `.tgz` *(compatible `ignore-scripts`)*

Si votre entreprise distribue ses outils via Artifactory / Nexus / `npm` avec blocage des scripts `postinstall` (`ignore-scripts = true`) :

```sh
# Aucune dépendance externe, aucun script postinstall requis :
npm install -g --offline --ignore-scripts --prefix ~/.local \
  ./petrichoeur-petricode-offline-linux-x64-*.tgz
```

---

## 2. Configuration Proxy, CA d'entreprise & Mode Air-Gapped

Voir aussi le modèle annoté [examples/petricode.enterprise.jsonc](./examples/petricode.enterprise.jsonc).

### A. Via fichier de configuration (`~/.config/petricode/petricode.json` ou `/etc/petricode/petricode.json`)

```jsonc
{
  "network": {
    // Bloque les installations npm externes et les téléchargements d'assets distants
    "offline": true,

    // Proxy HTTP/HTTPS d'entreprise (ou `false` pour forcer le mode direct)
    "proxy": "http://proxy.entreprise.interne:8080",

    // Domaines et plages CIDR IPv4 qui ne passent PAS par le proxy
    // (127.0.0.1, localhost et ::1 sont toujours exemptés automatiquement)
    "noProxy": [
      ".entreprise.interne",
      "10.0.0.0/8",
      "172.16.0.0/12",
      "192.168.0.0/16"
    ],

    // Certificat racine / intermédiaire CA interne (ajouté aux certificats système)
    "caCert": "/etc/ssl/certs/ca-entreprise.pem",

    // Laisser à `true` en production (mettre `false` uniquement pour un lab auto-signé)
    "tlsRejectUnauthorized": true
  },

  "model": {
    "providerID": "vllm-interne",
    "modelID": "Qwen/Qwen2.5-Coder-32B-Instruct"
  },

  "providers": {
    "vllm-interne": {
      "name": "vLLM Entreprise",
      "settings": {
        "baseURL": "https://vllm.entreprise.interne:8000/v1",
        "apiKey": "{env:VLLM_API_KEY}"
      },
      "models": {
        "Qwen/Qwen2.5-Coder-32B-Instruct": {
          "name": "Qwen 2.5 Coder 32B",
          "limit": { "context": 65536, "output": 8192 }
        }
      }
    }
  }
}
```

### B. Via variables d'environnement standard ou dédiées

Si votre système injecte déjà l'environnement proxy/CA (Docker, systemd, profil poste de travail), aucune modification du JSON n'est nécessaire :

- **Proxy** : `PETRICODE_PROXY`, `PETRICODE_HTTPS_PROXY`, `PETRICODE_HTTP_PROXY`, ou les variables standard `HTTPS_PROXY`, `HTTP_PROXY`, `ALL_PROXY` (majuscules ou minuscules)
- **Exceptions de proxy** : `PETRICODE_NO_PROXY` ou `NO_PROXY` / `no_proxy` (noms d'hôtes, suffixes `.domaine`, jokers `*.domaine`, et plages IPv4 CIDR comme `10.0.0.0/8`)
- **Certificat CA interne (PEM)** : `PETRICODE_CA_CERT`, `NODE_EXTRA_CA_CERTS`, ou `SSL_CERT_FILE`
- **Mode hors-ligne strict** : `PETRICODE_OFFLINE=1`
- **Certificat auto-signé (PoC uniquement)** : `PETRICODE_TLS_INSECURE=1`

### C. Surcharges pour espaces restreints (ex. `/tmp` monté `noexec` ou `$HOME` verrouillé)

- `PETRICODE_SYSTEM_CONFIG_DIR` : surcharge de `/etc/petricode`
- `PETRICODE_CONFIG_DIR` : surcharge de `~/.config/petricode`
- `PETRICODE_CONFIG` : fichier JSON/JSONC explicite
- `PETRICODE_HOME`, `PETRICODE_DATA_DIR`, `PETRICODE_STATE_DIR`, `PETRICODE_CACHE_DIR`, `PETRICODE_TMP_DIR`, `PETRICODE_BIN_DIR` : redirection complète des répertoires de travail
- `PETRICODE_DB` : chemin personnalisé de la base SQLite
- `PETRICODE_RIPGREP_PATH` : chemin explicite vers le binaire `rg`
- `PETRICODE_PARSERS_DIR` : dossier local optionnel de parseurs Tree-sitter (`.wasm` + `.highlights.scm`)

### D. Vérifier en 1 seconde sur la machine cible

```sh
petricode debug paths
petricode debug network https://vllm.entreprise.interne:8000/v1
```

---

## 3. Compilation depuis les sources *(poste de build / CI uniquement)*

Les développeurs ou la CI utilisent Bun uniquement pour compiler le projet et générer les paquets distribuables (les postes finaux n'ont ensuite besoin d'aucun outil de build) :

```sh
bun install

# Générer les paquets hors-ligne dans dist/offline/ et dist/npm/ (machine courante)
bun run build:npm

# Ou compiler pour toutes les architectures (Linux x64/arm64, macOS, Windows) :
bun run build:npm:all

# Installer localement sur la machine de développement :
bun run install:local
```

> Astuce : si vous souhaitez embarquer le binaire `rg` de votre machine de build dans le kit `dist/offline/`, passez `PETRICODE_RG_BIN=$(which rg) bun run pack:npm`.
