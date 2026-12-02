"""Regenerate the optional city search vocabulary from GeoNames CC BY 4.0 dumps."""
import csv
import io
import json
import pathlib
import sys
import zipfile

admin_file, cities_file = sys.argv[1:]
states = {}
for line in pathlib.Path(admin_file).read_text().splitlines():
    code, _, state, _ = line.split("\t")
    if code.startswith("IN."):
        states[code[3:]] = "Andaman and Nicobar Islands" if code == "IN.01" else state
cities = {state: set() for state in states.values()}
with zipfile.ZipFile(cities_file) as archive, archive.open("cities500.txt") as stream:
    for row in csv.reader(io.TextIOWrapper(stream, encoding="utf-8"), delimiter="\t", quoting=csv.QUOTE_NONE):
        if row[8] == "IN" and row[10] in states and row[6] == "P" and row[7] not in {"PPLH", "PPLQ", "PPLX"}:
            cities[states[row[10]]].add(row[2] or row[1])
dest = pathlib.Path(__file__).resolve().parents[2] / "data/geography/india-cities.json"
dest.write_text(json.dumps({s:sorted(v) for s,v in sorted(cities.items())}, ensure_ascii=False, indent=1) + "\n")
