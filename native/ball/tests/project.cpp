#include "ball/calibration/observations.hpp"
#include <cstdio>

using namespace tt::ball::observations;
int main() {
    Camera c{};
    if (std::scanf("%lf %lf %lf",&c.width,&c.height,&c.verticalDegrees)!=3) return 2;
    for (double& v : c.world) if (std::scanf("%lf",&v)!=1) return 2;
    if (!c.valid()) return 2;
    tt::Vec3 p{};
    Pixel pixel{};
    int n;
    while ((n=std::scanf("%lf %lf %lf",&p.x,&p.y,&p.z))!=EOF) {
        if (n!=3 || !c.project(p,pixel)) return 2;
        std::printf("%.17g %.17g\n",pixel.u,pixel.v);
    }
}
