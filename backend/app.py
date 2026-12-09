"""Development entry point: ``python app.py``."""

from investree.app import create_app
from investree.config import Settings

app = create_app()
settings = Settings.from_env()

if __name__ == "__main__":
    app.run(host=settings.flask_host, port=settings.flask_port, debug=settings.flask_debug)
