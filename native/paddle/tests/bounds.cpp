#include "paddle/paddle.hpp"
#include <chrono>
#include <cstdio>

int main() {
    using namespace tt;
    PlayerState a,b;
    a.paddle={.4,1.1,1.59};
    b.paddle={.39,1.13,1.57};
    b.rotation={.03,0,.023,.992};
    int hits = 0;
    constexpr int count = 500000;
    const auto start = std::chrono::steady_clock::now();
    for(int i=0;i<count;i++) {
        BallState ball{{0,1.15,-1.5+2.99*(i%1024)/1024.},{2,1,15},{10,30,50}};
        BallState end{{.008,1.154,ball.position.z+.062},{1.998,.962,14.94},{9.98,29.97,49.94}};
        hits += paddle::sweepFlight(ball,end,a,b).hit;
    }
    const auto elapsed = std::chrono::steady_clock::now()-start;
    // Initial tangent line and both endpoints clear the entire assembly,
    // but the Hermite curve enters the grip before turning back out.
    int missed = 0;
    for (int i=0;i<128;++i) {
        paddle::Equipment e;
        e.halfHeight = .04+i*.001;
        BallState first{{0,-e.halfHeight-.151,0},{}};
        BallState end{first.position,{0,-120,0}};
        const auto hit = paddle::sweepFlight(first,end,{},{},Dt,e);
        if (!hit.hit || hit.surface!=paddle::Surface::Handle ||
            hit.time<=0 || hit.time>=Dt || hit.normal.y>-.999) ++missed;
        e.includeHandle = false;
        if (paddle::sweepFlight(first,end,{},{},Dt,e).hit) ++hits;
    }
    std::printf("far sweeps: %d false hits, %d missed arcs, %.1f ns/call\n",hits,missed,
                std::chrono::duration<double,std::nano>(elapsed).count()/count);
    return hits || missed;
}
