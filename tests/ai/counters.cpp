// Compare the committed ground target to actual first bounces after the
// serve and reception. Aiming only at centre cannot pass the width check.
#include "engine/engine.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;

// Replay the server's neutral third ball and the short-serve keyboard
// drive. Stop at the first surface after the CPU's fourth stroke.
static bool fourthBall(unsigned seed, bool shortServe) {
    Snapshot state{};
    engine::Components world;
    engine::initialize(state, world, seed);
    int strikes = 0;
    for (unsigned tick = 1; tick <= 960 && state.phase != Phase::point; ++tick) {
        InputCommand input{};
        input.serve = tick == 1;
        input.swing = tick == (shortServe ? 460u : 395u);
        if (!shortServe) input.power = .55;
        else if (input.serve) {
            input.aimZ = .88;
            input.power = .76 * (.28 - .88 * .25 * .28);
        } else if (input.swing) {
            input.power = .85 * .28;
            input.spin = .26;
        }
        Events events{};
        const bool ok = engine::tick(state, world, input, events);
        assert(ok && state.tick == tick);
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            if (strikes == 4)
                return e.kind == Kind::table && e.side == 0 && e.position.y > .76;
            if (e.kind == Kind::paddle) {
                if (e.side != strikes % 2) return false;
                ++strikes;
            }
        }
    }
    return false;
}

int main() {
    int neutral = 0, shortDrive = 0;
    for (unsigned seed = 0; seed < 256; seed += 2) {
        neutral += fourthBall(seed, false);
        shortDrive += fourthBall(seed, true);
    }
    std::printf("Fourth strokes: %d/128 neutral, %d/128 after short serve and drive\n",
                neutral, shortDrive);
    int attempts = 0, clean = 0, aimed = 0, correct = 0, wide = 0, body = 0;
    int pairs = 0, repeated = 0;
    double error = 0;
    for (unsigned seed = 1; seed <= 12; ++seed) {
        ai::Opponent pilot(seed * 881, ai::Skill::advanced, 0);
        Snapshot state{};
        engine::Components world;
        engine::initialize(state, world, seed);
        int strokes = 0, pending = -1;
        double lane = 0, receiver = 0;
        struct Target {
            bool armed{}, previous{};
            float intended{}, last{};
        } targets[2]{};
        while (state.phase != Phase::match) {
            assert(state.tick < 200000);
            Events events{};
            const auto command = pilot.step(state);
            const bool ok = engine::tick(state, world, command, events);
            assert(ok);
            for (int side : {0, 1}) {
                if (!world.command[side].swing) continue;
                targets[side].armed = true;
                targets[side].intended = (side ? world.cpu : pilot).returnLane();
            }
            for (int i = 0; i < events.count; ++i) {
                const auto& e = events.items[i];
                if (pending >= 0) {
                    if (e.kind == Kind::table && e.side != pending && e.position.y > .76) {
                        ++clean;
                        error += std::abs(lane - e.position.x);
                        wide += std::abs(e.position.x) > .42;
                        body += std::abs(e.position.x - receiver) < .14;
                        if (std::abs(lane) > .10) {
                            ++aimed;
                            correct += lane * e.position.x > 0;
                        }
                    }
                    pending = -1;
                }
                if (e.kind == Kind::serve) {
                    strokes = 0;
                    targets[0] = targets[1] = {};
                }
                if (e.kind != Kind::paddle) continue;
                auto& target = targets[e.side];
                const bool committed = target.armed;
                target.armed = false;
                if (++strokes < 3 || !committed) continue;
                ++attempts;
                pending = e.side;
                lane = target.intended;
                receiver = state.players[1 - e.side].position.x;
                assert(std::isfinite(lane) && std::abs(lane) <= .7625);
                if (target.previous) {
                    ++pairs;
                    repeated += std::abs(lane - target.last) < .10;
                }
                target.previous = true;
                target.last = target.intended;
            }
        }
    }
    std::printf("Counters: %d/%d clean, %d/%d directed to correct half, "
                "mean lateral error %.3f m, %d wide, %d at body, %d/%d repeated targets\n",
                clean, attempts, correct, aimed, error / clean, wide, body, repeated, pairs);
    assert(attempts >= 1000 && clean * 10 >= attempts * 7);
    assert(aimed * 3 >= clean * 2 && correct * 10 >= aimed * 9);
    assert(error / clean < .16 && wide * 4 >= clean && body * 10 >= clean);
    assert(pairs >= 500 && repeated * 4 < pairs && repeated * 20 > pairs);
    assert(neutral >= 24 && shortDrive >= 32);
}
