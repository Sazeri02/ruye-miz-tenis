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

inline bool clears(Annotation a, double z, double h) {
    auto b = launch(a,1,-1,1,h);
    b.position.z = z;
    const auto p = predictFirst(b,120);
    assert(p.outcome != Outcome::failure);
    return p.outcome == Outcome::contact && p.first.kind == Impact::Table && p.first.centre.z < 0;
}

// Local clearance transition only. These launch heights bracket the
// low threshold of the descending topspin scenario, below an overshoot.
inline double threshold(Annotation a, double z) {
    double lo=1.2, hi=1.55;
    assert(!clears(a,z,lo) && clears(a,z,hi));
    for (int k=0;k<20;++k) {
        const double mid=(lo+hi)/2;
        if (clears(a,z,mid)) hi=mid;
        else lo=mid;
    }
    return hi;
}

inline void sensitivity() {
    const double base=threshold(outgoing,1.65);
    std::printf("Minimum launch height %.7f m\n",base);
    // Independent DOP853 integration of the assumed launch, minimizing
    // separation from the tape across |z| <= radius. The bracket width
    // after 20 halvings is 0.35/2^20 m.
    assert(std::abs(base-1.371266743)<4e-7);
    double previous = 0;
    for(double dz:{0.,0.03,0.10}) {
        double lo=2.,hi=0.;
        for(int sign:{-1,1}) for(int s:{-1,1}) for(int a:{-1,1}) for(int r:{-1,1}) {
            const double h=threshold({outgoing.speed+s*0.005,outgoing.elevationDegrees+a*0.05,
                outgoing.rpm+r*0.5},1.65+dz*sign);
            lo=std::min(lo,h);
            hi=std::max(hi,h);
        }
        assert(lo<base && hi>base && hi-lo>previous);
        if (dz==0) assert(hi-lo < 0.004);
        if (dz==0.10) assert(lo<1.40 && hi>1.40);
        previous = hi-lo;
        std::printf("Depth perturbation %.2f m: %.7f to %.7f m\n",dz,lo,hi);
    }
}

inline void evaluate() {
    sensitivity();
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
    assert(landed == 6 && std::abs(minGap-0.030172437)<1e-7);
}

} // namespace backhand
