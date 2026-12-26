// Offline adapter. Read a stream of post-bounce states from a running
// game. Emit one classification per input, preserving order.
#include "ball/calibration/height.hpp"
#include "ball/calibration/bounds.hpp"
#include <cstdio>
#include <string_view>

using namespace tt::ball;
using namespace tt::ball::calibration;
int read(State& b) {
    return std::scanf("%lf%lf%lf%lf%lf%lf%lf%lf%lf",
                         &b.position.x,&b.position.y,&b.position.z,
                         &b.velocity.x,&b.velocity.y,&b.velocity.z,
                         &b.spin.x,&b.spin.y,&b.spin.z);
}

int main(int argc, char** argv) {
    if (argc>2 || (argc==2 && std::string_view(argv[1])!="--angles")) return 2;
    State b{}, reply{};
    int n;
    while ((n=read(b))!=EOF) {
        if (n!=9) return 2;
        if (argc==2) {
            const auto s = search(b);
            if (!s.valid) return 2;
            for (const auto& g : {s.nominal,s.common})
                std::printf("%d %d %d %d ",g.first,g.last,g.count,g.runs);
            const auto first = s.nominal.first<0 ? PlaneBounds{} :
                planeBounds(elevated(b,s.nominal.first));
            std::printf("%d\n",first.bounded && first.maxAbsX<netX);
            continue;
        }
        if (read(reply)!=9) return 2;
        const auto plane = planeBounds(reply);
        const auto r = receive(b);
        const char* name = "invalid";
        switch (r.carry) {
            case Carry::invalid: name = "invalid"; break;
            case Carry::doubleBounce: name = "double"; break;
            case Carry::longBall: name = "long"; break;
            case Carry::wide: name = "wide"; break;
            case Carry::net: name = "net"; break;
            case Carry::crossedBack: name = "crossed"; break;
            case Carry::unresolved: name = "unresolved"; break;
        }
        std::printf("%s %.17g %.17g %.17g %.17g %.17g %d %.17g %.17g %d %.17g",name,r.apexY,r.next.seconds,
                    r.line.seconds,r.line.height,r.line.tickHeight,plane.bounded,plane.low,plane.high,
                    plane.bounded && plane.maxAbsX<netX,plane.slopeFloor);
        for (const double width : {0.,fixedStep/2,.020})
            std::printf(" %d",static_cast<int>(timing(b,width).label()));
        std::puts("");
    }
}
