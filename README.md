# PassageRéel

Votre bus est-il vraiment à l'heure ?

PassageRéel garde la mémoire de la façon dont les bus et les trams roulent vraiment en France. Chaque jour, il compare les données temps réel publiées par les réseaux à leurs horaires, pour dire comment une ligne a roulé sur le dernier mois et sur l'année.

Le projet commence : il sait sonder le flux d'un réseau et collecter les flux des réseaux suivis.

## Sonder un réseau

Avant de collecter quoi que ce soit, la sonde vérifie qu'on peut se fier au flux temps réel d'un réseau : combien de courses du flux se retrouvent dans les horaires, combien de courses prévues ont des données, quels champs le flux remplit, quand les arrêts déjà desservis en disparaissent, et quelle taille il fait.

Il faut Python 3.12 ou plus récent.

Windows :

    python -m venv .venv
    .venv\Scripts\python -m pip install -e .
    .venv\Scripts\python -m passagereel.probe --hours 3

Linux et macOS :

    python3 -m venv .venv
    .venv/bin/python -m pip install -e .
    .venv/bin/python -m passagereel.probe --hours 3

Par défaut, la sonde lit le réseau ilévia (Lille) toutes les 30 secondes ; `--network tbm` ou `--network zou-express` choisit un autre réseau suivi. Le rapport s'écrit dans `probe-out/<réseau>/report.json` au fil de l'eau ; Ctrl+C arrête la sonde et écrit le rapport final.

Pour un réseau qui n'est pas dans la liste : `--schedule <adresse du GTFS> --feed <adresse du GTFS-RT>`.

## Collecter

Le collecteur lit le flux de chaque réseau suivi toutes les 30 secondes, sans s'arrêter, et garde ce qu'il dit dans `data/live.sqlite`. Les horaires de chaque réseau sont téléchargés une fois par jour, et chaque version est gardée dans `data/<réseau>/schedules/` : une journée se relit toujours avec les horaires qui étaient en vigueur.

    .venv/bin/python -m passagereel.collect --data data

`--network ilevia` limite la collecte à un réseau ; `--verbose` note chaque lecture du flux.

## Réseaux suivis

| Réseau | Licence | Source |
|--------|---------|--------|
| ilévia (Lille) | Licence Ouverte 2.0 | [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/ilevia-localisation-des-arrets-bus-metro-et-tram-gtfs) |
| TBM (Bordeaux) | Licence Ouverte 1.0 | [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/offres-de-services-bus-tram-et-scolaire-au-format-gtfs-netex-gtfs-rt-siri-lite) |
| ZOU! Express (Région Sud) | Licence Ouverte 2.0 | [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/lignes-des-reseaux-transport-zou-provence-alpes-cote-d-azur-express-3-3) |

## Développer

    pip install -e ".[dev]"
    ruff check .
    ruff format --check .
    mypy
    pytest
