"""Una copia diaria de Captación en la carpeta privada de esta instalación."""
import sqlite3
from contextlib import closing
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory


def backup(folder):
    source = folder / "negocios.sqlite"
    target = folder / f"negocios-{date.today().isoformat()}.sqlite"
    if not source.is_file() or target.exists():
        return
    if source.resolve() != source:
        raise ValueError("Ruta de Captación inesperada.")
    with TemporaryDirectory(dir=folder) as tmp:
        copy = Path(tmp) / "backup.sqlite"
        with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as original:
            with closing(sqlite3.connect(copy)) as saved:
                original.backup(saved)
                if saved.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise ValueError("Revisa la integridad de Captación.")
                saved.execute("SELECT id, data FROM business LIMIT 1")
        copy.rename(target)


if __name__ == "__main__":
    backup(Path(__file__).resolve().parents[2] / ".crm-local")
