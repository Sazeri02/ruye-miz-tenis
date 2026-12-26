#include "ball/calibration/serve.hpp"
#include <cassert>
#include <cstdio>

using namespace tt::ball;
using namespace tt::ball::calibration;

int main() {
    Model vacuum{};
    vacuum.air.density = 0;
    for (double sign : {-1.,1.}) {
        const State b{{0,tableY+radius,.45*sign},{0,1.4,2.5*sign},{}};
        const auto shortBall = receive(b,vacuum);
        assert(shortBall.carry==Carry::doubleBounce);
        const double seconds = 2*b.velocity.y/gravity;
        assert(std::abs(shortBall.next.seconds-seconds)<1e-10);
        const auto centre = .45+2.5*seconds;
        assert(std::abs(shortBall.next.centre.z*sign-centre)<1e-9);
        auto longBall = b;
        longBall.velocity.z *= 2;
        const auto crossing = receive(longBall,vacuum);
        assert(shortBall.line.seconds<0 && crossing.carry==Carry::longBall);
        const double t = (halfLength-.45)/5;
        const double expectedY = tableY+radius+1.4*t-.5*gravity*t*t;
        assert(std::abs(crossing.line.seconds-t)<1e-11);
        assert(std::abs(crossing.line.height-expectedY)<1e-10);
        assert(std::abs(crossing.line.tickHeight-expectedY)>.001);
        auto past = longBall;
        past.position.z = sign*(halfLength+.005);
        assert(receive(past).line.seconds<0);
        auto back = b;
        back.velocity.z *= -1;
        assert(receive(back,vacuum).carry==Carry::net);
        back.velocity.y = 3;
        assert(receive(back,vacuum).carry==Carry::crossedBack);
        assert(receive(b).carry==Carry::doubleBounce);
        assert(receive(longBall).carry==Carry::longBall);
        std::printf("Receiving half %g, second bounce %.9f s at %.9f m\n",
                    sign,shortBall.next.seconds,shortBall.next.centre.z);
    }
    assert(receive({}).carry==Carry::invalid);
}
