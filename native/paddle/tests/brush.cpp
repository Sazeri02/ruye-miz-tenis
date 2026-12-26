#include "paddle/paddle.hpp"
#include <cmath>
#include <cstdio>
#include <initializer_list>

int main() {
    using namespace tt;
    using namespace tt::paddle;
    int errors = 0;
    double worst = 0;
    for (double elasticity : {0.,.4,1.}) {
        Equipment e;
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
    return errors;
}
