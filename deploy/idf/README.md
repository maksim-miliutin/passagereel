# Île-de-France inventory

The 2026-12-26 baseline uses commune INSEE codes. Paris (75056) belongs to both
the Métropole du Grand Paris (EPCI 200054781) and the INSEE urban unit 00851.
These are overlapping filters. The outer region is administrative region 11.
Keep communes with no mapped stops visible. Exclude cross-border stops outside region 11.

Geography sources, retrieved on 2026-12-26, Licence Ouverte:
- https://geo.api.gouv.fr/communes?codeRegion=11&fields=code,nom,codeEpci
- https://geo.api.gouv.fr/epcis/200054781/communes
- https://www.insee.fr/fr/metadonnees/geographie/unite-urbaine-2020/00851-paris

Review the registry when commune boundaries change. The two flags record membership
in the EPCI and the urban unit respectively. Check the coverage guards before updating.

The derived directory under site/public/ile-de-france is distributed under
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), separately from the code.
- [Île-de-France Mobilités, Arrêts et lignes associées](https://prim.iledefrance-mobilites.fr/jeux-de-donnees/arrets-lignes)
- [SNCF, Régularité mensuelle Transilien](https://ressources.data.sncf.com/explore/dataset/ponctualite-mensuelle-transilien/)

Run python -m passagereel.idf_site site/public/ile-de-france from the repository root
with the package installed to refresh the bundled files. Review the diff before committing.
The Pages job refreshes its own checkout before Vite builds. On a network outage or
rejected release it uses the checked-in snapshot, which may be older than yesterday's build.
The client displays both the directory retrieval date and SNCF reporting month.

Only match a service and its letter within the same reporting month. The SNCF percentage
counts passengers reaching their destination less than five minutes late across a line.
There is no city average. Shared stop names are collapsed for display within one line and
commune. Stop names are alphabetical, not the order of travel. No live PRIM key, D1 access
or ZOU changes are required for these files.

## Rolling rail history

The same export also produces history.json once per build, shared by every commune.
The last published month anchors twelve consecutive calendar months. An absent
line value stays null, including at the edges. A missing entire month rejects the
refresh so Pages can use the coherent checked-in snapshot. Never average the
percentages to estimate annual passenger punctuality without passenger counts.
