#pragma once

#include "ball/trajectory.hpp"
#include <cassert>
#include <cstdio>

namespace backhand {
using namespace tt::ball;

struct Annotation {
    double speed, elevationDegrees, rpm;
};

// Numeric annotations only. Elevation axis and spin direction are hypotheses.
constexpr Annotation incoming{5.2,17.3,3605};
constexpr Annotation outgoing{17.33,8.9,6437};

inline State launch(Annotation a, int end, int elevation, int topspin, double height) {
    constexpr double radians = 3.14159265358979323846/180;
    const double angle = elevation*a.elevationDegrees*radians;
    return {{0,height,end*1.65},
            {0,a.speed*std::sin(angle),-end*a.speed*std::cos(angle)},
            {-end*topspin*a.rpm*6*radians,0,0}};
}

// Compute actual centre-plane clearance, not the height at the nearest tick.
inline double clearance(State start) {
    double lo = 0, hi = tt::Dt;
    State at{};
    for (int i=0; i<32; ++i) {
        const double mid = (lo+hi)/2;
        Trajectory t(start,1);
        assert(t.sample(mid,at));
        if (at.position.z*start.position.z > 0) lo = mid;
        else hi = mid;
    }
    return at.position.y-netY-radius;
}

inline void evaluate() {
    int landed = 0;
    double minGap = 1;
    for (int end : {-1,1}) for (int angle : {-1,1}) for (int spin : {-1,1}) {
        const State in = launch(incoming,-end,angle,spin,1.2);
        assert(std::abs(norm(in.velocity)-5.2)<1e-12);
        const auto force = acceleration(in.velocity,in.spin,{});
        assert(spin*(force.y+gravity+0.5*Air{}.density*area/mass
                         * Air{}.drag*incoming.speed*in.velocity.y) < 0);
        for (int h=10; h<=16; ++h) {
            State b = launch(outgoing,end,angle,spin,h/10.);
            double gap = -1;
            for (int tick=0; tick<120; ++tick) {
                const auto start = b;
                auto r = advance(b);
                assert(!r.exhausted);
                if (start.position.z*end > 0 && b.position.z*end <= 0) gap = clearance(start);
                if (!r.count) continue;
                const auto& c = r.contacts[0];
                if (c.kind == Impact::Table && c.centre.z*end < 0) {
                    ++landed;
                    assert(gap>0 && angle == -1 && spin == 1);
                    minGap = std::min(minGap,gap);
                }
                break;
            }
        }
    }
    std::printf("Backhand hypotheses landing first on far court %d/56, min gap %.6f m\n",
                landed,minGap);
    assert(landed == 6 && std::abs(minGap-0.02569)<1e-5);
}

} // namespace backhand
