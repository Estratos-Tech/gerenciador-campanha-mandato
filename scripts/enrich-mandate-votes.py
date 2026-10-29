"""Enrich the public mandate rosters with official TSE vote totals.

Usage:
  python3 scripts/enrich-mandate-votes.py \
    /path/votacao_candidato_munzona_2022.zip \
    /path/votacao_candidato_munzona_2018.zip \
    /path/consulta_cand_2022.zip

Only public electoral fields are written. Votes are summed by candidate and
turn; when a candidate reached a later turn, that final turn is displayed.
Vice offices receive the vote total of the corresponding ticket.
"""

import csv
import io
import json
import pathlib
import sys
import unicodedata
import zipfile


ROOT = pathlib.Path(__file__).resolve().parents[1]
VOTE_SOURCE = (
    "https://cdn.tse.jus.br/estatistica/sead/odsele/"
    "votacao_candidato_munzona/votacao_candidato_munzona_{year}.zip"
)
OFFICES = {
    "1": "Presidente",
    "3": "Governador",
    "5": "Senador",
    "6": "Deputado federal",
    "7": "Deputado estadual",
    "8": "Deputado distrital",
}


def normalize(value):
    return "".join(
        c
        for c in unicodedata.normalize("NFD", str(value or "").upper().strip())
        if not unicodedata.combining(c)
    )


def aggregate_votes(path, year, offices=None):
    candidates = {}
    with zipfile.ZipFile(path) as archive:
        entries = [
            name
            for name in archive.namelist()
            if name.lower().endswith(".csv")
            and not name.upper().endswith("_BRASIL.CSV")
        ]
        for entry in entries:
            reader = csv.DictReader(
                io.TextIOWrapper(archive.open(entry), encoding="latin1"),
                delimiter=";",
            )
            for row in reader:
                office = row["CD_CARGO"]
                if offices and office not in offices:
                    continue
                candidate_id = row["SQ_CANDIDATO"]
                turn = int(row["NR_TURNO"])
                item = candidates.setdefault(
                    candidate_id,
                    {
                        "id": candidate_id,
                        "uf": row["SG_UF"].lower(),
                        "name": row["NM_URNA_CANDIDATO"].strip(),
                        "fullName": row["NM_CANDIDATO"].strip(),
                        "party": row["SG_PARTIDO"].strip(),
                        "office": OFFICES.get(office, row["DS_CARGO"].title()),
                        "officeCode": office,
                        "year": year,
                        "turns": {},
                    },
                )
                item["turns"][turn] = item["turns"].get(turn, 0) + int(
                    row["QT_VOTOS_NOMINAIS_VALIDOS"] or 0
                )
    for item in candidates.values():
        totals = item.pop("turns")
        turn = max(totals)
        item["turn"] = turn
        item["votes"] = totals[turn]
        item["voteType"] = "nominal"
        item["voteSource"] = VOTE_SOURCE.format(year=year)
    return candidates


def ticket_links(candidate_archive):
    principal_by_ticket = {}
    vice_by_ticket = {}
    with zipfile.ZipFile(candidate_archive) as archive:
        for entry in archive.namelist():
            if not entry.lower().endswith(".csv") or entry.upper().endswith(
                "_BRASIL.CSV"
            ):
                continue
            reader = csv.DictReader(
                io.TextIOWrapper(archive.open(entry), encoding="latin1"),
                delimiter=";",
            )
            for row in reader:
                office = row["CD_CARGO"]
                if office not in {"1", "2", "3", "4"}:
                    continue
                key = (row["SG_UE"], row["NR_CANDIDATO"], row["NR_TURNO"])
                if office in {"1", "3"}:
                    principal_by_ticket[key] = row["SQ_CANDIDATO"]
                else:
                    vice_by_ticket[key] = row["SQ_CANDIDATO"]
    return {
        vice_id: principal_by_ticket[key]
        for key, vice_id in vice_by_ticket.items()
        if key in principal_by_ticket
    }


def vote_fields(item, year=None, ticket=False):
    if not item:
        return {}
    return {
        "votes": item["votes"],
        "voteYear": year or item["year"],
        "voteTurn": item["turn"],
        "voteType": "ticket" if ticket else "nominal",
        "voteSource": item["voteSource"],
    }


def enrich_json(path, votes, vice_links):
    payload = json.loads(path.read_text())
    for row in payload["rows"]:
        candidate_id = str(row["id"])
        principal_id = vice_links.get(candidate_id)
        item = votes.get(principal_id or candidate_id)
        row.update(vote_fields(item, 2022, bool(principal_id)))
    path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    )


def main(votes_2022_path, votes_2018_path, candidates_2022_path):
    votes_2022 = aggregate_votes(pathlib.Path(votes_2022_path), 2022)
    votes_2018 = aggregate_votes(pathlib.Path(votes_2018_path), 2018, {"5"})
    vice_links = ticket_links(pathlib.Path(candidates_2022_path))

    enrich_json(
        ROOT / "functions/src/data/mandate-elected-2022.json",
        votes_2022,
        vice_links,
    )
    for path in (ROOT / "public/data/mandate-history/2022").glob("*.json"):
        enrich_json(path, votes_2022, vice_links)

    current = [
        item
        for item in [*votes_2022.values(), *votes_2018.values()]
        if item["officeCode"] in {"5", "6"}
    ]
    output = {
        "generatedAt": "2026-10-29",
        "sources": [VOTE_SOURCE.format(year=2018), VOTE_SOURCE.format(year=2022)],
        "rows": current,
    }
    (ROOT / "functions/src/data/mandate-votes-current.json").write_text(
        json.dumps(output, ensure_ascii=False, separators=(",", ":"))
    )
    print(
        f"Enriched 2022 rosters and wrote {len(current)} current federal vote records."
    )


if __name__ == "__main__":
    main(*sys.argv[1:4])
