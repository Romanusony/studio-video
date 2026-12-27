# Consignes de reprise

- Travailler uniquement dans le dépôt Romanusony/studio-video. Conserver les modifications présentes, la branche et la visibilité. Ne pas publier de release sans autorisation.
- Conserver la direction Versant, Manrope, les deux thèmes, les éléments vectoriels de assets et une interface entièrement française.
- Conserver les originaux en lecture seule. Jamais de télémétrie, de vidéo, de base réelle, de secret, de chemin personnel ou de fichier de sauvegarde dans Git. Les tests doivent créer des médias synthétiques dans un répertoire temporaire.
- Maintenir les accès fichiers côté principal, l’isolation du rendu, la validation des paramètres, les confirmations et la vérification des copies. Prévoir une migration et une sauvegarde avant toute évolution de format.
- Exécuter npm.cmd run lint, npm.cmd test, npm.cmd run e2e et npm.cmd run pack sous Windows. Vérifier le binaire installé dans un profil de test. Conserver les artefacts et captures hors Git.
- Actualiser SUIVI.md et les notes de version avec les tests réellement effectués et les limites observées.
