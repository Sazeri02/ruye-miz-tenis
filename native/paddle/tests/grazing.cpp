#include "paddle/paddle.hpp"
#include <initializer_list>
#include <chrono>
#include <cmath>
#include <cstdio>

int main() {
    using namespace tt;
    PlayerState a,b;
    b.rotation = {0,0,std::sin(.1),std::cos(.1)};
    int errors = 0;
    const auto start = std::chrono::steady_clock::now();
    for (double offset : {0.,1e-9,1e-7,1e-5,-1e-7}) {
        BallState ball{{.11,0,.026+offset},{-40,0,0}};
        const auto hit = paddle::sweep(ball,a,b);
        if (hit.hit!=(offset<0)) ++errors;
    }
    const auto elapsed = std::chrono::steady_clock::now()-start;
    std::printf("grazing: %d errors, %.3f ms total\n",errors,
                std::chrono::duration<double,std::milli>(elapsed).count());
    return errors;
}
