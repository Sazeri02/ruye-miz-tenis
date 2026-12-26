#include "ball/calibration/pass.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

namespace {
using namespace tt::ball;
using namespace tt::ball::calibration;

void planeCrossing() {
    Model vacuum{};
    vacuum.air.density = 0;
    vacuum.table = {1,0};
    const double drop = tableY+radius+0.5*gravity*0.30*0.30;
    double maxError = 0;
    for (int sign : {-1,1}) {
        const State b{{0,drop,sign*1.75},{0,0,-sign*8.0},{}};
        for (int i=0; i<100; ++i) {
            const double target = -sign*(1.40+i*0.007);
            auto pass = track(b,target,150,vacuum);
            assert(pass.end == End::crossing);
            const double expected = (1.75+std::abs(target))/8;
            maxError = std::max(maxError,std::abs(pass.seconds-expected));
            assert(std::abs(pass.receiver.position.z-target)<1e-9);
            assert(std::abs(pass.bounce.seconds-0.30)<1e-10);
        }
        assert(track(b,0,120,vacuum).end == End::invalid);
        assert(track(b,sign*2.,120,vacuum).end == End::invalid);
        assert(track(b,-sign*2.,12,vacuum).end == End::expired);
    }
    assert(maxError<1e-10);
    std::printf("200 analytic returns, peak crossing time error %.4g s\n",maxError);
}

void exclusions() {
    assert(track({{0,.86,.12},{0,0,-10},{}},-1.8,120).end == End::net);
    assert(track({{0,1.8,1.5},{0,0,-20},{}},-1.8,120).end == End::missed);
    assert(track({{1,.2,1.5},{0,-4,-2},{}},-1.8,120).end == End::floor);
    assert(track({{0,.8,1},{0,-4,-1},{}},-1.8,120).end == End::missed);
}
}

int main() {
    planeCrossing();
    exclusions();
}
