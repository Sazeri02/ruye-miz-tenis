#include "engine/engine.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>
#include <algorithm>
using namespace tt;
int main(){
#if defined(TT_ENGINE_MATCH) && defined(TT_ENGINE_MOVEMENT)
    int samples=0;
    double grip=10,blade=10,travel=0;
    for(int side:{0,1}) for(double aim:{-.5,0.,.5}) for(double spin:{-.18,0.,.25})
    for(double height:{.82,.86,.90}) {
        const double sign=side?-1:1;
        Snapshot s; engine::Components c;
        engine::initialize(s,c,1-side);
        using match::Action;
        const auto server=c.rules.score().server;
        const auto receiver=match::other(server);
        const match::Toss serve{220,true,true,true,true,true,true,true,true};
        assert(c.rules.apply({1,Action::TossBall,server}).accepted());
        assert(c.rules.apply({96,Action::Strike,server,serve}).accepted());
        assert(c.rules.apply({125,Action::TopBounce,server}).accepted());
        assert(c.rules.apply({247,Action::TopBounce,receiver}).accepted());
        s.tick=300;
        s.phase=Phase::rally;
        s.ball={{sign*.16,height,sign*.78},{0,.36,sign*2.4},{}};
        auto& player=s.players[side];
        player.position.z=sign*1.55;
        player.paddle.z=sign*1.20;
        for(int age=1;age<=40&&s.phase==Phase::rally;++age){
            const auto previous=s;
            ++s.tick;
            Events events{};
            c.command[side]={0,0,sign*aim,-sign*.32,.27,spin,age==1,false};
            assert(engine::rally(previous,s,c,events));
            auto p=player.paddle;
            auto q=player.rotation;
            const auto delta=previous.players[side].paddle;
            travel=std::max(travel,std::hypot(p.x-delta.x,p.y-delta.y,p.z-delta.z));
            if(std::abs(p.z)<=1.45){
                ++samples;
                grip=std::min(grip,p.y-.13*(1-2*(q.x*q.x+q.z*q.z)));
                blade=std::min(blade,p.y);
            }
        }
    }
    std::printf("clearance %d samples, min grip %.4f m, min blade %.4f m, peak step %.4f m\n",samples,grip,blade,travel);
    assert(samples>1000&&grip>=.80&&blade>=.84&&travel<=8.5*Dt+1e-10);
#endif
}
