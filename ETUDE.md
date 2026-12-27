# Reconnaissance facultative et échange de montage

## Reconnaissance hors ligne

Une extension pourrait associer une image de chaque séquence à des catégories comme paysage, vélo ou présence humaine. [CLIP](https://github.com/openai/CLIP) décrit le rapprochement entre texte et image. [ONNX Runtime pour Node](https://onnxruntime.ai/docs/get-started/with-javascript/node.html) offre une piste d’exécution locale. Les poids d’un modèle précis exigent une vérification de licence, de taille et de performances distincte de celle du moteur.

Proposition pour une expérimentation ultérieure : pré-calculer les représentations des catégories, traiter une image à la fois sur CPU dans un processus séparé et enregistrer les résultats comme suggestions modifiables. Une suggestion « vélo » ne permet pas de déduire « BMX ». Ne faire aucune identification de personne. Mesurer les faux positifs sur un corpus de test autorisé et permettre le refus de toute catégorie. Aucun poids de modèle ni téléchargement de modèle n’est activé dans cette version.

## Échanges

[OpenTimelineIO](https://opentimelineio.readthedocs.io/en/latest/tutorials/otio-file-format-specification.html) décrit des références de médias, des plages temporelles et des pistes. Un export devrait conserver les cadences rationnelles et faire l’objet d’un aller-retour sur chaque logiciel cible, notamment avec chemins Windows Unicode, sources à cadence variable, clips muets et points de coupe. Aucun logiciel cible n’a été imposé et aucun aller-retour n’a été validé. La version 1.0.0 fournit le CSV et les exports MP4 et ne revendique pas de compatibilité XML, EDL ou OTIO.
