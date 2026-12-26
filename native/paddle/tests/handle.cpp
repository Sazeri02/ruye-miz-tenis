#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    paddle::Equipment gear;
    gear.includeHandle = true;
    int hits = 0, repeats = 0;
    double worst = 0;
    for (int i=0; i<64; ++i) {
        const double y = -.106-.001*i;
        const BallState ball{{0,y,.095},{0,0,-55}};
        const auto c = paddle::sweep(ball,{},{},Dt,gear);
        if (!c.hit || c.surface!=paddle::Surface::Handle || c.faceWeight!=0) continue;
        ++hits;
        // Centered along X, the sphere touches the front generator.
        const double slope = .73*.005/.12;
        const double face = .73*(.013+(-y-.066)*.005/.12);
        worst = std::max(worst,std::abs(c.outgoing.position.z-.020*std::sqrt(1+slope*slope)-face));
        if (paddle::sweep(c.outgoing,{},{},Dt-c.time,gear).hit) ++repeats;
    }
    std::printf("handle: %d/64 hits, %d repeats, max centerline offset %.7g m\n",
                hits,repeats,worst);
    return hits!=64 || repeats || worst>1e-9;
}
