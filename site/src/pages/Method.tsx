import { MIN_MEASURES } from "../figures";
import { EARLY, FRESH, GAP, LATE, STALE, inMinutes } from "../method";
import { Icon } from "../icons";
import { RADIUS } from "../nearby";
import { Frame, SOURCE } from "../ui";

export function Method()
{
	return (
		<Frame back={{ href: "#", label: "Accueil" }}>
			<div className="lead">
				<div className="head">
					<Icon name="clock" tile />
					<h1>Comment on compte</h1>
				</div>
				<p>
					Les données franciliennes et les mesures ZOU! utilisent deux méthodes différentes.
				</p>
			</div>

			<section className="prose">
				<h2>Lyon et sa région</h2>
				<p>
					Les arrêts et les tracés proviennent de <a href="https://data.grandlyon.com/portail/fr/jeux-de-donnees/points-arret-reseau-transports-commun-lyonnais/info">SYTRAL Mobilités</a> (Licence Ouverte).
					Chaque point de montée compte, même si plusieurs quais portent le même nom.
					Une ligne peut avoir plusieurs terminus. Les services JD figurent avec les transports scolaires.
				</p>
				<p>
					Quand TCL ne précise pas la commune, nous utilisons les coordonnées et les limites de
					l’<a href="https://geo.api.gouv.fr/">API Découpage administratif</a>.
					En cas de désaccord, la commune indiquée par TCL reste affichée.
					Ces données décrivent la desserte. Elles ne mesurent pas la ponctualité.
				</p>
			</section>
			<section className="prose">
				<h2>Paris et Île-de-France</h2>
				<p>
					Les arrêts sont rattachés aux communes par leur code Insee dans le référentiel
					d’Île-de-France Mobilités. Paris appartient à la fois à la métropole du Grand Paris
					et à l’unité urbaine de Paris. Les périmètres se recoupent.
				</p>
				<p>
					La SNCF publie la part mensuelle des voyageurs arrivés avec moins de cinq minutes
					de retard à destination, pour l’ensemble d’une ligne de RER ou de Transilien.
					L’historique couvre les douze mois qui se terminent au dernier mois publié.
					L’écart en points est calculé avant arrondi, entre deux mois consécutifs.
					Une valeur manquante interrompt la courbe. Ces pourcentages
					ne sont pas comparables aux passages mesurés sur le réseau ZOU!
				</p>
			</section>
			<section className="prose">
				<h2>ZOU! Express</h2>
				<p>
					Pour chaque passage prévu par l'horaire publié du réseau (GTFS), PassageRéel garde l'heure que le
					réseau annonce dans son flux temps réel (GTFS-RT) au moment du passage. Ce sont les heures que
					l'exploitant annonce, pas une mesure faite au bord de la route.
				</p>
			</section>

			<section className="prose">
				<h2>À l'heure, en avance, en retard</h2>
				<ul>
					<li>
						<strong>À l'heure</strong>&nbsp;: au plus {inMinutes(EARLY)} d'avance et au plus {inMinutes(LATE)} de
						retard.
					</li>
					<li>
						<strong>En avance</strong>&nbsp;: plus de {inMinutes(EARLY)} d'avance.
					</li>
					<li>
						<strong>En retard</strong>&nbsp;: plus de {inMinutes(LATE)} de retard.
					</li>
				</ul>
				<p>
					La part à l'heure se calcule sur les seuls passages mesurés. Les courses et les arrêts supprimés
					sont comptés à part.
				</p>
			</section>

			<section className="prose">
				<h2>Ce qui ne compte pas comme une mesure</h2>
				<p>
					Pour ZOU! Express, une prévision seule ne suffit pas. Le flux doit encore donner
					l’heure du passage dans les cinq minutes qui suivent. Les lectures doivent encadrer
					l’horaire prévu et l’heure annoncée, sans intervalle de plus de cinq minutes.
					On écarte les heures identiques à plusieurs arrêts d’une même course.
					Une journée terminée est retenue si la collecte couvre au moins 80 % des passages
					prévus et si au moins un passage est mesurable.
				</p>
				<ul>
					<li>
						Un passage dont le flux ne dit rien reste <strong>sans données</strong>.
					</li>
					<li>
						Une course qui reprend l'horaire à la seconde près sur tous ses arrêts est comptée sans données&nbsp;:
						le flux semble recopier l'horaire au lieu de suivre le véhicule.
					</li>
					<li>
						Pour les autres réseaux, quand un arrêt sort du flux avant son heure, la dernière heure annoncée n'est retenue que si elle a
						été donnée au plus {inMinutes(FRESH)} avant.
					</li>
					<li>
						Un flux dont l'heure de publication date de plus de {inMinutes(STALE)} est ignoré.
					</li>
					<li>
						Un passage prévu pendant que le collecteur ne lisait pas le flux (plus de {inMinutes(GAP)} entre
						deux lectures) n'entre dans aucun compte.
					</li>
				</ul>
			</section>

			<section className="prose">
				<h2>Ce que montrent les pages</h2>
				<ul>
					<li>Les 30 derniers jours, et tout depuis le début de la collecte.</li>
					<li>Les jours de semaine, les samedis et les dimanches sont analysés séparément, heure par heure, à l’heure locale. Les jours fériés sont regroupés avec les dimanches.</li>
					<li>
						Avec moins de {MIN_MEASURES} passages mesurés, le site n'affiche pas de pourcentage&nbsp;: il dirait plus
						sur le hasard que sur la ligne.
					</li>
					<li>
						La part des passages avec des données reçues est toujours donnée à côté, pour savoir sur quoi
						repose un pourcentage.
					</li>
				</ul>
			</section>

			<section className="prose">
				<h2>Votre adresse</h2>
				<p>
					« Me localiser » utilise la position de votre appareil pour trouver les arrêts à moins de {RADIUS}&nbsp;m à
					vol d'oiseau&nbsp;; elle n'est envoyée nulle part. Un nom d'arrêt se cherche aussi sur l'appareil. Une
					adresse tapée, et rien d'autre, est envoyée au service de géocodage de la Géoplateforme de l'IGN
					pour la situer, à partir de trois lettres.
				</p>
			</section>

			<section className="prose">
				<h2>Sources et licences</h2>
				<p>
					Horaires et flux temps réel&nbsp;: données ouvertes des réseaux, publiées sur transport.data.gouv.fr, sous
					la licence de chaque réseau. Adresses&nbsp;: Base Adresse Nationale, Licence Ouverte. Le code de
					PassageRéel est libre, sous licence AGPL-3.0 ou ultérieure&nbsp;: <a href={SOURCE}>code source et
					historique</a>.
				</p>
			</section>
		</Frame>
	);
}
