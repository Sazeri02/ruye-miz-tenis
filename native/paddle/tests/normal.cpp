#include "paddle/paddle.hpp"
#include "ball/flight.hpp"
#include <cmath>
#include <cstdio>
#include <algorithm>
using namespace tt;
using namespace tt::ball;
int main(){
    int drift=0, events=0, missed=0;
    double peak=0;
    for (double bladeMass : {0., .17}) for(int i=0;i<4096;i++) {
        double tilt=.03+(i%128)*.011;
        PlayerState p;
        p.paddle={.05,.962,.31};
        p.rotation={std::sin(tilt*.5),0,0,std::cos(tilt*.5)};
        const Vec3 n{0,-std::sin(tilt),std::cos(tilt)};
        double speed=.00001+(i%17)*.000007;
        BallState incoming{p.paddle+n*(.026+speed*.001),Vec3{4.,0,0}-n*speed};
        paddle::Equipment rubber;
        rubber.front.friction=0;
        rubber.effectiveMass=bladeMass;
        auto a=paddle::sweep(incoming,p,p,Dt,rubber);
        incoming.spin={-.65*(i%1000),-207.,170.};
        auto b=paddle::sweep(incoming,p,p,Dt,rubber);
        if(!a.hit||!b.hit) {++missed; continue;}
        ++events;
        if (a.faceWeight!=1 || b.faceWeight!=1 || a.impulse.x!=b.impulse.x||a.impulse.y!=b.impulse.y||a.impulse.z!=b.impulse.z) ++drift;
        peak=std::max(peak,norm(b.impulse-a.impulse)/norm(a.impulse));
    }
    printf("frictionless: %d pairs, %d misses, %d spin-dependent impulses, max fraction %.3g\n",events,missed,drift,peak);
    return missed || drift;
}
