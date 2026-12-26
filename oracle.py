"""Check the complete response of the JS solver by direct paired subsampling.

Use python3 -I -B oracle.py to run the comparison or --self-test to exercise
the independent fixtures and corruption checks without Node.
"""

from collections import Counter
from copy import deepcopy
from fractions import Fraction
from itertools import combinations, product
import json
from math import comb
from pathlib import Path
from random import Random
import subprocess
import sys

SEED = 702163
TOLERANCE = Fraction(1, 10**12)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def row(i, earlier=(), later=()):
    return dict(id=f'P{i}', a=list(earlier), b=list(later))


def panel(rows, *fixed):
    return dict(rows=rows, fixed=list(fixed))


def cases():
    yield 'hand-zero', panel([row(0)])
    yield 'hand-all-fixed', panel([row(0, 'A', 'B'), row(1, 'B', 'A')], 'P1', 'P0')
    yield 'hand-repeat', panel([row(i, 'XY', 'YZ') for i in range(8)], 'P2')
    yield 'hand-turn', panel([row(0, 'A'), row(1, '', 'BC'), row(2)])
    yield 'hand-high-bit', panel([row(0, [f'S{i}' for i in range(70)], ['S69']),
                                  row(1, ['S69'], ['S0', 'S68'])])
    # Exhaust all incidence matrices on 2 plots x 2 periods x 2 taxa,
    # crossed with all four subsets of required plots.
    masks = ('', 'A', 'B', 'AB')
    for i, (a, b, c, d, fixed) in enumerate(product(masks, repeat=5)):
        yield f'grid-{i}', panel([row(0, a, b), row(1, c, d)],
                                 *(f'P{j}' for j, code in enumerate('AB') if code in fixed))

    rng = Random(SEED)
    for i in range(1200):
        n = rng.randint(1, 9)
        taxa = [f'T{j}' for j in range(rng.randint(1, 12))]
        rows = []
        for site in range(n):
            def draw():
                return rng.sample(taxa, rng.randint(0, len(taxa)))
            if site and rng.random() < 0.20:
                source = rng.choice(rows)
                rows.append(row(site, source['a'], source['b']))
            else:
                rows.append(row(site, draw(), draw()))
        rng.shuffle(rows)
        count = rng.choice([0, 0, 1, rng.randint(0, n)])
        yield f'random-{i}', panel(rows, *rng.sample([r['id'] for r in rows], count))

    # Two uniform classes with opposite single-period detections. Mixed
    # samples detect every taxon in both periods. Closed form at all sizes.
    codes = [f'S{i}' for i in range(12)]
    yield 'large', panel([row(i, codes) for i in range(48)] +
                         [row(i, (), codes) for i in range(48, 96)])


def score(rows):
    a = set().union(*(r['a'] for r in rows))
    b = set().union(*(r['b'] for r in rows))
    return len(a & b), len(a - b), len(b - a)


def expected(job, k, large):
    if large:
        same = comb(48, k)
        mixed = comb(96, k) - 2 * same
        return +Counter({(0, 12, 0): same, (0, 0, 12): same, (12, 0, 0): mixed})
    out = Counter()
    for chosen in combinations(job['rows'], k):
        if set(job['fixed']).issubset(r['id'] for r in chosen):
            out[score(chosen)] += 1
    return out


def moments(job, k, total):
    """Count summed detections using absence, independently of subset enumeration."""
    fixed = set(job['fixed'])
    rows = job['rows']
    taxa = set().union(*(r['a'] + r['b'] for r in rows))
    shared = loss = gain = 0
    for code in taxa:
        def absent(periods):
            hit = {r['id'] for r in rows if any(code in r[t] for t in periods)}
            if fixed & hit:
                return 0
            return comb(len(rows) - len(fixed) - len(hit), k - len(fixed))
        a, b, both = absent('a'), absent('b'), absent('ab')
        shared += total - a - b + both
        loss += b - both
        gain += a - both
    return shared, loss, gain


def check_summary(level, bins):
    """All subsets vote on direction. Only nonempty unions enter distance."""
    empty = bins[0, 0, 0]
    require(level['empty'] == str(empty), 'empty union count')
    for key, sign in [('up', 1), ('same', 0), ('down', -1)]:
        count = sum(n for (_, l, g), n in bins.items() if (g > l) - (g < l) == sign)
        require(level[key] == str(count), f'incorrect {key} count')
    actual = level['distance']
    defined = sum(bins.values()) - empty
    if not defined:
        require(actual is None, 'distance should be null')
        return None
    require(type(actual) in (int, float) and 0 <= actual <= 1, 'distance out of range')
    exact = sum(Fraction(n * (l + g), s + l + g)
                for (s, l, g), n in bins.items() if s + l + g) / defined
    error = abs(exact - Fraction(str(actual)))
    require(error <= TOLERANCE, 'incorrect mean Jaccard distance')
    return error


def verify(job, result, large=False):
    rows = {r['id']: r for r in job['rows']}
    n, m = len(rows), len(job['fixed'])
    sizes = set(range(max(1, m), n + 1))
    require(type(result) is list, 'expected an array of effort levels')
    statistics = Counter()
    worst = Fraction(0)
    for level in result:
        k = level['k']
        require(type(k) is int and k in sizes, 'unknown or duplicate size')
        sizes.remove(k)
        total = comb(n - m, k - m)
        require(level['total'] == str(total), f'wrong denominator at {k}')
        bins = expected(job, k, large)
        require(sum(bins.values()) == total, 'oracle denominator')
        sums = tuple(sum(key[j] * count for key, count in bins.items()) for j in range(3))
        require(sums == moments(job, k, total), 'oracle moment identity')
        error = check_summary(level, bins)
        if error is None:
            statistics['null_distances'] += 1
        else:
            statistics['defined_distances'] += 1
            worst = max(worst, error)
        require(type(level['bins']) is list, 'expected an array of bins')
        for record in level['bins']:
            key = tuple(record[x] for x in ('shared', 'loss', 'gain'))
            require(all(type(x) is int for x in key), 'noninteger coordinate')
            require(key in bins, f'unexpected or repeated bin {key} at {k}')
            require(record['count'] == str(bins.pop(key)), f'wrong weight for {key} at {k}')
            sites = record['sites']
            require(type(sites) is list and len(sites) == len(set(sites)) == k,
                    'witness size or duplicates')
            require(set(job['fixed']) <= set(sites) <= rows.keys(), 'witness membership')
            require(score([rows[s] for s in sites]) == key, 'witness pooled sets')
            statistics['bins_and_witnesses'] += 1
            if key == (0, 0, 0):
                statistics['empty_union_bins'] += 1
        require(not bins, f'missing bins at {k}')
        statistics['levels'] += 1
        if not large:
            statistics['small_subsets'] += total
    require(not sizes, 'missing effort level')
    return statistics, worst


def controls():
    # A fixed empty plot plus two opposite changes. The two witnesses for
    # size two cannot be interchanged even though both carry weight one.
    job = panel([row(0), row(1, 'A'), row(2, '', 'BC')], 'P0')

    def point(loss, gain, ids):
        return dict(shared=0, loss=loss, gain=gain, count='1',
                    sites=[f'P{i}' for i in ids])

    good = [dict(k=1, total='1', down='0', same='1', up='0', empty='1',
                 distance=None, bins=[point(0, 0, '0')]),
            dict(k=2, total='2', down='1', same='0', up='1', empty='0',
                 distance=1, bins=[point(1, 0, '01'), point(0, 2, '02')]),
            dict(k=3, total='1', down='0', same='0', up='1', empty='0',
                 distance=1, bins=[point(1, 2, '012')])]
    verify(job, good)
    mutations = [
        lambda r: r.pop(),
        lambda r: r.append(r[0]),
        lambda r: r[1].update(total='3'),
        lambda r: r[1]['bins'].pop(),
        lambda r: r[1]['bins'].append(r[1]['bins'][0]),
        lambda r: r[1]['bins'][0].update(shared=1),
        lambda r: r[1]['bins'][0].update(loss=True),
        lambda r: r[1]['bins'][0].update(count='2'),
        lambda r: r[1]['bins'][0].update(count=1),
        lambda r: r[1]['bins'][0].update(sites=['P0', 'P2']),
        lambda r: r[1]['bins'][0].update(sites=['P1', 'P1']),
        lambda r: r[1]['bins'][0].update(sites=['P1', 'P2']),
        lambda r: r[1]['bins'][0].update(sites=['P0', 'P9']),
        lambda r: r[2].update(up='0', down='1'),
        lambda r: r[1].update(down='2'),
        lambda r: r[0].update(same='0'),
        lambda r: r[0].update(empty='0'),
        lambda r: r[0].update(distance=0),
        lambda r: r[2].update(distance=None),
        lambda r: r[1].update(distance=0.999999999),
        lambda r: r[2].update(distance=True),
    ]
    for i, mutate in enumerate(mutations):
        bad = deepcopy(good)
        mutate(bad)
        try:
            verify(job, bad)
        except ValueError:
            continue
        raise RuntimeError(f'failed to reject control {i}')
    return len(mutations)


def main():
    report = dict(seed=SEED, corruptions_rejected=controls())
    if sys.argv[1:] == ['--self-test']:
        print(json.dumps(report, indent=2))
        return
    named = list(cases())
    report.update(exhaustive=sum(t.startswith('grid-') for t, _ in named),
                  seeded=sum(t.startswith('random-') for t, _ in named),
                  panels=len(named), central_denominator=str(comb(96, 48)))
    summary = Counter()
    worst = Fraction(0)
    for start in range(0, len(named), 128):
        batch = named[start:start + 128]
        raw = subprocess.run(['node', 'bridge.mjs'], cwd=Path(__file__).resolve().parent,
                             input=json.dumps([job for _, job in batch]), text=True,
                             stdout=subprocess.PIPE, check=True, timeout=60)
        for (name, job), response in zip(batch, json.loads(raw.stdout), strict=True):
            try:
                stats, error = verify(job, response, name == 'large')
                summary.update(stats)
                worst = max(worst, error)
            except Exception:
                print(json.dumps(dict(name=name, job=job)), file=sys.stderr)
                raise
    report.update(summary)
    report.update(distance_tolerance=float(TOLERANCE), max_distance_error=float(worst))
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
