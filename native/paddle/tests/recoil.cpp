#include "paddle/paddle.hpp"
#include "centre.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

namespace {
using namespace tt;
using namespace tt::paddle;
Vec3 operator+(Vec3 a, Vec3 b) { return {a.x+b.x,a.y+b.y,a.z+b.z}; }
Vec3 operator-(Vec3 a, Vec3 b) { return {a.x-b.x,a.y-b.y,a.z-b.z}; }
Vec3 operator*(Vec3 a, double k) { return {a.x*k,a.y*k,a.z*k}; }
Vec3 cross(Vec3 a, Vec3 b) {
    return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};
}
double dot(Vec3 a, Vec3 b) { return a.x*b.x+a.y*b.y+a.z*b.z; }
double length(Vec3 v) { return std::sqrt(dot(v,v)); }
Vec3 rotateZ(Vec3 a, double angle) {
    const double s = std::sin(angle), c = std::cos(angle);
    return {c*a.x-s*a.y,s*a.x+c*a.y,a.z};
}
constexpr double m = .0027, inertia = 2*m*.02*.02/3;
double energy(BallState b) {
    return m*dot(b.velocity,b.velocity)+inertia*dot(b.spin,b.spin);
}

// In a vertical cross-section the head can turn only about X. Eliminate
// the normal impulse analytically to check shear and the load it induces.
int brushRecoil() {
    Equipment e;
    e.front.friction = .25;
    const auto& r = e.front;
    const double d = e.halfDepth, h = e.halfHeight;
    double worst = 0;
    int errors = 0, cases = 0;
    // Keep one ball radius of clearance from the shaft at the lower hit.
    for (double M : {.01,.17}) for (double y : {-.045,0.,.045}) {
        e.effectiveMass = M;
        const double I = M*(h*h/4+d*d/3);
        const double normal = 1/m+1/M+y*y/I, coupling = -y*d/I;
        const double tangent = 2.5/m+1/M+d*d/I-coupling*coupling/normal;
        for (double u : {3.,10.,24.}) for (int slip=-32; slip<=32; ++slip) {
            ++cases;
            const BallState ball{{0,y,.026+u*.002},{0,0,-u},{slip/.02,0,0}};
            const auto hit = sweep(ball,{},{},Dt,e);
            if (!hit.hit || hit.surface!=Surface::Front) { ++errors; continue; }
            const double stop = -(slip+coupling*u/normal)/tangent;
            const double sign = stop<0 ? -1 : 1;
            const double capacity = r.friction*u/(normal+sign*r.friction*coupling);
            const double reserve = std::max(0.,1-std::abs(stop)/capacity);
            const double gain = 1+r.tangentialReturn*reserve*std::max(0.,1-r.compressionOnset/u);
            const double cap = capacity*(1+centre::rebound(u)/u);
            const double jt = std::clamp(stop*gain,-cap,cap);
            const double jn = (u+centre::rebound(u)-coupling*jt)/normal;
            if (hit.frictionLimited!=(std::abs(stop)*gain>cap)) ++errors;
            worst = std::max(worst,std::hypot(jt-hit.impulse.y,jn-hit.impulse.z));
        }
    }
    std::printf("recoil brush: %d trials, %d errors, max impulse error %.3g N s\n",
                cases,errors,worst);
    return errors || worst>1e-12;
}
}

int main() {
    Equipment e;
    e.effectiveMass = .17; // fixture input, no claim of measured mass
    const double M = e.effectiveMass;
    PlayerState p;
    const auto center = sweep({{0,0,.05},{0,0,-10}},p,p,Dt,e);
    const auto outer = sweep({{.070,0,.05},{0,0,-10}},p,p,Dt,e);
    const double analytic = (M*centre::rebound(10)-10*m)/(M+m);
    if (!center.hit || !outer.hit || std::abs(center.outgoing.velocity.z-analytic)>1e-10 ||
        outer.outgoing.velocity.z>=center.outgoing.velocity.z) return 1;
    double worstLinear = 0, worstAngular = 0, worstNormal = 0;
    int errors = 0;
    for (bool loaded : {false,true}) for (int i=0; i<4096; ++i) {
        const double angle = i*.007, sign = i%2 ? 1 : -1;
        const double speed = 1+i%40;
        const double t = Dt*.65;
        p.rotation = {0,0,std::sin(angle/2),std::cos(angle/2)};
        e.front = e.back = loaded ? matchInverted : (i%3 ? inverted : antiSpin);
        if (!loaded) e.front.tangentialReturn = e.back.tangentialReturn = (i%17)/16.;
        Vec3 point = rotateZ({.005*(i%21-10),.004*(i%23-11),sign*.026},angle);
        Vec3 v{double(i%11-5),double(i%29-14),-sign*speed};
        const BallState ball{point-v*t, v, {double(i%821-410),250,70}};
        const auto c = sweep(ball,p,p,Dt,e);
        if (!c.hit) { ++errors; continue; }
        const auto& out = c.outgoing;
        const Vec3 w = rotateZ(c.deltaOmega,-angle);
        const double a = e.halfWidth, h = e.halfHeight, d = e.halfDepth;
        const Vec3 L = rotateZ({w.x*M*(h*h/4+d*d/3),w.y*M*(a*a/4+d*d/3),
                                w.z*M*(a*a+h*h)/4},angle);
        const Vec3 linear = (out.velocity-v)*m;
        const Vec3 angular = cross(out.position,linear)+(out.spin-ball.spin)*inertia;
        worstLinear = std::max(worstLinear,length(linear+c.deltaVelocity*M));
        worstAngular = std::max(worstAngular,length(angular+L));
        const Vec3 surface = c.deltaVelocity+cross(c.deltaOmega,c.point);
        const double expected = loaded ? centre::rebound(speed) : speed*e.front.restitution;
        worstNormal = std::max(worstNormal,std::abs(dot(out.velocity-surface,c.normal)-expected));
        const double bladeEnergy = M*dot(c.deltaVelocity,c.deltaVelocity)+dot(c.deltaOmega,L);
        const double normal = std::abs(c.impulse.z);
        const double margin = e.front.friction*normal-std::hypot(c.impulse.x,c.impulse.y);
        if (std::abs(c.normalImpulse-normal)>1e-12 ||
            (c.frictionLimited && std::abs(margin)>1e-12)) ++errors;
        if (energy(out)+bladeEnergy > energy(ball)+1e-11 ||
            std::hypot(c.impulse.x,c.impulse.y)>e.front.friction*std::abs(c.impulse.z)+1e-12)
            ++errors;
    }
    std::printf("recoil: %d errors, max residuals P %.3g, L %.3g, normal speed %.3g\n",
                errors,worstLinear,worstAngular,worstNormal);
    return errors || worstLinear>1e-12 || worstAngular>1e-12 || worstNormal>1e-9 ||
           brushRecoil();
}
