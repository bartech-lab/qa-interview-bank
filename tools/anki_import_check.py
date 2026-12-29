"""Imports the page's Anki file into a fresh collection with Anki's own engine (PyPI `anki`), three times, and fails
unless every import lands where docs/phase8-spec.md ("Anki import check") says.

    python3 -I tools/anki_import_check.py <file from Download for Anki>

1. The file into an empty collection: one Basic note per row, GUIDs from the file, every card in the deck the file names,
   and one known note's fields and tags equal to its row.
2. The same file again: no new note, the same note ids; Anki reports each row as unchanged ("duplicate" in its log).
3. A copy with one answer edited, standing for a newer download: no new note, the same ids, that one note updated.

--deck-first makes the deck before import 1, as the button's tip asks of Anki 2.1.54 to 25.7.2: those versions put the
cards of a deck that does not exist yet into Default (seen 2026-11-29); 25.7.3 and newer create it.

--break-guids gives every row of imports 2 and 3 a new GUID, as a page that made GUIDs per export would. The check must
then fail; that run shows the check can see duplicates.
"""
import csv
import io
import os
import sys
import tempfile

from anki.collection import Collection, ImportCsvRequest

HEAD_LINES = 8
DECK = 'QA Interview Bank'
PROBE = 'qib-q0001'
EDIT = '<p>Edited by the import check.</p>'
LOG_KEYS = ['new', 'updated', 'duplicate', 'conflicting', 'first_field_match', 'missing_notetype', 'missing_deck', 'empty_first_field']


def read_rows(text):
    lines = text.split('\n')
    head, body = lines[:HEAD_LINES], '\n'.join(lines[HEAD_LINES:])
    rows = list(csv.reader(io.StringIO(body, newline=''), delimiter='\t', quotechar='"', strict=True))
    return head, rows


def write_file(path, head, rows):
    quote = lambda f: '"' + f.replace('"', '""') + '"'
    with open(path, 'w', encoding='utf-8', newline='') as out:
        out.write('\n'.join(head) + '\n' + ''.join('\t'.join(map(quote, r)) + '\n' for r in rows))


def run_import(col, path):
    meta = col.get_csv_metadata(path=path, delimiter=None)
    log = col.import_csv(ImportCsvRequest(path=path, metadata=meta)).log
    return {k: len(getattr(log, k)) for k in LOG_KEYS}


def main(argv):
    args = [a for a in argv if not a.startswith('--')]
    if len(args) != 1:
        sys.exit('usage: anki_import_check.py <anki file> [--deck-first] [--break-guids]')
    break_guids = '--break-guids' in argv
    head, rows = read_rows(open(args[0], encoding='utf-8').read())
    by_guid = {r[0]: r for r in rows}
    problems = []
    check = lambda ok, what: ok or problems.append(what)
    check(all(len(r) == 4 for r in rows), 'a row does not have 4 fields')
    check(len(by_guid) == len(rows), 'the file repeats a GUID')
    check(PROBE in by_guid, f'the file has no row {PROBE}')

    with tempfile.TemporaryDirectory(prefix='qib-anki-') as work:
        col = Collection(os.path.join(work, 'collection.anki2'))
        try:
            notes = lambda: {col.get_note(n).guid: n for n in col.find_notes('')}
            n = len(rows)
            if '--deck-first' in argv:
                col.decks.id(DECK)

            log1 = run_import(col, args[0])
            first = notes()
            counts = [col.note_count()]
            check(log1['new'] == n, f'import 1: {log1["new"]} new notes, want {n}')
            check(len(first) == n, f'import 1: {len(first)} notes in the collection, want {n}')
            check(set(first) == set(by_guid), 'import 1: the note GUIDs are not the GUIDs of the file')
            decks = {col.decks.name(col.get_card(c).did) for c in col.find_cards('')}
            check(decks == {DECK}, f'import 1: cards are in {sorted(decks)}, want only {DECK!r}')
            types = {col.get_note(i).note_type()['name'] for i in first.values()}
            check(types == {'Basic'}, f'import 1: note types {sorted(types)}, want Basic')
            if PROBE in first:
                note, row = col.get_note(first[PROBE]), by_guid[PROBE]
                check(note.fields == [row[1], row[2]], f'import 1: {PROBE} has other Front or Back than its row')
                check(sorted(note.tags) == sorted(row[3].split()), f'import 1: {PROBE} has tags {note.tags}, want {row[3]!r}')

            again, edited = os.path.join(work, 'again.txt'), os.path.join(work, 'edited.txt')
            regid = lambda r: [r[0] + '-new' if break_guids else r[0], *r[1:]]
            write_file(again, head, [regid(r) for r in rows])
            write_file(edited, head, [regid([r[0], r[1], r[2] + EDIT, r[3]] if r[0] == PROBE else r) for r in rows])

            log2 = run_import(col, again)
            counts.append(col.note_count())
            check(log2['new'] == 0, f'import 2: {log2["new"]} new notes, want 0')
            check(log2['duplicate'] == n, f'import 2: {log2["duplicate"]} rows reported unchanged, want {n}')
            check(notes() == first, 'import 2: the notes are not the same notes as after import 1')

            log3 = run_import(col, edited)
            counts.append(col.note_count())
            check(log3['new'] == 0, f'import 3: {log3["new"]} new notes, want 0')
            check(log3['updated'] == 1, f'import 3: {log3["updated"]} notes updated, want 1')
            check(notes() == first, 'import 3: the notes are not the same notes as after import 1')
            if PROBE in first:
                check(col.get_note(first[PROBE]).fields[1] == by_guid[PROBE][2] + EDIT, f'import 3: {PROBE} does not carry the edited answer')
        finally:
            col.close()

    for i, log in enumerate([log1, log2, log3], 1):
        print(f'import {i}: ' + ', '.join(f'{k} {v}' for k, v in log.items() if v) + f'; notes in the collection: {counts[i - 1]}')
    if problems:
        print('FAILED:\n- ' + '\n- '.join(problems))
        return 1
    print(f'OK: {n} notes after each of 3 imports; the same file again added none, the edited copy updated 1.')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
