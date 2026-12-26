#include "pressure_cases.hpp"
#include "engine/engine.hpp"
#include "ball/solver.hpp"
#include "paddle/support.hpp"
#include <cstdio>
#include <cmath>
using namespace tt;
using namespace tt::ball;
double energy(const BallState& s) {
    return mass*(.5*dot(s.velocity,s.velocity)+radius*radius*dot(s.spin,s.spin)/3+gravity*s.position.y);
}
struct Trial {
    bool complete{};
    int events{}, blades{}, settled{};
    double energyError{}, depth{};
};
Trial trace(const Scenario& c,bool use) {
    Snapshot a;
    a.ball=c.ball;
    a.tick=c.tick-1; a.phase=Phase::rally;Snapshot b=a; ++b.tick;
    for(int j=0;j<2;++j){a.players[j]=c.from[j];b.players[j]=c.to[j];}
    double t=0,work=0;
    int hits=0,events=0,settles=0;
    paddle::Support support;
    for(int pass=0;pass<16 && t<Dt;++pass){
        const auto from=engine::interpolate(a,b,t/Dt);
        auto probe=b.ball;
        const auto dt=Dt-t;
        const auto surfaces=advance(probe,{},dt);
        const auto end=surfaces.count?flight(b.ball,dt):probe;
        paddle::Contact h;
        int actor=-1;
        for(int i=0;i<2;++i) {
           auto test=paddle::sweepFlight(b.ball,end,from.players[i],b.players[i],dt);
           if(!test.hit || (use&&support.sustained(i,test)))continue;
           if(!h.hit||test.time<h.time){h=test;actor=i;}
        }
        if(!h.hit&&!surfaces.count){b.ball=probe;t=Dt;break;}
        if(surfaces.count&&(!h.hit||surfaces.contacts[0].seconds<=h.time)){
            double prefix=std::min(dt,surfaces.contacts[0].seconds+1e-9);
            auto accepted=advance(b.ball,{},prefix);
            if(!accepted.count||accepted.exhausted)return {};
            const auto& last=accepted.contacts[accepted.count-1];
            if (use && last.kind==Impact::Table)
                support.observeTable(last.centre,last.normal,halfWidth,halfLength);
            else if (use) support.observe(last.centre,last.normal);
            events+=accepted.count;
            t+=prefix;
        }else{
            ++events;++hits;
            work+=dot(h.impulse,h.surfaceVelocity);
            paddle::apply(b.ball,h,actor,c.tick);
            bool pinned=use&&support.settle(actor,h,b.ball);
            settles+=pinned;
            t+=h.time;
        }
    }
    const auto centre=b.ball.position;
    const Vec3 closest{std::clamp(centre.x,-halfWidth,halfWidth),tableY,
                       std::clamp(centre.z,-halfLength,halfLength)};
    return {t>=Dt && events<16,events,hits,settles,
            energy(b.ball)-energy(a.ball)-work,radius-norm(centre-closest)};
}
int main() {
    int total=0,failed=0,baseline=0,peak=0,unsettled=0;
    double energyError=0,depth=0;
    for(const auto& scenario:cases) {
        const auto r=trace(scenario,true);
        if(!r.complete || !r.settled || !r.blades || r.events<2 || r.depth>1e-8 ||
            !(r.energyError<=1e-9)) return 1;
        baseline+=!trace(scenario,false).complete;
        for(int k=-10;k<=10;++k) for(int j=-10;j<=10;++j) {
            auto pose=scenario;
            // Perturb the blade height by +/- 1 mm and its vertical
            // velocity by +/- 0.20 m/s without moving the ball.
            for(int actor:{0,1}){
                pose.from[actor].paddle.y+=k*.0001;
                pose.to[actor].paddle.y+=k*.0001+j*.02*Dt;
            }
            const auto test=trace(pose,true);
            ++total;
            peak=std::max(peak,test.events);
            if(!test.complete) {
                if(failed<12)std::printf("failure seed %u k %d j %d events %d settled %d\n",scenario.seed,k,j,test.events,test.settled);
                ++failed;
                unsettled+=!test.settled;
            }
            if(!std::isfinite(test.energyError))return 2;
            energyError=std::max(energyError,test.energyError);
            depth=std::max(depth,test.depth);
        }
    }
    std::printf("pressure: %d original stalls, %d perturbed, %d failed, %d unsettled, peak %d, energy %.4g J, penetration %.4g m\n",
                baseline,total,failed,unsettled,peak,energyError,depth);
    // A deciding rally can append point, game and match to this packet.
    return failed || peak>13 || energyError>1e-9 || depth>1e-8;
}
