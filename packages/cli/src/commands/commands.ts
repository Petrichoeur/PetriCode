import { Argument, Flag, GlobalFlag } from "effect/cli"
import { Schema } from "effect"
import { CliFlag } from "../framework/flag"
import { Spec } from "../framework/spec"

export const PrintLogs = GlobalFlag.Setting("print-logs")({
  flag: Flag.Boolean("print-logs").pipe(
    Flag.withDescription("Print logs to stderr (server logs require --standalone)"),
    Flag.withDefault(false),
  ),
})

export const Standalone = GlobalFlag.Setting("standalone")({
  flag: Flag.Boolean("standalone").pipe(
    Flag.withDescription("Run with a private server instead of the background service"),
    Flag.withDefault(false),
  ),
})

export const Server = GlobalFlag.Setting("server")({
  flag: Flag.String("server").pipe(
    Flag.withDescription("Connect to a server URL instead of the background service"),
    Flag.optional,
  ),
})

const ServerFlags = [Standalone, Server] as const

declare const OPENCODE_CLI_NAME: string | undefined

const ServerParams = {
  standalone: Standalone.flag,
  server: Server.flag,
}

const PermissionParams = {
  auto: Flag.Boolean("auto").pipe(
    Flag.withDescription("Auto-approve permissions that are not explicitly denied"),
    Flag.withDefault(false),
  ),
  yolo: Flag.Boolean("yolo").pipe(Flag.withDefault(false), Flag.withHidden),
  dangerouslySkipPermissions: Flag.Boolean("dangerously-skip-permissions").pipe(
    Flag.withDefault(false),
    Flag.withHidden,
  ),
}

const LoginParams = {
  target: Argument.String("target").pipe(
    Argument.withDescription("Integration ID, name, or well-known provider URL"),
    Argument.optional,
  ),
  method: Flag.String("method").pipe(Flag.withDescription("Authentication method ID"), Flag.optional),
  answer: Flag.String("answer").pipe(
    Flag.withDescription("Provider form answer (key=value; repeat for multiple fields)"),
    Flag.atMost(100),
  ),
}

const Root = Spec.make(typeof OPENCODE_CLI_NAME === "string" ? OPENCODE_CLI_NAME : "petricode", {
  description: "Interface en ligne de commande PetriCode",
  params: {
    ...ServerParams,
    ...PermissionParams,
    directory: Argument.String("directory").pipe(
      Argument.withDescription("Répertoire où démarrer PetriCode"),
      Argument.optional,
    ),
    continue: Flag.Boolean("continue").pipe(
      Flag.withAlias("c"),
      Flag.withDescription("Reprendre la dernière session"),
      Flag.withDefault(false),
    ),
    session: Flag.String("session").pipe(
      Flag.withAlias("s"),
      Flag.withDescription("ID de session à reprendre ou créer"),
      Flag.optional,
    ),
    prompt: Flag.String("prompt").pipe(Flag.withDescription("Prompt initial"), Flag.optional),
  },
  commands: [
    Spec.make("uninstall", {
      description: "Désinstaller PetriCode en conservant sessions, configuration et état",
      params: {
        dryRun: Flag.Boolean("dry-run").pipe(
          Flag.withDescription("Afficher ce qui serait supprimé sans rien effacer"),
          Flag.withDefault(false),
        ),
        force: Flag.Boolean("force").pipe(
          Flag.withAlias("f"),
          Flag.withDescription("Ignorer les demandes de confirmation"),
          Flag.withDefault(false),
        ),
      },
    }),
    Spec.make("api", {
      description: "Envoyer une requête au serveur actif",
      globalFlags: ServerFlags,
      params: {
        request: Argument.String("operation | method path").pipe(
          Argument.withDescription("ID d'opération OpenAPI ou méthode HTTP suivie d'un chemin"),
          Argument.variadic({ min: 1, max: 2 }),
        ),
        data: Flag.String("data").pipe(Flag.withAlias("d"), Flag.withDescription("Corps de la requête"), Flag.optional),
        header: Flag.String("header").pipe(
          Flag.withAlias("H"),
          Flag.withDescription("En-tête HTTP au format nom:valeur"),
          Flag.atMost(100),
        ),
        param: Flag.KeyValuePair("param").pipe(Flag.withDescription("Paramètre de chemin ou de requête OpenAPI"), Flag.optional),
      },
    }),
    Spec.make("debug", {
      description: "Outils de débogage et de diagnostic",
      commands: [
        Spec.make("agents", { description: "Lister tous les agents", globalFlags: ServerFlags }),
        Spec.make("config", { description: "Lister les sources de configuration", globalFlags: ServerFlags }),
        Spec.make("heap-dump", {
          description: "Écrire un heap snapshot du serveur actif et afficher son chemin",
          globalFlags: [Server],
          params: {
            directory: Flag.String("directory").pipe(
              Flag.withDescription("Répertoire cible à la place du dossier de logs"),
              Flag.optional,
            ),
          },
        }),
        Spec.make("paths", {
          description: "Afficher les chemins globaux (data, config, cache, state)",
          params: {
            name: Argument.Literals("name", [
              "db",
              "home",
              "data",
              "config",
              "cache",
              "state",
              "tmp",
              "bin",
              "log",
              "repos",
            ]).pipe(
              Argument.withDescription(
                "Afficher un seul chemin : db, home, data, config, cache, state, tmp, bin, log, repos",
              ),
              Argument.optional,
            ),
          },
        }),
        Spec.make("network", {
          description: "Diagnostiquer la configuration proxy, NO_PROXY, certificats CA et mode hors-ligne",
          globalFlags: ServerFlags,
          params: {
            url: Argument.String("url").pipe(
              Argument.withDescription("URL cible optionnelle pour tester le routage proxy/direct (ex: https://vllm.interne:8000/v1)"),
              Argument.optional,
            ),
          },
        }),
      ],
    }),
    Spec.make("auth", {
      description: "Gérer les intégrations et identifiants",
      globalFlags: ServerFlags,
      commands: [
        Spec.make("list", {
          description: "Lister les intégrations et identifiants enregistrés",
          params: {
            format: Flag.Literals("format", ["default", "json"]).pipe(
              Flag.withDescription("Format de sortie"),
              Flag.withDefault("default"),
            ),
          },
        }),
        Spec.make("login", {
          description: "Connecter un fournisseur ou enregistrer une clé API",
          params: LoginParams,
        }),
        Spec.make("logout", {
          description: "Supprimer un identifiant enregistré",
          params: {
            target: Argument.String("target").pipe(
              Argument.withDescription("ID ou nom de l'intégration"),
              Argument.optional,
            ),
            credential: Argument.String("credential").pipe(
              Argument.withDescription("ID ou libellé de l'identifiant"),
              Argument.optional,
            ),
          },
        }),
        Spec.make("export", {
          description: "Exporter les identifiants stockés au format JSON",
          params: {
            target: Argument.String("target").pipe(
              Argument.withDescription("ID ou nom de l'intégration (toutes par défaut)"),
              Argument.optional,
            ),
          },
        }),
        Spec.make("import", {
          description: "Importer des identifiants exportés par auth export",
          params: {
            file: Argument.String("file").pipe(
              Argument.withDescription("Fichier JSON à importer (lit stdin si omis)"),
              Argument.optional,
            ),
          },
        }),
        Spec.make("switch", {
          description: "Changer le compte actif d'une intégration",
          params: {
            target: Argument.String("target").pipe(
              Argument.withDescription("ID ou nom de l'intégration"),
              Argument.optional,
            ),
            credential: Argument.String("credential").pipe(
              Argument.withDescription("ID ou libellé de l'identifiant"),
              Argument.optional,
            ),
          },
        }),
      ],
    }),
    Spec.make("login", {
      description: "Connect an integration (alias for auth login)",
      hidden: true,
      globalFlags: ServerFlags,
      params: LoginParams,
    }),
    Spec.make("mcp", {
      description: "Gérer les serveurs MCP (Model Context Protocol)",
      commands: [
        Spec.make("list", {
          description: "Lister les serveurs MCP configurés et leur état",
          globalFlags: ServerFlags,
        }),
        Spec.make("add", {
          description: "Ajouter un serveur MCP à la configuration",
          params: {
            name: Argument.String("name").pipe(Argument.withDescription("Nom du serveur MCP")),
            command: Argument.String("command").pipe(
              Argument.withDescription("Commande et arguments pour un serveur local, après --"),
              Argument.variadic({ min: 0 }),
            ),
            url: Flag.String("url").pipe(Flag.withDescription("URL d'un serveur MCP distant"), Flag.optional),
            header: Flag.KeyValuePair("header").pipe(
              Flag.withDescription("En-tête HTTP pour un serveur distant (nom=valeur)"),
              Flag.optional,
            ),
            env: Flag.KeyValuePair("env").pipe(
              Flag.withDescription("Variable d'environnement pour un serveur local (nom=valeur)"),
              Flag.optional,
            ),
            global: Flag.Boolean("global").pipe(
              Flag.withDescription("Écrire dans la configuration globale plutôt que celle du projet"),
              Flag.withDefault(false),
            ),
          },
        }),
        Spec.make("auth", {
          description: "Authentifier un serveur MCP distant via OAuth",
          globalFlags: ServerFlags,
          params: {
            name: Argument.String("name").pipe(Argument.withDescription("Nom du serveur MCP"), Argument.optional),
          },
        }),
        Spec.make("logout", {
          description: "Supprimer les identifiants OAuth stockés d'un serveur MCP",
          globalFlags: ServerFlags,
          params: { name: Argument.String("name").pipe(Argument.withDescription("Nom du serveur MCP")) },
        }),
      ],
    }),
    Spec.make("plugin", {
      description: "Gérer les plugins",
      commands: [
        Spec.make("list", {
          description: "Lister les plugins",
          globalFlags: ServerFlags,
          params: {
            builtin: Flag.Boolean("builtin").pipe(
              Flag.withDescription("Inclure les plugins serveur intégrés"),
              Flag.withDefault(false),
            ),
          },
        }),
        Spec.make("add", {
          description: "Installer un plugin et l'ajouter à la configuration globale",
          params: {
            package: Argument.String("package").pipe(Argument.withDescription("Paquet npm ou dépôt Git")),
          },
        }),
        Spec.make("check", {
          description: "Vérifier les mises à jour des plugins",
          globalFlags: ServerFlags,
          params: {
            target: Argument.String("target").pipe(
              Argument.withDescription("Cible de paquet configurée"),
              Argument.optional,
            ),
          },
        }),
        Spec.make("update", {
          description: "Mettre à jour les plugins",
          globalFlags: ServerFlags,
          params: {
            target: Argument.String("target").pipe(
              Argument.withDescription("Cible de paquet configurée ; omettre pour tout mettre à jour"),
              Argument.optional,
            ),
          },
        }),
        Spec.make("remove", {
          description: "Retirer un plugin de la configuration globale",
          params: {
            package: Argument.String("package").pipe(Argument.withDescription("Identifiant du paquet configuré")),
          },
        }),
      ],
    }),
    Spec.make("models", {
      description: "Lister tous les modèles disponibles",
      globalFlags: ServerFlags,
    }),
    Spec.make("stats", {
      description: "Afficher les statistiques d'utilisation",
      globalFlags: ServerFlags,
      params: {
        days: Flag.Int("days").pipe(
          Flag.withSchema(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
          Flag.withDescription("Show the last N days; 0 means today"),
          Flag.optional,
        ),
        year: Flag.Int("year").pipe(
          Flag.withSchema(Schema.Int.check(Schema.isBetween({ minimum: 1970, maximum: 9_999 }))),
          Flag.withDescription("Show a calendar year"),
          Flag.optional,
        ),
        all: Flag.Boolean("all").pipe(Flag.withDescription("Show lifetime statistics"), Flag.withDefault(false)),
        project: Flag.String("project").pipe(
          Flag.withDescription('Filter by project ID, or use "." for the current project'),
          Flag.optional,
        ),
        models: Flag.Boolean("models").pipe(Flag.withDescription("Show model usage"), Flag.withDefault(false)),
        tools: Flag.Boolean("tools").pipe(Flag.withDescription("Show tool reliability"), Flag.withDefault(false)),
        cost: Flag.Boolean("cost").pipe(Flag.withDescription("Show cost and token details"), Flag.withDefault(false)),
        full: Flag.Boolean("full").pipe(Flag.withDescription("Show every detailed section"), Flag.withDefault(false)),
        limit: Flag.Int("limit").pipe(
          Flag.withSchema(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
          Flag.withDescription("Number of rows in detailed sections"),
          Flag.withDefault(5),
        ),
        json: Flag.Boolean("json").pipe(Flag.withDescription("Output statistics as JSON"), Flag.withDefault(false)),
      },
    }),
    Spec.make("mini", {
      description: "Lancer l'interface interactive minimale",
      globalFlags: ServerFlags,
      params: {
        continue: Flag.Boolean("continue").pipe(
          Flag.withAlias("c"),
          Flag.withDescription("Reprendre la dernière session"),
          Flag.withDefault(false),
        ),
        session: Flag.String("session").pipe(
          Flag.withAlias("s"),
          Flag.withDescription("ID de session à reprendre ou créer"),
          Flag.optional,
        ),
        fork: Flag.Boolean("fork").pipe(
          Flag.withDescription("Dupliquer la session lors de la reprise"),
          Flag.withDefault(false),
        ),
        replay: Flag.Boolean("replay").pipe(
          Flag.withDescription("Restaurer l'historique à la reprise et au redimensionnement (--no-replay pour désactiver)"),
          Flag.optional,
        ),
        replayLimit: Flag.Int("replay-limit").pipe(
          Flag.withDescription("Limiter la restauration aux N derniers messages (défaut : 200)"),
          Flag.optional,
        ),
        model: Flag.String("model").pipe(
          Flag.withAlias("m"),
          Flag.withDescription("Modèle au format fournisseur/modèle"),
          Flag.optional,
        ),
        agent: Flag.String("agent").pipe(Flag.withDescription("Agent à utiliser"), Flag.optional),
        prompt: Flag.String("prompt").pipe(Flag.withDescription("Prompt initial"), Flag.optional),
        demo: Flag.Boolean("demo").pipe(Flag.withDefault(false), Flag.withHidden),
      },
    }),
    Spec.make("run", {
      description: "Exécuter PetriCode avec un message",
      globalFlags: ServerFlags,
      params: {
        message: Argument.String("message").pipe(
          Argument.withDescription("Message à envoyer"),
          Argument.variadic({ min: 0 }),
        ),
        continue: Flag.Boolean("continue").pipe(
          Flag.withAlias("c"),
          Flag.withDescription("Reprendre la dernière session"),
          Flag.withDefault(false),
        ),
        session: Flag.String("session").pipe(
          Flag.withAlias("s"),
          Flag.withDescription("ID de session à reprendre ou créer"),
          Flag.optional,
        ),
        fork: Flag.Boolean("fork").pipe(
          Flag.withDescription("Dupliquer la session avant de reprendre"),
          Flag.withDefault(false),
        ),
        worktree: CliFlag.optionalValue("worktree", "name").pipe(
          Flag.withAlias("w"),
          Flag.withDescription("Démarrer dans un nouveau worktree git (nom optionnel)"),
        ),
        model: Flag.String("model").pipe(
          Flag.withAlias("m"),
          Flag.withDescription("Modèle au format fournisseur/modèle#variante"),
          Flag.optional,
        ),
        agent: Flag.String("agent").pipe(Flag.withDescription("Agent à utiliser"), Flag.optional),
        format: Flag.Literals("format", ["default", "json"]).pipe(
          Flag.withDescription("Format de sortie"),
          Flag.withDefault("default"),
        ),
        file: Flag.String("file").pipe(
          Flag.withAlias("f"),
          Flag.withDescription("Fichier à joindre au message"),
          Flag.atMost(100),
        ),
        title: Flag.String("title").pipe(Flag.withDescription("Titre de la session"), Flag.optional),
        archived: Flag.Boolean("archived").pipe(
          Flag.withDescription(
            "Créer la session archivée pour ne pas encombrer la liste (utile en script/CI)",
          ),
          Flag.withDefault(false),
        ),
        thinking: Flag.Boolean("thinking").pipe(Flag.withDescription("Afficher les blocs de réflexion"), Flag.withDefault(false)),
        ...PermissionParams,
      },
    }),
    Spec.make("session", {
      description: "Gérer les sessions",
      globalFlags: ServerFlags,
      commands: [
        Spec.make("list", {
          description: "Lister les sessions principales du projet courant",
          params: {
            maxCount: Flag.Int("max-count").pipe(
              Flag.withAlias("n"),
              Flag.withSchema(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
              Flag.withDescription("Limiter aux N sessions les plus récentes (défaut : 100)"),
              Flag.optional,
            ),
            format: Flag.Literals("format", ["table", "json"]).pipe(
              Flag.withDescription("Format de sortie"),
              Flag.withDefault("table"),
            ),
          },
        }),
        Spec.make("delete", {
          description: "Supprimer une session et ses sous-sessions",
          params: {
            sessionID: Argument.String("sessionID").pipe(Argument.withDescription("ID de session à supprimer")),
          },
        }),
        Spec.make("export", {
          description: "Exporter les données d'une session en JSON",
          params: {
            session: Argument.String("session").pipe(
              Argument.withDescription("ID de session à exporter"),
              Argument.optional,
            ),
            sanitize: Flag.Boolean("sanitize").pipe(
              Flag.withDescription("Masquer les données sensibles"),
              Flag.withDefault(false),
            ),
          },
        }),
        Spec.make("import", {
          description: "Importer une session depuis un fichier JSON ou une URL",
          params: {
            file: Argument.String("file").pipe(Argument.withDescription("Fichier JSON ou URL à importer")),
            directory: Flag.String("directory").pipe(
              Flag.withDescription("Répertoire cible d'import"),
              Flag.optional,
            ),
          },
        }),
      ],
    }),
    Spec.make("service", {
      description: "Gérer le serveur d'arrière-plan",
      commands: [
        Spec.make("start", { description: "Démarrer le serveur d'arrière-plan" }),
        Spec.make("restart", { description: "Redémarrer le serveur d'arrière-plan" }),
        Spec.make("status", { description: "Afficher l'état du serveur d'arrière-plan" }),
        Spec.make("stop", { description: "Arrêter le serveur d'arrière-plan" }),
        Spec.make("get", {
          description: "Lire la configuration du service",
          params: {
            key: Argument.String("key").pipe(Argument.withDescription("Paramètre du service ou env"), Argument.optional),
            name: Argument.String("name").pipe(
              Argument.withDescription("Nom de la variable d'environnement"),
              Argument.optional,
            ),
          },
        }),
        Spec.make("set", {
          description: "Définir la configuration du service",
          params: {
            key: Argument.String("key").pipe(Argument.withDescription("Paramètre du service ou env")),
            value: Argument.String("value").pipe(
              Argument.withDescription("Valeur ou nom de variable d'environnement"),
            ),
            nestedValue: Argument.String("env-value").pipe(
              Argument.withDescription("Valeur de la variable d'environnement"),
              Argument.optional,
            ),
          },
        }),
        Spec.make("unset", {
          description: "Réinitialiser la configuration du service",
          params: {
            key: Argument.String("key").pipe(Argument.withDescription("Paramètre du service ou env")),
            name: Argument.String("name").pipe(
              Argument.withDescription("Nom de la variable d'environnement"),
              Argument.optional,
            ),
          },
        }),
      ],
    }),
    Spec.make("reload", {
      description: "Recharger la configuration",
      globalFlags: ServerFlags,
    }),
    Spec.make("trust", {
      description: "Approuver un répertoire projet (autorise plugins, MCP et permissions projet)",
      params: {
        directory: Argument.String("directory").pipe(
          Argument.withDescription("Répertoire projet (dossier courant par défaut)"),
          Argument.optional,
        ),
        list: Flag.Boolean("list").pipe(
          Flag.withDescription("Lister les répertoires approuvés"),
          Flag.withDefault(false),
        ),
      },
    }),
    Spec.make("untrust", {
      description: "Retirer l'approbation d'un répertoire projet",
      params: {
        directory: Argument.String("directory").pipe(
          Argument.withDescription("Répertoire projet (dossier courant par défaut)"),
          Argument.optional,
        ),
      },
    }),
    Spec.make("serve", {
      description: "Démarrer le serveur HTTP/API v2",
      params: {
        hostname: Flag.String("hostname").pipe(Flag.optional),
        port: Flag.Int("port").pipe(Flag.optional),
        cors: Flag.String("cors").pipe(
          Flag.withSchema(Schema.NonEmptyString),
          Flag.withDescription("Additional allowed CORS origin (repeat for multiple origins)"),
          Flag.atLeast(0),
        ),
        service: Flag.Boolean("service").pipe(Flag.withDefault(false)),
        stdio: Flag.Boolean("stdio").pipe(Flag.withDefault(false)),
      },
    }),
  ],
})

export const Commands = Root
