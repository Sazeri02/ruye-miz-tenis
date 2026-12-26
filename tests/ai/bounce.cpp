#include <cassert>
#include "ai/flight.hpp"
#include <cmath>
#include <cstdio>

using namespace tt::ai::detail;
int main() {
    double sum = 0;
    int observed = 0;
    for (float kick : {.72f,.84f,.92f,1.04f,1.14f})
    for (int offset = 0; offset < 100; ++offset) {
        Flight flight;
        for (int i = -24; i <= 12; ++i) {
            const float t = (i - offset / 100.f)/240;
            const float z = .6f + 6.f*t*(t > 0 ? kick : 1.f);
            const float y = .02f + (t > 0 ? 2.45f : -2.8f) * t - 4.905f*t*t;
            flight.observe({t,{0,y,z},0});
        }
        const auto hit = flight.predict(.05,1.56);
        if (hit.playable) {
            ++observed;
            sum += std::abs(hit.spinCue - (kick-.92f)*4);
        }
    }
    assert(observed == 500 && sum / observed < .001);
    std::printf("%d/500 visible rebounds. Kick cue mean absolute error %.5f\n",observed,sum/observed);
}
