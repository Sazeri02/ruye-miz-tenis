#include "paddle/support.hpp"
#include <cstdio>
#include <cmath>
int main() {
    using namespace tt;
    int errors=0, suppressed=0;
    for(int i=0;i<128;++i) {
        const double y=.011+.00006*i;
        const double z=.017;
        if(std::hypot(y,z)<=.02) return 2;
        paddle::Support support;
        support.observe({0,.9125,.02},{0,0,1});
        BallState ball{{0,.9125+y,z},{0,1,-1}};
        paddle::Contact c;
        c.hit=true; c.time=.003; c.normal={0,0,-1}; c.outgoing=ball;
        if (support.settle(0,c,ball)) ++errors;
        if (support.sustained(0,c)) ++suppressed;
    }
    printf("over tape: %d false constraints, %d suppressed\n",errors,suppressed);
    return errors||suppressed;
}
