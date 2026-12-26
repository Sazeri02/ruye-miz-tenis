#include "engine/engine.hpp"
#include "ball/solver.hpp"
#include "paddle/counter.hpp"
#include <cstdio>
#include <cstdlib>

namespace {
using namespace tt;
using namespace tt::ball;

void check(bool valid) {
    if (!valid) std::abort();
}

Vec3 turn(Vec3 v) { return {-v.x,v.y,-v.z}; }
BallState turn(BallState b) {
    return {turn(b.position),turn(b.velocity),turn(b.spin)};
}

int total=0, low=0, wrong=0, world=0, travel=0;
int direct=0, lowDirect=0, blocked=0;
double distance=0, peak=0;
void measure(const Snapshot& before, const Snapshot& after) {
    const auto hit=paddle::sweepFlight(before.ball,flight(before.ball,Dt),
                                      before.players[1],after.players[1]);
    check(hit.hit);
    ++total;
    low+=hit.point.y<=netY+radius;
    const auto incoming=flight(before.ball,hit.time);
    const auto& out=hit.outgoing;
    const auto a=paddle::spinFrame(incoming), b=paddle::spinFrame(out);
    const auto c=paddle::spinFrame(turn(out));
    check(a && b && c);
    check(std::abs(c->top-b->top)<1e-9 && std::abs(c->axial-b->axial)<1e-9);
    const auto& v=out.velocity;
    const double expected=-cross(out.spin,v).y/std::hypot(v.x,v.z);
    peak=std::max(peak,std::abs(b->top-expected));
    check(std::abs(norm(out.spin)-norm({b->top,b->side,b->axial}))<1e-8);
    wrong+=b->top*out.spin.x*v.z<0;
    world+=incoming.spin.x*out.spin.x<0;
    travel+=a->top*b->top<0;
    const auto land=paddle::placement(hit);
    check(land.first!=paddle::Landing::Unknown);
    auto probe=after.ball;
    bool verified=false;
    for (int i=0;i<2*Hz;++i) {
        const auto res=advance(probe);
        check(!res.exhausted);
        if (res.count) {
            const auto& first=res.contacts[0];
            check((first.kind==Impact::Table ? paddle::Landing::Table : paddle::Landing::Net)==land.first);
            const auto err=norm(first.centre-land.centre);
            distance=std::max(distance,err);
            check(err<1e-8);
            check(std::abs(land.seconds-((i+1)*Dt-hit.time+first.seconds))<1e-8);
            verified=true;
            break;
        }
        if (probe.position.y<tableY && probe.velocity.y<0) {
            check(land.first==paddle::Landing::BelowTable);
            verified=true;
            break;
        }
    }
    check(verified);
    const bool far=land.first==paddle::Landing::Table && land.centre.z>0;
    direct+=far;
    blocked+=land.first==paddle::Landing::Net;
    lowDirect+=far && hit.point.y<=netY+radius;

}
} // namespace

int main() {
    static_assert(engine::Features==31, "Run with full gameplay adapters");
    check(!paddle::spinFrame({{}, {0,3,0},{10,20,30}}));
    check(!paddle::spinFrame({{}, {0,0,1},{NAN,0,0}}));
    // Same inputs as the reference service survey. Replay the real CPU
    // decision and swing. Evaluate the actual sub-tick at the first return.
    for (double hold : {0.,180.,360.}) for (int aim=0;aim<5;++aim)
    for (double spin : {-1.,0.,1.}) for (unsigned seed=0;seed<16;seed+=2) {
        InputCommand serve{};
        serve.serve=true;
        serve.aimX=aim==1 ? -.88 : aim==2 ? .88 : 0;
        serve.aimZ=aim==3 ? -.88 : aim==4 ? .88 : 0;
        const double base=.28+.72*hold/360;
        serve.power=.76*(base-serve.aimZ*.25*(serve.aimZ<0 ? 1-base : base));
        serve.spin=spin;
        engine::Components components;
        Snapshot state{};
        Events events{};
        engine::initialize(state,components,seed);
        while (state.tick<1200) {
            const auto before=state;
            check(engine::tick(state,components,state.tick==28 ? serve : InputCommand{},events));
            if (events.count==1 && events.items[0].kind==Kind::paddle && events.items[0].side==1) {
                measure(before,state);
                break;
            }
            if (state.phase==Phase::point) break;
        }
    }
    std::printf("receptions %d low %d heading errors %d world X reversals %d travel reversals %d peak %.3g rad/s\n",
                total,low,wrong,world,travel,peak);
    std::printf("direct %d low direct %d net %d max location error %.3g m\n",direct,lowDirect,blocked,distance);
    check(total>0 && peak<1e-8);
}
