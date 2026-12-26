// Reproduce the neutral user opening in tests/engine/rally.cpp, then
// vary the serve using regular commands and observe the CPU's reply.
#include "engine/engine.hpp"
#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;

struct Opening {
    double speed{};
    bool bounce{}, contact{}, landed{}, tape{};
};

static Opening play(unsigned seed, double power, double spin) {
    Snapshot state{};
    engine::Components world;
    engine::initialize(state, world, seed);
    Opening result{};
    for (unsigned t = 1; t <= 650 && state.phase != Phase::point; ++t) {
        InputCommand cmd{};
        cmd.serve = t == 1;
        cmd.swing = t == 395;
        cmd.power = cmd.serve ? power : .55;
        cmd.spin = cmd.serve ? spin : 0.;
        Events events{};
        assert(engine::tick(state,world,cmd,events) && state.tick == t);
        for (int j = 0; j < events.count; ++j) {
            const auto& e = events.items[j];
            if (e.kind == Kind::paddle && e.side == 1 && !result.speed)
                result.speed = state.ball.velocity.z;
            if (!result.speed) continue;
            if (e.kind == Kind::net) result.tape = true;
            if (e.kind == Kind::table && e.side == 0 && !result.contact)
                result.bounce = e.position.y > .76 && !result.tape;
            if (e.kind == Kind::paddle && e.side == 0 && result.bounce)
                result.contact = true;
            if (e.kind == Kind::table && result.contact) {
                result.landed = e.side == 1 && !result.tape && e.position.y > .76;
                return result;
            }
        }
    }
    return result;
}

int main() {
    int contacted = 0, landed = 0;
    for (unsigned i = 0; i < 64; ++i) {
        const auto result = play(i * 2, .55, 0.);
        contacted += result.contact;
        landed += result.landed;
    }
    std::printf("Neutral third ball at tick 395: %d/64 contacts, %d clean landings\n",
                contacted,landed);
    assert(contacted >= 56 && landed >= 16);

    // Nearby service powers previously moved an entire cohort from
    // a loop to a soft block. Check the change of the median, so a
    // single tactical surprise does not fail the test.
    double largest = 0;
    int clean = 0, total = 0;
    for (double spin : {-.3,0.,.3}) {
        double previous = 0;
        for (int charge = 7; charge <= 20; ++charge) {
            std::array<double,16> speeds{};
            for (unsigned i = 0; i < speeds.size(); ++i) {
                const auto result = play(128 + i*2, charge*.05, spin);
                speeds[i] = result.speed;
                clean += result.bounce;
                ++total;
            }
            std::sort(speeds.begin(), speeds.end());
            const double median = (speeds[7] + speeds[8]) * .5;
            if (previous) largest = std::max(largest,std::abs(median-previous));
            previous = median;
        }
    }
    std::printf("Partial trims: %d/%d clean CPU replies, peak speed change %.3f m/s\n",
                clean,total,largest);
    assert(clean >= .95*total && largest < 1.2);
}
