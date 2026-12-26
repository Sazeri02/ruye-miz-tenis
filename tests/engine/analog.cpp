#include "engine/engine.hpp"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <limits>

using namespace tt;

int main() {
#ifdef TT_ENGINE_MATCH
    // Compare X spin at launch, before the table changes the rotation.
    // A neutral brush can still produce sidespin when the blade is turned.
    int trials = 0;
    double residual = 0;
    for (int side : {0, 1})
    for (double depth : {-1., -.88, 0., .88, 1.})
    for (double power : {0., .166, .4, .76, .9, 1.})
    for (double aim : {-1., -.88, 0., .88, 1.}) {
        const double sign = side ? -1 : 1;
        double previous = std::numeric_limits<double>::infinity();
        for (int index = -20; index <= 20; ++index) {
            Snapshot s;
            engine::Components c;
            engine::initialize(s, c, side);
            int bounces = 0, hits = 0;
            for (int t = 1; t < 500 && bounces < 2; ++t) {
                c.command[side] = t == 1
                    ? InputCommand{0, 0, sign*aim, sign*depth, power, index*.05, false, true}
                    : InputCommand{};
                const auto start = s;
                ++s.tick;
                Events out{};
                assert(engine::rally(start, s, c, out));
                for (int n = 0; n < out.count; ++n) {
                    const auto& e = out.items[n];
                    if (e.kind == Kind::paddle) {
                        ++hits;
                        assert(e.side == side);
                        const double rotation = sign*s.ball.spin.x;
                        assert(rotation < previous);
                        previous = rotation;
                        if (index) assert(rotation * index < 0);
                        else residual = std::max(residual, std::abs(rotation));
                    }
                    if (e.kind == Kind::table) {
                        assert(e.side == (bounces ? 1-side : side));
                        ++bounces;
                    }
                    assert(e.kind != Kind::net && e.kind != Kind::point);
                }
            }
            assert(hits == 1 && bounces == 2);
            ++trials;
        }
    }
    std::printf("analog: %d mirrored ordered signed serves, neutral peak %.8f rad/s\n", trials, residual);
    assert(trials == 12300 && residual < .0001);
#endif
}
