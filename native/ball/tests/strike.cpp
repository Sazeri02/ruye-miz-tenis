// Replay one isolated return contact from consecutive bridge poses.
// Use the same uninterrupted incoming curve as engine::contacts.
// Check against both the event at impact and the end-of-tick state.
#include "ball/solver.hpp"
#include "paddle/paddle.hpp"
#include <cstdio>

using namespace tt::ball;
namespace {
bool read(Vector& v) {
    return std::scanf("%lf%lf%lf",&v.x,&v.y,&v.z)==3;
}
bool read(State& b) {
    return read(b.position) && read(b.velocity) && read(b.spin);
}
bool read(tt::PlayerState& p) {
    auto& q = p.rotation;
    return read(p.paddle) && std::scanf("%lf%lf%lf%lf",&q.x,&q.y,&q.z,&q.w)==4;
}
}

int main() {
    State from{}, packet{};
    Vector point{};
    tt::PlayerState p0{},p1{};
    double eventSpeed;
    int n;
    while ((n=std::scanf("%lf",&eventSpeed))!=EOF) {
        if (n!=1 || !read(point) || !read(from) || !read(p0) || !read(p1) || !read(packet))
            return 2;
        auto end = from;
        const auto r = advance(end);
        if (r.exhausted) return 3;
        if (r.count) end = flight(from,fixedStep);
        const auto c = tt::paddle::sweepFlight(from,end,p0,p1);
        if (!c.hit || (r.count && r.contacts[0].seconds<=c.time)) return 4;
        const auto blade = p0.paddle+(p1.paddle-p0.paddle)*(c.time/fixedStep);
        const auto remaining = fixedStep-c.time;
        auto final = c.outgoing;
        if (remaining>0) {
            const auto after = advance(final,{},remaining);
            if (after.exhausted || after.count) return 5;
        }
        std::printf("%.17g %.17g %.17g %.17g %.17g ",
            norm(c.point-point),std::abs(norm(c.outgoing.velocity)-eventSpeed),
            norm(final.position-packet.position),norm(final.velocity-packet.velocity),
            norm(final.spin-packet.spin));
        std::printf("%.17g %.17g %.17g %.17g %.17g %.17g",remaining,blade.z,c.normal.y,
                    c.surfaceVelocity.y,c.surfaceVelocity.z,c.faceWeight);
        for (const auto v : {c.outgoing.position,c.outgoing.velocity,c.outgoing.spin})
            std::printf(" %.17g %.17g %.17g",v.x,v.y,v.z);
        std::puts("");
    }
}
