#include "engine/engine.hpp"
#include "ball/ball.hpp"
#include "paddle/paddle.hpp"
#include "centre.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    using namespace tt::ball;
    int cases=0, errors=0, blocked=0, clear=0, shortBall=0, reversal=0;
    double worstSpin=0, worstImpulse=0, worstSpeed=0;
    // Isolate the engine's event ordering and both rubber sides using
    // imposed over-table poses. These are independent of player reach.
    for (int player : {0,1}) for (bool front : {false,true})
    for (double height : {.872,.9125,.933,.958,1.02})
    for (double speed : {.35,1.,2.5,6.,12.})
    for (double vertical : {-.35,.15})
    for (double brush : {-5.,-2.,0.,2.,5.})
    for (double top : {-550.,-220.,0.,220.,550.}) {
        ++cases;
        const double s=player ? -1. : 1.;
        Snapshot a;
        engine::Components components;
        engine::initialize(a,components,1);
        a.phase=Phase::rally;
        a.ball={{.18,height,s*.12},{0,vertical,s*speed},{s*top,0,0}};
        const double t=.0017;
        const auto at=flight(a.ball,t);
        auto& bat=a.players[player];
        bat.paddle=at.position+Vec3{0,-brush*t,s*.026};
        bat.rotation=(front==(s>0)) ? Quat{0,1,0,0} : Quat{};
        auto b=a;
        ++b.tick;
        auto& end=b.players[player];
        end.paddle.y+=brush*Dt;
        const auto hit=paddle::sweepFlight(a.ball,flight(a.ball,Dt),bat,end);
        const auto face=front ? paddle::Surface::Front : paddle::Surface::Back;
        Events events{};
        if (!hit.hit || hit.surface!=face || !engine::contacts(a,b,events) ||
            events.count!=1 || events.items[0].kind!=Kind::paddle ||
            events.items[0].side!=player || b.ball.velocity.z*s>=0) {
            ++errors; continue;
        }
        const double closing=std::abs(at.velocity.z);
        const double expected=mass*(closing+centre::rebound(closing));
        const double slip=at.velocity.y-s*radius*at.spin.x-brush;
        const double limit=paddle::matchInverted.friction*expected;
        const double jt=std::clamp(-mass*centre::gain(closing,slip)*slip/2.5,-limit,limit);
        BallState out=at;
        out.velocity=out.velocity+Vec3{0,jt,-s*expected}*(1/mass);
        out.spin.x-=s*1.5*jt/(mass*radius);
        const auto exact=flight(out,Dt-t);
        worstSpin=std::max(worstSpin,norm(b.ball.spin-exact.spin));
        worstImpulse=std::max(worstImpulse,std::abs(hit.normalImpulse-expected));
        worstSpeed=std::max(worstSpeed,norm(b.ball.velocity-exact.velocity));
        if(exact.spin.x*b.ball.spin.x<0 && std::abs(exact.spin.x)>1e-4) ++errors;
        if(top*s*b.ball.spin.x<0) ++reversal;
        for(int i=0;i<240;++i) {
            const auto shot=advance(b.ball);
            if (shot.exhausted) { ++errors; break; }
            if (shot.count) {
                if (shot.contacts[0].kind!=Impact::Table) ++blocked;
                else if(shot.contacts[0].centre.z*s>0) ++shortBall;
                else ++clear;
                break;
            }
            if (b.ball.position.z*s<-.02) { ++clear; break; }
        }
    }
    std::printf("engine counter: %d cases, %d errors, %d blocked, %d cleared, %d short, "
                "%d reversals, max spin error %.3g rad/s, impulse %.3g N s, speed %.3g m/s\n",
                cases,errors,blocked,clear,shortBall,reversal,worstSpin,worstImpulse,worstSpeed);
    return errors || cases!=blocked+clear+shortBall || !reversal || !blocked || !clear ||
           worstSpin>1e-4 || worstImpulse>1e-8 || worstSpeed>1e-5;
}
