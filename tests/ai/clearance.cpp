// Independent diagnostic. Only the normal input channel affects play.
// After an actual hit, audit a COPY of the ball with no players present.
#include "engine/engine.hpp"
#include "ball/ball.hpp"
#include <algorithm>
#include <array>
#include <cassert>
#include <cmath>
#include <cstdio>

namespace {
using namespace tt;

// No tape or post contacts qualify as clean. A second receiver-side
// bounce on the unopposed service path is counted separately.
bool firstCleanBounce(BallState ball, int side) {
    for (int i = 0; i < 360; ++i) {
        Events events{};
        bool ok = ball::step(ball,i,events);
        assert(ok);
        for (int j = 0; j < events.count; ++j) {
            const auto& e = events.items[j];
            if (e.kind == Kind::table) return e.side == side;
            if (e.kind == Kind::net || e.kind == Kind::floor) return false;
        }
    }
    return false;
}

constexpr double radians = 3.141592653589793 / 180;
double firstCleanAngle(BallState ball) {
    // Keep speed, position, spin and horizontal direction fixed. This
    // counterfactual is for diagnosis and never feeds the opponent.
    const Vec3 v = ball.velocity;
    const double horizontal = std::hypot(v.x,v.z);
    const double speed = std::hypot(v.y,horizontal);
    assert(horizontal > 0);
    for (int i = 0; i <= 160; ++i) {
        double angle = .25*i;
        double k = speed * std::cos(angle*radians) / horizontal;
        ball.velocity = {v.x*k,speed*std::sin(angle*radians),v.z*k};
        if (firstCleanBounce(ball,0)) return angle;
    }
    return 41; // censored above the search range
}

double median(std::array<double,96> values) {
    std::sort(values.begin(),values.end());
    return .5*(values[47] + values[48]);
}
} // namespace

int main() {
    std::array<double,96> height{}, launch{}, minimum{};
    int count = 0, clean = 0, second = 0;
    for (double aim : {-.88,0.,.88}) for (unsigned seed = 0; seed < 64; seed += 2) {
        Snapshot state{};
        engine::Components world;
        engine::initialize(state,world,seed);
        InputCommand cmd{};
        cmd.serve = true;
        cmd.aimZ = .88;
        cmd.aimX = aim;
        cmd.power = .76*(.28 - .88*.25*.28);
        cmd.spin = 1;
        bool bounced = false, hit = false;
        while (state.tick < 800 && state.phase != Phase::point && !hit) {
            Events events{};
            bool ok = engine::tick(state,world,cmd,events);
            assert(ok);
            cmd = {};
            for (int j = 0; j < events.count; ++j) {
                const auto& e = events.items[j];
                if (e.kind == Kind::table && e.side == 1 && !bounced) {
                    second += firstCleanBounce(state.ball,1);
                    bounced = true;
                }
                if (e.kind != Kind::paddle || e.side != 1) continue;
                assert(bounced && !hit && count < 96);
                hit = true;
                const auto& v = state.ball.velocity;
                height[count] = state.ball.position.y;
                launch[count] = std::atan2(v.y,std::hypot(v.x,v.z))/radians;
                minimum[count] = firstCleanAngle(state.ball);
                clean += firstCleanBounce(state.ball,0);
                ++count;
            }
        }
    }
    assert(count == 96);
    std::printf("Positive-trim taps: clean %d/96, unopposed second bounces %d, "
                "median post-hit height %.3f m, elevation %.2f deg, "
                "first clean 0.25 deg sample %.2f deg\n",
                clean,second,median(height),median(launch),median(minimum));
    assert(clean >= 80);
}
