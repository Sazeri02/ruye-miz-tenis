#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <limits>

namespace {
using namespace tt;
using namespace tt::paddle;

double squared(Vec3 a) { return a.x*a.x+a.y*a.y+a.z*a.z; }
double energy(BallState b) {
    // Twice total kinetic energy per unit mass in a stationary blade frame.
    return squared(b.velocity)+(.02*.02*2/3)*squared(b.spin);
}
int invalidContacts() {
    const double nan = std::numeric_limits<double>::quiet_NaN();
    const double inf = std::numeric_limits<double>::infinity();
    PlayerState p;
    BallState ball{{0,0,.05},{0,0,-12}};
    int hits = 0;
    for (double value : {nan,inf,-inf}) {
        auto bad = ball;
        bad.spin.x = value;
        hits += sweep(bad,p,p).hit;
        bad = ball;
        bad.velocity.z = value;
        hits += sweep(bad,p,p).hit;
        Equipment e;
        e.front.restitution = value;
        hits += sweep(ball,p,p,Dt,e).hit;
        e = {};
        e.front.friction = value;
        hits += sweep(ball,p,p,Dt,e).hit;
        e = {};
        e.front.grip = value;
        hits += sweep(ball,p,p,Dt,e).hit;
        e = {};
        e.front.compressionOnset = value;
        hits += sweep(ball,p,p,Dt,e).hit;
        e = {};
        e.halfWidth = value;
        hits += sweep(ball,p,p,Dt,e).hit;
        auto q = p;
        q.rotation.x = value;
        hits += sweep(ball,p,q).hit;
        hits += sweep(ball,p,p,value).hit;
    }
    Equipment negative;
    negative.back.compressionOnset = -1;
    return hits+sweep(ball,p,p,Dt,negative).hit;
}
}

int main() {
    const int invalid = invalidContacts();
    PlayerState p;
    Equipment e;
    double maxRatio = 0;
    int errors = 0;
    constexpr Rubber rubbers[] = {antiSpin,shortPips,inverted,{1.0,0,0}};
    for (bool loaded : {false,true}) for (int i=0; i<8192; ++i) {
        e.front = loaded ? matchInverted : rubbers[i%4];
        const double speed = 1+i%50;
        const double x = i%23-11, y = i%17-8;
        const double t = Dt*(i%31+1)/32;
        BallState ball{{-x*t,-y*t,.026+speed*t},{x,y,-speed},
                       {double(i%1501-750),double(i%2003-1001),double(i%67-33)}};
        const auto c = sweep(ball,p,p,Dt,e);
        const double ratio = energy(c.outgoing)/energy(ball);
        if (!c.hit || !std::isfinite(ratio) || ratio>1.0+1e-12 ||
            std::hypot(c.impulse.x,c.impulse.y)>e.front.friction*c.impulse.z+1e-12 ||
            std::abs(c.outgoing.spin.z-ball.spin.z)>1e-8) ++errors;
        maxRatio = std::max(maxRatio,ratio);
    }
    std::printf("stability: %d invalid contacts, %d physical violations, max energy ratio %.12f\n",
                invalid,errors,maxRatio);
    return invalid || errors;
}
