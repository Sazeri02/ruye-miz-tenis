#include "pressure_cases.hpp"
#include "engine/engine.hpp"
#include "ai/opponent.hpp"
#include "ball/ball.hpp"
#include "paddle/support.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace {
using namespace tt;
using namespace tt::ball;

double energy(const BallState& b) {
    return mass*(.5*dot(b.velocity,b.velocity)+radius*radius*dot(b.spin,b.spin)/3+
                 gravity*b.position.y);
}

struct Trial {
    bool complete{};
    int events{}, blades{}, settled{};
    double excess{}, penetration{};
    BallState final{};
    Events packet{};
};

Snapshot setup(const Scenario& c, bool end) {
    Snapshot state;
    state.tick=end ? c.tick : c.tick-1;
    state.phase=Phase::rally;
    state.ball=c.ball;
    for (int side : {0,1}) state.players[side]=end ? c.to[side] : c.from[side];
    return state;
}

// Reproduce the integration loop with support enabled or disabled. Retain
// event order, advance all residual time, and reserve three packet slots for
// a potential point, game and match. Failure never counts as completion.
Trial trace(const Scenario& c, bool enable) {
    const auto before=setup(c,false);
    auto state=setup(c,true);
    double elapsed=0, work=0;
    int hits=0, settles=0;
    Events events{};
    paddle::Support support;
    for (int pass=0;pass<16 && elapsed<Dt;++pass) {
        const auto from=engine::interpolate(before,state,elapsed/Dt);
        const auto remaining=Dt-elapsed;
        auto probe=state.ball;
        const auto surfaces=advance(probe,{},remaining);
        const auto end=surfaces.count ? flight(state.ball,remaining) : probe;
        paddle::Contact blade;
        int actor=-1;
        for (int side : {0,1}) {
            const auto test=paddle::sweepFlight(state.ball,end,from.players[side],
                                               state.players[side],remaining);
            if (!test.hit || (enable && support.sustained(side,test))) continue;
            if (!blade.hit || test.time<blade.time) {
                blade=test;
                actor=side;
            }
        }
        if (!blade.hit && !surfaces.count) {
            if (surfaces.exhausted) return {};
            state.ball=probe;
            elapsed=Dt;
            break;
        }
        if (surfaces.count && (!blade.hit || surfaces.contacts[0].seconds<=blade.time)) {
            const double prefix=std::min(remaining,surfaces.contacts[0].seconds+1e-9);
            const int prior=events.count;
            // The shortened segment may have a different rim normal
            // from the original probe. Verify the event adapter against
            // an independent replay of precisely the accepted interval.
            auto check=state.ball;
            const auto segment=advance(check,{},prefix);
            if (!step(state.ball,c.tick,events,prefix)) return {};
            const int committed=events.count-prior;
            if (segment.exhausted || committed<0 || unsigned(committed)!=segment.count ||
                norm(state.ball.position-check.position)>1e-12) return {};
            if (!committed) {
                elapsed+=prefix;
                continue;
            }
            const auto& last=segment.contacts[committed-1];
            if (enable && last.kind==Impact::Table)
                support.observeTable(last.centre,last.normal,halfWidth,halfLength);
            else if (enable) support.observe(last.centre,last.normal);
            elapsed+=prefix;
        } else {
            if (events.count==16 || blade.time<0 || blade.time>remaining) return {};
            ++hits;
            work+=dot(blade.impulse,blade.surfaceVelocity);
            events.items[events.count++]=paddle::apply(state.ball,blade,actor,c.tick);
            if (enable && support.settle(actor,blade,state.ball)) ++settles;
            elapsed+=blade.time;
        }
    }
    if (!engine::valid_events(events,c.tick) || !engine::valid(state)) return {};
    const auto centre=state.ball.position;
    const Vec3 closest{std::clamp(centre.x,-halfWidth,halfWidth),tableY,
                       std::clamp(centre.z,-halfLength,halfLength)};
    return {elapsed>=Dt,events.count,hits,settles,energy(state.ball)-energy(before.ball)-work,
            radius-norm(centre-closest),state.ball,events};
}

// Swap court ends with a proper half-turn, including the spin vector.
// Left multiply the blade orientation by the world Y half-turn.
Vec3 turn(Vec3 v) { return {-v.x,v.y,-v.z}; }
PlayerState turn(PlayerState p) {
    const auto q=p.rotation;
    return {turn(p.position),turn(p.paddle),{q.z,q.w,-q.x,-q.y}};
}
Scenario turn(const Scenario& c) {
    const auto& b=c.ball;
    return {c.seed,c.tick,{turn(b.position),turn(b.velocity),turn(b.spin)},
            {turn(c.from[1]),turn(c.from[0])},{turn(c.to[1]),turn(c.to[0])}};
}

bool symmetric(const Trial& a,const Trial& b) {
    if (!b.complete || a.events!=b.events || !(b.excess<=1e-9) ||
        !(b.penetration<=1e-8)) return false;
    for (int i=0;i<a.events;++i) {
        const auto& x=a.packet.items[i];
        const auto& y=b.packet.items[i];
        if (x.kind!=y.kind || x.side==y.side || x.tick!=y.tick ||
            !(norm(turn(x.position)-y.position)<=1e-8 && std::abs(x.speed-y.speed)<=1e-7))
            return false;
    }
    return norm(turn(a.final.position)-b.final.position)<=1e-8 &&
           norm(turn(a.final.velocity)-b.final.velocity)<=1e-7 &&
           norm(turn(a.final.spin)-b.final.spin)<=1e-6;
}

// Check the engine's accepted events and integrated residual state against
// the supported replay. An early exit after the last impact fails this check.
bool agrees(const Scenario& c, const Trial& expected) {
    auto end=setup(c,true);
    Events actual{};
    if (!engine::contacts(setup(c,false),end,actual) ||
        !engine::valid_events(actual,c.tick) || actual.count!=expected.events) return false;
    for (int i=0;i<actual.count;++i) {
        const auto& a=actual.items[i];
        const auto& b=expected.packet.items[i];
        if (a.kind!=b.kind || a.side!=b.side || a.tick!=b.tick ||
            !(norm(a.position-b.position)<=1e-8 && std::abs(a.speed-b.speed)<=1e-8))
            return false;
    }
    return norm(end.ball.position-expected.final.position)<=1e-8 &&
           norm(end.ball.velocity-expected.final.velocity)<=1e-8 &&
           norm(end.ball.spin-expected.final.spin)<=1e-8;
}

// Exercise the same public engine reset and step as the WebAssembly bridge.
// Use a persistent opponent as the input device for the entire match.
bool play(unsigned seed) {
    const auto skill=seed==39 ? ai::Skill::elite :
                     (seed==159 || seed==173) ? ai::Skill::advanced : ai::Skill::club;
    Snapshot state;
    engine::reset(state,seed);
    ai::Opponent pilot(seed*881,skill,0);
    int points=0, matches=0, peak=0;
    while (state.phase!=Phase::match && state.tick<200000) {
        const auto previous=state.tick;
        Events events{};
        engine::step(state,pilot.step(state),events);
        if (state.tick!=previous+1 || !engine::valid_events(events,state.tick)) {
            std::fprintf(stderr,"Rejected seed %u tick %u\n",seed,previous+1);
            return false;
        }
        peak=std::max(peak,events.count);
        for (int i=0;i<events.count;++i) {
            points+=events.items[i].kind==Kind::point;
            matches+=events.items[i].kind==Kind::match;
        }
    }
    std::printf("seed %u ticks %u points %d peak events %d\n",seed,state.tick,points,peak);
    return state.phase==Phase::match && matches==1 && points>0;
}
} // namespace

int main(int argc,char** argv) {
    static_assert(engine::Features==31);
    bool requireLive=false;
    int span=10;
    for (int i=1;i<argc;++i) {
        if (std::strcmp(argv[i],"--require-live")==0) requireLive=true;
        else if (std::strcmp(argv[i],"--wide")==0) span=30;
        else return 2;
    }
    int total=0, failed=0, baseline=0, peak=0, live=0, matched=0;
    for (const auto& scenario:cases) {
        const auto r=trace(scenario,true);
        if (!r.complete || !r.settled || !r.blades || r.events<2) return 4;
        live+=agrees(scenario,r);
        baseline+=!trace(scenario,false).complete;
        // The wide sweep extends the height range from +/- 1 to +/- 3 mm
        // and vertical speed from +/- 0.2 to +/- 0.6 m/s at the same spacing.
        for (int k=-span;k<=span;++k) for (int j=-span;j<=span;++j) {
            auto pose=scenario;
            for (int actor : {0,1}) {
                pose.from[actor].paddle.y+=k*.0001;
                pose.to[actor].paddle.y+=k*.0001+j*.02*Dt;
            }
            const auto test=trace(pose,true);
            const auto opposite=turn(pose);
            const auto reversed=trace(opposite,true);
            if (!symmetric(test,reversed)) {
                std::fprintf(stderr,"Asymmetric pressure response at seed %u offset (%d,%d)\n",
                             pose.seed,k,j);
                return 7;
            }
            matched+=agrees(pose,test) && agrees(opposite,reversed);
            ++total;
            peak=std::max(peak,test.events);
            if (!test.complete || test.events>13 || !(test.excess<=1e-9) ||
                !(test.penetration<=1e-8)) ++failed;
        }
        if (!play(scenario.seed)) return 5;
    }
    std::printf("pressure: %d unassisted stalls, %d/8 engine ticks matched, "
                "%d/%d engine pairs matched, %d support violations, peak %d events\n",
                baseline,live,matched,total,failed,peak);
    if (matched!=total || live!=8) {
        std::fprintf(stderr,"Engine and support replay differ. Use --require-live to enforce parity.\n");
        if (requireLive) return 6;
    }
    return failed!=0;
}
