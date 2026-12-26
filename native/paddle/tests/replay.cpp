#include "paddle/paddle.hpp"
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>

namespace {
using namespace tt;

// Reproducible inputs, independent of the native or browser math library.
std::uint32_t seed = 47233;
double sample(double bound) {
    seed = seed*1664525u+1013904223u;
    return (double(seed)/2147483648.0-1.0)*bound;
}
void emit(double value) {
    static_assert(sizeof(double)==sizeof(std::uint64_t));
    std::uint64_t bits;
    std::memcpy(&bits,&value,sizeof(bits));
    std::printf("%016llx",static_cast<unsigned long long>(bits));
}
void emit(Vec3 value) {
    emit(value.x);
    emit(value.y);
    emit(value.z);
}
void emit(const paddle::Contact& c) {
    std::printf("%d%d",int(c.hit),int(c.surface));
    if (c.hit) {
        emit(c.time);
        emit(c.faceWeight);
        emit(c.normalImpulse);
        std::printf("%d",int(c.frictionLimited));
        emit(c.point);
        emit(c.normal);
        emit(c.surfaceVelocity);
        emit(c.impulse);
        emit(c.outgoing.position);
        emit(c.outgoing.velocity);
        emit(c.outgoing.spin);
        emit(c.deltaVelocity);
        emit(c.deltaOmega);
    }
    std::putchar('\n');
}
}

int main() {
    int count = 0;
    for (int i=0; i<8192; ++i) {
        PlayerState a,b;
        a.paddle = {.2,1.,1.4};
        b.paddle = {.2+sample(.02),1+sample(.02),1.4+sample(.02)};
        a.rotation = {sample(.15),sample(.1),sample(.13),1};
        b.rotation = {a.rotation.x+sample(.08),a.rotation.y+sample(.08),a.rotation.z+sample(.08),1};
        BallState ball{{.2+sample(.1),1+sample(.1),1.48},
                       {sample(12),sample(12),-25+sample(8)},
                       {sample(510),sample(510),sample(510)}};
        paddle::Equipment e;
        e.effectiveMass = i%2 ? .165 : 0;
        e.front.lossSpeed = i%3 ? 0 : 8.8;
        e.back = paddle::antiSpin;
        const auto hit = paddle::sweep(ball,a,b,Dt,e);
        emit(hit);
        count += int(hit.hit);
    }
    std::fprintf(stderr,"replay: %d hits out of 8192 cases\n",count);
    return count==0 || count==8192;
}
