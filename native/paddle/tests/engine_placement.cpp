#include "engine/engine.hpp"
#include "ball/solver.hpp"
#include "paddle/counter.hpp"
#include <cstdio>
#include <cstring>
#include <cstdlib>

namespace {
using namespace tt;
using namespace tt::ball;

void verify(bool valid,int line) {
    if (!valid) {
        std::fprintf(stderr,"engine_placement failed on line %d\n",line);
        std::abort();
    }
}
#define check(expr) verify((expr),__LINE__)

Vec3 turn(Vec3 v) { return {-v.x,v.y,-v.z}; }
BallState turn(BallState b) {
    return {turn(b.position),turn(b.velocity),turn(b.spin)};
}

int trial=0;
int total=0, low=0, wrong=0, world=0, travel=0;
int direct=0, lowDirect=0, blocked=0;
PlayerState turn(PlayerState p) {
    const auto q=p.rotation;
    return {turn(p.position),turn(p.paddle),{q.z,q.w,-q.x,-q.y}};
}
int noHit=0,boundary=0,openedLow=0;
double mirrorPeak=0;
double distance=0, peak=0;
int opposed=0, brushed=0, limited=0, limitedLow=0, unaltered=0;
double angularPeak=0,linearPeak=0,sudden=0;
int placed=0,placedLow=0,mismatch=0,mismatchLow=0;
void preview(const Snapshot& before, const Snapshot& after, bool isLow, double spin) {
    const paddle::CounterGoal goal{.05, spin==0 ? 0. : spin>0 ? 10. : -10., .01, true};
    const auto choice=paddle::counter(before.ball,before.players[1],after.players[1],1,goal);
    auto budget=goal;
    budget.maxBrush=.5;
    budget.maxElevation=.08;
    const auto small=paddle::counter(before.ball,before.players[1],after.players[1],1,budget);
    if (small) {
        ++limited;
        limitedLow+=isLow;
        check(std::abs(small->motion.radians)<=budget.maxElevation &&
              std::abs(small->motion.brushDelta)<=budget.maxBrush);
    }
    budget.maxBrush=budget.maxElevation=0;
    const auto locked=paddle::counter(before.ball,before.players[1],after.players[1],1,budget);
    if (locked) {
        ++unaltered;
        check(locked->motion.radians==0 && locked->motion.brushDelta==0);
    }
    auto full=goal;
    full.screen=false;
    const auto reference=paddle::counter(before.ball,before.players[1],after.players[1],1,full);
    check(bool(choice)==bool(reference));
    if (choice) {
        check(choice->motion.radians==reference->motion.radians);
        check(choice->motion.brushDelta==reference->motion.brushDelta);
    }
    const auto other=paddle::counter(turn(before.ball),turn(before.players[1]),turn(after.players[1]),0,goal);
    check(bool(choice)==bool(other));
    if (!choice) return;
    for (double da : {-goal.tolerance,goal.tolerance}) {
        const auto tilt=paddle::elevation(choice->strike.normal,da);
        check(tilt.has_value());
        auto end=before.ball;
        if (advance(end).count) end=flight(before.ball,Dt);
        const auto test=paddle::sweepFlight(before.ball,end,paddle::reorient(choice->from,*tilt),
                                             paddle::reorient(choice->to,*tilt));
        const auto landing=paddle::placement(test);
        const auto spinCheck=paddle::spinFrame(test.outgoing);
        check(test.hit && landing.first==paddle::Landing::Table && landing.centre.z>0);
        check(spinCheck && (goal.signedTop==0 || spinCheck->top/goal.signedTop>=1));
    }
    const auto& motion=choice->motion;
    const auto pose=before.players[1];
    const auto angle=[](Quat a,Quat b) {
        const double dot=a.x*b.x+a.y*b.y+a.z*b.z+a.w*b.w;
        return 2*std::acos(std::min(1.,std::abs(dot)));
    };
    auto prev=pose;
    for (int i=-12;i<=13;++i) {
        const auto now=motion.sample(pose,i*Dt);
        if (i==-12 || i==13) {
            check(norm(now.paddle-pose.paddle)==0 && angle(now.rotation,pose.rotation)<1e-7);
        }
        const double rate=angle(now.rotation,prev.rotation)/Dt;
        const double speed=norm(now.paddle-prev.paddle)/Dt;
        angularPeak=std::max(angularPeak,rate);
        linearPeak=std::max(linearPeak,speed);
        check(rate<7.21 && speed<2.1);
        prev=now;
    }
    // At the initial reach the controller may use its entire speed budget.
    // Leave the first four ticks of the pitch ramp vertically unchanged.
    for (int i : {-11,-10,-9,-8,9,10,11,12})
        check(motion.sample(pose,i*Dt).paddle.y==pose.paddle.y);
    sudden=std::max(sudden,std::abs(motion.radians)/Dt);
    const auto x=motion.sample(pose,0), y=motion.sample(after.players[1],Dt);
    check(norm(x.paddle-choice->from.paddle)<1e-10 && norm(y.paddle-choice->to.paddle)<1e-10);
    check(angle(x.rotation,choice->from.rotation)<1e-7 && angle(y.rotation,choice->to.rotation)<1e-7);
    ++placed;
    placedLow+=isLow;
    brushed+=choice->motion.brushDelta!=0;
    check(choice->motion.radians==other->motion.radians && choice->motion.brushDelta==other->motion.brushDelta);
    check(norm(turn(choice->landing.centre)-other->landing.centre)<1e-8);
    const auto top=paddle::spinFrame(choice->strike.outgoing);
    check(top.has_value());
    check(goal.signedTop==0 || top->top/goal.signedTop>=1);
    const auto actualDelta=(choice->to.paddle.y-choice->from.paddle.y)-
                           (after.players[1].paddle.y-before.players[1].paddle.y);
    check(std::abs(actualDelta/Dt-choice->motion.brushDelta)<1e-10);
    mismatch+=top->top*spin<0;
    mismatchLow+=isLow && top->top*spin<0;
    for (int side : {0,1}) {
        const auto& c=side ? *choice : *other;
        Snapshot a=before;
        if (!side) a.ball=turn(a.ball);
        a.players[side]=c.from;
        a.players[1-side].paddle={3,2,1};
        Snapshot b=a;
        ++b.tick;
        b.players[side]=c.to;
        Events events{};
        check(engine::contacts(a,b,events));
        check(events.count==1 && events.items[0].kind==Kind::paddle && events.items[0].side==side);
        const auto signedSpin=paddle::spinFrame(b.ball);
        check(signedSpin.has_value());
        std::printf("sample %d %d %u %.17g %.17g %.17g %.17g %.17g %.17g %.17g %.17g\n",
                    trial,side,b.tick,c.motion.radians,c.motion.brushDelta,
                    c.strike.normalImpulse,signedSpin->top,signedSpin->side,
                    signedSpin->axial,c.landing.centre.x,c.landing.centre.z);
        auto probe=b.ball;
        const auto atEnd=flight(c.strike.outgoing,Dt-c.strike.time);
        check(norm(atEnd.spin-probe.spin)<1e-8);
        bool landed=false;
        for (int step=0;step<2*Hz;++step) {
            const auto result=advance(probe);
            check(!result.exhausted);
            if (!result.count) continue;
            const auto& first=result.contacts[0];
            check(first.kind==Impact::Table && norm(first.centre-c.landing.centre)<1e-8);
            landed=true;
            break;
        }
        check(landed);
    }
}

void measure(const Snapshot& before, const Snapshot& after, double spin) {
    auto free=before.ball;
    const auto surfaces=advance(free);
    if (surfaces.count) free=flight(before.ball,Dt);
    const auto hit=paddle::sweepFlight(before.ball,free,before.players[1],after.players[1]);
    check(hit.hit);
    ++total;
    preview(before,after,hit.point.y<=netY+radius,spin);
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
    opposed+=b->top*spin<0;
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
    const auto opened=paddle::elevation(hit.normal,.08);
    check(opened.has_value());
    const auto from=paddle::reorient(before.players[1],*opened);
    const auto to=paddle::reorient(after.players[1],*opened);
    const auto adjusted=paddle::sweepFlight(before.ball,free,from,to);
    if (!adjusted.hit) { ++noHit; return; }
    boundary+=adjusted.time==0;
    const auto mirror=paddle::elevation(turn(hit.normal),.08);
    check(mirror.has_value());
    const auto mirrored=paddle::sweepFlight(turn(before.ball),turn(free),
        paddle::reorient(turn(before.players[1]),*mirror),
        paddle::reorient(turn(after.players[1]),*mirror));
    check(mirrored.hit && mirrored.surface==adjusted.surface);
    const auto err=norm(turn(adjusted.outgoing.spin)-mirrored.outgoing.spin);
    mirrorPeak=std::max(mirrorPeak,err);
    check(err<1e-7 && std::abs(adjusted.normalImpulse-mirrored.normalImpulse)<1e-10);
    const auto preview=paddle::placement(adjusted);
    openedLow+=hit.point.y<=netY+radius && preview.first==paddle::Landing::Table && preview.centre.z>0;
}
// The known receive tick alone cannot rule out a hit during the approach.
// Exercise a complete translated path and an approach with a premature hit.
void forecast() {
    for (int actor : {0,1}) {
        const double s=actor ? -1. : 1.;
        const BallState start={{0,1.04,s*1.18},{0,.3,s*5},{s*120,20,0}};
        auto centre=start;
        for (int i=0;i<17;++i) check(!advance(centre).count);
        centre=flight(centre,.002);
        std::array<PlayerState,34> path{};
        for (int i=0;i<=33;++i) {
            const double time=(i-17)*Dt-.002;
            path[i].paddle=centre.position+Vec3{0,time*1.2,s*(.026-time*2.8)};
            path[i].rotation=actor ? Quat{} : Quat{0,1,0,0};
        }
        const auto plan=paddle::planCounter(start,path,actor,{},8.5);
        check(plan && plan->contactTick==18);
        for (int tick : {1,10,17,25}) {
            auto broken=path;
            broken[tick].rotation={0,0,0,0};
            check(!paddle::planCounter(start,broken,actor,{},8.5));
            broken[tick].rotation={0,0,0,NAN};
            check(!paddle::planCounter(start,broken,actor,{},8.5));
            broken[tick].rotation=path[tick].rotation;
            broken[tick].paddle.z=INFINITY;
            check(!paddle::planCounter(start,broken,actor,{},8.5));
        }
        // A rapid initial reach leaves no room for an early brush. Adapt
        // the ramp without raising the permitted centre speed.
        auto fast=path;
        for (int j=0;j<10;++j) fast[j].paddle.y=path[10].paddle.y+(10-j)*Dt*7.98;
        const auto fitted=paddle::planCounter(start,fast,actor,{.05,30,.01},8.5);
        check(fitted && fitted->motion.brushDelta>0 && fitted->motion.brushTicks!=8);
        paddle::CounterGoal locked{.05,30,.01};
        locked.maxBrush=0;
        check(!paddle::planCounter(start,fast,actor,locked,8.5));
        locked.maxBrush=1;
        locked.maxElevation=NAN;
        check(!paddle::planCounter(start,fast,actor,locked,8.5));
        auto fixed=*fitted;
        fixed.motion.brushTicks=8;
        double tooFast=0;
        for (int j=1;j<=30;++j) {
            const auto rate=[&](const paddle::CounterPlan& p) {
                return norm(p.sample(fast[j],j).paddle-p.sample(fast[j-1],j-1).paddle)/Dt;
            };
            tooFast=std::max(tooFast,rate(fixed));
            check(rate(*fitted)<=8.5+1e-9);
        }
        check(tooFast>8.5);
        auto invalid=start;
        invalid.velocity.y=NAN;
        check(!paddle::planCounter(invalid,path,actor,{},8.5));
        check(!paddle::counter(invalid,path[17],path[18],actor));
        check(!paddle::planCounter(start,path,actor,{.05,0,NAN},8.5));

        check(!paddle::planCounter(start,path,actor,{},2));
        check(!paddle::planCounter(start,path,actor,{},NAN));
        check(!paddle::planCounter(start,path,actor,{.05,1e5},8.5));
        check(!paddle::planCounter(start,path,2,{},8.5));
        auto probe=start;
        for (int i=1;i<=18;++i) {
            auto next=probe;
            check(!advance(next).count);
            const auto h=paddle::sweepFlight(probe,next,plan->sample(path[i-1],i-1),
                                            plan->sample(path[i],i));
            check(h.hit==(i==18));
            probe=next;
        }
        BallState deep={{0,.80,s*1.19},{0,-2,s*6},{s*100,0,0}};
        auto end=deep;
        int bounces=0;
        for (int i=0;i<17;++i) bounces+=advance(end).count;
        check(bounces==1);
        end=flight(end,.002);
        auto projected=path;
        for (auto& frame:projected) frame.paddle=frame.paddle+(end.position-centre.position);
        const auto deepPlan=paddle::planCounter(deep,projected,actor,{},8.5);
        check(deepPlan && deepPlan->contactTick==18);
        projected[3].paddle=deep.position;
        check(!paddle::planCounter(deep,projected,actor,{},8.5));
        path[4].paddle=start.position;
        check(!paddle::planCounter(start,path,actor,{},8.5));
    }
}
} // namespace

int main(int argc, char** argv) {
    forecast();
    static_assert(engine::Features==31, "Run with full gameplay adapters");
    check(!paddle::spinFrame({{}, {0,3,0},{10,20,30}}));
    check(!paddle::spinFrame({{}, {0,0,1},{NAN,0,0}}));
    const auto replay=[](InputCommand serve, unsigned seed) {
        ++trial;
        engine::Components components;
        Snapshot state{};
        Events events{};
        engine::initialize(state,components,seed);
        while (state.tick<1200) {
            const auto before=state;
            check(engine::tick(state,components,state.tick==28 ? serve : InputCommand{},events));
            if (events.count==1 && events.items[0].kind==Kind::paddle && events.items[0].side==1) {
                measure(before,state,components.stroke[1].command.spin);
                break;
            }
            if (state.phase==Phase::point) break;
        }
    };
    if (argc==2 && std::strcmp(argv[1],"--analog")==0) {
        std::uint32_t state=128355;
        const auto uniform=[&]() {
            state=1664525u*state+1013904223u;
            return state/4294967296.;
        };
        for (unsigned i=0;i<2000;++i) {
            double theta=uniform()*(2*paddle::detail::pi);
            if (theta>paddle::detail::pi) theta-=2*paddle::detail::pi;
            const auto aim=paddle::detail::sinCos(theta);
            const double radius=.88*std::sqrt(uniform());
            InputCommand serve{};
            serve.serve=true;
            serve.aimX=radius*aim.sin;
            serve.aimZ=radius*aim.cos;
            const double base=.28+.72*uniform();
            serve.power=.76*(base-serve.aimZ*.25*(serve.aimZ<0 ? 1-base : base));
            serve.spin=2*uniform()-1;
            replay(serve,16+2*i);
        }
    } else {
        if (argc!=1) return 2;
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
            replay(serve,seed);
        }
    }
    std::printf("receptions %d low %d heading errors %d world X reversals %d travel reversals %d peak %.3g rad/s\n",
                total,low,wrong,world,travel,peak);
    std::printf("original spin opposed to command %d\n",opposed);
    std::printf("direct %d low direct %d net %d max location error %.3g m\n",direct,lowDirect,blocked,distance);
    std::printf("opening 0.08 rad missing %d initial %d direct low %d mirror %.3g rad/s\n",
                noHit,boundary,openedLow,mirrorPeak);
    std::printf("preview feasible %d low %d incorrect signed spin %d low %d\n",
                placed,placedLow,mismatch,mismatchLow);
    std::printf("brush changed %d\n",brushed);
    std::printf("sudden %.3f eased %.3f rad/s, vertical change %.3f m/s\n",sudden,angularPeak,linearPeak);
    std::printf("restricted %d low %d locked %d\n",limited,limitedLow,unaltered);
    check(unaltered<=limited && limited<=placed);
    check(placed>0 && !mismatch);
    check(total>0 && peak<1e-8);
}
