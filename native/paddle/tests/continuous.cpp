#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

namespace {
using namespace tt;
using namespace tt::paddle;

constexpr double radius = .020;
Vec3 operator+(Vec3 a, Vec3 b) { return {a.x+b.x,a.y+b.y,a.z+b.z}; }
Vec3 operator-(Vec3 a, Vec3 b) { return {a.x-b.x,a.y-b.y,a.z-b.z}; }
Vec3 operator*(Vec3 a, double k) { return {a.x*k,a.y*k,a.z*k}; }
double length(Vec3 a) { return std::sqrt(a.x*a.x+a.y*a.y+a.z*a.z); }

// Start just *inside* the wood along a known ellipse normal. The nearest
// exit is on the wall, even though both flat faces are also close.
bool restoredRim() {
    Equipment e;
    e.includeHandle = false;
    int wrong = 0, repeats = 0;
    double normalError = 0, depthError = 0;
    for (int i=0; i<512; ++i) {
        const double phi = i*.39;
        const double c = std::cos(phi), s = std::sin(phi);
        const Vec3 point{e.halfWidth*c,e.halfHeight*s,(i%2 ? .002 : -.002)};
        const Vec3 gradient{c/e.halfWidth,s/e.halfHeight,0};
        const auto normal = gradient*(1/length(gradient));
        const double inset = (i%32)*.0001;
        const BallState start{point-normal*inset,normal*(-7)};
        const auto hit = sweep(start,{},{},Dt,e);
        if (!hit.hit || hit.time!=0 || hit.surface!=Surface::Edge ||
            hit.faceWeight!=0 || length(hit.point-point)>1e-12 ||
            length(hit.outgoing.position-(point+normal*radius))>1e-12) { ++wrong; continue; }
        normalError = std::max(normalError,length(hit.normal-normal));
        depthError = std::max(depthError,std::abs(hit.separation-(radius+inset)));
        if (sweep(hit.outgoing,{},{},Dt,e).hit ||
            sweep({start.position,normal*7},{},{},Dt,e).hit) ++repeats;
    }
    // The wall may be closer even for a stroke that came through the
    // rubber. The backward path reaches the front/back before the wall.
    for (double sign : {-1.,1.}) for (int i=-32; i<=32; ++i) {
        const BallState ball{{.074,0,sign*.003},{i*.1,0,-15*sign}};
        const auto hit = sweep(ball,{},{},Dt,e);
        if (!hit.hit || hit.time!=0 || hit.normal.z*sign<.999999 ||
            std::abs(hit.separation-.023)>1e-12 || hit.outgoing.velocity.z*sign<=0) ++wrong;
    }
    std::printf("restored rim: %d wrong, %d repeats, normal error %.3g, depth error %.3g m\n",
                wrong,repeats,normalError,depthError);
    return !wrong && !repeats && normalError<1e-12 && depthError<1e-12;
}

// The ball starts in a slight overlap and separates before returning
// within one tick. Tangential acceleration must not erase this window.
bool shallowReturn() {
    int missed = 0, falseHits = 0;
    double worst = 0;
    for (int i=1; i<=128; ++i) for (double sign : {-1.,1.}) {
        const double first = Dt*(.1+.003*i);
        const double last = first+Dt*.4;
        const auto state = [&](double t, double shift) {
            const double z = .026+4.9*(t-first)*(last-t)-shift;
            return BallState{{t*(4+30*t),0,sign*z},
                             {4+60*t,0,sign*4.9*(first+last-2*t)}};
        };
        const auto hit = sweepFlight(state(0,0),state(Dt,0),{},{});
        if (!hit.hit || hit.time<=0 || hit.separation!=0 || hit.normal.z*sign<.999999)
            ++missed;
        else worst = std::max(worst,std::abs(hit.time-last));
        // Lower the apex to the contact plane. Without clearance there
        // must be no second impulse.
        const double shift = 4.9*(last-first)*(last-first)/4;
        if (sweepFlight(state(0,shift),state(Dt,shift),{},{}).hit) ++falseHits;
    }
    std::printf("shallow return: %d missed, %d false hits, max error %.3g s\n",
                missed,falseHits,worst);
    return !missed && !falseHits && worst<1e-9;
}

// At the rim, motion tangent to the initial normal can create clearance
// even when acceleration points straight into the initial support plane.
bool cornerReturn() {
    int missed = 0, falseHits = 0;
    double worst = 0, normalError = 0;
    for (int i=1; i<=128; ++i) for (double sign : {-1.,1.}) {
        const double t = Dt*(.2+.8*i/128);
        const double a = 4+i*.1;
        const double speed = std::sqrt(2*radius*a)+.1;
        const double z = std::sqrt(2*radius*a-a*a*t*t);
        const double b = (z-speed)/t;
        const auto state = [&](double u) {
            return BallState{{.075+radius-a*u*u,0,sign*(.006+u*(speed+b*u))},
                             {-2*a*u,0,sign*(speed+2*b*u)}};
        };
        const auto hit = sweepFlight(state(0),state(Dt),{},{});
        if (!hit.hit || hit.time<=0 || hit.separation!=0) { ++missed; continue; }
        worst = std::max(worst,std::abs(hit.time-t));
        const Vec3 normal{1-a*t*t/radius,0,sign*z*t/radius};
        normalError = std::max(normalError,length(hit.normal-normal));
        if (sweepFlight(state(0),state(.99*t),{},{},.99*t).hit) ++falseHits;
    }
    std::printf("rim return: %d missed, %d false hits, max error %.3g s, normal error %.3g\n",
                missed,falseHits,worst,normalError);
    return !missed && !falseHits && worst<1e-9 && normalError<1e-7;
}

// A high-speed crossing can land exactly on a component's bounding
// sphere or box. Transform the known endpoint to match coordinates.
bool exactEndpoints() {
    int missedHead = 0, missedGrip = 0, falseHits = 0;
    double worst = 0;
    for (int i=0; i<512; ++i) for (bool handle : {false,true}) {
        PlayerState from, to;
        const double a = .017*i;
        const double c = std::cos(a), s = std::sin(a);
        from.rotation = to.rotation = {std::sin(a/2),0,0,std::cos(a/2)};
        from.paddle = {.23,1.08,1.53};
        const Vec3 drive{2,-1,3};
        to.paddle = from.paddle+drive*Dt;
        const double y = handle ? -.186 : .079;
        const double z = handle ? 0 : .006;
        const Vec3 arm{0,c*y-s*z,s*y+c*z};
        const Vec3 normal = arm*(1/length(arm));
        const double speed = 15+(i%50);
        BallState start{from.paddle+arm+normal*(radius+speed*Dt),drive-normal*speed};
        const auto hit = sweep(start,from,to);
        if (!hit.hit || (hit.surface==Surface::Handle)!=handle ||
            length(hit.normal-normal)>1e-9 || length(hit.point-(to.paddle+arm))>1e-10)
            ++(handle ? missedGrip : missedHead);
        else worst = std::max(worst,std::abs(hit.time-Dt));
        start.position = start.position+normal*1e-8;
        if (sweep(start,from,to).hit) ++falseHits;
    }
    std::printf("endpoint: %d missed heads, %d missed grips, %d false hits, max error %.3g s\n",
                missedHead,missedGrip,falseHits,worst);
    return !missedHead && !missedGrip && !falseHits && worst<1e-11;
}

// A short chord of the rounded corner can intersect the swept ball for
// less than 100 ns. Both tick endpoints are clear. The tangent
// component amplifies timing bias into normal and rebound errors.
bool fastGlance() {
    int missed = 0, falseHits = 0;
    double timeError = 0, normalError = 0, speedError = 0;
    const Equipment e;
    for (int i=0; i<512; ++i) {
        const double u = .2+(i%64)*.017;
        const double sign = i%2 ? -1 : 1;
        const Vec3 n{std::cos(u),0,sign*std::sin(u)};
        const Vec3 tangent{std::sin(u),0,-sign*std::cos(u)};
        const Vec3 point{.075,0,sign*.006};
        const double t = Dt*(.26+.45*(i%101)/101);
        const double approach = .005+(i%32)*.0005;
        const Vec3 velocity = tangent*(35+i%25)-n*approach;
        const Vec3 center = point+n*radius;
        const auto hit = sweep({center-velocity*t,velocity},{},{});
        if (!hit.hit || hit.time<=0 || hit.separation!=0) { ++missed; continue; }
        timeError = std::max(timeError,std::abs(hit.time-t));
        normalError = std::max(normalError,length(hit.normal-n));
        const auto out = hit.outgoing.velocity;
        const Rubber& face = sign>0 ? e.front : e.back;
        const double restitution = e.rim.restitution*n.x*n.x+face.restitution*n.z*n.z;
        speedError = std::max(speedError,std::abs(out.x*n.x+out.z*n.z-restitution*approach));
        const Vec3 parallel = tangent*50;
        if (sweep({center-parallel*t,parallel},{},{}).hit ||
            sweep(hit.outgoing,{},{},Dt-hit.time).hit) ++falseHits;
    }
    std::printf("fast glance: %d missed, %d false hits, time %.3g s, normal %.3g, speed %.3g m/s\n",
                missed,falseHits,timeError,normalError,speedError);
    return !missed && !falseHits && timeError<1e-12 && normalError<1e-9 && speedError<1e-7;
}

// The distance to the solid is zero anywhere inside the wood. A rise
// of one radius from such a point need not clear the actual surface.
bool deepReturn() {
    int missed = 0, falseHits = 0;
    for (double sign : {-1.,1.}) for (int i=1; i<=64; ++i) {
        const double inset = .005*i/64;
        const auto arc = [&](double lift) {
            const double speed = sign*4*lift/Dt;
            const Vec3 center{0,0,sign*(.006-inset)};
            return sweepFlight({center,{0,0,speed}},{center,{0,0,-speed}},{},{});
        };
        if (arc(radius+.5*inset).hit || arc(radius+inset).hit) ++falseHits;
        const double lift = radius+1.5*inset;
        const double t = Dt*.5*(1+std::sqrt(1-(radius+inset)/lift));
        const auto hit = arc(lift);
        if (!hit.hit || hit.separation!=0 || std::abs(hit.time-t)>1e-10) ++missed;
    }
    std::printf("interior return: %d missed, %d false hits\n",missed,falseHits);
    return !missed && !falseHits;
}

// A sub-threshold face speed can still produce a closing rim contact.
// Construct a tiny positive slab gap and a fast lateral crossing.
bool nearParallel() {
    int missed = 0, falseHits = 0;
    for (double sign : {-1.,1.}) for (int i=1; i<=64; ++i) {
        const double vz = (1+i*.125)*1e-9;
        const double gap = vz*Dt*.25;
        const Vec3 position{.075+40*Dt*.5,0,sign*(.026+gap)};
        const auto hit = sweep({position,{-40,0,-sign*vz}},{},{});
        if (!hit.hit || hit.time<Dt*.49 || hit.time>=Dt*.5 ||
            !(hit.normal.x>0 && hit.normal.z*sign>.99999)) ++missed;
        if (sweep({position,{-40,0,sign*vz}},{},{}).hit) ++falseHits;
    }
    std::printf("near parallel: %d missed, %d false hits\n",missed,falseHits);
    return !missed && !falseHits;
}

// A spinning ellipse can release an overlap at the long axis and catch
// the stationary ball after the short axis passes. A circle only slides.
bool spinningRim() {
    int missed = 0, falseHits = 0;
    double timeError = 0, normalError = 0;
    Equipment e;
    e.includeHandle = false;
    for (int i=1; i<=128; ++i) {
        const double angle = .15+.009*i;
        const double c = std::cos(angle), s = std::sin(angle);
        const Vec3 gradient{c/e.halfWidth,-s/e.halfHeight,0};
        const Vec3 n = gradient*(1/length(gradient));
        const Vec3 p{e.halfWidth*c,-e.halfHeight*s,0};
        const Vec3 q = p+n*radius;
        const double distance = length(q);
        // Rotation maps q to the world +Y axis on the closing pass.
        const double turn = std::atan2(q.x,q.y);
        const double sign = i%2 ? 1 : -1;
        const Vec3 normal{sign*(q.y*n.x-q.x*n.y)/distance,
                          (q.x*n.x+q.y*n.y)/distance,0};
        PlayerState to;
        to.rotation = {0,0,sign*std::sin(1.55),std::cos(1.55)};
        const BallState ball{{0,distance,0},{}};
        const auto hit = sweep(ball,{},to,Dt,e);
        if (!hit.hit || hit.time<=0 || hit.separation!=0 || hit.surface!=Surface::Edge)
            ++missed;
        else {
            timeError = std::max(timeError,std::abs(hit.time-Dt*turn/3.1));
            normalError = std::max(normalError,length(hit.normal-normal));
        }
        auto circle = e;
        circle.halfWidth = circle.halfHeight = distance-radius;
        if (sweep(ball,{},to,Dt,circle).hit) ++falseHits;
    }
    std::printf("spinning rim: %d missed, %d false hits, time %.3g s, normal %.3g\n",
                missed,falseHits,timeError,normalError);
    return !missed && !falseHits && timeError<1e-11 && normalError<1e-9;
}

// A centre restored exactly on the midplane has two equally near exits.
// Mirror the approach to exercise both possible directions.
bool midplane() {
    int wrong = 0;
    for (int i=0; i<128; ++i) for (double sign : {-1.,1.}) {
        PlayerState bat;
        const double a = .17*i;
        bat.rotation = {0,std::sin(a/2),0,std::cos(a/2)};
        bat.paddle = {.28,1.16,-1.42};
        const Vec3 normal{sign*std::sin(a),0,sign*std::cos(a)};
        const auto hit = sweep({bat.paddle,normal*(-20)},bat,bat);
        if (!hit.hit || hit.time!=0 || length(hit.normal-normal)>1e-12 ||
            std::abs(hit.separation-.026)>1e-12 ||
            length(hit.point-(bat.paddle+normal*.006))>1e-12 ||
            sweep(hit.outgoing,bat,bat).hit) ++wrong;
    }
    std::printf("midplane: %d wrong faces or repeat hits\n",wrong);
    return !wrong;
}
}

int main() {
    const bool checks[] = {restoredRim(), midplane(), shallowReturn(), cornerReturn(),
                           exactEndpoints(), fastGlance(), deepReturn(), nearParallel(),
                           spinningRim()};
    for (bool pass : checks) if (!pass) return 1;
}
