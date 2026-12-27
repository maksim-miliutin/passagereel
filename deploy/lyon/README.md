# Lyon

From the repository root with the package installed, run
`python -m passagereel.lyon_site` before starting Vite. For an offline build
pass `--source DIR` with one JSON file per key in `lyon_sources.SOURCES`.
Pages builds the snapshot in a temporary directory and reuses a complete cached
export if a source is down. The directory date is the date reported by TCL.

* [SYTRAL Mobilités via Data Grand Lyon](https://data.grandlyon.com/portail/fr/jeux-de-donnees/points-arret-reseau-transports-commun-lyonnais/info)
  provides stops and four route layers via WFS (Licence Ouverte).
* [API Découpage administratif](https://geo.api.gouv.fr/) provides names,
  postcodes, boundaries and membership in Métropole de Lyon (200046977).

Count boarding points, including opposite sides of the street, rather than
unique names. Prefer the assigned commune over the polygon when they differ.
Keep district codes separate from Lyon's commune code. Group variants by
public line label. JD services appear under school transport. A service
without a matching route remains visible without an inferred destination.
No timetable, vehicle prediction or punctuality estimate is derived here.
