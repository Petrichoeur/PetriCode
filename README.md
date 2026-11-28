# PetriCode

> Fork local, minimaliste et sécurisé d'[OpenCode](https://github.com/anomalyco/opencode) (CLI + TUI) pensé pour des modèles auto-hébergés sur vLLM ou tout serveur d'inférence compatible OpenAI/Anthropic (URL + clé API), **sans télémétrie**, orienté **agents**, **skills** et **plugins**.

## Caractéristiques

- **CLI + TUI uniquement, local et sécurisé** : conserve l'usage principal d'OpenCode en TUI (code, shell, édition, recherche locale, **webfetch**, **automations**, agents/subagents, skills, plugins, MCP), sans app desktop/web, sans tunnels distants (`pair`/`machine`/Iroh), sans ACP ni outils cloud tiers (`websearch`, `image`/`video`, navigateur distant).
- **Aucun provider intégré (100 % piloté par votre config JSON)** : aucun provider cloud, aucune découverte réseau automatique en arrière-plan. PetriCode utilise uniquement les serveurs et modèles déclarés dans `petricode.json` (chaque provider utilise nativement `@opencode/ai/providers/openai-compatible` par défaut : vous n'avez besoin que de `baseURL`, `apiKey` et `models`).
- **Zéro télémétrie & zéro appels extérieurs non sollicités** :
  - Aucun export OTLP / télémétrie.
  - Aucun appel à `models.opencode.ai`, `opencode.ai/update`, `opencode.ai/console`, ni aux providers cloud.
  - Aucune vérification de mise à jour automatique en arrière-plan.
- **Isolation complète** :
  - Binaire : `petricode`
  - Configuration globale : `~/.config/petricode/petricode.json` (ou `.jsonc`)
  - Configuration projet : `petricode.json`, `petricode.jsonc`, `.petricode/`
  - Données / état / cache : `~/.local/share/petricode`, `~/.local/state/petricode`, `~/.cache/petricode`
  - Port service dédié (`49474` / `49475`) sans conflit avec OpenCode.
- **Agents, Subagents, Skills, Plugins & MCP** :
  - Agents / Subagents : `~/.config/petricode/agents/` et `.petricode/agents/`
  - Skills : `~/.config/petricode/skills/` et `.petricode/skills/` (`SKILL.md` ou `.md`)
  - Plugins : `~/.config/petricode/plugins/` et `.petricode/plugins/`, ou champ `"plugins"` dans `petricode.json`
  - Thèmes custom : `~/.config/petricode/themes/` et `.petricode/themes/`
- **Direction Artistique PetriCode** : thème par défaut `petricode` (obsidian cyber-slate & mode clair, **Petri** en Plasma Coral / **Code** en Cyber Mint, wordmark **PetriCode**). Les autres thèmes restent accessibles via `/themes`.

## Configuration multi-serveurs vLLM (`~/.config/petricode/petricode.json`)

PetriCode ne charge **aucun provider par défaut** : seuls les serveurs et modèles déclarés dans votre JSON existent. Chaque entrée utilise automatiquement le protocole OpenAI-compatible (pas besoin de spécifier `package` ou `npm`).

```json
{
  "model": "qwen-coder/Qwen/Qwen2.5-Coder-32B-Instruct",
  "providers": {
    "qwen-coder": {
      "name": "Qwen 2.5 Coder (vLLM)",
      "settings": {
        "baseURL": "https://qwen.mon-domaine.lan/v1",
        "apiKey": "sk-votre-cle-qwen"
      },
      "models": {
        "Qwen/Qwen2.5-Coder-32B-Instruct": {
          "name": "Qwen 2.5 Coder 32B",
          "limit": {
            "context": 65536,
            "output": 8192
          }
        }
      }
    },
    "deepseek-r1": {
      "name": "DeepSeek R1 (vLLM)",
      "settings": {
        "baseURL": "https://deepseek.mon-domaine.lan/v1",
        "apiKey": "{env:DEEPSEEK_VLLM_API_KEY}"
      },
      "models": {
        "deepseek-ai/DeepSeek-R1-Distill-Qwen-32B": {
          "name": "DeepSeek R1 32B"
        }
      }
    }
  }
}
```

## Installation locale via npm (0 dépendance tierce, 100 % hors-ligne)

PetriCode est conçu pour une utilisation **strictement locale** (rien n'est publié ni envoyé à l'extérieur). Le paquet `@petrichoeur/petricode` n'a **aucune dépendance tierce** (`dependencies: {}`) et embarque uniquement le binaire natif de la machine cible.

### Build + installation locale en une commande

```bash
bun install
bun run install:local
petricode --version
```

Par défaut sur Linux/macOS, `install:local` installe dans `~/.local` (`~/.local/bin/petricode`). Vous pouvez changer le préfixe avec `PETRICODE_NPM_PREFIX=/chemin`.

### Installation manuelle depuis les archives `.tgz` locales (ex. sur une autre machine / airgapped)

```bash
# Générer les archives .tgz dans dist/npm/ (ou build:npm:all pour Linux/macOS/Windows)
bun run build:npm

# Installer hors-ligne avec npm depuis les .tgz locaux :
npm install -g --offline --prefix ~/.local \
  ./dist/npm/petrichoeur-petricode-linux-x64-*.tgz \
  ./dist/npm/petrichoeur-petricode-0.*.tgz
```

## Développement

```bash
# Lancer en mode développement
bun run dev

# Compiler uniquement le binaire standalone (sans packaging npm)
bun run build
```

## Variables d'environnement

- `PETRICODE_CONFIG` : chemin explicite vers un fichier de config JSON/JSONC
- `PETRICODE_CONFIG_DIR` : surcharge de `~/.config/petricode`
- `PETRICODE_CONFIG_CONTENT` : JSON de config inline
- `PETRICODE_DB` : chemin personnalisé de la base SQLite
- `PETRICODE_FLAGS` : feature flags expérimentaux
- `PETRICODE_PASSWORD` : mot de passe pour le serveur local
