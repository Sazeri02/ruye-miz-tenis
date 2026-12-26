// Command sweep at the keyboard's depth and horizontal limits, including
// the three spin trims and five hold durations. Only the human slot is
// scripted. Score an AI reception on an actual far-to-near table bounce.
#include "engine/engine.hpp"
#include <cassert>
#include <cstdio>
#include <cmath>

using namespace tt;

struct Result { int served{}, contacted{}, landed{}, nets{}; double miss{}; };

static void trial(Result& result, unsigned seed, double depth, double aim,
                  double spin, double charge) {
    Snapshot state{};
    engine::Components world;
    engine::initialize(state,world,seed);
    InputCommand input{};
    input.serve = true;
    input.aimZ = depth;
    input.aimX = aim;
    input.spin = spin;
    // Mirror the human's depth bias and service multiplier.
    input.power = .76*(charge - depth*.25*(depth > 0 ? charge : 1.-charge));
    bool served = false, hit = false, landed = false, net = false;
    while (!landed && state.phase != Phase::point && state.tick < 800) {
        Events events{};
        const bool accepted = engine::tick(state, world, input, events);
        assert(accepted);
        input = {};
        for (int i = 0; i < events.count; ++i) {
            const auto& event = events.items[i];
            if (event.kind == Kind::table && event.side == 1 && !hit) served = true;
            if (event.kind == Kind::paddle && event.side == 1 && served && !hit) {
                hit = true;
                result.miss += std::abs(-event.position.z - world.cpu.contactDepth());
            }
            if (event.kind == Kind::table && event.side == 0 && hit) landed = true;
            if (event.kind == Kind::net && hit) net = true;
        }
    }
    result.served += served;
    result.contacted += hit;
    result.landed += landed;
    result.nets += net;
}

int main() {
    for (double depth : {.88,0.,-.88}) {
        Result result{};
        int bySpin[3]{};
        for (int trim : {-1,0,1}) {
            const int before = result.landed;
            for (double aim : {-.88,0.,.88})
            for (double charge : {.28,.46,.64,.82,1.})
            for (unsigned seed = 0; seed < 64; seed += 2)
                trial(result,seed,depth,aim,trim,charge);
            bySpin[trim+1] = result.landed - before;
        }
        std::printf("Serve Z %.2f: %d feeds, %d strikes, %d returns (%d/%d/%d by spin), %d net touches, mean intercept error %.3f m\n",
                    depth, result.served, result.contacted, result.landed,
                    bySpin[0],bySpin[1],bySpin[2],result.nets,result.miss/result.contacted);
        if (depth > 0) for (int n : bySpin) assert(n >= 380);
        assert(result.served == 1440 && result.contacted >= 1400);
        assert(result.miss/result.contacted < .07);
        assert(result.landed >= (depth > 0 ? 1300 : depth == 0 ? 1250 : 1100));
    }
}
