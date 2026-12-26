# Postal codes in Île-de-France

Source: [API Découpage administratif](https://geo.api.gouv.fr/communes?codeRegion=11&fields=code,nom,codesPostaux),
Licence Ouverte, retrieved on 2026-12-27. Download the linked JSON outside the
repository and run `python deploy/idf/postcodes.py ../communes.json` at its root.
Review the registry and run the site tests before committing the new index.
Postal codes and INSEE identifiers can collide. Preserve every matching commune.
