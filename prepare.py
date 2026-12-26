"""Project four CC0 Portal CSVs to paired incidence sets or check them offline."""
import argparse
from collections import Counter, defaultdict
import csv
from hashlib import sha256
from io import StringIO
import json
from pathlib import Path
from time import sleep
from urllib.error import URLError
from urllib.request import urlopen

REV = "a72d6f619059a2eec380a3888480eb7bf708cd4b"
URL = f"https://raw.githubusercontent.com/weecology/PortalData/{REV}/Rodents/"
DIGESTS = {
    "Portal_rodent.csv": "6fee8dcd0c80648bdf812fad0c73c9389c555dc40e9692cc232e60f8d5a7a279",
    "Portal_rodent_species.csv": "0496f3bba78cc347bc0ab1464303e9ddad5a4dc20914d3a6861ab844dd30dce1",
    "Portal_rodent_trapping.csv": "8da7baff405c278f3e3685de3face102cdd04c5f2aea4e70d8962e49cb8c9b57",
    "Portal_rodent_datanotes.csv": "b436b860f760135155dfd2e8deb0544cae840d0f63cbf1bacbfa3b75ad9bd5d8",
}
PLOTS = range(1, 25)
PANEL = Path("examples/portal.json")
AUDIT = Path("evidence/source.json")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fetch(name):
    for attempt in range(4):
        try:
            with urlopen(URL + name, timeout=45) as stream:
                return stream.read()
        except (URLError, TimeoutError):
            if attempt == 3:
                raise
            sleep(2**attempt)


def records(name, raw):
    data = (raw / name).read_bytes() if raw else fetch(name)
    require(sha256(data).hexdigest() == DIGESTS[name], f"Source checksum mismatch for {name}")
    return csv.DictReader(StringIO(data.decode("utf-8"), newline=""))


def summarize(panels):
    """Cross-check repeated periods and compute directly from the distributed rows."""
    periods = {}
    comparisons = []
    for panel in panels:
        i, j = panel["id"].split("-")
        rows = panel["rows"]
        require([r["id"] for r in rows] == [f"P{x:02}" for x in PLOTS], "Missing plot")
        require(panel["before"][:4].isdigit() and int(panel["before"][:4]) + 1 == int(panel["after"][:4])
                and panel["before"][4:] == panel["after"][4:], "Unmatched census months")
        pools = []
        for period, date, field in ((i, panel["before"], "a"), (j, panel["after"], "b")):
            plots = [r[field] for r in rows]
            require(all(p == sorted(set(p)) for p in plots), "Unexpected species list")
            require(periods.setdefault(period, (date, plots)) == (date, plots), "Period mismatch")
            pools.append(set().union(*plots))
        a, b = pools
        comparisons.append(dict(id=panel["id"], before=panel["before"], after=panel["after"],
                                shared=len(a & b), earlier_only=len(a - b), later_only=len(b - a)))
    cells = [p for _, plots in periods.values() for p in plots]
    return dict(comparisons=comparisons, panel_count=len(panels), distinct_periods=len(periods),
                surveyed_plot_periods=len(cells), no_target_detections=cells.count([]),
                presences=sum(map(len, cells)), species=sorted(set().union(*cells)))


def build(raw):
    species = {r["speciescode"]: r for r in records("Portal_rodent_species.csv", raw)}
    targets = {code for code, r in species.items() if r["censustarget"] == r["rodent"] == "1"}
    identified = {code for code in targets if species[code]["unidentified"] == "0"}
    notes = {r["note1"]: r["meaning"] for r in records("Portal_rodent_datanotes.csv", raw)}
    require("NA" in identified and "no animals" in notes["2"], "Unexpected dictionary")

    efforts = defaultdict(dict)
    for r in records("Portal_rodent_trapping.csv", raw):
        p, plot = int(r["period"]), int(r["plot"])
        if p > 0:
            require(plot not in efforts[p], "Duplicate effort")
            efforts[p][plot] = r
    months = defaultdict(list)
    for p, sites in efforts.items():
        dates = {(int(r["year"]), int(r["month"])) for r in sites.values()}
        if len(dates) != 1 or set(sites) != set(PLOTS):
            continue
        year, month = dates.pop()
        if 2016 <= year <= 2019 and all(
            r["sampled"] == r["qcflag"] == "1" and r["effort"] == "49" for r in sites.values()
        ):
            months[year, month].append(p)
    single = {date: ids[0] for date, ids in months.items() if len(ids) == 1}
    pairs = [(y, m, i, single[y+1, m]) for (y, m), i in sorted(single.items()) if (y+1, m) in single]
    periods = {p for _, _, i, j in pairs for p in (i, j)}
    seen = {p: {x: set() for x in PLOTS} for p in periods}
    observations = defaultdict(Counter)
    exclusions = defaultdict(set)
    for row in records("Portal_rodent.csv", raw):
        if not row["period"].isdigit() or int(row["period"]) not in periods:
            continue
        p, x = int(row["period"]), int(row["plot"])
        effort = efforts[p][x]
        require(all(row[k] == effort[k] for k in ("year", "month", "day")), "Record date mismatch")
        observations[p][x] += 1
        code, note = row["species"], row["note1"]
        if note not in {"", "1", "2", "3", "13", "16", "17"}:
            exclusions[p].add("note " + note)
        if code in identified:
            seen[p][x].add(code)
        elif code in targets or (not code and note != "2") or (code and code not in species):
            exclusions[p].add("unresolved species")
    require(all(set(observations[p]) == set(PLOTS) for p in periods), "Absent survey entry")

    panels = []
    for y, m, i, j in pairs:
        if i in exclusions or j in exclusions:
            continue
        rows = [dict(id=f"P{x:02}", a=sorted(seen[i][x]), b=sorted(seen[j][x])) for x in PLOTS]
        panels.append(dict(id=f"P{i}-P{j}", before=f"{y}-{m:02}", after=f"{y+1}-{m:02}", rows=rows))
    require(len(panels) == 16, "Unexpected number of panels")
    payload = (json.dumps(panels, separators=(",", ":")) + "\n").encode("ascii")
    audit = dict(revision=REV, sha256=DIGESTS, portal_sha256=sha256(payload).hexdigest(),
                 candidate_pairs=len(pairs),
                 rejected_periods={str(p): sorted(exclusions[p]) for p in sorted(exclusions)},
                 summary=summarize(panels))
    return payload, (json.dumps(audit, indent=2) + "\n").encode("ascii")


def check(root):
    payload = (root / PANEL).read_bytes()
    audit = json.loads((root / AUDIT).read_bytes())
    require(audit["revision"] == REV and audit["sha256"] == DIGESTS, "Unexpected provenance")
    require(sha256(payload).hexdigest() == audit["portal_sha256"], "Panel checksum mismatch")
    require(summarize(json.loads(payload)) == audit["summary"], "Panel summary mismatch")
    print("Verified 16 Portal panels, plot IDs, period consistency, checksums and full counts")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="Check bundled data offline")
    mode.add_argument("--out", type=Path, help="Rebuild into a new directory")
    parser.add_argument("--raw", type=Path, help="Use four local source CSVs instead of downloading")
    args = parser.parse_args()
    if args.check:
        if args.raw:
            parser.error("--raw requires --out")
        check(Path(__file__).resolve().parent)
    else:
        data, audit = build(args.raw)
        args.out.mkdir(parents=True)
        for path, contents in ((PANEL, data), (AUDIT, audit)):
            dest = args.out / path
            dest.parent.mkdir()
            with dest.open("xb") as f:
                f.write(contents)
        check(args.out)
