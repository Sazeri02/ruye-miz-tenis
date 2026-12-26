// Replay one isolated return contact from consecutive bridge poses.
// Use the same uninterrupted incoming curve as engine::contacts.
// Check against both the event at impact and the end-of-tick state.
#include "ball/trajectory.hpp"
#include "paddle/paddle.hpp"
#include "sensitivity.hpp"
#include "ball/calibration/margin.hpp"
#include <cstdio>
#include <string_view>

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

int main(int argc, char** argv) {
    const std::string_view mode = argc==2 ? argv[1] : "";
    if (argc>2 || (argc==2 && mode!="--vertical" && mode!="--pitch" && mode!="--pair" && mode!="--margin" && mode!="--motion")) return 1;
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
        if (mode=="--motion") {
            double up{}, forward{};
            if (std::scanf("%lf%lf",&up,&forward)!=2) return 2;
            for (int mask=0; mask<4; ++mask) {
                const Vector delta{0,mask&1 ? up-c.surfaceVelocity.y : 0,
                                     mask&2 ? forward-c.surfaceVelocity.z : 0};
                const auto trial = sensitivity::translate(from,end,p0,p1,c,delta);
                if (!trial.hit) { std::printf("-1 "); continue; }
                if (norm(trial.surfaceVelocity-c.surfaceVelocity-delta)>1e-6) return 7;
                int hits = 0, i = 0;
                for (const auto& model : calibration::variations()) {
                    const auto g = calibration::margin(trial.outgoing,fixedStep-trial.time,model);
                    if (g.target) hits |= 1<<i;
                    ++i;
                }
                std::printf("%d ",hits);
            }
            std::puts("");
            continue;
        }
        if (mode=="--margin") {
            for (int up : {0,1}) {
                const auto trial = up ? sensitivity::openFace(from,end,p0,p1,c,1,9) : c;
                for (const auto& model : calibration::variations()) {
                    if (!trial.hit) { std::puts("-1 0 0 0 0 0"); continue; }
                    const auto g = calibration::margin(trial.outgoing,fixedStep-trial.time,model);
                    std::printf("%d %.17g %.17g %.17g %.17g %d\n",g.target,g.netGap,
                                g.edgeGap,g.descent,g.seconds,up || sensitivity::clearTable(p0,p1));
                }
            }
            continue;
        }
        if (mode=="--pair") {
            for (int up : {0,1}) {
                const auto trial = sensitivity::openFace(from,end,p0,p1,c,up,up*9);
                if (!trial.hit) { std::printf("-1 "); continue; }
                const int count = sensitivity::landings(trial);
                if (count<0) return 7;
                std::printf("%d ",count);
            }
            std::puts("");
            continue;
        }
        if (mode=="--pitch") {
            for (int up=0; up<=2; ++up) for (int angle=0; angle<=18; ++angle) {
                const auto test = sensitivity::openFace(from,end,p0,p1,c,up,angle);
                if (!test.hit) { std::puts("0 0 0 0 0"); continue; }
                const int landings = sensitivity::landings(test);
                if (landings<0) return 7;
                std::printf("1 %.17g %.17g %.17g %d\n",test.surfaceVelocity.y,
                            test.outgoing.velocity.y,norm(test.outgoing.spin),landings);
            }
            continue;
        }
        if (mode=="--vertical") {
            for (int i=0; i<=20; ++i) {
                const auto test = sensitivity::vertical(from,end,p0,p1,c,.25*i);
                if (!test.hit) { std::puts("0 0 0 0 0"); continue; }
                const int landings = sensitivity::landings(test);
                if (landings<0) return 7;
                std::printf("1 %.17g %.17g %.17g %d\n",test.surfaceVelocity.y,
                            test.outgoing.velocity.y,norm(test.outgoing.spin),landings);
            }
            continue;
        }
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
        // Continue the fractional tick first, matching the game's
        // integration clock. Keep the time relative to blade impact.
        const auto next = predictFirst(final,2*tt::Hz);
        if (next.outcome==Outcome::failure) return 6;
        const auto& p = next.first.centre;
        const int kind = next.outcome==Outcome::horizon ? 0 :
            next.first.kind!=Impact::Table ? 1 : p.z<0 ? 2 : 3;
        std::printf(" %d %.17g %.17g %.17g %.17g\n",kind,
                    remaining+next.first.seconds,p.x,p.y,p.z);
    }
}
