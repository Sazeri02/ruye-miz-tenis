#include "ball/calibration/intercept.hpp"
#include "ball/calibration/angles.hpp"
#include <cassert>
#include <cstdio>

using namespace tt::ball;
using namespace tt::ball::calibration;

// Counterexamples to a grid with no double bounces. Post-strike states
// only. No claim about toss legality, wrist mechanics or measured players.
int main() {
    Model vacuum{};
    vacuum.air.density = 0;
    const State example{{0,tableY+radius,.45},{0,1.4,2.5},{}};
    const auto next = receive(example,vacuum);
    const auto check = intercept(example,next,1.1,{},vacuum.air);
    const auto extent = radius+std::hypot(.079,.006);
    const auto window = 2*1.4/gravity-(1.1-extent-.45)/2.5;
    assert(check.bounded && std::abs(check.maxSeconds-window)<1e-10);
    assert(!intercept(example,{},1.1,{},vacuum.air).bounded);
    const State launches[] = {
        {{0,.96,1.54},{0,1,-4.1},{-40,0,0}},
        {{0,.96,1.54},{0,-1.7,-5.5},{80,0,0}},
        {{0,.96,1.54},{0,-1.55,-5.35},{160,0,0}}
    };
    unsigned doubles = 0, outside = 0;
    for (auto launch : launches) for (double side : {-1.,1.}) {
        for (auto m : variations()) {
            auto b = launch;
            b.position.z *= side;
            b.velocity.z *= side;
            b.spin.x *= side;
            int hits = 0;
            for (int i=0; i<2*tt::Hz && hits<2; ++i) {
                const auto q = advance(b,m);
                assert(!q.exhausted && q.count<=1);
                if (q.count) {
                    if (q.contacts[0].kind!=Impact::Table) break;
                    if (side*q.contacts[0].centre.z*(hits ? -1 : 1)<=0) break;
                    ++hits;
                }
            }
            const bool nominal = m.air.drag==Air{}.drag && m.air.liftSlope==Air{}.liftSlope;
            const auto r = hits==2 ? receive(b,m) : Receive{};
            if (nominal) assert(r.carry==Carry::doubleBounce);
            if (r.carry!=Carry::doubleBounce) continue;
            ++doubles;
            const auto wide = intercept(b,r,1.35,{},m.air);
            const auto close = intercept(b,r,1.10,{},m.air);
            assert(wide.bounded && close.bounded && close.maxSeconds>=wide.maxSeconds);
            if (!wide.maxSeconds) ++outside;
            if (nominal) {
                assert(wide.maxSeconds==0 && close.maxSeconds>0);
                // Chord interpolation error <= max acceleration * dt²/8.
                const double v2 = dot(b.velocity,b.velocity)+2*gravity*(b.position.y-tableY);
                const double maxA = gravity+.5*m.air.density*area/mass*(m.air.drag+m.air.maxLift)*v2;
                assert(std::max(r.apexY,r.next.centre.y)+maxA*fixedStep*fixedStep/8<netY+radius);
                std::printf("spin %g end %.6f t %.6f apex %.6f depth %.6f window %.6f\n",
                    launch.spin.x,r.next.centre.z,r.next.seconds,r.apexY,
                    close.deepestCentre,close.maxSeconds);
            }
        }
    }
    std::printf("30 short-service trials, %u double bounces, %u exclude 1.35 m\n",
                doubles,outside);
    assert(doubles>=6 && outside>=6);
}
