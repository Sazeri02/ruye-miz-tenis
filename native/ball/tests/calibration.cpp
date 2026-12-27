#include "ball/calibration/pass.hpp"
#include "ball/calibration/timing.hpp"
#include "returns.hpp"
#include "ball/calibration/observations.hpp"
#include "backhand.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

namespace {
using namespace tt::ball;
using namespace tt::ball::calibration;

// Reviewed local frame brackets in a 25 fps sequence, supplied by the studio.
// These bound visible stroke phases. Ball/paddle contact may be occluded.
constexpr std::array<Window,4> windows{{
    {12./25,14./25}, {29./25,31./25}, {39./25,42./25}, {51./25,54./25}
}};

void timing() {
    const auto fit = align(windows,{.68,.42,.48});
    assert(fit.result==Match::possible);
    assert(std::abs(fit.first.earliest-.48)<1e-12 && std::abs(fit.first.latest-.56)<1e-12);
    assert(align(windows,{.60,.32,.36}).result==Match::incompatible);
    assert(align(windows,{.60,0,.36}).result==Match::invalid);
    auto bad = windows;
    bad[3].latest = std::nan("");
    assert(align(bad,{.68,.42,.48}).result==Match::invalid);

    // Independent integer-frame oracle. Each duration is admissible in
    // isolation. Some triples disagree on the shared middle strokes.
    int possible = 0, total = 0;
    for (int a=15;a<=19;++a) for (int b=8;b<=13;++b) for (int c=9;c<=15;++c) {
        int earliest = 15, latest = 11;
        for (int origin=12;origin<=14;++origin) {
            const int x = origin+a, y = x+b, z = y+c;
            if (x<29 || x>31 || y<39 || y>42 || z<51 || z>54) continue;
            earliest = std::min(earliest,origin);
            latest = std::max(latest,origin);
        }
        auto r = align(windows,{a/25.,b/25.,c/25.});
        assert((r.result==Match::possible)==(latest>=earliest));
        if (r.result==Match::possible) {
            assert(std::abs(r.first.earliest-earliest/25.)<1e-12);
            assert(std::abs(r.first.latest-latest/25.)<1e-12);
            ++possible;
        }
        ++total;
    }
    std::printf("Consistent integer-frame sequences %d of %d\n",possible,total);
}

void linkedReturns() {
    constexpr double targets[]{.68,.42,.48};
    for (const auto& example : returns::examples) {
        const Vector start{0,1.05,example.depth};
        const auto series = simulate(start,example.strokes,windows,240);
        assert(series.completed==3 && series.alignment.result==Match::possible);
        double peak = 0;
        for (std::size_t i=0;i<3;++i) {
            const auto& p = series.legs[i];
            assert(p.receiver.position.y>=.85 && p.receiver.position.y<=1.25);
            assert(p.bounce.centre.z*p.receiver.position.z>0);
            peak = std::max(peak,std::abs(p.seconds-targets[i]));
        }
        assert(peak < .002);
        std::printf("Depth %.2f m, max midpoint error %.3f ms, start [%.6f,%.6f] s\n",
                    example.depth,peak*1000,series.alignment.first.earliest,
                    series.alignment.first.latest);

        auto miss = example.strokes;
        miss[1].velocity = {0,-10,1};
        assert(simulate(start,miss,windows,240).completed==1);
        auto late = windows;
        late[3] = {2.5,2.6};
        assert(simulate(start,example.strokes,late,240).alignment.result==Match::incompatible);
    }
}

observations::Camera broadside() {
    // One of several camera hypotheses from the studio framing check.
    const Vector eye{11.708,7.029,0};
    const Vector target{0,1.313,0};
    const auto back = (eye-target)*(1/norm(eye-target));
    const Vector right{0,0,-1};
    const Vector up = cross(back,right);
    return {640,360,22,{0,0,-1,0,up.x,up.y,up.z,0,back.x,back.y,back.z,0,
                        eye.x,eye.y,eye.z,1}};
}

void cameraChecks() {
    using namespace observations;
    auto camera = broadside();
    Pixel pixel{};
    assert(camera.project({0,1.313,0},pixel));
    assert(std::abs(pixel.u-320)<1e-9 && std::abs(pixel.v-180)<1e-9);
    assert(!camera.project({30,10,0},pixel));
    for (int i=0;i<6;++i) {
        auto invalid = camera;
        if (i==0) invalid.width=0;
        if (i==1) invalid.height=-1;
        if (i==2) invalid.verticalDegrees=190;
        if (i==3) invalid.world[2]=1;
        if (i==4) invalid.world[4]=1;
        if (i==5) invalid.world[15]=0;
        assert(!invalid.valid());
    }
    const auto b = backhand::launch(backhand::outgoing,1,-1,1,1.4);
    Trajectory reference(b,120);
    std::vector<Observation> frames;
    for (int k=1;k<=6;++k) {
        State at{};
        const double time = k/25.;
        assert(reference.sample(time,at) && camera.project(at.position,pixel));
        frames.push_back({time,pixel,1});
        int retained=0;
        for (double cd : {.4,.44,.47,.50,.54}) for (double slope : {.48,.60,.72}) {
            Model m{};
            m.air.drag=cd;
            m.air.liftSlope=slope;
            const auto result = compare(camera,frames,b,m,120);
            assert(result.verdict!=Verdict::invalid);
            // Independent pre-bounce integration and projection at 80 ms.
            // These two models straddle the unchanged 1 px acceptance radius.
            if (k==2 && slope==.60 && (cd==.4 || cd==.54)) {
                const double expectedPx = cd==.4 ? 1.002865 : .972215;
                assert(std::abs(result.worstPixelError-expectedPx)<1e-6);
            }
            retained+=result.verdict==Verdict::withinBounds;
        }
        std::printf("Broadside at frame %d retained %d/15 models\n",k,retained);
        constexpr int expected[]{15,10,5,2,2,2};
        assert(retained==expected[k-1]);
    }
    auto invalid=frames;
    invalid[1].seconds=invalid[0].seconds;
    assert(compare(camera,invalid,b,{},120).verdict==Verdict::invalid);
    invalid=frames;
    invalid[0].centre.u=650;
    assert(compare(camera,invalid,b,{},120).verdict==Verdict::invalid);
    frames.back().centre.v+=2.;
    assert(compare(camera,frames,b,{},120).verdict==Verdict::outsideBounds);
}

void planeCrossing() {
    Model vacuum{};
    vacuum.air.density = 0;
    vacuum.table = {1,0};
    const double drop = tableY+radius+0.5*gravity*0.30*0.30;
    double maxError = 0;
    for (int sign : {-1,1}) {
        const State b{{0,drop,sign*1.75},{0,0,-sign*8.0},{}};
        for (int i=0; i<100; ++i) {
            const double target = -sign*(1.40+i*0.007);
            auto pass = track(b,target,150,vacuum);
            assert(pass.end == End::crossing);
            const double expected = (1.75+std::abs(target))/8;
            maxError = std::max(maxError,std::abs(pass.seconds-expected));
            assert(std::abs(pass.receiver.position.z-target)<1e-9);
            assert(std::abs(pass.bounce.seconds-0.30)<1e-10);
        }
        assert(track(b,0,120,vacuum).end == End::invalid);
        assert(track(b,sign*2.,120,vacuum).end == End::invalid);
        assert(track(b,-sign*2.,12,vacuum).end == End::expired);
    }
    assert(maxError<1e-10);
    std::printf("200 analytic returns, peak crossing time error %.4g s\n",maxError);
}

void exclusions() {
    assert(track({{0,.86,.12},{0,0,-10},{}},-1.8,120).end == End::net);
    assert(track({{0,1.8,1.5},{0,0,-20},{}},-1.8,120).end == End::missed);
    assert(track({{1,.2,1.5},{0,-4,-2},{}},-1.8,120).end == End::floor);
    assert(track({{0,.8,1},{0,-4,-1},{}},-1.8,120).end == End::missed);
}
}

int main() {
    cameraChecks();
    timing();
    linkedReturns();
    planeCrossing();
    exclusions();
}
