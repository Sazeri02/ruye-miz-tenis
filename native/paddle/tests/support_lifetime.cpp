#include "paddle/support.hpp"
#include "ball/solver.hpp"
#include <cstdio>

int main() {
    using namespace tt;
    using namespace tt::ball;
    int stale=0, lost=0, residual=0;
    for (int actor : {0,1}) for (int i=1;i<=128;++i) {
        paddle::Support s;
        s.observeTable({0,.78,0},{0,1,0},halfWidth,halfLength);
        BallState b{{.01,.78,0},{2,-.5,-3},{100,7,-200}};
        paddle::Contact c;
        c.hit=true;
        c.normal={0,-1,0};
        c.outgoing=b;
        if (!s.settle(actor,c,b) || !s.sustained(actor,c) || s.sustained(1-actor,c)) ++lost;
        if (b.velocity.y!=0 || b.velocity.x!=2 || b.velocity.z!=-3 ||
            norm(b.spin-c.outgoing.spin)!=0) ++residual;
        // A later airborne contact must retire the previous constraint.
        auto airborne=c;
        airborne.time=Dt*.25;
        airborne.outgoing.position.y+=i*.00001;
        auto x=airborne.outgoing;
        if (s.sustained(actor,airborne) || s.settle(actor,airborne,x)) return 2;
        if (s.sustained(actor,c)) ++stale;
    }
    std::printf("support lifetime: %d stale, %d lost, %d tangential errors\n",
                stale,lost,residual);
    return stale || lost || residual;
}
