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
        assert(receive(longBall,vacuum).carry==Carry::longBall);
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
