#include "engine/engine.hpp"
#include "ball/ball.hpp"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;

#ifdef TT_ENGINE_MATCH
namespace {
// Compare the ball's mechanical energy only with a stationary blade.
// With a moving blade the contact does work on the ball.
double energy(const BallState& b) {
    return ball::mass * (.5 * ball::dot(b.velocity,b.velocity)
        + ball::radius * ball::radius * ball::dot(b.spin,b.spin)/3
        + ball::gravity * b.position.y);
}

void pressure(bool horizontal, bool thin, bool extended) {
    int count = 0, peak = 0, pairs = 0, passive = 0;
    double excess = 0;
    const int stride = extended ? 1 : 5;
    for (int side : {0,1}) for (int gap = 1; gap <= 24; gap += stride)
    for (double speed : {.5,2.,5.,10.,20.,40.})
    for (double spin : {-650.,-150.,0.,150.,650.})
    for (double height : {.87,.91,.924,.931}) for (double push : {0.,.5,2.,5.,10.}) {
        if (!extended && (speed == 10. || speed == 20. || push == 2. || height == .924)) continue;
        ++count;
        const double sign = side ? -1 : 1;
        Snapshot a{};
        a.phase = Phase::rally;
        a.players[1-side].paddle.y = 3;
        const double inset = thin ? .000001 : .0001;
        a.ball = horizontal
            ? BallState{{.15,.78+inset,sign*height},{.2,-speed,0},{spin,0,0}}
            : BallState{{.15,height,sign*(.02+inset)},{0,0,-sign*speed},{spin,0,0}};
        const auto pose = [&](double t) {
            // Y-axis for a horizontal blade, Z-axis for a vertical blade.
            // Table cases with zero push have no rotation or translation.
            const double half = horizontal && push == 0 ? 0 : (gap%2 ? -1 : 1)*.039*(1-2*t/Dt);
            const double c = std::cos(half)*std::sqrt(.5), r = std::sin(half)*std::sqrt(.5);
            const double d = .046 + (thin ? .000005 : .00025)*gap + push*(Dt-t);
            PlayerState p{};
            p.paddle = horizontal ? Vec3{.15,.76+d,sign*height} : Vec3{.15,height,sign*d};
            p.rotation = horizontal ? Quat{c,r,-r,c} : Quat{r,-r,c,c};
            return p;
        };
        a.players[side] = pose(0);
        auto b = a;
        ++b.tick;
        b.players[side] = pose(Dt);
        Events events{};
        assert(engine::contacts(a,b,events));
        assert(engine::valid(b) && engine::valid_events(events,b.tick));
        peak = std::max(peak,events.count);
        if (events.count >= 2) ++pairs;
        if (horizontal) {
            assert(b.ball.position.y >= .78 - 1e-7);
            if (push == 0) {
                ++passive;
                excess = std::max(excess,energy(b.ball)-energy(a.ball));
            }
        }
    }
    std::printf("%s %s: %d complete, %d multiple contacts, peak %d, passive %d excess %.9g J\n",
        horizontal ? "table" : "net", thin ? "thin" : "standard",
        count, pairs, peak, passive, excess);
    assert(pairs > 0 && peak <= 13 && excess < 1e-8);
}
} // namespace
#endif

int main(int argc, char**) {
#ifdef TT_ENGINE_MATCH
    for (bool table : {false,true}) for (bool thin : {false,true})
        pressure(table,thin,argc>1);
#else
    (void)argc;
#endif
}
