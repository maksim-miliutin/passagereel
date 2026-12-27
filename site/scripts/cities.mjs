import { mkdirSync, writeFileSync } from "node:fs";
import { towns } from "./towns.mjs";

const origin = "https://passagereel.org/";
const urls = new Set([origin]);
const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
	.replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const sort = new Intl.Collator("fr", { numeric: true }).compare;
const list = values => [...new Set(values)].sort(sort).map(escape).join(" · ");

function page(path, title, description, body)
{
	const url = origin + path;
	if (urls.has(url)) throw Error("Duplicate URL " + url);
	urls.add(url);
	mkdirSync("dist/" + path, { recursive: true });
	writeFileSync("dist/" + path + "index.html", `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} | PassageRéel</title>
<meta name="description" content="${escape(description)}">
<link rel="canonical" href="${url}">
<link rel="icon" href="/favicon.svg">
<style>
body{background:#f2f6fb;color:#002654;font:1.05rem/1.6 system-ui;max-width:60rem;margin:auto;padding:1.2rem;overflow-wrap:anywhere}
main{background:white;border-radius:1rem;padding:clamp(1rem,4vw,2.4rem);margin:1rem 0}
a{color:#0b4893;text-underline-offset:.2em}h1{font-size:clamp(1.6rem,4vw,2.3rem);line-height:1.2}
ul{columns:16rem;padding-left:1.3rem}li{break-inside:avoid;padding:.25rem}
</style>
</head>
<body><a href="/">PassageRéel</a><main><h1>${escape(title)}</h1>${body}</main></body>
</html>`);
}

const cities = towns().sort((a, b) => sort(a.name, b.name));
const entries = [];
for (const { code, name, region, source, day, lines, stops } of cities)
{
	if (!/^\d{5}$/.test(code)) throw Error(code);
	const path = "communes/" + code + "/";
	const label = name + " (" + code.slice(0, 2) + ")";
	const info = lines.length === 1 ? "1 ligne" : lines.length + " lignes";
	page(path, "Transports à " + label, info + " à " + name + ". Arrêts et desserte selon " + source + ".",
		`<p>${escape(source)} · Relevé du ${escape(day)} · Code Insee ${code}</p>
		<a href="/#${region}/${code}">Consulter la fiche interactive de ${escape(name)}</a>
		<h2>${info}</h2><p>${list(lines) || "Aucune ligne associée aux arrêts."}</p>
		<h2>Noms des arrêts</h2><p>${list(stops) || "Non renseignés"}</p>
		<a href="/communes/">Toutes les communes</a>`);
	entries.push(`<li><a href="/${path}">${escape(label)}</a></li>`);
}
page("communes/", "Transports par commune", "Lignes et arrêts des communes desservies par les réseaux publiés sur PassageRéel.",
	`<p>${cities.length} communes · Classement alphabétique</p><ul>${entries.join("\n")}</ul>`);
writeFileSync("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...urls].map(url => "<url><loc>" + url + "</loc></url>").join("\n")}
</urlset>
`);
console.log(cities.length + " commune pages");
