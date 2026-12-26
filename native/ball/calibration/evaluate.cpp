// Numeric stdin only. Pass one static camera and a single unopposed
// flight. See docs/departments/02-ball-physics.md for units and ordering.
#include "ball/calibration/observations.hpp"
#include <cstdio>

namespace {
using namespace tt::ball;
using namespace tt::ball::observations;

bool read(Vector& v) {
    return std::scanf("%lf %lf %lf",&v.x,&v.y,&v.z)==3;
}

int evaluate() {
    Camera camera{};
    if (std::scanf("%lf %lf %lf",&camera.width,&camera.height,&camera.verticalDegrees)!=3)
        return 2;
    for (double& x : camera.world) if (std::scanf("%lf",&x)!=1) return 2;
    State b{};
    if (!read(b.position) || !read(b.velocity) || !read(b.spin)) return 2;
    Model model{};
    if (std::scanf("%lf %lf",&model.air.drag,&model.air.liftSlope)!=2
        || !(model.air.drag>=0 && model.air.drag<=2)
        || !(model.air.liftSlope>=0 && model.air.liftSlope<=2)) return 2;
    std::vector<Observation> track;
    Observation row{};
    int fields;
    while ((fields=std::scanf("%lf %lf %lf %lf",&row.seconds,&row.centre.u,
                              &row.centre.v,&row.radiusPx))!=EOF) {
        if (fields!=4) return 2;
        track.push_back(row);
    }
    const auto r = compare(camera,track,b,model,3*tt::Hz);
    if (r.verdict==Verdict::invalid || !std::isfinite(r.worstRatio)) return 2;
    std::printf("{\"samples\":%zu,\"within\":%s,\"max_px\":%.17g,\"max_ratio\":%.17g}\n",
                track.size(),r.verdict==Verdict::withinBounds ? "true" : "false",
                r.worstPixelError,r.worstRatio);
    return 0;
}
} // namespace

int main() {
    const int status = evaluate();
    if (status) std::fprintf(stderr,"Invalid camera, launch or observation sequence.\n");
    return status;
}
