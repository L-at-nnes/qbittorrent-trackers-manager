# qBittorrent Trackers Manager

[English version](README.md)

Outil de gestion des trackers en mode bulk pour qBittorrent WebUI.

Le projet ajoute un panneau sombre et propre pour cibler des torrents par catégorie, tag ou présence d’un tracker, puis exécuter des actions en masse.

## Fonctionnalités

- Ciblage bulk par une ou plusieurs catégories.
- Ciblage bulk par un ou plusieurs tags.
- Filtre sur tracker (`tracker contains`) pour traiter un tracker sur l’ensemble des torrents.
- Actions bulk:
  - Ajouter des trackers
  - Supprimer des trackers
  - Remplacer des trackers
- Mode **Dry run** pour prévisualiser les actions sans modifier l’API.
- Panneau de logs avec statut et erreurs.

## Pourquoi un userscript

qBittorrent WebUI ne propose pas de marketplace de plugins native comme un navigateur.

Un userscript est une solution simple et efficace pour enrichir l’interface existante sans fork de qBittorrent.

## Prérequis

- qBittorrent avec WebUI activé.
- Un navigateur avec gestionnaire de userscripts:
  - Tampermonkey
  - Violentmonkey
  - Greasemonkey

## Installation

1. Installez un gestionnaire de userscripts dans votre navigateur.
2. Ouvrez le fichier:
   - `qbt-trackers-manager.user.js`
3. Créez un nouveau userscript dans l’extension et collez le contenu du fichier.
4. Enregistrez et activez le script.
5. Ouvrez qBittorrent WebUI et connectez-vous.

## Utilisation

1. Ouvrez qBittorrent WebUI.
2. Cliquez sur **Trackers Manager** (bouton flottant en bas à droite).
3. Sélectionnez une ou plusieurs catégories et/ou tags.
4. Optionnel: renseignez `Filter torrents by tracker contains` pour cibler un tracker sur l’ensemble des torrents.
5. Remplissez les listes:
   - **Old list**: trackers à supprimer / remplacer depuis
   - **New list**: trackers à ajouter / remplacer vers
6. Gardez **Dry run** activé pour un premier passage.
7. Cliquez sur **Add**, **Remove** ou **Replace**.
8. Vérifiez les logs et le nombre de torrents ciblés.
9. Désactivez dry-run lorsque le résultat vous convient, puis relancez l’action.

## Notes

- Pour remove/replace, la correspondance fonctionne par URL exacte ou par sous-chaîne (`contains`).
- Certaines opérations API qBittorrent se font torrent par torrent (notamment remove), donc les gros volumes prennent plus de temps.
- Le cache local est réinitialisé après une action réussie.

## Sécurité

- Commencez par des sélections réduites (catégories/tags).
- Lancez toujours un dry-run avant action réelle.
- Conservez une liste de trackers valides pour un rollback rapide.

## Compatibilité

- Testé sur des versions récentes de qBittorrent WebUI.
- Le script inclut un mode de secours pour l’ajout selon les variantes API `hash` / `hashes`.

## Structure du projet

- `qbt-trackers-manager.user.js`: script principal.
- `README.md`: documentation anglaise.
- `README_fr.md`: documentation française.

## Idées d’évolution

- Presets de listes de trackers.
- Mode filtre regex include/exclude.
- Export de l’historique des opérations.
