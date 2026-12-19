"""Build the US prefix index from the GeoNames cities1000 extract (CC BY 4.0)."""

import json
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://download.geonames.org/export/dump/cities1000.zip"
ALIASES = {
    "ny": "New York, NY",
    "nycity": "New York, NY",
    "nyc": "New York, NY",
    "newyorkcity": "New York, NY",
    "la": "Los Angeles, CA",
    "sf": "San Francisco, CA",
    "dc": "Washington, DC",
    "okc": "Oklahoma City, OK",
    "slc": "Salt Lake City, UT",
}


def build(rows):
    places = []
    for line in rows:
        fields = line.decode("utf-8").split("\t")
        if fields[8] != "US" or fields[7] in {"PPLQ", "PPLX"} or not fields[17]:
            continue
        name = "New York" if fields[0] == "5128581" else fields[1]
        if "DUPLICATE OF" in name or "(historical)" in name:
            continue
        city = (name, fields[10], float(fields[4]), float(fields[5]), fields[17])
        places.append((int(fields[14]), city))

    # Store in population order. Keep the largest place for a duplicate city/state.
    cities = {}
    for _, city in sorted(places, key=lambda row: -row[0]):
        cities.setdefault(city[:2], city)
    rows = [json.dumps(c, ensure_ascii=False) for c in cities.values()]
    for folder, name, records in [
        ("planner", "us-cities", rows),
        ("frontend", "popular", rows[:1000]),
    ]:
        output = ROOT / folder / "data" / f"{name}.json"
        output.parent.mkdir(exist_ok=True)
        data = (
            '{"aliases": '
            + json.dumps(ALIASES)
            + ', "cities": [\n'
            + ",\n".join(records)
            + "\n]}\n"
        )
        output.write_text(data, encoding="utf-8", newline="\n")
        print(f"Wrote {len(records)} cities to {output.name}")


if __name__ == "__main__":
    with urlopen(SOURCE, timeout=90) as response, ZipFile(BytesIO(response.read())) as archive:
        with archive.open("cities1000.txt") as rows:
            build(rows)
