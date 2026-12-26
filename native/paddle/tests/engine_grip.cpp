#include "engine/engine.hpp"
#include "paddle/paddle.hpp"
#include "ball/flight.hpp"
#include <algorithm>
#include <cstdio>
#include <cmath>
using namespace tt;
int main(){
    int missed = 0, other = 0, wrong = 0;
    double worst = 0;
    for(int side = 0; side < 2; ++side) {
        const double sign = side ? -1 : 1;
        for(int i=0;i<512;i++){
            Snapshot before;
            engine::Components game;
            engine::initialize(before,game,0);
            before.phase = Phase::rally;
            auto& bat = before.players[side];
            bat.paddle.y = 1.14;
            auto p = bat.paddle;
            p.y -= .109+.076*i/512;
            p.z -= sign*.083;
            before.ball = {p,{0,0,sign*35},{225,30,50}};
            auto after = before;
            Events events;
            if (!engine::tick(after,game,{},events) || events.count==0) {
                ++missed;
                continue;
            }
            const auto event = events.items[0];
            if(events.count!=1 || event.kind!=Kind::paddle || event.side!=side ||
                !(after.ball.velocity.z*sign<0)) ++other;
            const auto end = ball::flight(before.ball,Dt);
            const auto c = paddle::sweepFlight(before.ball,end,bat,after.players[side]);
            if (!c.hit || c.surface!=paddle::Surface::Handle) ++wrong;
            const auto v = ball::flight(c.outgoing,Dt-c.time).velocity;
            const auto w = after.ball.velocity;
            worst = std::max(worst,std::hypot(v.x-w.x,v.y-w.y,v.z-w.z));
        }
    }
    std::printf("engine grip: %d misses, %d other events, %d wrong surfaces, peak speed error %.9g m/s\n",
        missed,other,wrong,worst);
    return missed || other || wrong || worst>1e-6;
}
