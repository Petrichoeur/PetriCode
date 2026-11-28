import { createMemo, createSignal } from "solid-js"
import { useConfig, useNewDesigns } from "../config"
import { useThemes } from "../context/theme"
import { useDialog, type DialogContext } from "../ui/dialog"
import { DialogSelect, DialogSelectChoice } from "../ui/dialog-select"
import { useToast } from "../ui/toast"
import { DialogThemeList } from "./dialog-theme-list"

type Setting = {
  title: string
  category: string
  path: string[]
  /** Shown below the list while the setting is selected, under the "new-designs" experiment. */
  description: string
  default: unknown
  values?: readonly unknown[]
  labels?: readonly string[]
  step?: number
  min?: number
  max?: number
  format?: (value: unknown) => string
  keywords?: readonly string[]
  /** Under the "new-designs" experiment, enter opens this picker instead of cycling. ←/→ still cycle. */
  open?: (dialog: DialogContext) => void
}

export const settings: Setting[] = [
  {
    title: "Thème",
    category: "Apparence",
    path: ["theme", "name"],
    description: "Thème de couleurs utilisé dans l'interface",
    default: "petricode",
    keywords: ["couleurs", "thème"],
    open: (dialog) =>
      dialog.replace(() => (
        <DialogThemeList onClose={() => dialog.replace(() => <DialogConfig current="theme.name" />)} />
      )),
  },
  {
    title: "Mode d'affichage",
    category: "Apparence",
    path: ["theme", "mode"],
    description: "Mode sombre ou clair, ou suivi du système",
    default: "system",
    values: ["system", "dark", "light"],
    labels: ["système", "sombre", "clair"],
    keywords: ["sombre", "clair", "système"],
  },
  {
    title: "Animations",
    category: "Apparence",
    path: ["animations"],
    description: "Animer les indicateurs et transitions",
    default: false,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["animations", "effets"],
  },
  {
    title: "Barre latérale",
    category: "Session",
    path: ["session", "sidebar"],
    description: "Afficher la barre latérale quand l'espace le permet",
    default: "auto",
    values: ["hide", "auto"],
    labels: ["masquée", "auto"],
    keywords: ["panneau latéral"],
  },
  {
    title: "Barre de défilement",
    category: "Session",
    path: ["session", "scrollbar"],
    description: "Afficher la barre de défilement à côté de la discussion",
    default: false,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["scroll", "défilement"],
  },
  {
    title: "Défilement à l'envoi",
    category: "Session",
    path: ["session", "submit_scroll"],
    description: "Aller au dernier message après l'envoi d'une requête",
    default: "bottom",
    values: ["bottom", "keep"],
    labels: ["aller au dernier", "garder la position"],
    keywords: ["envoi", "scroll", "position"],
  },
  {
    title: "Réflexion",
    category: "Session",
    path: ["session", "thinking"],
    description: "Afficher le raisonnement du modèle dans la discussion",
    default: "hide",
    values: ["hide", "show"],
    labels: ["masquée", "affichée"],
    keywords: ["raisonnement", "thinking"],
  },
  {
    title: "Markdown",
    category: "Session",
    path: ["session", "markdown"],
    description: "Afficher le Markdown mis en forme ou en texte brut",
    default: "rendered",
    values: ["source", "rendered"],
    labels: ["source", "mis en forme"],
    keywords: ["syntaxe", "rendu"],
  },
  {
    title: "Regroupement des outils",
    category: "Session",
    path: ["session", "grouping"],
    description: "Regrouper les lectures et recherches consécutives",
    default: "auto",
    values: ["none", "auto"],
    labels: ["aucun", "auto"],
    keywords: ["outils", "lectures", "recherches"],
  },
  {
    title: "Verbosité",
    category: "Session",
    path: ["session", "verbosity"],
    description: "Niveau de détail des appels d'outils affichés",
    default: "low",
    values: ["low", "medium", "high"],
    labels: ["faible", "moyen", "élevé"],
    keywords: ["détail", "activité"],
  },
  {
    title: "Images dans le fil",
    category: "Session",
    path: ["session", "image_preview"],
    description: "Afficher les images dans le fil de discussion",
    default: false,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["images", "pièces jointes"],
  },
  {
    title: "TPS",
    category: "Session",
    path: ["session", "tps"],
    description: "Afficher les tokens par seconde pour les réponses",
    default: true,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["tokens par seconde", "débit"],
  },
  {
    title: "Répertoire des nouvelles sessions",
    category: "Session",
    path: ["session", "new_location"],
    description: "Répertoire utilisé à la création d'une session",
    default: "launch",
    values: ["launch", "inherit"],
    labels: ["répertoire de lancement", "session active"],
    keywords: ["répertoire", "dossier"],
  },
  {
    title: "Permissions",
    category: "Session",
    path: ["session", "permissions"],
    description: "Demander confirmation ou accepter automatiquement",
    default: "prompt",
    values: ["prompt", "autoaccept"],
    labels: ["demander", "auto-accepter"],
    keywords: ["approuver", "permissions"],
  },
  {
    title: "Mode",
    category: "Onglets",
    path: ["tabs", "mode"],
    description: "Ouvrir les sessions dans des onglets",
    default: "auto",
    values: ["off", "on", "auto"],
    labels: ["désactivé", "activé", "auto"],
  },
  {
    title: "Portée",
    category: "Onglets",
    path: ["tabs", "scope"],
    description: "Onglets par répertoire ou partagés globalement",
    default: "cwd",
    values: ["cwd", "global"],
    labels: ["répertoire courant", "global"],
  },
  {
    title: "Disposition",
    category: "Onglets",
    path: ["tabs", "layout"],
    description: "Afficher les onglets en haut ou sur le côté",
    default: "horizontal",
    values: ["horizontal", "vertical"],
    labels: ["horizontal", "vertical"],
    keywords: ["barre", "orientation"],
  },
  {
    title: "Indicateurs",
    category: "Onglets",
    path: ["tabs", "indicators"],
    description: "Afficher les icônes d'état ou toujours les numéros",
    default: "status",
    values: ["status", "numbers"],
    labels: ["icônes d'état", "toujours numéros"],
    keywords: ["numéros", "état"],
  },
  {
    title: "Affichage",
    category: "Diffs",
    path: ["diffs", "view"],
    description: "Diffs côte à côte ou sur une colonne",
    default: "auto",
    values: ["auto", "split", "unified"],
    labels: ["auto", "côte à côte", "unifié"],
    keywords: ["diff"],
  },
  {
    title: "Retour à la ligne",
    category: "Diffs",
    path: ["diffs", "wrap"],
    description: "Couper les lignes longues dans les diffs",
    default: "word",
    values: ["none", "word"],
    labels: ["aucun", "mot"],
    keywords: ["wrap", "lignes"],
  },
  {
    title: "Arborescence",
    category: "Diffs",
    path: ["diffs", "tree"],
    description: "Afficher la liste des fichiers à côté des diffs",
    default: true,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["fichiers"],
  },
  {
    title: "Patch unique",
    category: "Diffs",
    path: ["diffs", "single"],
    description: "Afficher un seul fichier à la fois dans les diffs",
    default: false,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["fichier"],
  },
  {
    title: "Vitesse de défilement",
    category: "Saisie",
    path: ["scroll", "speed"],
    description: "Amplitude de chaque pas de défilement",
    default: 3,
    step: 0.25,
    min: 0.25,
    max: 10,
    format: (value) => Number(value).toFixed(2),
    keywords: ["scroll"],
  },
  {
    title: "Accélération",
    category: "Saisie",
    path: ["scroll", "acceleration"],
    description: "Accélérer le défilement lorsque vous scrollez vite",
    default: false,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["accélération"],
  },
  {
    title: "Souris",
    category: "Saisie",
    path: ["mouse"],
    description: "Activer les interactions à la souris",
    default: true,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["souris"],
  },
  {
    title: "Contexte éditeur",
    category: "Saisie",
    path: ["prompt", "editor"],
    description: "Ajouter la sélection de votre éditeur aux requêtes",
    default: true,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["contexte", "éditeur"],
  },
  {
    title: "Collages longs",
    category: "Saisie",
    path: ["prompt", "paste"],
    description: "Résumer ou afficher en entier les longs textes collés",
    default: "compact",
    values: ["compact", "full"],
    labels: ["compact", "complet"],
    keywords: ["presse-papiers", "collage"],
  },
  {
    title: "Aperçu des images",
    category: "Saisie",
    path: ["prompt", "image_preview"],
    description: "Prévisualiser les images jointes dans la zone de saisie",
    default: false,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["images", "pièces jointes"],
  },
  {
    title: "Délai touche leader",
    category: "Saisie",
    path: ["leader", "timeout"],
    description: "Délai d'attente après la touche leader",
    default: 2000,
    step: 250,
    min: 250,
    max: 10000,
    format: (value) => `${value} ms`,
    keywords: ["leader", "raccourci"],
  },
  {
    title: "Notifications",
    category: "Alertes",
    path: ["attention", "notifications"],
    description: "Notifier quand une session requiert votre attention",
    default: false,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["notifications", "alertes"],
  },
  {
    title: "Sons",
    category: "Alertes",
    path: ["attention", "sound"],
    description: "Jouer un son quand une session requiert votre attention",
    default: false,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["audio", "sons"],
  },
  {
    title: "Volume",
    category: "Alertes",
    path: ["attention", "volume"],
    description: "Volume des sons d'alerte",
    default: 0.4,
    step: 0.1,
    min: 0,
    max: 1,
    format: (value) => `${Math.round(Number(value) * 100)}%`,
    keywords: ["volume", "audio"],
  },
  {
    title: "Nouveautés",
    category: "Alertes",
    path: ["highlights"],
    description: "Afficher les nouveautés après une mise à jour",
    default: true,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["notes de version"],
  },
  {
    title: "Titre de fenêtre",
    category: "Terminal",
    path: ["terminal", "title"],
    description: "Afficher la session courante dans le titre du terminal",
    default: true,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["titre", "fenêtre"],
  },
  {
    title: "Copie à la sélection",
    category: "Terminal",
    path: ["terminal", "copy"],
    description: "Copier automatiquement lors de la sélection de texte",
    default: process.platform === "win32" ? "manual" : "select",
    values: ["manual", "select"],
    labels: ["manuel", "à la sélection"],
    keywords: ["sélection", "presse-papiers"],
  },
  {
    title: "Outils développeur",
    category: "Débogage",
    path: ["debug", "devtools"],
    description: "Afficher la barre d'outils de débogage",
    default: false,
    values: [false, true],
    labels: ["désactivé", "activé"],
    keywords: ["debug", "devtools"],
  },
]

export function settingID(setting: Setting) {
  return setting.path.join(".")
}

export function DialogConfig(props: { current?: string }) {
  const config = useConfig()
  const newDesigns = useNewDesigns()
  const dialog = useDialog()
  const toast = useToast()
  const themes = useThemes()
  const current = Math.max(
    0,
    settings.findIndex((setting) => settingID(setting) === props.current),
  )
  const [selected, setSelected] = createSignal(current)
  const [saving, setSaving] = createSignal(false)

  const value = (setting: Setting) => {
    const current = setting.path.reduce<unknown>((result, key) => {
      if (!result || typeof result !== "object") return undefined
      return (result as Record<string, unknown>)[key]
    }, config.data)
    // The theme context resolves aliases and missing themes, so it names what is actually shown.
    if (setting.path.join(".") === "theme.name") return themes.selected
    return current ?? setting.default
  }
  const values = (setting: Setting) =>
    setting.path.join(".") === "theme.name"
      ? Object.keys(themes.all()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
      : setting.values
  const display = (setting: Setting) => {
    const current = value(setting)
    if (setting.format) return setting.format(current)
    const index = setting.values?.indexOf(current)
    return index === undefined || index < 0 ? String(current) : (setting.labels?.[index] ?? String(current))
  }
  const options = createMemo(() =>
    settings.map((setting, index) => ({
      title: setting.title,
      category: setting.category,
      searchText: setting.keywords?.join(" "),
      footer: newDesigns() ? (
        <DialogSelectChoice value={display(setting)} active={selected() === index} open={setting.open !== undefined} />
      ) : (
        display(setting)
      ),
      footerOverhang: newDesigns() ? 2 : undefined,
      detail: newDesigns() ? setting.description : undefined,
      value: index,
    })),
  )

  async function change(direction: number, index = selected()) {
    if (saving()) return
    const setting = settings[index]
    const current = value(setting)
    const choices = values(setting)
    const next = choices
      ? choices[(choices.indexOf(current) + direction + choices.length) % choices.length]
      : Math.min(setting.max!, Math.max(setting.min!, Number(current) + direction * setting.step!))
    if (next === current) return
    setSaving(true)
    await config
      .update((draft) => {
        const parent = setting.path.slice(0, -1).reduce<Record<string, unknown>>((result, key) => {
          if (!result[key] || typeof result[key] !== "object") result[key] = {}
          return result[key] as Record<string, unknown>
        }, draft)
        parent[setting.path.at(-1)!] = next
      })
      .catch(toast.error)
      .finally(() => setSaving(false))
  }

  return (
    <DialogSelect
      title="Paramètres"
      searchInTitle
      titlePlaceholder="Rechercher un paramètre"
      options={options()}
      // Under new designs the opening setting is focused without the current-item marker; changing a value keeps the
      // selection where it is.
      current={newDesigns() ? undefined : current}
      focusTarget={newDesigns() ? current : undefined}
      preserveSelection={newDesigns()}
      filterThreshold={0.7}
      onMove={(option) => setSelected(option.value)}
      onSelect={(option) => {
        const open = settings[option.value].open
        if (newDesigns() && open) return open(dialog)
        void change(1, option.value)
      }}
      footerHints={newDesigns() ? [] : [{ title: "modifier", label: "←/→" }]}
      bindings={[
        {
          bind: "left",
          title: "Valeur précédente",
          group: "Paramètres",
          run: () => void change(-1),
        },
        {
          bind: "right",
          title: "Valeur suivante",
          group: "Paramètres",
          run: () => void change(1),
        },
      ]}
    />
  )
}
