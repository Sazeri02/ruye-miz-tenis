#pragma once

#include "match/review.hpp"

namespace tt::match {

// Target coordinates use the same striker-relative frame as placementAt().
struct Target {
    Placement centre;
    std::uint16_t radiusMm;
};

enum class Outcome { Unavailable, Retry, Fault, Unmeasured, OnTarget, OffTarget };

struct Assessment {
    Outcome outcome;
    Player trainee;
    int lateralMm = 0;
    int depthMm = 0;

    bool measured() const {
        return outcome == Outcome::OnTarget || outcome == Outcome::OffTarget;
    }
};

// Grade the chosen stroke only. A successful receive stays successful even
// if the opponent subsequently wins the rally. Missing data never becomes
// a fictitious central bounce or a failed placement.
inline Assessment assess(const Replay& r, Target target) {
    if (!completed(r) || !target.centre.valid() || !valid(r.before.server) ||
        (r.mode != Mode::ServePractice && r.mode != Mode::RallyPractice))
        return {Outcome::Unavailable, Player::None};
    const bool serving = r.mode == Mode::ServePractice;
    const auto trainee = serving ? r.before.server : other(r.before.server);
    if (r.call != Call::Drill) return {Outcome::Retry, trainee};
    if (serving ? r.reason != Reason::ServeLanded : !r.returns)
        return {Outcome::Fault, trainee};
    const auto& landing = serving ? r.openingPlacement : r.firstReturnPlacement;
    if (!landing || !landing->valid()) return {Outcome::Unmeasured, trainee};
    const int x = landing->rightMm - target.centre.rightMm;
    const int z = landing->depthMm - target.centre.depthMm;
    const auto radius = std::int64_t{target.radiusMm};
    const bool inside = x*x + z*z <= radius*radius;
    return {inside ? Outcome::OnTarget : Outcome::OffTarget, trainee, x, z};
}

} // namespace tt::match
