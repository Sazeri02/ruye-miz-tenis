#pragma once

#include "ball/ball.hpp"
#include <cassert>
#include <cstdio>

namespace rebound {
using namespace tt::ball;

// Check both the standard tick and the shorter intervals used around
// paddle contacts. These isolated shots permit at most one table hit.
inline Contact tick(State& b, const Model& m, int parts, bool expectHit) {
    Contact hit{};
    unsigned count = 0;
    for (int i=0; i<parts; ++i) {
        const auto r = advance(b,m,fixedStep/parts);
        assert(!r.exhausted && r.count<=1);
        if (r.count) {
            hit = r.contacts[0];
            assert(hit.kind==Impact::Table);
            hit.seconds += i*fixedStep/parts;
            ++count;
        }
    }
    assert(count==unsigned(expectHit));
    return hit;
}

// ITTF 2.1.3, with height measured from the bottom of the ball.
// Compare the incoming and outgoing speeds with independent solutions
// of vertical quadratic drag, then locate the apex between game ticks.
inline void uniformDrop() {
    const Model m{};
    const double k = .5*m.air.density*area*m.air.drag/mass;
    const double down = std::sqrt(-gravity*std::expm1(-2*k*.30)/k);
    const double up = std::sqrt(gravity*std::expm1(2*k*.23)/k);
    double worst = 0;
    for (double x : {-halfWidth,-.25,0.,.25,halfWidth})
    for (double z : {-halfLength,-.5,.5,halfLength}) for (int parts : {1,7}) {
        State b{{x,tableY+radius+.30,z},{},{}};
        unsigned count = 0;
        bool apex = false;
        for (int i=0; i<120*parts; ++i) {
            const auto before = b;
            const auto r = advance(b,m,fixedStep/parts);
            assert(!r.exhausted && b.position.x==x && b.position.z==z);
            if (r.count) {
                const auto& c = r.contacts[0];
                assert(r.count==1 && c.kind==Impact::Table);
                assert(std::abs(c.incoming.y+down)<1e-9 && std::abs(c.outgoing.y-up)<1e-9);
                ++count;
            }
            if (before.velocity.y>0 && b.velocity.y<=0) {
                const double t = std::atan(before.velocity.y*std::sqrt(k/gravity))/std::sqrt(k*gravity);
                assert(t>=0 && t<=fixedStep/parts);
                const auto peak = flight(before,t,m.air);
                worst = std::max(worst,std::abs(peak.position.y-tableY-radius-.23));
                apex = true;
            }
        }
        assert(count==1 && apex);
    }
    std::printf("30 cm drop at 20 locations, peak error %.4g m\n",worst);
    assert(worst<2e-9);
}

// Check spin transfer in a local orthonormal frame on both the face
// and the rounded edge. Spin around the contact normal adds no slip.
inline void spinTransfer() {
    Model m{};
    m.air.density = m.air.spinDecay = 0;
    double error = 0;
    int rolling = 0, sliding = 0;
    for (double side : {-1.,0.,1.}) for (double down : {1.,4.,9.})
    for (double top : {-680.,0.,400.,680.,1200.})
    for (double yaw : {-600.,0.,600.}) for (double roll : {-400.,0.,400.}) {
        const Vector n{side*.6,side ? .8 : 1.,0}, across{n.y,-n.x,0};
        const Vector point{side*halfWidth,tableY,.5};
        const Vector spin = across*top+n*yaw+Vector{0,0,roll};
        State b{point+n*radius,Vector{0,0,8}-n*down,spin};
        const auto c = tick(b,m,1,true);
        const Vector slip = across*(radius*roll)+Vector{0,0,8-radius*top};
        const double mu = m.table.friction+m.table.slipSlope*std::clamp(slip.z,-14.,14.);
        const double normal = dot(c.outgoing-c.incoming,n);
        const Vector impulse = c.outgoing-c.incoming-n*normal;
        // A thin shell loses 2.5 units of slip per unit of tangential
        // impulse per mass. Sliding friction must stop at zero slip.
        const double stop = .4*norm(slip), cap = mu*normal;
        if (stop<=cap) ++rolling;
        else ++sliding;
        const auto expected = stop>0 ? slip*(-std::min(stop,cap)/norm(slip)) : Vector{};
        error = std::max(error,norm(impulse-expected));
        // Angular momentum about the point of impact is conserved.
        assert(norm(cross(n,impulse)+(b.spin-spin)*(2*radius/3))<1e-10);
    }
    std::printf("Spin transfer %d rolling, %d sliding, peak %.4g m/s\n",rolling,sliding,error);
    assert(rolling && sliding && error<1e-10);
}

// ITTF 2.1.2 excludes the vertical sides. Build a vacuum trajectory
// through a known first touch above, at or below the equator. A rising
// ball can begin the tick below the top in all three cases.
inline void upperEdge() {
    Model vacuum{};
    vacuum.air.density = 0;
    double peak = 0;
    int hits = 0, misses = 0;
    for (double sx : {-1.,0.,1.}) for (double sz : {-1.,0.,1.}) {
        if (sx==0 && sz==0) continue;
        const Vector point{sx*halfWidth,tableY,sz ? sz*halfLength : .5};
        const Vector axis = sx && sz ? Vector{.6*sx,0,.8*sz} : Vector{sx,0,sz};
        // At zero vertical speed the first touch is the apex, so
        // both substep endpoints can lie below the tabletop.
        for (double horizontal : {.1,8.}) for (double vertical : {-15.,0.,2.})
        for (double h : {-1e-9,0.,1e-9,.0005})
        for (int phase : {1,5,9,13,16}) for (int parts : {1,7,31}) {
            const double t = fixedStep*phase/17;
            const Vector offset = axis*std::sqrt(radius*radius-h*h)+Vector{0,h,0};
            const Vector velocity = Vector{0,vertical,0}-axis*horizontal;
            assert(dot(offset,velocity)<0);
            State b{point+offset-velocity*t+Vector{0,-.5*gravity*t*t,0},
                    velocity+Vector{0,gravity*t,0},{}};
            const auto c = tick(b,vacuum,parts,h>0);
            if (h>0) {
                ++hits;
                assert(c.normal.y>0);
                peak = std::max(peak,std::abs(c.seconds-t));
            } else ++misses;
        }
    }
    std::printf("Upper edge %d legal, %d excluded, peak %.4g s\n",hits,misses,peak);
    assert(peak<1e-10);
}

// In vacuum, v^2/R > g*n.y gives a strict local distance minimum.
// An exact tangent has no closing impulse. A nanometre either side
// must still distinguish a real clip from a clear miss.
inline void tangencies() {
    Model m{};
    m.air.density = 0;
    int cases = 0;
    for (double x : {.3,.6}) for (double speed : {-8.,-.8,.8,8.})
    for (double t : {.0002,.0007,.0013,fixedStep/2})
    for (double gap : {-1e-9,0.,1e-9}) for (int parts : {1,7,32}) {
        const Vector n{x,std::sqrt(1-x*x),0};
        const Vector v{speed*n.y,-speed*n.x,0};
        const Vector p = Vector{halfWidth,tableY,.5}+n*(radius+gap);
        State b{p-v*t+Vector{0,-.5*gravity*t*t,0},v+Vector{0,gravity*t,0},{}};
        const auto c = tick(b,m,parts,gap<0);
        if (gap<0) assert(c.seconds<t && dot(c.incoming,c.normal)<0);
        ++cases;
    }
    std::printf("Rim tangencies and signed clearances %d cases\n",cases);
}

// Sidespin curves the ball back towards the table after it has
// separated from support. Bracket re-entry on the free trajectory.
inline void spinRecapture() {
    double peak = 0;
    for (double sx : {-1.,1.}) for (double sz : {-1.,1.})
    for (double speed : {.446,.45,.455,.46,.47}) {
        const State start{{sx*halfWidth,tableY+radius,.5*sz},
                          {sx*speed,0,-14*sz},{0,600*sx*sz,0}};
        auto gap = [&](double t) {
            const auto p = flight(start,t).position;
            return std::hypot(sx*p.x-halfWidth,p.y-tableY)-radius;
        };
        double lo = .0001, hi = fixedStep;
        assert(gap(lo)>0 && gap(hi)<0);
        for (int i=0; i<40; ++i) {
            const double mid = (lo+hi)*.5;
            if (gap(mid)>0) lo = mid;
            else hi = mid;
        }
        for (int parts : {1,7,31,128}) {
            auto b = start;
            const auto c = tick(b,{},parts,true);
            peak = std::max(peak,std::abs(c.seconds-hi));
            assert(c.normal.x*sx>0 && c.normal.y>0);
        }
        auto b = start;
        tt::Events events{};
        assert(step(b,42,events) && events.count==1);
        const auto& e = events.items[0];
        assert(e.kind==tt::Kind::table && e.tick==42 && e.side==(sz>0 ? 0 : 1));
    }
    std::printf("Spinning edge recapture peak %.4g s\n",peak);
    assert(peak<1e-8);

    // Reduced seeds from an independent spin sweep. Lift can first
    // separate the ball on the face, at the boundary or on the rim.
    for (State b : {
        State{{.75951098939590156,.78,.5},{1.4453211641,0,-13.8379851775},
              {380.55561832,-434.49101569,-532.97122694}},
        State{{.76209719071304416,.78,.5},{.4487652378,0,14.2631027475},
              {-13.45845941,-517.21913684,41.17109491}},
        State{{.77949407549384764,.77054520735260368,.6},
              {.001590354349565,-.002562927496329,-12.77630043},
              {274.04333143,1.17911166,-714.24877583}}
    }) {
        auto fine = b;
        const auto a = tick(b,{},1,true);
        const auto ref = tick(fine,{},256,true);
        assert(std::abs(a.seconds-ref.seconds)<1e-7);
        assert(norm(b.velocity-fine.velocity)<1e-5);
    }
}

// At t = entry the centre crosses the end line, already inside the
// corner sphere. It then clears the straight rim and falls back onto
// it. Height is still increasing at the end of the first substep.
inline void cornerEntry() {
    Model vacuum{};
    vacuum.air.density = 0;
    double peak = 0;
    int cases = 0;
    for (double entry : {.0003,.0005,.0007})
    for (double depth : {.2e-6,.5e-6,1e-6})
    for (double sx : {-1.,1.}) for (double sz : {-1.,1.})
    for (bool swap : {false,true}) {
        const Vector corner{sx*halfWidth,tableY,sz*halfLength};
        const Vector across = swap ? Vector{0,0,sz} : Vector{sx,0,0};
        const Vector along = swap ? Vector{sx,0,0} : Vector{0,0,sz};
        // Analytic vacuum trajectory relative to the corner. The first
        // crossing precedes entry, where the distance is below one radius.
        auto offset = [&](double t) {
            const double u = t-entry;
            return across*(.016-.01*u) - along*(12*u)
                 + Vector{0,.012-depth+u*(.025-.5*gravity*u),0};
        };
        double lo = 0, hi = entry;
        for (int j=0; j<48; ++j) {
            const double mid = (lo+hi)*.5;
            if (norm(offset(mid))>radius) lo = mid;
            else hi = mid;
        }
        State b{corner+offset(0),Vector{0,.025+gravity*entry,0}-across*.01-along*12,{}};
        auto split = b;
        const auto c = tick(b,vacuum,1,true);
        peak = std::max(peak,std::abs(c.seconds-hi));
        assert(norm(c.normal-offset(hi)*(1/radius))<1e-8);
        tick(split,vacuum,31,true);
        assert(norm(b.velocity-split.velocity)<1e-7);
        assert(norm(b.spin-split.spin)<1e-5);
        ++cases;
    }
    std::printf("Corner first contact %d cases, peak analytic %.4g s\n",cases,peak);
    assert(peak<1e-10);
}

// In the absence of drag, friction and spin decay, neither lift nor
// the normal reaction may change mechanical energy. Vary the speed
// around the rim independently of the much larger speed along it.
inline void rimPressure() {
    Model m{};
    m.table.friction = m.table.slipSlope = m.air.drag = m.air.spinDecay = 0;
    auto energy = [](const State& b) {
        return gravity*b.position.y+.5*dot(b.velocity,b.velocity);
    };
    double drift = 0, error = 0;
    for (double angle : {.01,.2,.4,.8,1.2})
    for (double around : {-.12,-.015,0.,.015,.12})
    for (double along : {8.,15.})
    for (double yaw : {-600.,0.,600.}) for (double top : {0.,600.}) {
        const Vector n{std::sin(angle),std::cos(angle),0};
        State b{Vector{halfWidth,tableY,.5}+n*radius,
                {around*n.y,-around*n.x,along},{top,yaw,0}};
        auto fine = b;
        const double before = energy(b);
        tick(b,m,1,false);
        drift = std::max(drift,std::abs(energy(b)-before));
        tick(fine,m,256,false);
        error = std::max(error,norm(b.velocity-fine.velocity));
    }
    std::printf("Spinning rim 300 cases, drift %.4g J/kg, split %.4g m/s\n",drift,error);
    assert(drift<1e-10 && error<2e-6);
}

} // namespace rebound
