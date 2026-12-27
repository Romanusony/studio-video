# Suivi de Versant

## État de la livraison 1.0.0

- Dépôt d’origine [Romanusony/studio-video](https://github.com/Romanusony/studio-video), branche main. Aucun changement de visibilité, aucune publication de release.
- Proposition 1 validée. Références de l’identité dans assets. Palette dominante #101C24, #203440, #68E5CC, #EFF6F5. Police Manrope locale.
- Version Windows x64, installateur NSIS dans release après construction. Raccourcis Bureau et menu Démarrer. Le programme conserve les données hors du répertoire d’installation. L’installateur est non signé.
- Le stockage JSON dans SQLite utilise des identifiants persistants pour la bibliothèque, les projets et les tâches. Aucun serveur requis. La vérification facultative des versions utilise exclusivement l’API du dépôt public et les empreintes des fichiers publiés.
- La CI Windows s’exécute sur main et les demandes de fusion. Vérifier [le dernier résultat](https://github.com/Romanusony/studio-video/actions/workflows/windows.yml) et distinguer l’artefact CI du fichier compilé localement.

## Carte du projet

| Fichier | Responsabilité |
| --- | --- |
| src/main.ts et preload.ts | Processus Electron, IPC, dialogues, protocole multimédia, confirmations |
| src/library.ts et shared.ts | Données, validation, recherche, file de tâches, copies et restauration |
| src/media.ts et analysis.ts | FFprobe, FFmpeg, traitement en flux, exports |
| src/ui.tsx, gallery.tsx, client.tsx, work.tsx, ui.css | Écrans, lecteur, styles, montage et paramètres |
| src/updates.ts | Contrôle d’une release stable et de son SHA-256 |
| scripts | Préparation des binaires, compilation et génération des icônes |
| tests | Contrôles sur médias synthétiques et scénario Electron |

## Contrôles locaux

Les commandes de reprise figurent dans README.md. Les tests de moteur couvrent six conteneurs en entrée, le GPS et les métadonnées synthétiques, les miniatures et la conversion WebM, les coupes, les aplats noirs et blancs, les mouvements, les doublons, la pause et la reprise, une vidéo invalide, les filtres, les copies avec conflits, le changement de chemin, les sauvegardes, les exports MP4 et CSV et la comparaison de versions.

Le scénario Electron pilote une vraie fenêtre avec un profil temporaire. Il désactive le réseau du contexte Chromium et remplace les sélecteurs natifs par des chemins de test. Il couvre la lecture, les favoris, la recherche, la correction de score, la création et le renommage du projet, le point d’entrée, le rendu MP4, la copie puis son annulation, les thèmes et l’affichage compact. Les empreintes des fichiers synthétiques sont contrôlées.

## Limites et suite

- Vérifier sur des échantillons DJI HEVC réels fournis avec autorisation et sur des volumes amovibles physiques. Aucun média utilisateur utilisé. Le test de déconnexion utilise un fichier renommé.
- Évaluer sur de longues sessions 4K, des machines peu puissantes et des bibliothèques de grande taille. L’accélération vidéo dépend des pilotes. Le score reste une aide au tri.
- La file reprend par fichier. Les dossiers sont regroupés à partir des informations accessibles. Le rangement ne déplace ni ne supprime les originaux.
- L’IA facultative et les échanges de montage sont étudiés dans ETUDE.md. Aucun modèle et aucune intégration propriétaire dans cette version.
- Le cycle de mise à jour par release réelle reste à valider après autorisation de publication. Ne pas publier de release ni intégrer de secret. Avant diffusion publique, vérifier la fourniture des sources tierces correspondantes et la signature éventuelle.

## Dernier correctif de lecture

Le lecteur suit maintenant l’identité du fichier en plus de la position du plan. La lecture attend la disponibilité des métadonnées après un changement de source. Le scénario Electron importe aussi le rendu vidéo, réordonne les deux plans par glisser-déposer et vérifie que la prévisualisation se termine. Un contrôle complémentaire avec un MP4 et un MOV synthétiques a vérifié la persistance du catalogue, des mesures, du projet et du thème au redémarrage.
