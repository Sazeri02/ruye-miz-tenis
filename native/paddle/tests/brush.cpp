#include "paddle/paddle.hpp"
#include <cmath>
#include <cstdio>
#include <initializer_list>

// Sweep a diagonal brush through elastic recovery, sticking and gross
// sliding. The transition speeds differ by the normal restitution impulse.
static int transition() {
    using namespace tt;
    using namespace tt::paddle;
    int errors=0, recovered=0, stuck=0, sliding=0;
    for (double closing : {3.,4.,4.01,8.,16.}) {
        Equipment e;
        e.front.friction=.25;
        const double arrest=2.5*e.front.friction*closing;
        double previous=0;
        for (int i=0;i<=1024;++i) {
            const double slip=arrest*i/512;
            const BallState in{{0,0,.026},{.6*slip,.8*slip,-closing},{0,0,51}};
            const auto hit=sweep(in,{},{},Dt,e);
            if (!hit.hit || hit.outgoing.spin.z!=in.spin.z) { ++errors; continue; }
            const auto& out=hit.outgoing;
            const double x=out.velocity.x-.02*out.spin.y;
            const double y=out.velocity.y+.02*out.spin.x;
            const double residual=.6*x+.8*y;
            const double impulse=std::hypot(hit.impulse.x,hit.impulse.y);
            const double limit=hit.normalImpulse*e.front.friction;
            if (impulse+1e-14<previous || impulse>limit+1e-14 ||
                std::abs(.8*x-.6*y)>1e-12) ++errors;
            previous=impulse;
            if (closing>e.front.compressionOnset && i>0 && i<512) {
                ++recovered;
                if (hit.frictionLimited || residual>=0 ||
                    -residual>slip*e.front.tangentialReturn) ++errors;
            } else if (slip>2.5*e.front.friction*(closing+out.velocity.z)) {
                ++sliding;
                if (!hit.frictionLimited || residual<=0 || std::abs(impulse-limit)>1e-14) ++errors;
            } else {
                ++stuck;
                if (hit.frictionLimited || std::abs(residual)>1e-12) ++errors;
            }
        }
    }
    std::printf("diagonal brush: %d recovery, %d sticking, %d sliding, %d errors\n",
                recovered,stuck,sliding,errors);
    return errors || !recovered || !stuck || !sliding;
}

int main() {
    using namespace tt;
    using namespace tt::paddle;
    int errors = 0;
    double worst = 0;
    for (double elasticity : {0.,.4,1.}) {
        Equipment e;
        e.front = inverted; // Exercise the fixed elastic-return law.
        e.front.tangentialReturn = elasticity;
        for (double brush : {-9.,0.,9.}) {
            for (double spin : {-350.,0.,350.}) {
                for (double cut : {-4.,0.,4.}) {
                    PlayerState a,b;
                    b.paddle = {cut*Dt,brush*Dt,0};
                    const auto c = sweep({{0,0,.05},{0,0,-12},{spin,0,0}},a,b,Dt,e);
                    const auto& ball = c.outgoing;
                    // At the front contact, v_contact = v + omega x (0,0,-R).
                    const double slipX = ball.velocity.x-.02*ball.spin.y-cut;
                    const double slipY = ball.velocity.y+.02*ball.spin.x-brush;
                    const double residual = std::hypot(slipX-elasticity*cut,
                                                       slipY+elasticity*(spin*.02-brush));
                    if (!c.hit || residual>1e-9) ++errors;
                    if (residual>worst) worst = residual;
                }
            }
        }
    }
    Equipment slick;
    slick.front = {.8,.04,1,1};
    const auto slide = sweep({{0,0,.05},{0,0,-12},{550,0,0}}, {}, {},Dt,slick);
    if (!slide.hit || std::abs(slide.impulse.y+.04*slide.impulse.z)>1e-12) ++errors;
    std::printf("brush: %d errors, max separation slip error %.3g m/s\n",errors,worst);
    return errors || transition();
}
