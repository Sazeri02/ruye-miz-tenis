#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <initializer_list>

// A planar sensitivity test using one annotated slow-motion stroke.
// All speeds are magnitudes. Direction signs and spin axes are hypotheses.
// It is not an independent measurement or a calibration of every rubber.
namespace {
using namespace tt;
constexpr double pi = 3.14159265358979323846, rad = pi/180, rpm = pi/30;
constexpr double inSpeed = 5.2, outSpeed = 17.33, swingSpeed = 14.2;
constexpr double inSpin = 3605*rpm, outSpin = 6437*rpm;

struct Plane { double z,y; };
Plane vector(double speed, double degrees) {
    return {speed*std::cos(rad*degrees),speed*std::sin(rad*degrees)};
}
Plane operator-(Plane a, Plane b) { return {a.z-b.z,a.y-b.y}; }
double dot(Plane a, Plane b) { return a.z*b.z+a.y*b.y; }

double spinResidual(double faceTilt) {
    // Change in shell spin = 3 times change in tangential speed / (2R).
    // For known velocities this relation is independent of rubber choice.
    auto in = vector(inSpeed,-17.3);
    in.z *= -1;
    const auto out = vector(outSpeed,8.9);
    return (outSpin+inSpin-75*dot(out-in,vector(1,90-faceTilt)))/rpm;
}

int directions() {
    int viable = 0;
    double best = 1e9;
    for (int i=0; i<64; ++i) {
        const auto sign = [i](int bit) { return i&(1<<bit) ? 1 : -1; };
        auto in = vector(inSpeed,17.3*sign(0));
        in.z *= -1;
        const auto out = vector(outSpeed,8.9*sign(1));
        const auto bat = vector(swingSpeed,27.9*sign(2));
        const auto n = vector(1,(90-65)*sign(3));
        const Plane tangent{-n.y,n.z};
        const double un = dot(bat-in,n), jn = dot(out-in,n);
        const double jt = dot(out-in,tangent);
        const double e = jn/un-1;
        const double slip = dot(bat-in,tangent)-.02*inSpin*sign(4);
        const double gain = 2.5*jt/slip;
        if (un<=0 || e<0 || e>1 || gain<0 || gain>2) continue;
        ++viable;
        const double delta = outSpin*sign(5)-inSpin*sign(4);
        best = std::min(best,std::abs(delta-75*jt)/rpm);
    }
    std::printf("reference: %d/64 passive sign choices, minimum spin discrepancy %.1f rpm\n",
                viable,best);
    return viable!=20 || best<600 || best>625 ||
           spinResidual(25)*spinResidual(28)>0;
}

struct Result { double speed, spin; };
Result simulate(paddle::Rubber rubber) {
    // Assume a 65 degree blade plane, upward brushing on a descending ball,
    // reversing the signed X spin. Center contact at half a tick.
    const auto n = vector(1,-25);
    const auto v = vector(inSpeed,-17.3);
    const auto bat = vector(swingSpeed,27.9);
    PlayerState a,b;
    const double half = Dt/2;
    a.rotation = b.rotation = {std::sin(12.5*rad),0,0,std::cos(12.5*rad)};
    a.paddle = {0,-half*bat.y,-half*bat.z};
    b.paddle = {0,half*bat.y,half*bat.z};
    const BallState in{{0,.026*n.y-half*v.y,.026*n.z+half*v.z},
                       {0,v.y,-v.z},{-inSpin,0,0}};
    paddle::Equipment blade;
    blade.front = rubber;
    const auto hit = paddle::sweep(in,a,b,Dt,blade);
    if (!hit.hit || std::abs(hit.time-half)>1e-9) return {};
    const auto& out = hit.outgoing;
    return {std::hypot(out.velocity.y,out.velocity.z),out.spin.x/rpm};
}
}

int main() {
    const auto original = simulate(paddle::inverted);
    const auto match = simulate(paddle::matchInverted);
    std::printf("match profile, assumed signs: %.3f m/s, %.1f rpm (differences %+.3f, %+.1f)\n",
                match.speed,match.spin,match.speed-outSpeed,match.spin-outSpin/rpm);
    auto testRubber = paddle::inverted;
    testRubber.tangentialReturn = .47;
    testRubber.lossSpeed = 8.8;
    const auto candidate = simulate(testRubber);
    std::printf("conditional fit: %.3f -> %.3f m/s, %.1f -> %.1f rpm\n",
                original.speed,candidate.speed,original.spin,candidate.spin);
    paddle::Equipment e;
    e.front = testRubber;
    const auto halfEnergy = paddle::sweep({{0,0,.05},{0,0,-8.8}}, {}, {},Dt,e);
    const double ratio = halfEnergy.outgoing.velocity.z/(8.8*e.front.restitution);
    return directions() || !(match.speed>0 && std::isfinite(match.spin)) ||
           std::abs(candidate.speed-outSpeed)>.02 ||
           std::abs(candidate.spin-outSpin/rpm)>650 ||
           std::abs(ratio*ratio-.5)>1e-10;
}
