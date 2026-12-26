#include "paddle/paddle.hpp"
#include <cmath>
#include <cstdio>
#include <chrono>
using namespace tt;
int main(){
    int hits=0, missed=0;
    const auto start=std::chrono::steady_clock::now();
    for(int i=0;i<8;i++) {
        const double a=.6+.125*i;
        const double c=std::cos(a),s=std::sin(a);
        const double ch=std::cos(a/2),sh=std::sin(a/2);
        PlayerState from,to;
        from.rotation={0,sh,0,ch};
        to.rotation={sh*std::sin(.1),sh*std::cos(.1),ch*std::sin(.1),ch*std::cos(.1)};
        BallState ball{{.11*c+.026*s,0,-.11*s+.026*c},{-40*c,0,40*s}};
        hits+=paddle::sweep(ball,from,to).hit;
        // A 100 nm change should switch classification even on a blade
        // spinning about a normal in an arbitrary world direction.
        ball.position.x-=1e-7*s;
        ball.position.z-=1e-7*c;
        if (!paddle::sweep(ball,from,to).hit) ++missed;
        ball.position.x+=2e-7*s;
        ball.position.z+=2e-7*c;
        hits+=paddle::sweep(ball,from,to).hit;
    }
    const auto elapsed=std::chrono::steady_clock::now()-start;
    std::printf("tilted: %d false hits, %d missed, %.3f ms total\n",hits,missed,
                std::chrono::duration<double,std::milli>(elapsed).count());
    return hits || missed;
}
