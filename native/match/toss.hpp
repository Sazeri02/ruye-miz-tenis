#pragma once

#include "match/match.hpp"
#include <algorithm>
#include <cmath>

namespace tt::match {

// Measurements are sampled at the engine's fixed rate from release to strike.
// Directly observed umpire judgements stay separate from kinematic quantities.
struct Release {
    bool openStationaryPalm;
    bool nearVertical;
    bool spinFree;
    bool visible;
};

class TossTracker {
public:
    TossTracker(const Score& score, Tick tick, const BallState& ball, Release release)
        : tick_(tick), sign_(score.server == score.nearEnd ? 1 : -1),
          start_(ball.position.y), peak_(start_), previous_(ball) {
        clean_ = finite(ball) && ball.velocity.y > 0 && valid(score.server) && valid(score.nearEnd);
        facts_.openStationaryPalm = release.openStationaryPalm;
        facts_.nearVertical = release.nearVertical;
        facts_.spinFree = release.spinFree;
        facts_.visible = release.visible;
        facts_.behindEnd = facts_.aboveSurface = facts_.freeArmClear = true;
        bounds(ball.position);
    }

    // Only the final sample may end partway through a tick, at the strike.
    bool sample(Tick tick, const BallState& ball, bool visible, bool freeArmClear,
                double seconds = tt::Dt) {
        if (!clean_ || tick <= tick_ || tick - tick_ != 1 || !finite(ball) ||
            !(seconds >= 0 && seconds <= tt::Dt))
            return clean_ = false;
        bounds(ball.position);
        facts_.visible &= visible;
        facts_.freeArmClear &= freeArmClear;
        const double up = previous_.velocity.y;
        const double down = ball.velocity.y;
        // Linear velocity between consecutive tick samples. Integrate only
        // to the zero crossing so the sampled peak never rounds a legal toss down.
        if (up > 0 && down < 0) {
            const double fraction = up / (up - down);
            peak_ = std::max(peak_, previous_.position.y + 0.5 * up * fraction * seconds);
        }
        peak_ = std::max(peak_, ball.position.y);
        facts_.falling = down < 0;
        previous_ = ball;
        tick_ = tick;
        return true;
    }

    // Invalid telemetry is an integration error. Do not award a point for it.
    bool read(Toss& out) const {
        if (!clean_) return false;
        const double mm = (peak_ - start_) * 1000;
        if (!std::isfinite(mm) || mm > INT32_MAX) return false;
        out = facts_;
        out.riseMm = static_cast<std::int32_t>(std::floor(mm + 1e-9));
        return true;
    }

private:
    static bool finite(const BallState& b) {
        return std::isfinite(b.position.x) && std::isfinite(b.position.y) &&
               std::isfinite(b.position.z) && std::isfinite(b.velocity.y);
    }
    void bounds(Vec3 p) {
        // Full ball clear of the end plane and above the playing surface.
        facts_.behindEnd &= sign_ * p.z > 1.37 + 0.02;
        facts_.aboveSurface &= p.y > 0.76 + 0.02;
    }
    Tick tick_;
    double sign_, start_, peak_;
    BallState previous_;
    bool clean_ = false;
    Toss facts_{};
};

} // namespace tt::match
