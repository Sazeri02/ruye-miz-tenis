#include "paddle/support.hpp"
#include <cstdio>
int main() {
    using namespace tt;
    int missing=0,other=0,release=0,stale=0;
    for(int i=1;i<=256;i++){
        paddle::Support s;
        s.observe({0,0,.02},{0,0,1});
        BallState b{{0,0,.0200002},{0,0,-1},{12,0,0}};
        paddle::Contact c;
        c.hit=true;c.normal={0,0,-1};c.outgoing=b;
        if(!s.settle(0,c,b) || !s.sustained(0,c)) ++missing;
        if(s.sustained(1,c)) ++other;
        c.time=.0005;
        c.outgoing.velocity.z=.001*i;
        if(s.sustained(0,c)) ++release;
        c.outgoing.velocity.z=-.001*i;
        c.outgoing.position.z=.020002+i*1e-7;
        if(s.sustained(0,c)) ++stale;
    }
    printf("release: %d missing %d other actor %d separating responses suppressed %d stale\n",
           missing,other,release,stale);
    return missing||other||release||stale;
}
