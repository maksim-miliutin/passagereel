"""Run against the production build, without upstream services."""

import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import Page, expect, sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        pass


def fits(page: Page) -> None:
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), page.url


def journeys(page: Page, base: str) -> None:
    page.goto(base + "#idf/classement")
    page.get_by_label("Réseau", exact=True).select_option(label="RER")
    page.locator(".idf-list a").first.wait_for()
    fits(page)
    with page.expect_download() as download:
        page.get_by_text("Télécharger le classement (CSV)").click()
    csv = download.value.path().read_text(encoding="utf-8-sig")
    assert "RER" in csv and "Transilien" not in csv
    page.locator(".idf-list a").first.click()
    page.get_by_text("Ajouter à mes lignes").click()
    page.goto(base + "#")
    page.reload()
    page.locator(".saved-line a").click()
    page.get_by_text("Retirer de mes lignes").click()
    page.goto(base + "#communes/comparer")
    expect(page.locator(".town-table thead")).to_contain_text("Versailles")
    page.get_by_label("Deuxième commune").select_option("92012")
    expect(page.locator(".town-table thead")).to_contain_text("Boulogne")
    fits(page)


def outages(page: Page, base: str) -> None:
    page.goto(base + "#donnees/etat")
    status = page.locator("section [role=status]")
    expect(status).to_have_count(5)
    expect(status.first).to_contain_text("communes")
    expect(status.last).to_contain_text("indisponibles")
    page.get_by_text("Vérifier à nouveau").click()
    expect(status.nth(1)).to_contain_text("lignes")
    fits(page)
    page.get_by_text("Installer PassageRéel").click()
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    page.context.set_offline(True)
    page.reload()
    expect(page.locator("h1")).to_have_text("Hors connexion")
    page.context.set_offline(False)
    page.get_by_text("Réessayer").click()
    expect(page.locator("h1")).to_have_text("Installer PassageRéel")
    fits(page)


def main() -> None:
    root = Path(__file__).resolve().parents[1] / "dist"
    handler = partial(Handler, directory=str(root))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/"
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        for width in (320, 390, 1280):
            page = browser.new_page(viewport={"width": width, "height": 900}, locale="fr-FR")
            page.set_default_timeout(8000)
            errors: list[str] = []
            page.on("pageerror", lambda error, log=errors: log.append(str(error)))
            # A service worker can bypass Playwright's request routing.
            # Reject external fetches in the page before they reach the worker.
            page.add_init_script("""
                const request = window.fetch.bind(window);
                window.fetch = (input, options) => {
                    const path = input instanceof Request ? input.url : input;
                    const url = new URL(path, location.href);
                    if (url.origin !== location.origin) {
                        return Promise.reject(new TypeError("Offline test"));
                    }
                    return request(input, options);
                };
            """)
            page.goto(base + "communes/")
            page.get_by_text("Paris (75)", exact=True).click()
            expect(page.locator("h1")).to_contain_text("Transports à Paris")
            expect(page.locator('link[rel="canonical"]')).to_have_attribute(
                "href", "https://passagereel.org/communes/75056/"
            )
            fits(page)
            page.get_by_text("Consulter la fiche interactive de Paris").click()
            expect(page).to_have_url(base + "#idf/75056")
            journeys(page, base)
            outages(page, base)
            assert not errors, errors
            page.context.close()
            print(f"Chromium {width}px OK", flush=True)
        browser.close()
        server.shutdown()


if __name__ == "__main__":
    main()
