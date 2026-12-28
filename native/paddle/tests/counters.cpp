#include "paddle/paddle.hpp"
#include "centre.hpp"
#include "ball/flight.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

// Mirror both ends across the net. In this convention a topspin ball
// travelling toward positive Z has positive X spin. A return can reverse
// the spin vector or retain its sign and change from topspin to backspin.
int main() {
    using namespace tt;
    using namespace tt::ball;
    int errors=0, cases=0, limited=0, reversed=0, retained=0;
    double peakSpin=0, peakImpulse=0, peakMirror=0;
    enum class Trial { BackAnti, FrontFixed, FrontMatch };
    for (double tilt : {-.35,-.12,0.,.15,.42})
    for (double closing : {.05,.25,1.,3.,7.,12.})
    for (double cut : {-5.,-1.,0.,2.,5.})
    for (double brush : {-8.,-1.,0.,1.,8.})
    for (double top : {-650.,-180.,0.,180.,650.})
    for (Trial profile : {Trial::BackAnti,Trial::FrontFixed,Trial::FrontMatch}) {
        const bool front=profile!=Trial::BackAnti;
        const bool match=profile==Trial::FrontMatch;
        double previous=0;
        for (double side : {-1.,1.}) {
            ++cases;
            const Vec3 n{0,std::sin(tilt),side*std::cos(tilt)};
            const Vec3 up{0,std::cos(tilt),-side*std::sin(tilt)};
            const double half=-side*tilt*.5, s=std::sin(half), c=std::cos(half);
            PlayerState a;
            a.paddle={.12,.968,-side*.24};
            a.rotation = front==(side>0) ? Quat{s,0,0,c} : Quat{0,c,s,0};
            PlayerState b=a;
            b.paddle=b.paddle+up*(brush*Dt);
            const auto relative = up*(cut-brush)-n*closing;
            const BallState incoming{a.paddle+n*.026-relative*.002,
                                     up*cut-n*closing,{-top*side,0,0}};
            paddle::Equipment e;
            if (profile==Trial::FrontFixed) e.front=paddle::inverted;
            e.back=paddle::antiSpin;
            const auto material=front ? e.front : e.back;
            const auto hit=paddle::sweep(incoming,a,b,Dt,e);
            const auto face=front ? paddle::Surface::Front : paddle::Surface::Back;
            if(!hit.hit || hit.surface!=face || hit.faceWeight!=1) { ++errors; continue; }

            const double outgoing=match ? centre::rebound(closing) : closing*material.restitution;
            const double jn=mass*(closing+outgoing);
            const double slip=cut-brush-radius*top;
            const double gain=match ? centre::gain(closing,slip) : material.grip;
            const double stick=-mass*gain*slip/2.5;
            const double limit=material.friction*jn;
            const double jt=std::clamp(stick,-limit,limit);
            const double expected=1.5*jt/(mass*radius)-top;
            const double result=side*hit.outgoing.spin.x;
            peakSpin=std::max(peakSpin,std::abs(expected-result));
            peakImpulse=std::max(peakImpulse,std::abs(dot(hit.impulse,n)-jn));
            if(hit.frictionLimited) ++limited;
            if (std::abs(std::abs(stick)-limit)>1e-12 &&
                hit.frictionLimited!=(std::abs(stick)>limit)) ++errors;
            if (std::abs(hit.normalImpulse-jn)>1e-12) ++errors;
            if(top*result>1e-7) ++reversed;
            if(top*result<-1e-7) ++retained;
            if(side>0) peakMirror=std::max(peakMirror,std::abs(result-previous));
            previous=result;
            const double rebound=dot(hit.outgoing.velocity-hit.surfaceVelocity,n);
            const double tangent=dot(hit.impulse,up);
            if(std::abs(rebound-outgoing)>1e-10 ||
               std::abs(tangent-jt)>1e-12 || tangent*slip>1e-12 ||
               std::abs(tangent)>limit+1e-12) ++errors;
        }
    }
    std::printf("near-net: %d cases, %d errors, %d capped, %d reversed, %d retained"
                ", peak spin %.3g, normal impulse %.3g, mirror %.3g\n",
                cases,errors,limited,reversed,retained,peakSpin,peakImpulse,peakMirror);
    return errors || !limited || !reversed || !retained ||
           peakSpin>1e-9 || peakImpulse>1e-12 || peakMirror>1e-9;
}
