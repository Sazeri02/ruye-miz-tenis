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

struct PracticeTotals {
    Tick onTarget = 0, offTarget = 0, faults = 0, unmeasured = 0, retries = 0;
    Tick streak = 0, bestStreak = 0;
    std::int64_t lateralSumMm = 0, depthSumMm = 0;
    Tick measured() const { return onTarget + offTarget; }
    Tick attempts() const { return measured() + faults + unmeasured; }
};

// Independent value state for one practice session. Keep with the match
// checkpoint for rollback. No heap, active clock or persistent identity.
class PracticeLog {
    Config config_;
    Tick lastId_ = 0;
    PracticeTotals totals_{};
public:
    explicit PracticeLog(const Match& rules) : config_(rules.config()) {}
    const PracticeTotals& totals() const { return totals_; }

    // Accept the hit target selected before the stroke. Re-polling the
    // last replay from a later presentation frame must not change totals.
    std::optional<Assessment> record(const Replay& r, Target target) {
        if (r.id != lastId_ + 1 || r.seed != config_.seed || r.mode != config_.mode ||
            r.before.server != config_.firstServer || r.before.nearEnd != config_.nearEnd)
            return std::nullopt;
        auto grade = assess(r, target);
        if (grade.outcome == Outcome::Unavailable) return std::nullopt;
        lastId_ = r.id;
        if (grade.measured()) {
            totals_.lateralSumMm += grade.lateralMm;
            totals_.depthSumMm += grade.depthMm;
        }
        switch (grade.outcome) {
        case Outcome::OnTarget:
            ++totals_.onTarget;
            ++totals_.streak;
            totals_.bestStreak = std::max(totals_.bestStreak, totals_.streak);
            break;
        case Outcome::OffTarget: ++totals_.offTarget; totals_.streak = 0; break;
        case Outcome::Fault: ++totals_.faults; totals_.streak = 0; break;
        case Outcome::Retry: ++totals_.retries; break;
        case Outcome::Unmeasured: ++totals_.unmeasured; break;
        case Outcome::Unavailable: break;
        }
        return grade;
    }
};

} // namespace tt::match
