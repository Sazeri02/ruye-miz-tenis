// Numeric stdin only. Pass one static camera and a single unopposed
// flight. See docs/departments/02-ball-physics.md for units and ordering.
#include "ball/calibration/observations.hpp"
#include <cstdio>
#include <cstdlib>
#include <string_view>

namespace {
using namespace tt::ball;
using namespace tt::ball::observations;

bool read(Vector& v) {
    return std::scanf("%lf %lf %lf",&v.x,&v.y,&v.z)==3;
}

int evaluate(int argc, char** argv) {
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
    if (argc>1) {
        if (std::string_view(argv[1])!="--offset-ms" || argc<3 || track.empty()) return 2;
        // A common clock shift applies to the entire track. Never choose
        // independent shifts per frame or clip a segment to improve its fit.
        std::vector<double> consistent;
        unsigned tested = 0;
        double previous = -std::numeric_limits<double>::infinity();
        for (int i=2; i<argc; ++i) {
            char* end = nullptr;
            const double ms = std::strtod(argv[i],&end);
            if (*end || argv[i]==end || !std::isfinite(ms) || !(ms>previous)) return 2;
            previous = ms;
            const double seconds = ms/1000;
            if (track.front().seconds+seconds<0 || track.back().seconds+seconds>3) continue;
            const auto r = compare(camera,track,b,model,3*tt::Hz,seconds);
            if (r.verdict==Verdict::invalid) return 2;
            if (r.verdict==Verdict::withinBounds) consistent.push_back(ms);
            ++tested;
        }
        if (!tested) return 2;
        std::printf("{\"tested\":%u,\"out_of_range\":%u,\"within_ms\":[",
                    tested,static_cast<unsigned>(argc-2)-tested);
        for (std::size_t i=0; i<consistent.size(); ++i)
            std::printf("%s%.17g",i?",":"",consistent[i]);
        std::puts("]}");
        return 0;
    }
    const auto r = compare(camera,track,b,model,3*tt::Hz);
    if (r.verdict==Verdict::invalid || !std::isfinite(r.worstRatio)) return 2;
    std::printf("{\"samples\":%zu,\"within\":%s,\"max_px\":%.17g,\"max_ratio\":%.17g}\n",
                track.size(),r.verdict==Verdict::withinBounds ? "true" : "false",
                r.worstPixelError,r.worstRatio);
    return 0;
}
} // namespace

int main(int argc, char** argv) {
    const int status = evaluate(argc,argv);
    if (status) std::fprintf(stderr,"Invalid camera, launch, observation sequence or offsets.\n");
    return status;
}
