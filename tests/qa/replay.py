"""Compare v1 C++ and production WASM snapshots from identical 240 Hz input."""
import argparse
from collections import Counter
import ctypes as C
import json
from math import dist, isfinite, isclose
import os
from pathlib import Path
import subprocess

FIELDS = ("paddle", "table", "net", "floor", "serve", "point", "let", "game", "match")
TICKS = 1440


def require(condition, why):
    if not condition:
        raise ValueError(why)


def command(tick):
    # Exercise both ends of each axis plus a neutral interval. One-tick edges.
    return [[1, 0, -1, 0][(tick // 90) % 4], .25 if tick % 240 < 40 else 0,
            .5 if tick % 120 < 60 else -.5, -.75, .72, -.3 if tick % 320 < 160 else .4,
            int(tick % 96 == 0), int(tick % 240 == 1)]


def native():
    output = Path('build/qa-native/replay.so').resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    sources = sorted(Path('native').glob('*/src/*.cpp'))
    require(any(file.parts[1] == 'engine' for file in sources), 'Production engine required')
    subprocess.run([os.getenv('CXX', 'c++'), '-std=c++17', '-Inative', '-ffp-contract=off',
                    '-O2', '-shared', '-fPIC', 'native/contracts/bridge.cpp', *sources,
                    '-o', output], check=True)
    lib = C.CDLL(str(output))
    lib.tt_reset.argtypes = [C.c_uint32]
    lib.tt_step.argtypes = [C.c_double] * 6 + [C.c_int] * 2
    lib.tt_reset.restype = lib.tt_step.restype = C.POINTER(C.c_double)
    require(lib.tt_hz() == 240, 'Native frequency changed')
    return lib


def packet(pointer):
    count = pointer[38]
    require(count.is_integer() and 0 <= count <= 16, 'invalid event count')
    return pointer[:39 + int(count) * 7]


def check(data, tick):
    require(all(map(isfinite, data)), 'nonfinite field')
    require(data[:3] == [1, 240, tick], 'version, frequency or tick mismatch')
    require(data[3] in range(5) and data[4] in (0, 1), 'invalid phase or server')
    require(all(v >= 0 and v == int(v) for v in data[5:9]), 'invalid score')
    for offset in (24, 34):
        require(abs(sum(v*v for v in data[offset:offset+4]) - 1) < 1e-5, 'non-unit paddle rotation')
    require(len(data) == 39 + 7 * data[38], 'truncated packet')
    for i in range(39, len(data), 7):
        require(data[i] == tick and data[i+1] in range(len(FIELDS)), 'invalid event tick or kind')
        require(data[i+2] in (0, 1) and data[i+6] >= 0, 'invalid event side or speed')


def compare(actual, expected, tick):
    check(actual, tick)
    check(expected, tick)
    require(len(actual) == len(expected), 'event count differs')
    for index, (a, b) in enumerate(zip(actual, expected)):
        discrete = index < 9 or index == 38 or (index >= 39 and (index - 39) % 7 < 3)
        require(a == b if discrete else isclose(a, b, abs_tol=1e-8, rel_tol=1e-8),
                f'field {index} native={a} wasm={b}')


def summarize(trace):
    events = Counter(FIELDS[int(row[i])] for row in trace for i in range(40, len(row), 7))
    return dict(peak_ball_delta_m=max(dist(row[9:12], trace[0][9:12]) for row in trace),
                peak_player_x_delta_m=max(abs(row[18]-trace[0][18]) for row in trace),
                phases=sorted({int(row[3]) for row in trace}), events=dict(events))


def run(require_play):
    lib = native()
    inputs = [command(i) for i in range(1, TICKS + 1)]
    runs = [dict(seed=seed, inputs=inputs) for seed in [0, 1, 0, 1]]
    raw = subprocess.check_output(['node', Path(__file__).with_name('packets.mjs')],
                                  input=json.dumps(runs).encode())
    wasm = json.loads(raw)
    require(len(wasm) == len(runs), 'missing replay')
    first = {}
    for spec, trace in zip(runs, wasm):
        seed = spec['seed']
        host = [packet(lib.tt_reset(seed))]
        host.extend(packet(lib.tt_step(*args)) for args in inputs)
        require(len(host) == len(trace), 'missing tick')
        for tick, (a, b) in enumerate(zip(host, trace)):
            try:
                compare(a, b, tick)
                if seed in first:
                    require(a == first[seed][0][tick], 'native replay differs')
                    require(b == first[seed][1][tick], 'WASM replay differs')
            except ValueError as error:
                raise ValueError(f'seed {seed} tick {tick}: {error}') from error
        first[seed] = host, trace
    print(f'{len(runs) * (TICKS + 1)} packet pairs passed, repeated resets identical')
    for seed, (_, trace) in first.items():
        print(seed, json.dumps(summarize(trace)))
    if require_play:
        measured = summarize(first[0][1])
        require(measured['peak_player_x_delta_m'] > .01, 'no locomotion')
        require(1 in measured['phases'], 'never entered rally')
        require(measured['peak_ball_delta_m'] > .5, 'no ball flight')
        for event in ('serve', 'table', 'point'):
            require(measured['events'].get(event), f'no {event} event')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--require-play', action='store_true', help='also require game progress')
    run(parser.parse_args().require_play)
