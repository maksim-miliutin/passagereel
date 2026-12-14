"""The networks PassageRéel watches, and where their open data is published."""

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Network:
    id: str  # short and stable: it names folders and site pages
    name: str
    schedule: str  # GTFS zip
    feed: str  # GTFS-RT trip updates
    licence: str
    source: str  # the page that publishes both files and names the licence
    # Where transport.data.gouv.fr keeps copies of the schedule: the data.gouv.fr id
    # of the dataset and the number of the schedule among its resources.
    dataset: str | None = None
    resource: int | None = None
    interval: int = 30  # seconds between two reads of the feed
    place: str = ""  # the city or region people know the network by


# The Bordeaux key is not a secret: the publisher prints it on the dataset page
# for everyone to use.
NETWORKS = (
    Network(
        id="ilevia",
        name="ilévia (Lille)",
        schedule="https://media.ilevia.fr/opendata/gtfs.zip",
        feed="https://proxy.transport.data.gouv.fr/resource/ilevia-lille-gtfs-rt",
        licence="Licence Ouverte 2.0",
        source="https://transport.data.gouv.fr/datasets/ilevia-localisation-des-arrets-bus-metro-et-tram-gtfs",
        dataset="665fe73f1da7949369f23bb5",
        resource=81995,
        place="Lille",
    ),
    Network(
        id="tbm",
        name="TBM (Bordeaux)",
        schedule="https://bdx.mecatran.com/utw/ws/gtfsfeed/static/bordeaux?apiKey=opendata-bordeaux-metropole-flux-gtfs-rt",
        feed="https://bdx.mecatran.com/utw/ws/gtfsfeed/realtime/bordeaux?apiKey=opendata-bordeaux-metropole-flux-gtfs-rt",
        licence="Licence Ouverte 1.0",
        source="https://transport.data.gouv.fr/datasets/offres-de-services-bus-tram-et-scolaire-au-format-gtfs-netex-gtfs-rt-siri-lite",
        dataset="67f5bad303325228295b7dff",
        resource=83024,
        place="Bordeaux",
    ),
    Network(
        id="zou-express",
        name="ZOU! Express (Région Sud)",
        schedule="https://www.datasud.fr/fr/dataset/datasets/3743/resource/5153/download/",
        feed="https://proxy-data.zou.maregionsud.fr/GTFS-RT/GTFS-RT_trips_ZOU_express.pb",
        licence="Licence Ouverte 2.0",
        source="https://transport.data.gouv.fr/datasets/lignes-des-reseaux-transport-zou-provence-alpes-cote-d-azur-express-3-3",
        dataset="668d0a08a847603d391cbed7",
        resource=82285,
        # The feed changes once a minute: reading it more often fetches the same file.
        interval=60,
        place="Région Sud",
    ),
)


def network(network_id: str) -> Network:
    for found in NETWORKS:
        if found.id == network_id:
            return found

    known = ", ".join(n.id for n in NETWORKS)
    raise KeyError(f"no network {network_id!r}; known: {known}")
