#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <initializer_list>
int main() {
    using namespace tt;
    int wrong = 0;
    double largest = 0;
    for (double y : {-.070,-.095,-.120,-.150,-.181}) {
        for (double z : {.002,.008,.019,.026}) {
            const BallState ball{{0,y,z},{0,0,-4}};
            const auto hit = paddle::sweep(ball,{},{});
            if (!hit.hit || hit.time!=0 || hit.surface!=paddle::Surface::Handle) ++wrong;
            const auto& center = hit.outgoing.position;
            const double r = y==-.181 ? .0181 : .013+(-center.y-.066)*.005/.12;
            const double slope = y==-.181 ? 0 : .73*.005/.12;
            const double gap = (center.z-.73*r)/std::hypot(1.,slope);
            largest = std::max(largest,std::abs(.020-gap));
        }
    }
    std::printf("overlap: %d wrong surfaces, maximum separation error %.9g m\n",wrong,largest);
    return wrong || largest>1e-10;
}
