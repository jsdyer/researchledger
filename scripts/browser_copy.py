"""Share identical metadata across captures. Keep the complete original JSON."""
import json
import gzip
import hashlib


def pack(data):
    # A DOI can change between snapshots. Share only identical key/value pairs,
    # including nested metadata. Each work retains its own ordered list of fields.
    fields = {}
    for capture in data['captures']:
        for record in capture['records']:
            refs = []
            for item in record['work'].items():
                field = json.dumps(item, ensure_ascii=False, separators=(',', ':'))
                refs.append(fields.setdefault(field, len(fields)))
            record['work'] = refs
    return [data, [json.loads(field) for field in fields]]


def publish(stage):
    """Write deterministic copies and tell this build which ones to use."""
    copies = {}
    for path in [stage / 'data/ledger.json']:
        if not path.is_file() or path.stat().st_size < 50_000:
            continue
        raw = path.read_bytes()
        try:
            doc = pack(json.loads(raw))
            plain = json.dumps(doc, separators=(',', ':'), ensure_ascii=False, allow_nan=False)
            packed = gzip.compress(plain.encode(), compresslevel=9, mtime=0)
        except (ValueError, KeyError, TypeError) as error:
            print(f'::warning::Keeping standard JSON for {path.name} ({type(error).__name__})')
            continue
        normal = len(gzip.compress(raw, compresslevel=6, mtime=0))
        # Prefer the original file when the reduction is negligible.
        if len(packed) >= normal * 0.95:
            print(f'{path.name}: standard gzip preferred ({normal:,} bytes)')
            continue
        digest = hashlib.sha256(packed).hexdigest()[:16]
        copy = path.with_name(f'{path.stem}.{digest}.compact.gz')
        copy.write_bytes(packed)
        copies[path.relative_to(stage).as_posix()] = copy.relative_to(stage).as_posix()
        print(f'{path.name}: {len(raw):,} bytes, {normal:,} gzip, {len(packed):,} compact')
        if len(packed) > 500_000:
            print(f'::warning::{path.name} exceeds the {500_000:,}-byte browser download budget')
    reader = stage / 'compact.mjs'
    marker = '/* browser copies */ {}'
    source = reader.read_text(encoding='utf-8')
    if source.count(marker) != 1:
        raise ValueError('Missing browser copy marker')
    reader.write_text(source.replace(marker, json.dumps(copies, sort_keys=True)), encoding='utf-8')
