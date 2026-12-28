# Suivi de Versant

## Mise à jour 1.0.1

- Le moteur compare la luminance à 12 images/s et recherche une rupture persistante dans la structure de l’image, distincte du mouvement voisin. Les mesures de qualité à 4 images/s utilisent une courbe de netteté progressive et une pénalité d’exposition révisée. Les bornes des plans tiennent compte de la durée du flux vidéo si celui-ci commence à zéro.
- Les recommandations utilisent un seuil absolu et une part par catégorie réglable, initialement de 30 %. Le tableau de bord, les badges, le filtre du classement et l’ajout au projet partagent le même calcul. Les corrections manuelles sont prioritaires.
- La migration crée un instantané SQLite avant la mise à jour d’un catalogue existant. Les anciennes analyses peuvent être actualisées par catégorie. Les fichiers hors ligne et les analyses corrigées restent à l’écart de cette actualisation. Les anciennes sauvegardes JSON restent lisibles.
- Sous Windows, le lint, les 14 tests automatisés, le scénario Electron, la compilation de l’installateur x64 et le scénario sur le programme installé ont réussi. Les tests couvrent notamment les flashes, un panoramique, les changements d’exposition, les coupes franches, les égalités, les copies, le changement de critères et la migration d’un ancien catalogue.
- Un contrôle local autorisé des prises DJI H.264 de l’essai précédent a confirmé la disparition de la fausse coupure et une sélection plus restreinte. Les notes et l’ordre affiché ont été vérifiés indépendamment. Un nouvel import isolé a aussi permis de tester la lecture en portrait et paysage, l’ajout des plans recommandés à un projet et la réimportation sans doublons. Les empreintes SHA-256 et les dates de modification des originaux sont restées identiques. Les autres entrées du catalogue et les réglages existants ont été préservés.
- Les transitions très brèves, les fondus et les mouvements rapides restent à surveiller. Les médias privés et les résultats détaillés restent hors du dépôt. Voir les [notes de version](VERSION-1.0.1.md).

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

### Contrôle complémentaire sur vidéos DJI H.264

Sur l’installation Windows 1.0.0, un essai local autorisé en profil isolé a couvert des MP4 4K et Full HD, en paysage et en portrait. L’import par fichiers, les vignettes, les aperçus, le démarrage de la lecture avec rotation, la catégorie Drone et les filtres ont été vérifiés. Une seconde importation par dossier puis un redémarrage ont conservé les identifiants et les mesures sans doublons. Les notes et le classement affichés concordent avec le calcul pondéré. Le changement de seuil a actualisé les recommandations sans relancer l’analyse.

Sur cet échantillon, le seuil par défaut recommande tous les plans. Une variation rapide de luminosité a probablement entraîné une fausse coupure à quatre images par seconde. La comparaison à la cadence d’origine et le détecteur de changements de scène de FFmpeg ne confirment pas cette coupure. La durée du conteneur peut aussi dépasser celle de la piste vidéo de près d’une seconde. Une interruption pendant la création d’un aperçu a laissé un fichier temporaire vide dans le cache de test. L’import a repris au lancement suivant.

Les mesures du profil habituel et du profil isolé concordent sur tout le lot. La comparaison avant et après essai confirme la conservation des empreintes SHA-256, tailles, identifiants de fichiers et dates de modification des originaux. Les contrôles automatisés du dépôt utilisent toujours des médias synthétiques. Les données de cet essai réel restent hors du dépôt.

## Limites et suite

- Vérifier sur des échantillons DJI HEVC réels fournis avec autorisation et sur des volumes amovibles physiques. Le test de déconnexion utilise un fichier synthétique renommé.
- Évaluer sur de longues sessions 4K, des machines peu puissantes et des bibliothèques de grande taille. L’accélération vidéo dépend des pilotes. Le score reste une aide au tri.
- La file reprend par fichier. Les dossiers sont regroupés à partir des informations accessibles. Le rangement ne déplace ni ne supprime les originaux.
- L’IA facultative et les échanges de montage sont étudiés dans ETUDE.md. Aucun modèle et aucune intégration propriétaire dans cette version.
- Le cycle de mise à jour par release réelle reste à valider après autorisation de publication. Ne pas publier de release ni intégrer de secret. Avant diffusion publique, vérifier la fourniture des sources tierces correspondantes et la signature éventuelle.

## Dernier correctif de lecture

Le lecteur suit maintenant l’identité du fichier en plus de la position du plan. La lecture attend la disponibilité des métadonnées après un changement de source. Le scénario Electron importe aussi le rendu vidéo, réordonne les deux plans par glisser-déposer et vérifie que la prévisualisation se termine. Un contrôle complémentaire avec un MP4 et un MOV synthétiques a vérifié la persistance du catalogue, des mesures, du projet et du thème au redémarrage.
