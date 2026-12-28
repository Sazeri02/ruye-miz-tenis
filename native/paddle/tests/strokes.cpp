#include "paddle/counter.hpp"
#include <cmath>
#include <cstdio>

namespace {
using namespace tt;
using namespace tt::ball;
using namespace tt::paddle;

// Synthetic incoming states, face pitch in radians and translations in m/s.
// No stroke type or target position is passed to the contact solver.
struct Stroke {
    const char* name;
    BallState incoming;
    double pitch;
    Vec3 blade;
};
constexpr Stroke shots[] = {
    {"loop",  {{0,1.06,-1.60},{-.2,-1.30, -6},{-140,30,-12}},-.13,{.35, 6.0,3.5}},
    {"push",  {{0,.965,-1.02},{-.2,-.35,  -4},{  55,30,-12}}, .30,{.35,-1.6,2.0}},
    {"block", {{0,1.04,-1.48},{-.2, .70, -11},{-280,30,-12}},-.15,{}}
};

// Rotate the entire shot by a half turn for the opposite end.
Vec3 turn(Vec3 v, double side) { return {side*v.x,v.y,side*v.z}; }

bool trial(const Stroke& shot, double tilt, double time, double side) {
    const auto& in = shot.incoming;
    const BallState start{turn(in.position,side),turn(in.velocity,side),turn(in.spin,side)};
    const auto at = flight(start,time);
    const auto end = flight(start,Dt);
    const double angle = shot.pitch+tilt;
    const Vec3 n{0,std::sin(angle),side*std::cos(angle)};
    const Vec3 v = turn(shot.blade,side);
    const Vec3 centre = at.position-n*(radius+Equipment{}.halfDepth);
    const double s = std::sin(angle/2), c = std::cos(angle/2);
    PlayerState a,b;
    a.rotation = b.rotation = side>0 ? Quat{-s,0,0,c} : Quat{0,c,s,0};
    a.paddle = centre-v*time;
    b.paddle = centre+v*(Dt-time);

    Equipment fixed;
    fixed.front = inverted;
    const auto old = sweepFlight(start,end,a,b,Dt,fixed);
    const auto hit = sweepFlight(start,end,a,b);
    if (!hit.hit || !old.hit || hit.time!=old.time || std::abs(hit.time-time)>1e-9 ||
        hit.faceWeight!=1 || hit.frictionLimited || hit.surface!=paddle::Surface::Front ||
        hit.normalImpulse>=old.normalImpulse) return false;
    // A change of heading alone can change the travel-relative spin. Check
    // that each of these loaded shots actually gained tangential impulse.
    if (norm(cross(n,hit.impulse))<=norm(cross(n,old.impulse))+1e-12) return false;
    const auto before = spinFrame(old.outgoing), after = spinFrame(hit.outgoing);
    if (!before || !after) return false;
    const auto original = placement(old), landing = placement(hit);
    if (original.first!=Landing::Table || landing.first!=Landing::Table ||
        original.centre.z*side<=0 || landing.centre.z*side<=0) return false;
    if (side==1 && tilt==0 && time==Dt*.5)
        std::printf("%s: top %.3f -> %.3f rad/s, speed %.3f -> %.3f m/s, depth %.3f -> %.3f m\n",
            shot.name,before->top,after->top,norm(old.outgoing.velocity),
            norm(hit.outgoing.velocity),original.centre.z,landing.centre.z);

    // Full 3D torque follows the same impulse as translation. No independent
    // spin boost is allowed, including on a tilted face carrying sidespin.
    const Vec3 spinDelta = cross(n,hit.outgoing.velocity-at.velocity)*(-1.5/radius);
    if (norm(hit.outgoing.spin-at.spin-spinDelta)>1e-4) return false;
    if (v.y>0) return after->top>before->top && before->top>0;
    if (v.y<0) return after->top<before->top && before->top<0;
    // A stationary block retains some of the incoming world-space spin.
    // With travel reversed this is backspin, even on a grippy rubber.
    return before->top<after->top && after->top<0 &&
           norm(hit.outgoing.velocity)<norm(old.outgoing.velocity);
}
} // namespace

int main() {
    int total=0, errors=0;
    for (const auto& shot : shots) for (double side : {-1.,1.})
    for (double phase : {.1,.5,.9}) for (int i=-5;i<=5;++i) {
        ++total;
        if (!trial(shot,i*.001,phase*Dt,side)) {
            if (!errors) std::fprintf(stderr,"%s failed on side %+.0f, phase %.1f, tilt %d mrad\n",
                                      shot.name,side,phase,i);
            ++errors;
        }
    }
    std::printf("stroke flights: %d trials, %d errors\n",total,errors);
    return errors!=0;
}
