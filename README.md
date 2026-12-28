# Versant

![Symbole de Versant](assets/icone.png)

Versant est une vidéothèque locale pour Windows x64, en français. Elle aide à repérer les plans intéressants dans des vidéos de drone, de sport et de voyage, puis à préparer un montage simple. La lecture et les traitements fonctionnent sans compte, sans clé et sans service distant.

## Installer et démarrer

Exécuter l’installateur fourni `Versant-1.0.1-x64.exe`. Le programme comprend Electron, FFmpeg et FFprobe. L’installation par utilisateur crée des raccourcis dans le menu Démarrer et sur le Bureau. Le fichier ne porte pas de signature Authenticode. Comparer son SHA-256 à celui fourni avec la livraison avant installation. Aucune publication GitHub Releases n’est requise pour le démarrage.

1. **Importer** ouvre le choix de fichiers ou de dossiers. Il est aussi possible de déposer des fichiers, un dossier ou la racine d’un lecteur local. Une carte SD doit avoir une lettre Windows. Les liens de dossiers ne sont pas suivis pendant la recherche.
2. **Tâches** affiche les traitements, les erreurs, la suspension, l’annulation et la reprise. La file conserve les fichiers découverts. Après une interruption, le fichier actif reprend depuis son début. Relancer la sélection si l’exploration du répertoire elle-même a été interrompue.
3. **Bibliothèque** propose les listes et vignettes, la recherche, les critères combinés et le regroupement par date et catégorie. Ouvrir une vidéo pour la lire, la noter, modifier ses étiquettes et l’affecter à des collections. Créer d’abord une collection dans la barre latérale. Si le codec ne passe pas dans le lecteur, demander la conversion locale WebM.
4. **Analyse et tri** affiche les plans virtuels et le détail des mesures. Dans **Classement des plans**, choisir la catégorie puis activer **Recommandés** pour isoler la sélection. **Critères de tri** ajuste les pondérations, la note minimale et la part retenue sans relire la vidéo.
5. **Projets** assemble des références aux vidéos. Ajouter une vidéo ou un passage, saisir les points en secondes ou utiliser « Ici » pendant la lecture. Enregistrer le plan, déplacer les vignettes à la souris ou avec les flèches puis prévisualiser. La prévisualisation peut marquer une courte pause entre deux fichiers.
6. **Exporter** produit un MP4 H.264, audio AAC stéréo, 30 images/s en 720p, 1080p ou 4K. L’export sans réencodage s’applique à un seul extrait avec codecs compatibles MP4. Le départ dépend d’une image clé. Pour une coupe précise, choisir le réencodage. Le CSV français contient les chemins locaux, données GPS disponibles et points de coupe. Le conserver privé.
7. **Rangement** propose des copies. Une règle comme `{année}/{date}/{catégorie}/{appareil}/{projet}/{nom}` détermine les sous-dossiers et le nom sans extension. Contrôler les chemins avant confirmation. Un conflit entraîne une numérotation ou un refus si le fichier apparaît entretemps. Le SHA-256 de la source est comparé au catalogue puis à la copie. L’original reste en place. L’annulation, sur confirmation individuelle, place uniquement une copie vérifiée non indexée dans la Corbeille si le support le permet.
8. **Paramètres** permet de sauvegarder et restaurer le catalogue en JSON, de choisir un cache et de limiter les tâches simultanées. Les réglages de connexion et le cache de la machine cible sont préservés à la restauration. Le changement de cache copie les aperçus et laisse les précédents en place.

Raccourcis disponibles : `Ctrl+I` pour importer, `Ctrl+K` pour chercher, `Ctrl+N` pour créer un projet, `Échap` pour fermer un panneau.

## Sélection des prises

Par défaut, Versant garde les 30 % de plans les mieux notés de chaque catégorie et écarte les notes inférieures à 75/100. Le nombre de places est arrondi au plan supérieur. Par exemple, sur 15 plans de drone, cinq peuvent être recommandés. À note égale, le plan le plus long passe en premier. Les fichiers hors ligne et copies identiques ne gonflent pas la sélection. Les notes corrigées manuellement qui atteignent le seuil sont prioritaires et peuvent dépasser ce nombre de places. Régler la part à 100 % pour sélectionner uniquement selon la note minimale.

Au premier lancement sur un catalogue 1.0.0, Versant crée une copie SQLite locale dans le dossier utilisateur de l’application. Dans **Analyse et tri**, choisir une vidéo, puis **Actualiser les analyses** pour appliquer le nouveau détecteur aux anciennes mesures de sa catégorie. Cette action laisse de côté les fichiers déconnectés et les analyses corrigées manuellement. La réimportation avec analyse automatique actualise aussi les anciennes mesures des fichiers concernés. **Réanalyser** peut remplacer les corrections d’une vidéo après confirmation. Les projets existants conservent leurs points de montage.

## Données et limites

- La base SQLite et le cache par défaut se trouvent dans le dossier utilisateur de Versant sous `%APPDATA%`. Sauvegarder séparément les originaux. Le JSON contient les projets, collections, métadonnées et analyses, sans les vidéos, les fichiers de cache, la file de travail ni l’historique des copies. La restauration conserve une sauvegarde de sécurité locale.
- Les fichiers déconnectés restent référencés. Vérifier les disques depuis les paramètres. Si la lettre a changé, ouvrir la fiche et retrouver le fichier par son empreinte. Les chemins réseau UNC ne sont pas pris en charge.
- La date de modification sert de repli quand la prise de vue est inconnue. Les informations GPS et caméra dépendent des balises lisibles par FFprobe. Un nom DJI ou GoPro ne constitue qu’un indice. Le regroupement des sorties s’appuie sur la date et la catégorie, pas sur une identification automatique des lieux.
- Le détecteur recherche les ruptures à 12 images/s sur la luminance en 160 × 90 pixels. Il compare la structure de l’image avant et après le changement et vérifie que celui-ci persiste. Les mesures de netteté, stabilité et exposition sont prises à 4 images/s. Le calcul traite le flux FFmpeg localement. Les plans très courts, les fondus et les mouvements rapides peuvent encore tromper le détecteur. Les notes mesurent la qualité technique et ne préjugent pas de l’intérêt du sujet.
- Pour une piste vidéo démarrant à zéro dont la durée est connue, les nouveaux plans s’arrêtent à la fin de la piste si elle précède la fin du conteneur. Le lecteur et le catalogue peuvent afficher une durée plus longue, par exemple si des sous-titres se prolongent après la dernière image.
- Les aperçus sont mis en cache et l’analyse fonctionne sans modèle d’IA. Voir [étude technique](ETUDE.md). La vérification GitHub est facultative, désactivée initialement. Elle ne transmet aucun fichier vidéo ni donnée du catalogue.
- Une mise à jour requiert une version GitHub stable plus récente sur ce dépôt avec un installateur nommé `Versant-X.Y.Z-x64.exe` et une empreinte SHA-256 fournie par GitHub. Le téléchargement est vérifié puis lancé après confirmation. Le dossier des données utilisateur reste séparé. La vérification de l’empreinte ne remplace pas une signature d’éditeur.

## Compiler sur Windows x64

Installer Node.js 24 récent ou 26 et Git. Dans PowerShell, exécuter les commandes suivantes à la racine du dépôt.

```powershell
npm.cmd ci
npm.cmd run lint
npm.cmd test
npm.cmd run e2e
npm.cmd run pack
```

La préparation en ligne récupère les distributions figées et contrôle l’archive FFmpeg. Le résultat est dans `release`. Pour ouvrir la version de travail utiliser `npm.cmd start`. La CI [Windows](.github/workflows/windows.yml) teste également l’installation silencieuse et le lancement. Elle conserve un artefact de build sans créer de release.

## Composants tiers

Le programme est gratuit d’utilisation. Les notices Electron, React, Lucide, Manrope, Zod et autres composants figurent dans les paramètres et le dossier d’installation. Les exécutables indépendants FFmpeg et FFprobe proviennent de [Gyan](https://www.gyan.dev/ffmpeg/builds/). Leur licence GPL et les références de sources figurent dans `resources/media`. Voir les [informations de licence FFmpeg](https://www.ffmpeg.org/legal.html). Avant une redistribution publique du binaire, réunir les sources correspondantes de la construction et de ses dépendances et contrôler les conditions de diffusion applicables.
