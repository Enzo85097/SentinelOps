"""Serveur local de l'interface SentinelOps, avec les en-têtes de sécurité du chapitre 5.6.

Il sert uniquement les fichiers de l'interface : ce n'est pas l'API. Il permet de
vérifier que les pages fonctionnent avec une politique de sécurité du contenu
stricte, et de lancer les tests fonctionnels toujours dans les mêmes conditions.

    python outils/serveur.py             http://127.0.0.1:8080 (cet ordinateur seulement)
    python outils/serveur.py --reseau    joignable depuis le réseau (test du QR code au téléphone)
"""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent

# À reprendre dans la configuration du vrai serveur, qui ajoutera
# Strict-Transport-Security une fois le HTTPS en place.
EN_TETES = {
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
        "connect-src 'self'; frame-src 'self'; form-action 'self'; base-uri 'none'; "
        "frame-ancestors 'self'"
    ),
    "X-Frame-Options": "SAMEORIGIN",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Permissions-Policy": "camera=(), geolocation=(), microphone=()",
    "Cache-Control": "no-store",
}


class Interface(SimpleHTTPRequestHandler):
    server_version = "SentinelOps"
    sys_version = ""  # ne pas annoncer la version de Python

    def end_headers(self):
        for nom, valeur in EN_TETES.items():
            self.send_header(nom, valeur)
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)  # jamais de liste des fichiers d'un dossier


if __name__ == "__main__":
    options = argparse.ArgumentParser(description="Sert l'interface SentinelOps en local.")
    options.add_argument("--port", type=int, default=8080)
    options.add_argument("--reseau", action="store_true", help="accepter les autres appareils du réseau")
    choix = options.parse_args()
    adresse = "0.0.0.0" if choix.reseau else "127.0.0.1"
    print(f"Interface : http://127.0.0.1:{choix.port}/index.html")
    print(f"Tests     : http://127.0.0.1:{choix.port}/tests/index.html")
    try:
        ThreadingHTTPServer((adresse, choix.port), partial(Interface, directory=str(RACINE))).serve_forever()
    except KeyboardInterrupt:
        pass
