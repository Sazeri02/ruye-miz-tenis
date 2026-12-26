#pragma once

// Offline comparison for reviewed, undistorted observations. This header
// is excluded from the game's native and WebAssembly build.
#include "ball/trajectory.hpp"
#include <array>
#include <cmath>
#include <vector>

namespace tt::ball::observations {

struct Pixel { double u, v; };

struct Camera {
    double width, height, verticalDegrees;
    std::array<double,16> world; // Three.js column-major rigid transform

    bool valid() const {
        if (!(width>0 && height>0 && verticalDegrees>0 && verticalDegrees<180)
            || !std::isfinite(width) || !std::isfinite(height)) return false;
        for (double v : world) if (!std::isfinite(v)) return false;
        if (world[3]!=0 || world[7]!=0 || world[11]!=0 || world[15]!=1) return false;
        const Vector right{world[0],world[1],world[2]};
        const Vector up{world[4],world[5],world[6]};
        const Vector back{world[8],world[9],world[10]};
        return std::abs(norm(right)-1)<1e-6 && std::abs(norm(up)-1)<1e-6
            && std::abs(dot(right,up))<1e-6 && norm(cross(right,up)-back)<1e-6;
    }

    bool project(Vector point, Pixel& px) const {
        if (!valid()) return false;
        const Vector d = point-Vector{world[12],world[13],world[14]};
        const double z = -dot(d,{world[8],world[9],world[10]});
        if (!(z > 0)) return false;
        const double scale = height/(2*z*std::tan(verticalDegrees*3.141592653589793/360));
        px = {width/2 + scale*dot(d,{world[0],world[1],world[2]}),
              height/2 - scale*dot(d,{world[4],world[5],world[6]})};
        return std::isfinite(px.u) && std::isfinite(px.v);
    }
};

struct Observation {
    double seconds; // elapsed since the supplied launch, independent of frame count
    Pixel centre;
    double radiusPx; // reviewed error tolerance
};

enum class Verdict { invalid, withinBounds, outsideBounds };
struct Residuals {
    Verdict verdict = Verdict::invalid;
    double worstPixelError{};
    double worstRatio{};
};

// A hypothesis includes the initial state and the calibration parameters.
// Accepting several parameter sets is an expected result under ambiguity.
inline Residuals compare(const Camera& camera, const std::vector<Observation>& track,
                         const State& start, const Model& model, unsigned horizonTicks,
                         double offsetSeconds = 0) {
    if (track.empty() || !camera.valid()) return {};
    Trajectory t(start,horizonTicks,model);
    double latest = -1;
    Residuals out{};
    for (const auto& row : track) {
        State b{};
        Pixel prediction{};
        if (!(row.centre.u>=0 && row.centre.u<camera.width &&
              row.centre.v>=0 && row.centre.v<camera.height)) return {};
        const double seconds = row.seconds+offsetSeconds;
        if (!(seconds>latest) || !(row.radiusPx>0) || !std::isfinite(row.radiusPx)
            || !t.sample(seconds,b) || !camera.project(b.position,prediction)) return {};
        const auto distance = std::hypot(prediction.u-row.centre.u,prediction.v-row.centre.v);
        if (!std::isfinite(distance)) return {};
        out.worstPixelError = std::max(out.worstPixelError,distance);
        out.worstRatio = std::max(out.worstRatio,distance/row.radiusPx);
        latest = seconds;
    }
    out.verdict = out.worstRatio<=1 ? Verdict::withinBounds : Verdict::outsideBounds;
    return out;
}

} // namespace tt::ball::observations
