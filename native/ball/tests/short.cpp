#include "ball/calibration/intercept.hpp"
#include "ball/calibration/angles.hpp"
#include "sensitivity.hpp"
#include <cassert>
#include <cstdio>

using namespace tt::ball;
using namespace tt::ball::calibration;

struct SweepTotals {
    int trials{}, hits{}, ruledOut{}, freeOrientation{};
    int nominalParallelHits{}, handleHits{};
    double minLead = 1, maxLead{}, latestWindow{};

    void compare(State b, const Receive& r, const Model& m, bool nominal) {
        const double side = b.position.z>0 ? 1. : -1.;
        for (bool handle : {false,true}) for (int tilt : {0,20,45}) for (int i=0; i<=30; ++i) {
            const double depth = 1.05+i*.01;
            const double angle = tilt*3.141592653589793/180;
            const auto bound = intercept(b,r,depth,{},m.air,std::cos(angle));
            const auto free = intercept(b,r,depth,{},m.air);
            assert(bound.bounded && bound.maxSeconds<=free.maxSeconds+1e-12);
            ++trials;
            ruledOut += bound.maxSeconds==0;
            freeOrientation += free.maxSeconds==0;
            tt::PlayerState blade{};
            blade.paddle = {handle ? -.15 : 0,.85,side*depth};
            // Roll the grip toward +X before pitching about world X.
            // Its lower edge and the entire head remain above the table.
            const double x = std::sin(angle/2)*side*std::sqrt(.5);
            const double w = std::cos(angle/2)*std::sqrt(.5);
            blade.rotation = {x,-x,w,w};
            auto start = b;
            for (int tick=0; tick<2*tt::Hz; ++tick) {
                auto next = start;
                const auto step = advance(next,m);
                assert(!step.exhausted);
                const auto end = step.count ? flight(start,tt::Dt,m.air) : next;
                const auto hit = tt::paddle::sweepFlight(start,end,blade,blade);
                const double elapsed = tick*tt::Dt;
                if (hit.hit && elapsed+hit.time<r.next.seconds) {
                    ++hits;
                    assert((hit.surface==tt::paddle::Surface::Handle)==handle);
                    handleHits += handle;
                    const double lead = r.next.seconds-elapsed-hit.time;
                    assert(bound.maxSeconds>0 && lead<=bound.maxSeconds+1e-8);
                    if (nominal && !handle && tilt==0 && i==5) {
                        ++nominalParallelHits;
                        minLead = std::min(minLead,lead);
                        maxLead = std::max(maxLead,lead);
                        latestWindow = std::max(latestWindow,bound.maxSeconds);
                    }
                    break;
                }
                if (elapsed+tt::Dt>=r.next.seconds) break;
                assert(!step.count);
                start = next;
            }
        }
    }
};

// Counterexamples to a grid with no double bounces. Post-strike states
// only. No claim about toss legality, wrist mechanics or measured players.
int main() {
    // A clear head alone cannot certify the handle.
    tt::PlayerState pose{};
    pose.paddle = {0,.89,-1.3};
    assert(!sensitivity::clearTable(pose,pose));
    pose.paddle.y = .96;
    assert(sensitivity::clearTable(pose,pose));
    pose.paddle = {0,.89,-1.40};
    assert(sensitivity::clearTable(pose,pose));
    auto turned = pose;
    turned.rotation = {-std::sqrt(.5),0,0,std::sqrt(.5)};
    assert(!sensitivity::clearTable(pose,turned));
    Model vacuum{};
    vacuum.air.density = 0;
    const State example{{0,tableY+radius,.45},{0,1.4,2.5},{}};
    const auto next = receive(example,vacuum);
    tt::paddle::Equipment head{};
    head.includeHandle = false;
    const auto check = intercept(example,next,1.1,head,vacuum.air);
    const auto extent = radius+std::hypot(.079,.006);
    const auto window = 2*1.4/gravity-(1.1-extent-.45)/2.5;
    assert(check.bounded && std::abs(check.maxSeconds-window)<1e-10);
    assert(!intercept(example,{},1.1,{},vacuum.air).bounded);
    const State launches[] = {
        {{0,.96,1.54},{0,1,-4.1},{-40,0,0}},
        {{0,.96,1.54},{0,-1.7,-5.5},{80,0,0}},
        {{0,.96,1.54},{0,-1.55,-5.35},{160,0,0}}
    };
    SweepTotals sweeps{};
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
            sweeps.compare(b,r,m,nominal);
            const auto wide = intercept(b,r,1.35,head,m.air);
            const auto entire = intercept(b,r,1.35,{},m.air);
            assert(entire.bounded && entire.maxSeconds>=wide.maxSeconds);
            const auto close = intercept(b,r,1.10,head,m.air);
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
    std::printf("30 short-service trials, %u double bounces, %u exclude head at 1.35 m\n",
                doubles,outside);
    assert(doubles>=6 && outside>=6);
    std::printf("%d paddle sweeps, %d hits, exclusions %d vs %d unrestricted\n",
                sweeps.trials,sweeps.hits,sweeps.ruledOut,sweeps.freeOrientation);
    std::printf("At 1.10 m %d nominal flat hits, %.4f to %.4f ms left, max bound %.4f ms\n",
                sweeps.nominalParallelHits,1000*sweeps.minLead,1000*sweeps.maxLead,
                1000*sweeps.latestWindow);
    std::printf("Handle contacts %d\n",sweeps.handleHits);
    assert(sweeps.handleHits>0 && sweeps.handleHits<sweeps.hits);
    assert(sweeps.ruledOut>sweeps.freeOrientation && sweeps.nominalParallelHits==6);
}
