// Offline adapter. Read a stream of post-bounce states from a running
// game. Emit one classification per input, preserving order.
#include "ball/calibration/serve.hpp"
#include "ball/calibration/bounds.hpp"
#include <cstdio>

using namespace tt::ball;
using namespace tt::ball::calibration;
int read(State& b) {
    return std::scanf("%lf%lf%lf%lf%lf%lf%lf%lf%lf",
                         &b.position.x,&b.position.y,&b.position.z,
                         &b.velocity.x,&b.velocity.y,&b.velocity.z,
                         &b.spin.x,&b.spin.y,&b.spin.z);
}

int main() {
    State b{}, reply{};
    int n;
    while ((n=read(b))!=EOF) {
        if (n!=9 || read(reply)!=9) return 2;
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
        std::printf("%s %.17g %.17g %.17g %.17g %.17g %d %.17g %.17g %d %.17g\n",name,r.apexY,r.next.seconds,
                    r.line.seconds,r.line.height,r.line.tickHeight,plane.bounded,plane.low,plane.high,
                    plane.bounded && plane.maxAbsX<netX,plane.slopeFloor);
    }
}
