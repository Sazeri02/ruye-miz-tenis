#include "backhand.hpp"
#include <cassert>
#include <cstdio>

namespace {
using namespace tt::ball;

struct Coefficients {
    double drag, lift;
};

// Recover the dimensionless coefficients from world acceleration for
// horizontal travel along +Z with pure backspin about -X.
Coefficients measure(double speed, double spinRatio) {
    const auto a = acceleration({0,0,speed},{-spinRatio*speed/radius,0,0},{});
    const double scale = .5*Air{}.density*area*speed*speed/mass;
    return {-a.z/scale,(a.y+gravity)/scale};
}

void measurements() {
    // Sakai et al. (2016) J2340102, Tables 1 and 2, present study.
    // Front camera means and reported standard deviations. The speeds
    // assume kinematic viscosity 1.5e-5 m²/s and our 40 mm diameter.
    const auto flat = measure(15,0);
    const auto loop = measure(15,1);
    const auto fast = measure(33.75,.5);
    const auto shoulder = measure(33.75,.48);
    std::printf("Cd/Cl at Re 40000: %.5f/%.5f %.5f/%.5f, 90000: %.5f/%.5f %.5f/%.5f\n",
        flat.drag,flat.lift,loop.drag,loop.lift,fast.drag,fast.lift,shoulder.drag,shoulder.lift);
    assert(std::abs(flat.drag-.421)<.008 && flat.lift==0);
    assert(std::abs(loop.drag-.419)<.009 && std::abs(loop.lift-.322)<.010);
    assert(std::abs(fast.drag-.324)<.012 && std::abs(fast.lift+.005)<.018);
    assert(std::abs(shoulder.drag-.354)<.017);
    // Same experiment, side camera.
    assert(std::abs(flat.drag-.421)<.018 && std::abs(shoulder.drag-.358)<.016);
}

// Numerical references, not observed trajectories. Solve the planar ODE
// independently with DOP853 from y=3, horizontal +Z, pure topspin. The
// ball traverses the changing drag/lift profiles during these 20 ticks.
void freeArcs() {
    struct Arc { double speed, spinRatio, y, z, finalSpeed; };
    constexpr Arc cases[]{
        {15,    0,   2.967487302,1.165147393,13.05602904},
        {15,    1,   2.905138030,1.161743651,13.09781778},
        {26.25, .55, 2.897413094,1.954609489,21.10697536},
        {33.75, .48, 2.951966222,2.501939489,26.87632807},
        {33.75, .50, 2.948194484,2.521402174,27.25653279}
    };
    double positionError = 0, speedError = 0;
    for (const auto& arc : cases) {
        State b{{0,3,0},{0,0,arc.speed},{arc.spinRatio*arc.speed/radius,0,0}};
        for (int i=0; i<20; ++i) {
            const auto r = advance(b);
            assert(!r.exhausted && !r.count);
        }
        const auto distance = norm(b.position-Vector{0,arc.y,arc.z});
        const auto speed = norm(b.velocity);
        assert(distance<1e-6 && std::abs(speed-arc.finalSpeed)<1e-5);
        positionError = std::max(positionError,distance);
        speedError = std::max(speedError,std::abs(speed-arc.finalSpeed));
        std::printf("v %.2f S %.2f -> y %.8f z %.8f v %.8f\n",
                    arc.speed,arc.spinRatio,b.position.y,b.position.z,speed);
    }
    std::printf("Peak errors %.3g m, %.3g m/s\n",positionError,speedError);
}

void counterLoop() {
    // docs/reference/observations.json supplies magnitudes. The descending
    // topspin interpretation and launch geometry are hypotheses. Compare
    // the first table impact to the independent planar solution.
    for (int end : {-1,1}) {
        const auto b = backhand::launch(backhand::outgoing,end,-1,1,1.4);
        const auto p = predictFirst(b,120);
        assert(p.outcome==Outcome::contact && p.first.kind==Impact::Table);
        assert(std::abs(p.first.seconds-.142274971)<1e-8);
        assert(std::abs(p.first.centre.z+end*.432540187)<1e-7);
    }
    const auto& shot = backhand::outgoing;
    std::printf("Counter-loop magnitudes %g %g %g\n",shot.speed,shot.elevationDegrees,shot.rpm);
}

void mixedSpin() {
    // Cross the Reynolds and spin-ratio transitions at oblique angles
    // with axial spin. Compare the live step with 32 free substeps per tick.
    double positionError = 0, velocityError = 0;
    for (double speed : {11.5,15.,17.33,26.25,33.75,42.})
    for (double ratio : {.18,.34,.36,.47,.49,.58,.75,1.})
    for (double angle : {0.,.78,1.56,2.34,3.12}) {
        const double omega = ratio*speed/radius;
        State b{{.15,3,1.65},{0,0,-speed},
                {-omega*std::cos(angle),omega*std::sin(angle),.12*speed/radius}};
        auto fine = b;
        for (int i=0;i<24;++i) {
            const auto before = b;
            const auto r = advance(b);
            assert(!r.count && !r.exhausted);
            const double kineticChange = .5*(dot(b.velocity,b.velocity)-
                                              dot(before.velocity,before.velocity));
            assert(kineticChange+gravity*(b.position.y-before.position.y)<=0);
            for (int j=0;j<32;++j) fine = flight(fine,fixedStep/32);
            positionError = std::max(positionError,norm(b.position-fine.position));
            velocityError = std::max(velocityError,norm(b.velocity-fine.velocity));
            assert(norm(b.spin-fine.spin)<1e-9);
        }
    }
    std::printf("Mixed spin peak split %.3g m, %.3g m/s\n",positionError,velocityError);
    assert(positionError<5e-7 && velocityError<5e-6);
}

void forceBounds() {
    // Include both sides of the interpolation domain and stress extrapolation.
    for (double speed : {.1,5.2,11.25,13.,15.,17.33,22.5,26.25,30.,33.75,70.}) {
        for (int i=0; i<=200; ++i) {
            const double ratio = i*.01;
            const auto c = measure(speed,ratio);
            assert(c.drag>0 && c.drag<=Air{}.drag+1e-12);
            assert(c.lift>=-1e-12 && c.lift<=std::min(Air{}.maxLift,Air{}.liftSlope*ratio)+1e-12);
            // Tilt the transverse axis. Axial spin cannot change the
            // instantaneous lift or drag for this extension of the fit.
            const double spin = ratio*speed/radius;
            const Vector v{0,0,speed}, w{-.6*spin,.8*spin,450};
            const Vector a = acceleration(v,w,{}) + Vector{0,gravity,0};
            const Vector expected = Vector{.8*c.lift,.6*c.lift,-c.drag} *
                                    (.5*Air{}.density*area*speed*speed/mass);
            assert(norm(a-expected)<1e-10);
        }
    }
    assert(norm(acceleration({},{0,500,0},{})-Vector{0,-gravity,0})==0);
}

void spinDecay() {
    // Historical 3–5% loss over 0.5 s is a broad sanity check only.
    State b{{0,4,0},{0,0,25},{340,-460,170}};
    const Vector initial = b.spin;
    for (int i=0;i<tt::Hz/2;++i) {
        const auto r = advance(b);
        assert(!r.exhausted && !r.count);
    }
    const double ratio = norm(b.spin)/norm(initial);
    assert(ratio>.95 && ratio<.97 && norm(b.spin-initial*ratio)<1e-9);
    std::printf("Half-second spin retained %.6f\n",ratio);
}
}

int main() {
    measurements();
    freeArcs();
    counterLoop();
    forceBounds();
    mixedSpin();
    spinDecay();
}
