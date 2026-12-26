# PassageRéel

Votre bus est-il vraiment à l'heure ?

PassageRéel garde la mémoire de la façon dont les bus et les trams roulent vraiment en France. Chaque jour, il compare les données temps réel publiées par les réseaux à leurs horaires, pour dire comment une ligne a roulé sur le dernier mois et sur l'année.

Le Worker `passagereel-zou` relève le flux ZOU! Express chaque minute et conserve les réponses gzip pendant 36 heures dans D1. La page d’accueil interroge [la collecte](https://passagereel-zou.bronykashop-account.workers.dev/api/zou) toutes les minutes quand elle est visible. Le Worker ne renvoie que l’heure de vérification, celle du dernier succès et le nombre de tentatives et de succès sur les 60 dernières minutes. Après cinq minutes sans succès, la page signale une interruption. Une réponse enregistrée ne garantit pas que son contenu soit exploitable.

Les chiffres par ligne demandent un traitement distinct. Pour rejouer une exportation SQLite avec les horaires de la période, lancer `python -m passagereel.replay export.sqlite horaires.zip donnees-zou` dans un dossier de travail où `donnees-zou` n’existe pas encore. Le calcul nocturne et la publication des journées terminées restent séparés de la collecte. Aucun jeton Cloudflare ne doit être intégré au site.

## Publier ZOU! Express depuis D1

Dans Settings → Secrets and variables → Actions, enregistrer le secret
`CLOUDFLARE_API_TOKEN` (D1 Read uniquement), puis la variable
`CLOUDFLARE_ACCOUNT_ID`. L’identifiant de la base vient de
`deploy/worker/wrangler.toml`. Sans cette variable, la publication habituelle
reste en place. Ne jamais placer le jeton dans le code ou dans Vite.

Sur main, lancer **zou** puis, après succès, **pages** pour un premier essai.
Ensuite, **zou** lit chaque jour à 04:23 UTC les minutes terminées du tampon
de 36 heures. **pages** reprend à 06:17 UTC le dernier rapport réussi.
Si le calcul échoue, vérifier les journaux et relancer **zou** avant la rotation
du tampon. Une relance remplace la même journée, sans doubler les passages.
Un jour perdu ne peut pas être reconstitué sans une copie des relevés.

Le jour de service de la veille (Europe/Paris) doit être terminé depuis une
heure. Les lectures fraîches doivent couvrir au moins 80 % des passages
prévus et il faut au moins une mesure. Cette couverture décrit la collecte,
pas le nombre de véhicules suivis. Une prévision seule, une heure répétée
à plusieurs arrêts de la même course ou un passage hors des lectures
rapprochées ne compte pas comme mesure. Le site conserve son minimum de
20 mesures pour afficher un pourcentage.

Le premier calcul utilise le GTFS disponible au lancement si celui de la
veille manque. Vérifier la période en cas de changement de service.
Les exécutions suivantes réutilisent le GTFS sauvegardé la veille.
Les artefacts Actions du dépôt public contiennent les journées Parquet
et les deux derniers horaires (`zou-history`, 30 jours), ainsi que les JSON
(`zou-site`, 14 jours). Chaque succès reprend les journées antérieures.
Conserver une sauvegarde indépendante pour les interruptions prolongées.
Le SQLite brut reste sur le runner. Seuls les JSON rejoignent le site.
Les autres réseaux de la branche `figures` sont conservés.

Depuis la racine, avec les mêmes variables d’environnement pour la première commande :

    python -m passagereel.d1 data/export.sqlite
    python -m passagereel.zou_site generate data/export.sqlite data/history
    python -m passagereel.zou_site install data/history/site site/public/data

Pour rejouer une date précise avec son GTFS :

    python -m passagereel.zou data/export.sqlite horaires.zip data/history --day 2026-12-21

Pour revenir à la publication antérieure, retirer la variable du compte
et relancer **pages**. Le Worker continue à collecter les relevés.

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

Par défaut, la sonde lit le réseau ilévia (Lille) toutes les 30 secondes ; `--network tbm` ou `--network zou-express` choisit un autre réseau suivi, lu à son propre rythme, et `--interval` impose un autre nombre de secondes. Le rapport s'écrit dans `probe-out/<réseau>/report.json` au fil de l'eau ; Ctrl+C arrête la sonde et écrit le rapport final.

Pour un réseau qui n'est pas dans la liste : `--schedule <adresse du GTFS> --feed <adresse du GTFS-RT>`.

## Collecter

Le collecteur lit le flux de chaque réseau suivi toutes les 30 secondes (60 pour ZOU! Express, dont le flux ne change qu'une fois par minute), sans s'arrêter, et garde ce qu'il dit dans `data/live.sqlite`. Les horaires de chaque réseau sont téléchargés une fois par jour, et chaque version est gardée dans `data/<réseau>/schedules/` : une journée se relit toujours avec les horaires qui étaient en vigueur. Si le serveur du réseau ne livre pas le fichier, ou le livre trop lentement (plus de cinq minutes), les horaires sont pris dans la dernière copie qu'en garde transport.data.gouv.fr. Certains flux rattachent une course au jour d'avant en donnant les heures du jour même : quand une heure du flux tombe à plus de douze heures de l'horaire du jour indiqué, la course passe au jour d'avant ou d'après si elle y circule et que ses heures y correspondent, sinon elle est écartée.

    .venv/bin/python -m passagereel.collect --data data

`--network ilevia` limite la collecte à un réseau ; `--interval 30` impose le même rythme à tous ; `--verbose` note chaque lecture du flux.

## Fermer les journées

Une fois par nuit, `passagereel.days` écrit chaque journée terminée dans un fichier Parquet, `data/days/<réseau>/<année>/<date>.parquet`. Il contient une ligne par arrêt prévu : l'heure prévue, l'heure donnée par le flux, le retard et un statut parmi `measured` (heure donnée), `echo` (le flux n'a fait que répéter les horaires : toutes les heures données pour la course tombaient pile sur l'horaire prévu, à la seconde près), `canceled` (course supprimée), `skipped` (arrêt non desservi), `no_data` (course connue du flux, sans heure pour cet arrêt), `unseen` (course absente du flux) et `not_watched` (le collecteur ne lisait pas le flux à ce moment). L'heure du flux est comparée à l'heure prévue du même type, une arrivée à une arrivée, un départ à un départ : certains flux ne donnent que les départs. Une prévision ne compte comme mesure que si le flux l'a donnée au plus deux minutes avant l'heure qu'elle annonce : un arrêt qui sort du flux bien avant son heure ne dit rien du passage réel. Une course `echo` n'est pas une course à l'heure : certains flux envoient l'horaire théorique des courses qu'ils ne suivent pas, et les compter à l'heure ferait paraître un réseau d'autant meilleur qu'il en sait moins. Le fichier garde aussi les deux heures retenues par le collecteur, la dernière prévision avant l'arrêt et la première heure donnée une fois l'arrêt passé, avec le type de chacune (arrivée ou départ) : si la méthode change, l'historique se recalcule. Les lignes de la journée quittent alors `live.sqlite`, et ce que le flux en dit encore ensuite est ignoré.

    .venv/bin/python -m passagereel.days --data data

## Résumer

`passagereel.summary` lit toutes les journées fermées d'un réseau et écrit ce que le site affichera, dans `data/site/<réseau>/` : `network.json` avec chaque ligne, puis un fichier par ligne avec chaque sens, chaque arrêt, chaque type de jour (semaine, samedi, dimanche et jours fériés) et chaque heure, sur les 30 derniers jours et depuis le début de la collecte. Ce ne sont que des comptes : passages prévus, mesurés, à l'heure (pas plus d'une minute d'avance ni plus de cinq minutes de retard), en avance, en retard, supprimés, sans données (dont les courses `echo`). Un arrêt prévu pendant que le collecteur ne lisait pas le flux n'entre dans aucun compte.

À côté, `stops.json` dit où se trouve chaque arrêt (d'après `stops.txt` de l'horaire) et quelles lignes s'y arrêtent, dans quel sens, chaque sens portant le nom de son terminus. C'est ce qui permet au site de trouver les arrêts proches d'une adresse sans rien demander à un serveur. Un arrêt sans position fiable (absente, illisible, hors des bornes ou à 0, 0) n'y figure pas : il est compté dans `unplaced` plutôt que placé au hasard. Chaque ligne garde sa couleur et celle de son texte quand `routes.txt` les donne en six chiffres hexadécimaux ; sinon le site la dessine avec sa propre couleur plutôt qu'avec le blanc que prévoit GTFS par défaut. Enfin `data/site/networks.json` liste les réseaux qui ont des chiffres, avec la ville ou la région sous laquelle on les connaît.

    .venv/bin/python -m passagereel.summary --data data

Chaque nuit, `passagereel.nightly` fait les deux à la suite : il ferme les journées terminées, puis récrit les chiffres.

    .venv/bin/python -m passagereel.nightly --data data

## Installer sur un serveur

Pour un serveur Linux avec systemd, git et Python 3.12 ou plus récent (Ubuntu 24.04, Debian 13). Le collecteur tourne sans fin ; la fermeture des journées passe chaque matin à 5 h 30, heure de Paris, puis envoie les chiffres sur la branche `figures` du dépôt. Les données vont dans `/var/lib/passagereel`.

    sudo useradd --system --create-home --home-dir /var/lib/passagereel passagereel
    sudo git clone https://github.com/maksim-miliutin/passagereel.git /opt/passagereel
    sudo python3 -m venv /opt/passagereel/.venv
    sudo /opt/passagereel/.venv/bin/pip install /opt/passagereel
    sudo cp /opt/passagereel/deploy/passagereel-* /etc/systemd/system/
    sudo systemctl daemon-reload
    sudo systemctl enable --now passagereel-collect.service passagereel-nightly.timer

Pour l'envoi des chiffres, le serveur a sa propre clé, qui ne peut écrire que dans ce dépôt :

    sudo -u passagereel mkdir -m 700 -p /var/lib/passagereel/.ssh
    sudo -u passagereel ssh-keygen -t ed25519 -N "" -C passagereel-figures -f /var/lib/passagereel/.ssh/figures
    sudo cat /var/lib/passagereel/.ssh/figures.pub

La clé publique s'ajoute dans GitHub, Settings > Deploy keys, avec « Allow write access ».

Suivre le collecteur : `journalctl -u passagereel-collect -f`. Mettre à jour :

    sudo git -C /opt/passagereel pull
    sudo /opt/passagereel/.venv/bin/pip install /opt/passagereel
    sudo systemctl restart passagereel-collect.service

## Réseaux suivis

| Réseau | Licence | Source |
|--------|---------|--------|
| ilévia (Lille) | Licence Ouverte 2.0 | [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/ilevia-localisation-des-arrets-bus-metro-et-tram-gtfs) |
| TBM (Bordeaux) | Licence Ouverte 1.0 | [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/offres-de-services-bus-tram-et-scolaire-au-format-gtfs-netex-gtfs-rt-siri-lite) |
| ZOU! Express (Région Sud) | Licence Ouverte 2.0 | [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/lignes-des-reseaux-transport-zou-provence-alpes-cote-d-azur-express-3-3) |

## Site

Le site est dans `site/` : TypeScript, React et Vite, publié tel quel, sans serveur. Il lit les chiffres de `data/<réseau>/`, que la publication copie depuis la branche `figures` avec `deploy/fetch-figures.sh` : seuls les fichiers JSON sont gardés, et tant que la branche n'existe pas, le site part sans chiffres. Si la branche existe mais ne peut pas être lue, la publication s'arrête plutôt que de remplacer le site par un site vide. Pour l'essayer avec des chiffres locaux, copier `data/site/` vers `site/public/data/`.

Le parcours tient en cinq adresses de page, toutes après le `#`, donc jamais envoyées au serveur :

| Adresse | Page |
| --- | --- |
| `#` | Suivre la collecte ZOU! Express et choisir un réseau parmi ceux qui ont des chiffres (`networks.json`). |
| `#ilevia` | Où habitez-vous : se localiser, ou chercher une adresse ou un arrêt. |
| `#ilevia/autour/50.63692,3.06349` | Les lignes autour d'un point, chacune à son arrêt le plus proche, avec sa part de passages à l'heure sur 30 jours. |
| `#ilevia/ligne/C3?sens=1&arret=…` | Une ligne dans un sens : la part à l'heure à un arrêt ou sur toute la ligne, dix passages dessinés, l'heure par heure, chaque arrêt sur le plan de la ligne. |
| `#methode` | Comment on compte, avec les mêmes seuils que `src/passagereel/method.py` (un test vérifie qu'ils ne divergent pas). |

Les couleurs et les dessins sont ceux des autres sites du même auteur, ScanJustif et Plafond : bleu marine pour ce qui agit, bleu ciel pour les fonds, encre sur papier bleuté, et des icônes coloriées comme des panneaux de transport : un seul trait bleu marine arrondi sur une grille de 24, le bleu ciel pour le corps des choses, le blanc pour le verre et le papier, le jaune pour ce qui s'allume ou donne l'heure (la fenêtre de la maison, la girouette du bus, l'écart entre deux aiguilles). Le vert, l'orange et le gris ne veulent jamais dire autre chose que « à l'heure », « en retard » et « en avance ». La marque est un P tracé comme une ligne sur un plan de réseau, un arrêt à chaque bout, et le point jaune est le bus, là où il passe vraiment, sur une tuile bleu marine. Le bus, lui, est dessiné de profil partout : en haut de l'accueil, dans l'icône et dans les dix passages, deux rangées de cinq bus aux couleurs de leur ponctualité. Elle sert d'icône du site (`site/public/favicon.svg`, recopiée dans `site/src/icons.tsx` : un test vérifie que les deux restent identiques) et d'icône sur l'écran d'accueil d'un téléphone.

En haut de l'accueil, un bus arrive à son arrêt : l'horloge du poteau dit 10 h 10, celle de sa roue avant 10 h 14, l'écart même que le site mesure. Le bus n'entre qu'une fois, et pas du tout quand le système demande moins de mouvement. La même image sert d'aperçu aux liens partagés (`site/public/og-image.png`).

La position garde cinq décimales, de quoi retrouver une porte. Le nom de l'adresse choisie reste en mémoire le temps de la visite : il n'est écrit ni dans l'adresse de la page ni sur l'appareil. Le texte parle de passages plutôt que de bus, puisque les mêmes pages servent aux trams et aux cars. Le caractère est Atkinson Hyperlegible Next (licence SIL OFL 1.1), servi par le site lui-même plutôt que par Google Fonts.

Les arrêts proches d'une adresse se calculent dans le navigateur, à partir de `stops.json` : les arrêts à moins de 500 m à vol d'oiseau, du plus proche au plus loin, les poteaux d'un même nom à moins de 300 m l'un de l'autre comptant pour un seul arrêt. Chaque ligne n'est donnée qu'une fois, avec son arrêt le plus proche et les sens qui s'y arrêtent. Les distances sont des distances sur la carte, pas des trajets à pied : le site ne les change pas en minutes de marche qu'il ne peut pas vérifier.

L'adresse tapée est cherchée par le service de géocodage de la Géoplateforme de l'IGN (`data.geopf.fr/geocodage`, adresses de la Base Adresse Nationale, Licence Ouverte 2.0), orienté vers le milieu du réseau choisi. La requête de collecte ne contient ni adresse ni position. Rien n'est demandé avant trois lettres, et le service limite chaque adresse IP à 50 requêtes par seconde.

Il faut Node.js 24 (voir `site/.nvmrc`).

La publication passe par GitHub Pages (`.github/workflows/pages.yml`) : à chaque changement sur `main`, chaque matin après la nuit du serveur, et à la demande depuis l'onglet Actions. Elle reconstruit le site avec les chiffres du moment. À activer une fois : Settings, Pages, Source « GitHub Actions ». Sur un dépôt privé, GitHub Pages demande un abonnement payant. GitHub peut suspendre les tâches planifiées d'un dépôt resté longtemps sans activité ; un lancement à la main les remet en route.

    cd site
    npm ci
    npm run dev

## Développer

    pip install -e ".[dev]"
    ruff check .
    ruff format --check .
    mypy
    pytest

    cd site
    npm run typecheck
    npm test
    npm run build

## Licence

Le code est sous licence GNU Affero General Public License, version 3 ou ultérieure (AGPL-3.0-or-later), dont le texte complet est dans `LICENSE`. Qui publie un service construit sur une version modifiée de ce code doit en donner le code source à ses utilisateurs.

Les données des réseaux restent sous la licence de chaque réseau, indiquée dans leur `network.json` et sur le site.
